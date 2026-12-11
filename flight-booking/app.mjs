import {
  STORAGE_KEYS,
  addDays,
  explainTradeoff,
  formatDate,
  makeFareGrid,
  makeFlightOptions,
  validateSearch
} from './booking-core.mjs';

const $ = (selector) => document.querySelector(selector);
const form = $('#search-form');
const tripType = $('#trip-type');
const multiCityFields = $('#multi-city-fields');
const legsContainer = $('#legs');
const resultsSection = $('#results-section');
const bookingSection = $('#booking-section');
const approvalSection = $('#approval-section');
const confirmationSection = $('#confirmation-section');
const toast = $('#toast');
let currentSearch = null;
let currentOptions = [];
let selectedOption = null;
let selectedDate = null;
let chosenSeat = '';
let toastTimer;

const dateToday = new Date();
dateToday.setDate(dateToday.getDate() + 14);
$('#depart-date').value = dateToday.toISOString().slice(0, 10);
$('#return-date').value = addDays($('#depart-date').value, 4);
$('#depart-date').min = new Date().toISOString().slice(0, 10);
$('#return-date').min = $('#depart-date').value;
addLegRow('Seattle (SEA)', 'San Francisco (SFO)', $('#depart-date').value);
addLegRow('San Francisco (SFO)', 'Los Angeles (LAX)', addDays($('#depart-date').value, 3));
renderSavedTrips();
renderReplayLog();

tripType.addEventListener('change', updateTripType);
$('#depart-date').addEventListener('change', () => {
  $('#return-date').min = $('#depart-date').value;
  if ($('#return-date').value < $('#depart-date').value) $('#return-date').value = $('#depart-date').value;
});
$('#add-leg').addEventListener('click', () => {
  const rows = [...legsContainer.querySelectorAll('.leg-row')];
  const previous = rows.at(-1);
  addLegRow(previous?.querySelector('[data-destination]')?.value ?? '', '', addDays(previous?.querySelector('[data-date]')?.value ?? $('#depart-date').value, 1));
});
$('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const search = readSearch();
  const errors = validateSearch(search);
  if (errors.length) {
    showToast(errors[0]);
    logAction('Search validation failed', { error: errors[0] });
    return;
  }
  currentSearch = search;
  localStorage.setItem(STORAGE_KEYS.lastSearch, JSON.stringify(search));
  selectedDate = search.segments[0].date;
  selectedOption = null;
  chosenSeat = '';
  bookingSection.hidden = true;
  approvalSection.hidden = true;
  confirmationSection.hidden = true;
  resultsSection.hidden = false;
  logAction('Search submitted', { tripType: search.tripType, legs: search.segments.length, cabin: search.cabin });
  renderResults();
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#sort-order').addEventListener('change', renderOptions);
$('#continue-booking').addEventListener('click', continueToApproval);
$('#back-to-details').addEventListener('click', () => {
  approvalSection.hidden = true;
  bookingSection.hidden = false;
  bookingSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('#approval-checkbox').addEventListener('change', (event) => {
  $('#approve-handoff').disabled = !event.target.checked;
});
$('#approve-handoff').addEventListener('click', approveHandoff);
$('#replay-search').addEventListener('click', replayLastSearch);
$('#download-log').addEventListener('click', downloadReplayLog);
$('#toggle-log').addEventListener('click', () => {
  const panel = $('#replay-log');
  panel.hidden = !panel.hidden;
  $('#toggle-log').textContent = panel.hidden ? 'Show replay log' : 'Hide replay log';
});
$('#download-itinerary').addEventListener('click', downloadItinerary);
$('#clear-itinerary').addEventListener('click', clearTrips);
$('#contact-email').addEventListener('input', () => $('#contact-email').setCustomValidity(''));
$('#contact-phone').addEventListener('input', () => $('#contact-phone').setCustomValidity(''));

function updateTripType() {
  const isMulti = tripType.value === 'multi-city';
  multiCityFields.hidden = !isMulti;
  $('#origin').closest('label').hidden = isMulti;
  $('#destination').closest('label').hidden = isMulti;
  $('#depart-date').closest('label').hidden = isMulti;
  $('#return-date-field').hidden = isMulti || tripType.value === 'one-way';
  $('#return-date').required = tripType.value === 'round-trip';
  if (isMulti && !legsContainer.children.length) {
    addLegRow('', '', $('#depart-date').value);
    addLegRow('', '', addDays($('#depart-date').value, 1));
  }
}

function addLegRow(origin, destination, date) {
  const row = document.createElement('div');
  row.className = 'leg-row';
  row.innerHTML = `<label>From<input data-origin required placeholder="City or airport" value="${escapeHtml(origin)}"></label>
    <label>To<input data-destination required placeholder="City or airport" value="${escapeHtml(destination)}"></label>
    <label>Depart<input data-date required type="date" min="${new Date().toISOString().slice(0, 10)}" value="${escapeHtml(date)}"></label>
    <button class="text-button remove-leg" type="button" aria-label="Remove this leg">Remove</button>`;
  row.querySelector('.remove-leg').addEventListener('click', () => {
    if (legsContainer.children.length <= 2) {
      showToast('A multi-city trip needs at least two legs.');
      return;
    }
    row.remove();
  });
  legsContainer.append(row);
}

function readSearch() {
  const type = tripType.value;
  const segments = type === 'multi-city'
    ? [...legsContainer.querySelectorAll('.leg-row')].map((row) => ({
      origin: row.querySelector('[data-origin]').value.trim(),
      destination: row.querySelector('[data-destination]').value.trim(),
      date: row.querySelector('[data-date]').value
    }))
    : [{
      origin: $('#origin').value.trim(),
      destination: $('#destination').value.trim(),
      date: $('#depart-date').value
    }, ...(type === 'round-trip' ? [{
      origin: $('#destination').value.trim(),
      destination: $('#origin').value.trim(),
      date: $('#return-date').value
    }] : [])];
  return {
    tripType: type,
    segments,
    cabin: $('#cabin').value,
    passengers: {
      adults: Number($('#adults').value),
      children: Number($('#children').value),
      infants: Number($('#infants').value)
    },
    flexibilityDays: Number($('#flexibility').value)
  };
}

function renderResults() {
  const scenario = $('#scenario').value;
  const isNoFlights = scenario === 'no-flights';
  $('#results-summary').textContent = `${currentSearch.tripType.replace('-', ' ')} · ${currentSearch.segments.length} flight leg${currentSearch.segments.length === 1 ? '' : 's'} · ${passengerCount()} passenger${passengerCount() === 1 ? '' : 's'} · ${currentSearch.cabin} · sample USD fares`;
  $('#no-flights').hidden = !isNoFlights;
  $('#fare-grid').hidden = isNoFlights;
  $('#flight-options').hidden = isNoFlights;
  $('#replay-search').hidden = isNoFlights;
  $('#download-log').hidden = isNoFlights;
  if (isNoFlights) {
    currentOptions = [];
    logAction('No flights returned', { scenario });
    return;
  }
  currentOptions = makeFlightOptions(currentSearch);
  renderFareGrid();
  renderOptions();
}

function renderFareGrid() {
  const grid = $('#fare-grid');
  grid.replaceChildren();
  for (const fare of makeFareGrid(currentSearch)) {
    const button = document.createElement('button');
    button.className = `fare-day${fare.date === selectedDate ? ' selected' : ''}`;
    button.type = 'button';
    button.setAttribute('aria-pressed', String(fare.date === selectedDate));
    button.innerHTML = `<span>${fare.offset === 0 ? 'Your date' : formatDate(fare.date)}</span><strong>from ${money(fare.fromPrice)}</strong>`;
    button.addEventListener('click', () => {
      selectedDate = fare.date;
      currentSearch.segments[0].date = fare.date;
      renderFareGrid();
      currentOptions = makeFlightOptions(currentSearch);
      renderOptions();
      logAction('Fare-grid date selected', { date: fare.date });
    });
    grid.append(button);
  }
}

function renderOptions() {
  const options = [...currentOptions];
  const sortBy = $('#sort-order').value;
  if (sortBy === 'price') options.sort((a, b) => a.total - b.total);
  if (sortBy === 'duration') options.sort((a, b) => a.durationMinutes - b.durationMinutes);
  if (sortBy === 'stops') options.sort((a, b) => a.totalStops - b.totalStops || a.total - b.total);
  if (sortBy === 'recommended') options.sort((a, b) => Number(b.recommended) - Number(a.recommended));
  const cheapest = [...currentOptions].sort((a, b) => a.total - b.total)[0];
  const container = $('#flight-options');
  container.replaceChildren();
  for (const option of options) {
    const card = document.createElement('article');
    card.className = `flight-card${selectedOption?.id === option.id ? ' selected' : ''}`;
    const routeDetails = option.segments.map((segment, index) => {
      const stops = option.stops ? `${option.stops} stop${option.stops > 1 ? 's' : ''}` : 'Nonstop';
      const label = option.segments.length > 1 ? `Leg ${index + 1} · ` : '';
      return `<div class="flight-route"><div><div class="flight-time">${segment.departure}</div><div class="flight-airport">${escapeHtml(segment.origin)}</div></div>
        <div class="flight-track"><span>${label}${formatDuration(segment.durationMinutes)} · ${stops}</span></div>
        <div><div class="flight-time">${segment.arrival}</div><div class="flight-airport">${escapeHtml(segment.destination)}</div></div></div>`;
    }).join('');
    card.innerHTML = `<div>
      <div class="flight-card-top"><span class="airline-mark">${option.code}</span><span class="flight-name">${option.airline}</span><span class="flight-cabin">${currentSearch.cabin}</span></div>
      ${routeDetails}
      <div class="flight-facts"><span>${option.segments.map((segment) => formatDate(segment.date)).join(' · ')}</span><span>${option.totalStops ? `${option.totalStops} stop${option.totalStops > 1 ? 's' : ''} across trip` : 'Nonstop flights'}</span><span class="good">${escapeHtml(option.baggage)}</span></div>
      <p class="why-this">${escapeHtml(explainTradeoff(option, cheapest))}</p>
    </div><div class="flight-price"><div><strong>${money(option.total)}</strong><small>total for ${passengerCount()} · sample fare</small></div>
      <button class="button ${selectedOption?.id === option.id ? 'button-secondary' : 'button-primary'}" type="button">${selectedOption?.id === option.id ? 'Selected' : 'Choose flight'}</button></div>`;
    card.querySelector('button').addEventListener('click', () => selectFlight(option));
    container.append(card);
  }
}

function selectFlight(option) {
  selectedOption = option;
  chosenSeat = '';
  renderOptions();
  prepareBooking();
  bookingSection.hidden = false;
  bookingSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  logAction('Flight selected', { airline: option.airline, total: option.total });
}

function prepareBooking() {
  $('#selected-summary').textContent = `${selectedOption.airline} · ${currentSearch.segments.map((segment) => `${segment.origin} → ${segment.destination}`).join(' · ')} · ${formatDuration(selectedOption.durationMinutes)} · ${money(selectedOption.total)} total for ${passengerCount()} passenger${passengerCount() === 1 ? '' : 's'} (sample USD)`;
  $('#passenger-fields').replaceChildren();
  for (const [kind, count] of [['Adult', currentSearch.passengers.adults], ['Child', currentSearch.passengers.children], ['Infant', currentSearch.passengers.infants]]) {
    for (let index = 0; index < count; index += 1) {
      const card = document.createElement('div');
      card.className = 'passenger-card';
      card.innerHTML = `<h4>${kind} ${index + 1}</h4><div class="form-grid">
        <label>First name<input name="firstName" autocomplete="given-name" required></label>
        <label>Last name<input name="lastName" autocomplete="family-name" required></label>
      </div>`;
      $('#passenger-fields').append(card);
    }
  }
  $('#fare-details').innerHTML = `<div class="fare-detail"><strong>Bags · ${escapeHtml(selectedOption.airline)}</strong><p>${escapeHtml(selectedOption.baggage)}. Confirm exact size and weight limits with the operating airline before travel.</p></div>
    <div class="fare-detail"><strong>Web check-in</strong><p>Usually opens 24 hours before departure. Airline rules and timing vary; set a local reminder below after booking.</p></div>
    <div class="fare-detail"><strong>Fare changes</strong><p>${escapeHtml(selectedOption.flexibility)}</p></div>
    <div class="fare-detail"><strong>Cancellation</strong><p>${escapeHtml(selectedOption.cancel)}. Airline fees and ticket conditions apply.</p></div>`;
  renderSeatMap();
  renderPrice();
  const estimatedExpiration = new Date(Date.now() + 10 * 60 * 1000);
  $('#hold-status').textContent = `Sample fare hold: ${estimatedExpiration.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

function renderSeatMap() {
  const map = $('#seat-map');
  map.replaceChildren();
  $('#seat-status').textContent = $('#scenario').value === 'seat-map-unavailable' ? 'Unavailable' : 'Optional';
  for (let row = 1; row <= 3; row += 1) {
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'F']) {
      const seatNumber = `${row}${letter}`;
      const seat = document.createElement('button');
      const isUnavailable = $('#scenario').value === 'seat-map-unavailable' || ['1C', '2A', '2F'].includes(seatNumber);
      seat.type = 'button';
      seat.className = `seat ${isUnavailable ? 'unavailable' : 'available'}${['C', 'D'].includes(letter) ? ' aisle' : ''}${chosenSeat === seatNumber ? ' chosen' : ''}`;
      seat.textContent = seatNumber;
      seat.disabled = isUnavailable;
      seat.setAttribute('aria-label', isUnavailable ? `${seatNumber} unavailable` : `Choose seat ${seatNumber}`);
      seat.addEventListener('click', () => {
        chosenSeat = chosenSeat === seatNumber ? '' : seatNumber;
        renderSeatMap();
        renderPrice();
        logAction(chosenSeat ? 'Seat selected' : 'Seat selection cleared', { seat: seatNumber });
      });
      map.append(seat);
    }
  }
  if ($('#scenario').value === 'seat-map-unavailable') {
    $('#seat-status').textContent = 'Seat map unavailable';
    $('#seat-status').className = 'muted';
  } else {
    $('#seat-status').textContent = chosenSeat ? `Seat ${chosenSeat} · included` : 'Optional';
  }
}

function renderPrice() {
  const container = $('#price-breakdown');
  const base = selectedOption.total;
  const seatFee = 0;
  container.innerHTML = `<div class="price-row"><span>Sample fare (${passengerCount()} travelers)</span><span>${money(base)}</span></div>
    <div class="price-row"><span>Seat ${chosenSeat ? `(${escapeHtml(chosenSeat)})` : 'selection'}</span><span>${seatFee ? money(seatFee) : 'Included'}</span></div>
    <div class="price-row total"><span>Sample total</span><span>${money(base + seatFee)}</span></div>`;
}

function continueToApproval() {
  if (!validatePassengerDetails()) return;
  approvalSection.hidden = false;
  bookingSection.hidden = true;
  $('#approval-checkbox').checked = false;
  $('#approve-handoff').disabled = true;
  $('#approval-summary').textContent = `${selectedOption.airline} · ${currentSearch.segments.map((segment) => `${segment.origin} to ${segment.destination}`).join(' · ')} · ${money(selectedOption.total)} sample total.`;
  approvalSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  logAction('Approval requested', { total: selectedOption.total, dryRun: $('#dry-run').checked });
}

function validatePassengerDetails() {
  const nameFields = [...$('#passenger-fields').querySelectorAll('input[required]')];
  const incompleteName = nameFields.find((input) => !input.value.trim());
  if (incompleteName) {
    incompleteName.focus();
    showToast('Enter each passenger name as it appears on their travel document.');
    return false;
  }
  const email = $('#contact-email');
  const phone = $('#contact-phone');
  if (!email.value.trim() || !email.checkValidity()) {
    email.focus();
    showToast('Enter a valid contact email address.');
    return false;
  }
  if (!phone.value.trim() || !phone.checkValidity()) {
    phone.focus();
    showToast('Enter a valid contact phone number.');
    return false;
  }
  return true;
}

function approveHandoff() {
  const scenario = $('#scenario').value;
  if (scenario === 'price-change') {
    const newTotal = selectedOption.total + 42;
    selectedOption = { ...selectedOption, total: newTotal };
    renderPrice();
    $('#approval-summary').textContent = `The sample fare changed from ${money(newTotal - 42)} to ${money(newTotal)} before handoff. No booking was made. Return to review the new total and approve again if you want to continue.`;
    $('#approve-handoff').disabled = true;
    $('#approval-checkbox').checked = false;
    $('#scenario').value = 'normal';
    logAction('Price changed before handoff', { previousTotal: newTotal - 42, currentTotal: newTotal });
    showToast('Price changed. Review the updated total and approve it again.');
    return;
  }
  if (scenario === 'hold-expired') {
    logAction('Fare hold expired', { airline: selectedOption.airline });
    showToast('The sample fare hold expired. Search again to check an updated fare.');
    approvalSection.hidden = true;
    resultsSection.hidden = false;
    $('#scenario').value = 'normal';
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (scenario === 'payment-declined') {
    logAction('Simulated payment declined', { airline: selectedOption.airline });
    showToast('Simulated payment declined. No payment or reservation was made; try another demo scenario.');
    approvalSection.hidden = true;
    bookingSection.hidden = false;
    $('#scenario').value = 'normal';
    return;
  }
  if (!$('#approval-checkbox').checked) return;
  const itinerary = createItinerary();
  const trips = readJson(STORAGE_KEYS.trips, []);
  trips.unshift(itinerary);
  localStorage.setItem(STORAGE_KEYS.trips, JSON.stringify(trips));
  addCheckInReminder(itinerary);
  logAction('Simulated handoff completed', { pnr: itinerary.pnr, total: itinerary.total });
  showConfirmation(itinerary);
  renderSavedTrips();
}

function createItinerary() {
  const names = [...$('#passenger-fields').querySelectorAll('.passenger-card')].map((card) =>
    `${card.querySelector('[name="firstName"]').value.trim()} ${card.querySelector('[name="lastName"]').value.trim()}`);
  const itinerary = {
    pnr: `WF${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    airline: selectedOption.airline,
    segments: currentSearch.segments,
    passengers: names,
    contact: { email: $('#contact-email').value.trim(), phone: $('#contact-phone').value.trim() },
    cabin: currentSearch.cabin,
    total: selectedOption.total,
    seat: chosenSeat || null,
    fareRules: { baggage: selectedOption.baggage, changes: selectedOption.flexibility, cancellation: selectedOption.cancel },
    createdAt: new Date().toISOString(),
    dryRun: $('#dry-run').checked
  };
  return itinerary;
}

function showConfirmation(itinerary) {
  approvalSection.hidden = true;
  bookingSection.hidden = true;
  confirmationSection.hidden = false;
  $('#confirmation-details').innerHTML = `<div class="selected-summary"><strong>Sample PNR ${escapeHtml(itinerary.pnr)}</strong><br>${escapeHtml(itinerary.airline)} · ${escapeHtml(itinerary.cabin)} · ${money(itinerary.total)} sample USD<br>${itinerary.segments.map((segment) => `${escapeHtml(segment.origin)} → ${escapeHtml(segment.destination)} · ${formatDate(segment.date)}`).join('<br>')}</div>
    <p class="muted">Passenger names, contact details, itinerary, and fare rules were saved in this browser's local storage. No live ticket was issued.</p>`;
  confirmationSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function addCheckInReminder(itinerary) {
  const remindersForTrip = itinerary.segments.map((segment, index) => ({
    pnr: itinerary.pnr,
    leg: index + 1,
    departureDate: segment.date,
    remindAt: new Date(`${addDays(segment.date, -1)}T09:00:00`).toISOString(),
    message: 'Web check-in may open around 24 hours before departure. Verify the airline check-in window.'
  }));
  const reminders = readJson(STORAGE_KEYS.reminders, []);
  reminders.unshift(...remindersForTrip);
  localStorage.setItem(STORAGE_KEYS.reminders, JSON.stringify(reminders));
  for (const reminder of remindersForTrip) {
    logAction('Local check-in reminder scheduled', { pnr: reminder.pnr, leg: reminder.leg, remindAt: reminder.remindAt });
  }
}

function renderSavedTrips() {
  const trips = readJson(STORAGE_KEYS.trips, []);
  const reminders = readJson(STORAGE_KEYS.reminders, []);
  const container = $('#saved-trips');
  container.replaceChildren();
  if (!trips.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No trips saved yet. Your itinerary and fare rules stay in this browser only.';
    container.append(empty);
    return;
  }
  for (const itinerary of trips) {
    const tripReminders = reminders.filter((entry) => entry.pnr === itinerary.pnr);
    const trip = document.createElement('article');
    trip.className = 'saved-trip';
    trip.innerHTML = `<strong>${escapeHtml(itinerary.segments.map((segment) => `${segment.origin} → ${segment.destination}`).join(' · '))}</strong>
      <p>PNR ${escapeHtml(itinerary.pnr)} · ${escapeHtml(itinerary.airline)} · ${money(itinerary.total)} sample fare</p>
      <p>${itinerary.segments.map((segment) => formatDate(segment.date)).join(' · ')} · ${escapeHtml(itinerary.fareRules.cancellation)}</p>
      ${tripReminders.map((reminder) => `<p class="reminder-note">Leg ${Number.isInteger(reminder.leg) ? reminder.leg : 1} check-in reminder: ${new Date(reminder.remindAt).toLocaleString()} — ${escapeHtml(reminder.message)}</p>`).join('')}`;
    container.append(trip);
    for (const reminder of tripReminders) {
      const reminderKey = `wayfarer.reminded.${reminder.pnr}.${Number.isInteger(reminder.leg) ? reminder.leg : 1}`;
      if (new Date(reminder.remindAt) <= new Date() && !sessionStorage.getItem(reminderKey)) {
        showToast(`Check-in reminder for ${itinerary.pnr}, leg ${reminder.leg}: check the airline's web check-in window.`);
        sessionStorage.setItem(reminderKey, 'true');
      }
    }
  }
}

function renderReplayLog() {
  const entries = readJson(STORAGE_KEYS.replay, []);
  const list = $('#replay-items');
  list.replaceChildren();
  if (!entries.length) {
    const item = document.createElement('li');
    item.textContent = 'No actions recorded yet.';
    list.append(item);
    return;
  }
  for (const entry of entries.slice(-30).reverse()) {
    const item = document.createElement('li');
    item.textContent = `${new Date(entry.at).toLocaleTimeString()} — ${entry.action}${Object.keys(entry.details).length ? ` · ${JSON.stringify(entry.details)}` : ''}`;
    list.append(item);
  }
}

function logAction(action, details = {}) {
  const entries = readJson(STORAGE_KEYS.replay, []);
  entries.push({ at: new Date().toISOString(), action, details });
  localStorage.setItem(STORAGE_KEYS.replay, JSON.stringify(entries.slice(-200)));
  renderReplayLog();
}

function replayLastSearch() {
  const lastSearch = localStorage.getItem(STORAGE_KEYS.lastSearch);
  if (!lastSearch) {
    showToast('There is no previous search to replay.');
    return;
  }
  const search = JSON.parse(lastSearch);
  tripType.value = search.tripType;
  updateTripType();
  $('#cabin').value = search.cabin;
  $('#adults').value = search.passengers.adults;
  $('#children').value = search.passengers.children;
  $('#infants').value = search.passengers.infants;
  $('#flexibility').value = search.flexibilityDays;
  if (search.tripType === 'multi-city') {
    legsContainer.replaceChildren();
    search.segments.forEach((segment) => addLegRow(segment.origin, segment.destination, segment.date));
  } else {
    $('#origin').value = search.segments[0].origin;
    $('#destination').value = search.segments[0].destination;
    $('#depart-date').value = search.segments[0].date;
    if (search.tripType === 'round-trip') $('#return-date').value = search.segments[1].date;
  }
  $('#scenario').value = 'normal';
  currentSearch = search;
  selectedDate = search.segments[0].date;
  currentOptions = makeFlightOptions(search);
  selectedOption = null;
  resultsSection.hidden = false;
  bookingSection.hidden = true;
  approvalSection.hidden = true;
  confirmationSection.hidden = true;
  renderResults();
  logAction('Last search replayed', { tripType: search.tripType, legs: search.segments.length });
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function downloadReplayLog() {
  const entries = readJson(STORAGE_KEYS.replay, []);
  downloadJson('wayfarer-replay-log.json', { exportedAt: new Date().toISOString(), entries });
}

function downloadItinerary() {
  const trips = readJson(STORAGE_KEYS.trips, []);
  if (!trips.length) {
    showToast('No saved itinerary is available to download.');
    return;
  }
  downloadJson(`wayfarer-itinerary-${trips[0].pnr}.json`, trips[0]);
}

function clearTrips() {
  localStorage.removeItem(STORAGE_KEYS.trips);
  localStorage.removeItem(STORAGE_KEYS.reminders);
  confirmationSection.hidden = true;
  renderSavedTrips();
  showToast('Saved sample trips and reminders cleared from this browser.');
  logAction('Saved trips cleared');
}

function readJson(key, fallback) {
  const value = localStorage.getItem(key);
  return value ? JSON.parse(value) : fallback;
}

function downloadJson(filename, data) {
  const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 5000);
}

function passengerCount() {
  return Object.values(currentSearch.passengers).reduce((sum, count) => sum + count, 0);
}

function money(amount) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
}

function formatDuration(minutes) {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}
