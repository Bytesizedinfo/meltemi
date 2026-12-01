// From handcuffs to the street again. Pure module. Force ends at the cuffs (no shooting, no beatings): an arrest in
// the act goes to a direct trial (art. 558 c.p.p.) within 48 hours, which on the islands meant court the next
// morning; the outer limits are 24 h to the prosecutor (art. 386) and 48 + 48 h for validation (art. 390). An offence
// that carries only a fine (a brawl with nobody hurt, art. 588) is a report while free: identification and paperwork at
// the station, then out. Simply running or driving off is not resisting (art. 337); using force to get away is.
//   CHARGES                       kind -> { law, label, fine: [lo, hi] (EUR) | null, arrest (in the act), points }
//   chargesFor(events)            [{ kind, severity }] -> [{ kind, law, label, fine, arrest, points }] (fines drawn
//                                 within the statutory range by severity)
//   custody(charges, clockMin)    { route: 'direttissimo' | 'denuncia' | 'none', hours, fine, points, releaseClock }
//                                 hours: until the first hearing at hearing_hour at least hold_min after the arrest
//                                 (direct trial; never more than direct_trial_h), or paperwork_h for a report while free
//   struggle(rng, shoved, officers)   the timed struggle's outcome { outcome: 'cuffed' | 'escaped', resisted }
//   createRecord()                the player's record: { arrests, charges, finesOwed, points, identified (Set of
//                                 leads known by name), add(custodyResult, charges, who), save(), load() }
import { register, S, C, pv } from '../params.js';

register({
  brocardi_386: { t: 'Brocardi, art. 386 c.p.p.: the arrested person is placed at the prosecutor\'s disposal within 24 hours', u: 'https://www.brocardi.it/codice-di-procedura-penale/libro-quinto/titolo-vi/art386.html' },
  brocardi_390: { t: 'Brocardi, art. 390 c.p.p.: the prosecutor has 48 hours to request validation and the judge holds the hearing within a further 48 hours', u: 'https://brocardi.it/codice-di-procedura-penale/libro-quinto/titolo-vi/art390.html' },
  brocardi_558: { t: 'Brocardi, art. 558 c.p.p.: validation of the arrest and direct trial within 48 hours of the arrest', u: 'https://brocardi.it/codice-di-procedura-penale/libro-ottavo/titolo-iii/art558.html' },
  miolegale_588: { t: 'MioLegale, art. 588 c.p. (rissa): a fine up to EUR 2,000; 6 months to 6 years if someone is injured or killed', u: 'https://miolegale.it/codici/codice-penale/art-588/' },
  brocardi_337: { t: 'Brocardi, art. 337 c.p.: resisting a public official by force, 6 months to 5 years; driving off is not resisting, force used to get away is', u: 'https://www.brocardi.it/codice-penale/libro-secondo/titolo-ii/capo-ii/art337.html' },
  miolegale_624: { t: 'MioLegale, art. 624 c.p.: theft, 6 months to 3 years and a fine of EUR 154-516', u: 'https://miolegale.it/codici/codice-penale/art-624/' },
  aci_192: { t: 'ACI, Codice della Strada art. 192: ignoring a stop order EUR 200-600; forcing a checkpoint EUR 1,500-6,000', u: 'https://aci.gov.it/codice-della-strada/art-192/' },
  open_fines: { t: 'Open (3 September 2026): red light EUR 167-665 and 6 points; driving without insurance EUR 866', u: 'https://www.open.online/2026/09/03/codice-strada-nuova-tabella-multe-cosa-cambia/' },
  unione_carloforte: { t: 'L\'Unione Sarda (13 June 2026): a car thief on Carloforte arrested at the ferry boarding gate; island cases went to court the next morning', u: 'https://www.unionesarda.it/en/sardinia/carloforte-man-steals-small-car-then-attempts-to-escape-by-ferry-stopped-at-boarding-gate-ifq1hwhk' },
}, {
  prosecutor_h: S(24, 'h', 'brocardi_386', 'arrest to the prosecutor'),
  validation_req_h: S(48, 'h', 'brocardi_390', 'prosecutor to the validation request'),
  validation_hearing_h: S(48, 'h', 'brocardi_390', 'request to the hearing'),
  direct_trial_h: S(48, 'h', 'brocardi_558', 'arrest to the direct-trial hearing'),
  brawl_fine_max: S(2000, 'EUR', 'miolegale_588', 'brawl with nobody hurt: a fine up to'),
  theft_fine: S([154, 516], 'EUR', 'miolegale_624', 'theft: fine range (with 6 months to 3 years)'),
  resist_months: S([6, 60], 'months', 'brocardi_337', 'resisting by force (suspended for a first offence in the game: custody only)'),
  stop_ignored_fine: S([200, 600], 'EUR', 'aci_192', 'ignoring a stop order (art. 192)'),
  red_light_fine: S([167, 665], 'EUR', 'open_fines', 'red light'),
  red_light_points: S(6, 'points', 'open_fines', 'red light'),
  no_insurance_fine: S(866, 'EUR', 'open_fines', 'driving without insurance'),
  game_fine_priority: C(400, 'EUR', 'open_fines', 'ESTIMATE: dangerous driving or a person hurt by the car, middle of the 170-670 band of priority offences (research report 2, from art. 142 bands; unsourced)', [170, 670]),
  hearing_hour: C(10, 'h', 'unione_carloforte', 'ESTIMATE: hour of the direct-trial hearing (island cases went to court the next morning)', [8, 12]),
  hold_min: C(12, 'h', 'brocardi_386', 'ESTIMATE: shortest custody before a hearing (paperwork, the prosecutor told, transfer to court)', [6, 24]),
  paperwork_h: C(3, 'h', 'miolegale_588', 'ESTIMATE: hours at the station for a report while free (identification, statement)', [1, 6]),
  pol_struggle_s: C(3, 's', 'brocardi_337', 'ESTIMATE: seconds from the tackle to the cuffs in the timed struggle (used when the fights package is left out)', [2, 6]),
  pol_break_free: C(0.3, '', 'brocardi_337', 'ESTIMATE: chance that shoving one officer off works (two officers: half); force used to get away is resisting', [0.1, 0.5]),
});

// the timed struggle (without the fights package's grapple): shoving free works now and then and is resisting by force
export function struggle(rng, shoved, officers = 1) {
  if (!shoved) return { outcome: 'cuffed', resisted: false };
  return { outcome: rng.next() < pv('pol_break_free') / Math.max(1, officers) ? 'escaped' : 'cuffed', resisted: true };
}

export const CHARGES = {
  assault: { law: 'art. 588 c.p.', label: 'brawl', fine: () => [0, pv('brawl_fine_max')], arrest: false, points: 0 },
  assault_injury: { law: 'art. 588 c.p.', label: 'brawl with injury', fine: () => [0, pv('brawl_fine_max')], arrest: true, points: 0 },
  theft_vehicle: { law: 'art. 624 c.p.', label: 'theft of a vehicle', fine: () => pv('theft_fine'), arrest: true, points: 0 },
  resisting: { law: 'art. 337 c.p.', label: 'resisting an officer by force', fine: null, arrest: true, points: 0 },
  ignored_stop: { law: 'art. 192 C.d.S.', label: 'ignoring a stop order', fine: () => pv('stop_ignored_fine'), arrest: false, points: 0 },
  dangerous_driving: { law: 'C.d.S.', label: 'dangerous driving', fine: () => [pv('game_fine_priority') * 0.5, pv('game_fine_priority') * 1.5], arrest: false, points: 6 },
  hit_person: { law: 'C.d.S. art. 189', label: 'a person hurt by the car', fine: () => [pv('game_fine_priority'), pv('game_fine_priority') * 2], arrest: true, points: 6 },
  red_light: { law: 'C.d.S.', label: 'red light', fine: () => pv('red_light_fine'), arrest: false, points: 6 },
  no_insurance: { law: 'C.d.S.', label: 'no insurance', fine: () => [pv('no_insurance_fine'), pv('no_insurance_fine')], arrest: false, points: 0 },
};
const chargeKind = (e) => (e.kind === 'assault' && e.severity >= 0.5 ? 'assault_injury' : e.kind === 'theft_police_car' ? 'theft_vehicle' : e.kind);

export function chargesFor(events) {
  const out = [], seen = new Set();
  for (const e of events) {
    const k = chargeKind(e), C0 = CHARGES[k]; if (!C0) continue;
    const key = k + (k === 'theft_vehicle' ? ':' + (e.vehicle || '') : ''); if (seen.has(key)) continue; seen.add(key);
    const r = C0.fine ? C0.fine() : null, sev = Math.max(0, Math.min(1, e.severity ?? 0.5));
    out.push({ kind: k, law: C0.law, label: C0.label, fine: r ? Math.round((r[0] + (r[1] - r[0]) * sev) / 10) * 10 : 0, arrest: C0.arrest, points: C0.points });
  }
  return out;
}

export function custody(charges, clockMin) {
  const fine = charges.reduce((s, c) => s + c.fine, 0), points = charges.reduce((s, c) => s + c.points, 0);
  if (!charges.length) return { route: 'none', hours: 0, fine: 0, points: 0, releaseClock: clockMin };
  if (!charges.some((c) => c.arrest)) { const h = pv('paperwork_h'); return { route: 'denuncia', hours: h, fine, points, releaseClock: clockMin + h * 60 }; }
  // direct trial: the first hearing at hearing_hour at least hold_min after the arrest, within the 48 hours
  const H = pv('hearing_hour') * 60, minAt = clockMin + pv('hold_min') * 60;
  let at = Math.floor(minAt / 1440) * 1440 + H; if (at < minAt) at += 1440;
  const hours = Math.min((at - clockMin) / 60, pv('direct_trial_h'));
  return { route: 'direttissimo', hours, fine, points, releaseClock: clockMin + hours * 60 };
}

export function createRecord() {
  const R = {
    arrests: 0, reports: 0, finesOwed: 0, points: 0, charges: [], identified: new Set(), daysInCustody: 0,
    add(res, charges, who) {
      if (res.route === 'direttissimo') R.arrests++; else if (res.route === 'denuncia') R.reports++;
      R.finesOwed += res.fine; R.points += res.points; R.daysInCustody += res.hours / 24;
      for (const c of charges) R.charges.push({ law: c.law, label: c.label, fine: c.fine, who });
      if (R.charges.length > 40) R.charges.splice(0, R.charges.length - 40);
      if (who) R.identified.add(who);
    },
    pay(eur) { const p = Math.min(R.finesOwed, Math.max(0, eur)); R.finesOwed -= p; return p; },
    save: () => ({ arrests: R.arrests, reports: R.reports, finesOwed: R.finesOwed, points: R.points, charges: R.charges.slice(), identified: [...R.identified], days: +R.daysInCustody.toFixed(3) }),
    load(d) { if (!d) return; R.arrests = d.arrests | 0; R.reports = d.reports | 0; R.finesOwed = +d.finesOwed || 0; R.points = d.points | 0; R.charges = Array.isArray(d.charges) ? d.charges.slice(0, 40) : []; R.identified = new Set(d.identified || []); R.daysInCustody = +d.days || 0; },
  };
  return R;
}
