export const STORAGE_KEYS = Object.freeze({
  trips: 'wayfarer.savedTrips',
  replay: 'wayfarer.replayLog',
  lastSearch: 'wayfarer.lastSearch',
  reminders: 'wayfarer.checkInReminders'
});

export function validateSearch(search) {
  const errors = [];
  if (!['one-way', 'round-trip', 'multi-city'].includes(search.tripType)) {
    errors.push('Choose a supported trip type.');
  }
  if (!search.segments || search.segments.length < (search.tripType === 'multi-city' ? 2 : 1)) {
    errors.push(search.tripType === 'multi-city' ? 'A multi-city trip needs at least two legs.' : 'Add a route for your trip.');
  }
  const passengerCounts = Object.values(search.passengers ?? {});
  if (!Number.isInteger(search.passengers?.adults) || search.passengers.adults < 1) {
    errors.push('At least one adult passenger is required.');
  }
  if (passengerCounts.some((count) => !Number.isInteger(count) || count < 0)) {
    errors.push('Passenger counts must be whole numbers and cannot be negative.');
  }
  const passengerCount = passengerCounts.reduce((sum, count) => sum + count, 0);
  if (passengerCount > 9) errors.push('A booking can include at most 9 passengers.');
  for (const [index, segment] of (search.segments ?? []).entries()) {
    if (!segment.origin?.trim() || !segment.destination?.trim()) errors.push(`Enter both cities for leg ${index + 1}.`);
    if (!segment.date || Number.isNaN(Date.parse(`${segment.date}T00:00:00`))) errors.push(`Choose a valid date for leg ${index + 1}.`);
    if (segment.date && segment.date < new Date().toISOString().slice(0, 10)) errors.push(`Departure date for leg ${index + 1} cannot be in the past.`);
    if (segment.origin?.trim().toLowerCase() === segment.destination?.trim().toLowerCase()) {
      errors.push(`Leg ${index + 1} must have different origin and destination cities.`);
    }
  }
  if (search.tripType === 'round-trip' && search.segments?.length === 2) {
    if (search.segments[1].date < search.segments[0].date) errors.push('Return date must be on or after departure.');
  }
  if (search.tripType === 'multi-city' && search.segments) {
    for (let index = 1; index < search.segments.length; index += 1) {
      if (search.segments[index].date < search.segments[index - 1].date) {
        errors.push('Multi-city legs must be scheduled in date order.');
        break;
      }
    }
  }
  return errors;
}

export function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatDate(isoDate, options = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en', options).format(new Date(`${isoDate}T12:00:00`));
}

export function makeFareGrid(search, flexibility = search.flexibilityDays) {
  const outboundDate = search.segments[0].date;
  const baseFare = baseFareForCabin(search.cabin);
  const totalTravelers = Object.values(search.passengers).reduce((sum, count) => sum + count, 0);
  const today = new Date().toISOString().slice(0, 10);
  return Array.from({ length: flexibility * 2 + 1 }, (_, index) => {
    const offset = index - flexibility;
    const weekendAdjustment = [0, 6].includes(new Date(`${addDays(outboundDate, offset)}T12:00:00`).getDay()) ? 18 : 0;
    return {
      date: addDays(outboundDate, offset),
      offset,
      fromPrice: (baseFare + Math.abs(offset) * 22 + weekendAdjustment) * totalTravelers * search.segments.length
    };
  }).filter((fare) => fare.date >= today);
}

export function makeFlightOptions(search) {
  const travelerCount = Object.values(search.passengers).reduce((sum, count) => sum + count, 0);
  const legs = search.segments.length;
  const cabinFare = baseFareForCabin(search.cabin);
  const options = [
    { airline: 'Northstar Air', code: 'NS', base: cabinFare, minutes: 170, stops: 0, baggage: '1 carry-on + 1 checked bag', flexibility: 'Changes allowed; fare difference may apply', cancel: 'Cancel for travel credit' },
    { airline: 'Atlas Airways', code: 'AT', base: cabinFare - 38, minutes: 245, stops: 1, baggage: '1 carry-on; checked bag extra', flexibility: 'Changes for a fee', cancel: 'Non-refundable; taxes may be refundable' },
    { airline: 'Cedar Jet', code: 'CJ', base: cabinFare + 65, minutes: 155, stops: 0, baggage: '1 carry-on + 1 checked bag', flexibility: 'Changes allowed; no change fee', cancel: 'Refundable to original payment method' }
  ];
  return options.map((option, index) => {
    const segmentDetails = search.segments.map((segment, legIndex) => {
      const duration = option.minutes + (legIndex * 12) + (option.stops ? 40 : 0);
      return {
        origin: segment.origin,
        destination: segment.destination,
        date: segment.date,
        departure: ['08:10', '11:40', '16:20'][index],
        arrival: timeAfter(['08:10', '11:40', '16:20'][index], duration),
        durationMinutes: duration
      };
    });
    const total = Math.round((option.base * legs + option.stops * 35 * legs) * travelerCount);
    const durationMinutes = segmentDetails.reduce((sum, segment) => sum + segment.durationMinutes, 0);
    return {
      ...option,
      id: `option-${index}`,
      segments: segmentDetails,
      total,
      durationMinutes,
      totalStops: option.stops * legs,
      recommended: index === 0
    };
  });
}

export function explainTradeoff(option, cheapest) {
  if (option.id === cheapest.id) return 'Lowest fare shown. It takes longer and includes a connection, so allow extra time.';
  if (option.stops === 0 && option.total > cheapest.total) {
    return `About $${option.total - cheapest.total} more than the lowest fare for a nonstop trip and a shorter travel day.`;
  }
  if (option.cancel.includes('Refundable')) return 'Costs more, but the fare is refundable if your plans change.';
  return 'A balanced option for price and journey time.';
}

export function baseFareForCabin(cabin) {
  return ({ Economy: 129, 'Premium economy': 245, Business: 610, First: 980 })[cabin] ?? 129;
}

function timeAfter(time, minutes) {
  const [hours, mins] = time.split(':').map(Number);
  const date = new Date(Date.UTC(2020, 0, 1, hours, mins + minutes));
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}
