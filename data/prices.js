// Everything the game charges or pays, in euros: one row each, registered as `eur_<id>` by js/sim/economy/prices.js
// (read them with price('<id>')). A row is sourced ('S': taken or computed directly from the cited source) or a
// labelled estimate ('C': the note starts with ESTIMATE and the range is what the research allows). Nothing
// island-specific is measured except the taxi tariff. Later packages (shops, clothing, property) add rows here.
// Research: docs/research-report-2.md, "Prices, wages and shop hours" (raw notes: research_notes/Island crime game
// systems/economy_shops.md).
export const PRICE_SOURCES = {
  numbeo_naples: { t: 'Numbeo, cost of living in Naples (crowd-sourced, EUR): cappuccino 2.07, meal at an inexpensive restaurant 15.00, three-course meal for two 70', u: 'https://www.numbeo.com/cost-of-living/in/Naples?displayCurrency=EUR' },
  art_parere9: { t: 'Autorita di Regolazione dei Trasporti, Parere n. 9/2023 on the Procida taxi tariff: existing and proposed first charge 4.30 / 5.00, per km 1.50 / 2.50, waiting per minute 0.35 / 0.50, minimum fare 7.00 / 9.00, holiday supplement 0.80 (adoption of the proposal unconfirmed)', u: 'https://autorita-trasporti.it/wp-content/uploads/2023/06/Parere-n.-9_2023_signed.pdf' },
  ferryhopper_procida: { t: 'Ferryhopper, Naples to Procida: hydrofoil from Beverello about EUR 21.90 adult, 35-40 minutes (aggregator)', u: 'https://www.ferryhopper.com/it/ferry-routes/direct/naples-procida' },
  traghettilines_procida: { t: 'Traghettilines, ferries Naples / Pozzuoli to Procida: Pozzuoli about EUR 8-9 adult (aggregator)', u: 'https://www.traghettilines.it/it/procida/traghetti-napoli-procida.aspx' },
  motor1_fuel2026: { t: 'Motor1 Italia, fuel prices on 2 January 2026: Campania petrol EUR 1.669/l, diesel 1.632/l', u: 'https://it.motor1.com/news/783251/prezzo-benzina-diesel-oggi-italia-gennaio-2026/' },
  leggeinchiaro_ccnl: { t: 'Leggeinchiaro, CCNL Turismo pay tables: level 5 gross EUR 1,590.27 a month, EUR 9.25 an hour, from May 2026', u: 'https://leggeinchiaro.it/ccnl-turismo-pubblici-esercizi-tabelle-retributive/' },
  businessonline_riders: { t: 'Business Online on the Nidil-CGIL 2026 rider survey: 56.3% of food-delivery riders report EUR 2-4 gross per delivery', u: 'https://www.businessonline.it/news/rider-food-delivery-le-reali-condizioni-orari-di-lavoro-e-retribuzioni-emerse-da-inchiesta-nidil-cgil-2026_n82455.html' },
  riderly_ischia: { t: 'Riderly, SYM Symphony 50 hire in Forio (Ischia): about EUR 30 a day (three days EUR 90)', u: 'https://riderly.com/it/rentals/details/sym-symphony-50-forio-italy-ja34dhpq5i/' },
  freedome_procida: { t: 'Freedome, licence-free RIB hire for Procida: EUR 300 per group for 8 hours (fuel often extra)', u: 'https://freedome.it/noleggio-gommoni/procida/' },
};

// [id, value, unit, 'S' | 'C', source, note, range (estimates)]
export const PRICES = [
  ['espresso', 1.3, 'EUR', 'C', 'numbeo_naples', 'ESTIMATE: an espresso at the bar counter on the island (the notes\' game range; Naples\' crowd-sourced cappuccino is 2.07)', [1.2, 1.5]],
  ['cappuccino', 2.07, 'EUR', 'S', 'numbeo_naples', 'a cappuccino in Naples (crowd-sourced)'],
  ['pastry', 1.5, 'EUR', 'C', 'numbeo_naples', 'ESTIMATE: a cornetto or a sfogliatella at the bar (the notes\' game range 1.2-1.8; not measured)', [1.2, 1.8]],
  ['meal_cheap', 15, 'EUR', 'S', 'numbeo_naples', 'a meal at an inexpensive restaurant in Naples (crowd-sourced)'],
  ['meal', 20, 'EUR', 'C', 'numbeo_naples', 'ESTIMATE: a meal for one at an island trattoria (the notes\' game range 15-30; Naples\' cheap meal is 15.00)', [15, 30]],
  ['bread', 2.0, 'EUR', 'C', 'numbeo_naples', 'ESTIMATE: a loaf of bread (about 500 g) at a bakery or grocer (the notes found no grocery prices; not measured)', [1.2, 3.0]],
  ['water', 1.0, 'EUR', 'C', 'numbeo_naples', 'ESTIMATE: a 50 cl bottle of water at a grocer or bakery (not measured)', [0.5, 1.5]],
  ['sandwich', 4.0, 'EUR', 'C', 'numbeo_naples', 'ESTIMATE: a filled panino made at a grocer\'s or baker\'s counter (the notes found no sandwich price)', [3.0, 6.0]],
  ['taxi_first', 5.0, 'EUR', 'S', 'art_parere9', 'taxi: first charge (the proposed tariff)'],
  ['taxi_km', 2.5, 'EUR/km', 'S', 'art_parere9', 'taxi: per kilometre (proposed)'],
  ['taxi_wait', 0.5, 'EUR/min', 'S', 'art_parere9', 'taxi: per minute of waiting (proposed); the meter charges time below the speed where a minute and the distance covered cost the same, 0.50 / 2.50 km a minute = 12 km/h'],
  ['taxi_min', 9.0, 'EUR', 'S', 'art_parere9', 'taxi: minimum fare (proposed)'],
  ['taxi_holiday', 0.8, 'EUR', 'S', 'art_parere9', 'taxi: holiday supplement (Sundays here)'],
  ['taxi_first_old', 4.3, 'EUR', 'S', 'art_parere9', 'taxi: first charge (the existing tariff)'],
  ['taxi_km_old', 1.5, 'EUR/km', 'S', 'art_parere9', 'taxi: per kilometre (existing)'],
  ['taxi_wait_old', 0.35, 'EUR/min', 'S', 'art_parere9', 'taxi: per minute of waiting (existing)'],
  ['taxi_min_old', 7.0, 'EUR', 'S', 'art_parere9', 'taxi: minimum fare (existing)'],
  ['ferry_naples', 21.9, 'EUR', 'S', 'ferryhopper_procida', 'hydrofoil Naples Beverello to Procida, adult (aggregator)'],
  ['ferry_pozzuoli', 8.5, 'EUR', 'C', 'traghettilines_procida', 'ESTIMATE: ferry Pozzuoli to Procida, adult: the middle of the aggregator\'s "about 8-9"', [8, 9]],
  ['petrol', 1.669, 'EUR/l', 'S', 'motor1_fuel2026', 'petrol in Campania, 2 January 2026'],
  ['diesel', 1.632, 'EUR/l', 'S', 'motor1_fuel2026', 'diesel in Campania, 2 January 2026'],
  ['scooter_day', 30, 'EUR/day', 'S', 'riderly_ischia', 'a 50 cc scooter for a day (Ischia; nothing measured on Procida)'],
  ['scooter_hour', 10, 'EUR/h', 'C', 'riderly_ischia', 'ESTIMATE: a 50 cc scooter for an hour (no hourly rate found; about a third of the day rate)', [6, 15]],
  ['boat_day', 300, 'EUR/day', 'S', 'freedome_procida', 'a licence-free RIB for the day (8 hours)'],
  ['boat_hour', 37.5, 'EUR/h', 'S', 'freedome_procida', 'a licence-free RIB per hour: the day rate over its 8 hours'],
  ['delivery', 3.0, 'EUR', 'C', 'businessonline_riders', 'ESTIMATE: a rider\'s pay per drop: the middle of the EUR 2-4 gross per delivery that 56.3% of riders report', [2, 4]],
  ['wage_hour', 9.25, 'EUR/h', 'S', 'leggeinchiaro_ccnl', 'an hour\'s wage: tourism contract, level 5, gross, from May 2026'],
  ['wage_month', 1590.27, 'EUR/month', 'S', 'leggeinchiaro_ccnl', 'a month\'s wage at level 5, gross'],
];
