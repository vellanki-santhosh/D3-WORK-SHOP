# Wayfarer Flight Booking Demo

A responsive, end-to-end flight-booking **sandbox** built with browser-native HTML, CSS, and JavaScript. The app uses fictional sample airlines and fares. It does not query live inventory, issue a real hold or ticket, send a reminder outside the open browser, or connect to a payment processor.

## Setup

Requirements: Python 3 (for a local static server) and Node.js 20+ (for tests). No package install is needed.

```powershell
cd flight-booking
python -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). The app persists demo itinerary, reminder, and replay data in the browser's local storage. Use **Clear saved trip** to remove a saved trip and its reminders; clear the browser's site data to erase all demo data.

## Configuration and running a demo

- Start in **Dry-run mode**. This demo never accepts card numbers or sends a payment request.
- Choose one-way, return, or multi-city; set cabin, passenger counts, and date flexibility; then search.
- Fare-grid dates and flight cards use sample USD pricing. Sort by recommendation, price, journey duration, or stops. The comparison text explains the trade-off in plain language.
- Choose a flight, enter traveler names and contact details, optionally select a seat, review baggage and fare conditions, then explicitly approve the simulated payment handoff.
- The normal scenario saves a sample PNR, itinerary, fare rules, and a local check-in reminder. Download the itinerary or replay log as JSON, or replay the last search.
- Select a demo scenario to exercise no flights, a changed price, an expired hold, an unavailable seat map, or a declined payment.

`.env.example` contains placeholders for a future provider integration. The current demo intentionally does not read environment variables. A production integration must use an authorized flight data provider, verify fare and policy data with the operating carrier, keep credentials server-side, and send payment only after explicit user approval.

## Tests

```powershell
node --test tests/booking-core.test.mjs
```

## Known limits

- Fictional flight options, dates, fares, baggage, and fare rules; there is no airline API, live availability, real fare hold, or ticket issuance.
- The payment step is an approval-gated simulation only. No payment method is collected or charged.
- Seat maps are sample layouts and do not reserve seats.
- Passenger names and contact details are kept in local storage on the current browser profile. Do not enter real personal data in this demo, and clear browser data when finished.
- Check-in reminders are stored locally and are shown when this page is open; the browser cannot deliver a guaranteed reminder while it is closed. The airline controls actual check-in times.
- The replay log records demo actions and can be downloaded as JSON. It is not a production audit log.
- Only sample USD totals are shown. Taxes, currency conversion, accessibility services, loyalty benefits, and carrier-specific ticket rules are not modeled.
- A 3-minute screen recording and before/after screenshots are not included in this source checkout.
