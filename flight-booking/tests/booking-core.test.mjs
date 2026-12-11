import test from 'node:test';
import assert from 'node:assert/strict';
import { explainTradeoff, makeFareGrid, makeFlightOptions, validateSearch } from '../booking-core.mjs';

const baseSearch = {
  tripType: 'one-way',
  segments: [{ origin: 'Seattle', destination: 'San Francisco', date: '2027-01-15' }],
  cabin: 'Economy',
  passengers: { adults: 1, children: 0, infants: 0 },
  flexibilityDays: 1
};

test('validates required routes, travelers, and round-trip date order', () => {
  assert.deepEqual(validateSearch(baseSearch), []);
  assert.match(validateSearch({ ...baseSearch, passengers: { adults: 0, children: 0, infants: 0 } })[0], /adult/);
  assert.match(validateSearch({ ...baseSearch, tripType: 'multi-city', segments: [baseSearch.segments[0]] })[0], /at least two legs/);
  assert.match(validateSearch({
    ...baseSearch,
    tripType: 'round-trip',
    segments: [baseSearch.segments[0], { origin: 'San Francisco', destination: 'Seattle', date: '2027-01-14' }]
  }).join(' '), /Return date/);
});

test('caps traveler count and rejects a same-city flight', () => {
  assert.match(validateSearch({ ...baseSearch, passengers: { adults: 5, children: 3, infants: 2 } }).join(' '), /at most 9/);
  assert.match(validateSearch({ ...baseSearch, passengers: { adults: 1, children: -1, infants: 0 } }).join(' '), /cannot be negative/);
  assert.match(validateSearch({ ...baseSearch, segments: [{ ...baseSearch.segments[0], destination: 'Seattle' }] }).join(' '), /different origin/);
});

test('requires multi-city legs to be in date order', () => {
  const legs = [
    baseSearch.segments[0],
    { origin: 'San Francisco', destination: 'Los Angeles', date: '2027-01-20' },
    { origin: 'Los Angeles', destination: 'Seattle', date: '2027-01-18' }
  ];
  assert.match(validateSearch({ ...baseSearch, tripType: 'multi-city', segments: legs }).join(' '), /date order/);
});

test('fare calendar spans the chosen flexibility and estimates per traveler', () => {
  const fares = makeFareGrid(baseSearch);
  assert.equal(fares.length, 3);
  assert.equal(fares[1].date, '2027-01-15');
  assert.equal(fares[1].offset, 0);
  assert.equal(makeFareGrid({ ...baseSearch, passengers: { adults: 2, children: 0, infants: 0 } })[1].fromPrice, fares[1].fromPrice * 2);
});

test('fare calendar excludes dates before today', () => {
  const today = new Date().toISOString().slice(0, 10);
  const fares = makeFareGrid({ ...baseSearch, segments: [{ ...baseSearch.segments[0], date: today }], flexibilityDays: 3 });
  assert.ok(fares.every((fare) => fare.date >= today));
  assert.ok(fares.some((fare) => fare.date === today));
});

test('mock options contain durations, totals, stop counts, and plain-language trade-offs', () => {
  const options = makeFlightOptions(baseSearch);
  assert.equal(options.length, 3);
  assert.ok(options.every((option) => option.durationMinutes > 0 && option.total > 0));
  assert.equal(options[1].totalStops, 1);
  assert.equal(options[0].totalStops, 0);
  assert.match(explainTradeoff(options[0], options[1]), /more than the lowest fare/);
});

test('round trip prices and durations include both legs', () => {
  const roundTrip = {
    ...baseSearch,
    tripType: 'round-trip',
    segments: [
      baseSearch.segments[0],
      { origin: 'San Francisco', destination: 'Seattle', date: '2027-01-19' }
    ]
  };
  const options = makeFlightOptions(roundTrip);
  assert.equal(options[0].segments.length, 2);
  assert.equal(options[0].durationMinutes, options[0].segments.reduce((total, segment) => total + segment.durationMinutes, 0));
  assert.equal(options[0].total, makeFlightOptions(baseSearch)[0].total * 2);
});
