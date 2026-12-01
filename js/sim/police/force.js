// The island's police: who is on duty when, and how they move. Pure module. Headcounts for a specific Italian island
// station were not found anywhere, so the force is a labelled estimate bracketed by the Greek and Sicilian figures:
// 8-12 Carabinieri over three or four shifts (one car and two officers at night, nobody at the night desk), 6-10
// municipal police by day, one or two Coast Guard boats, reinforcement by sea 30-60 minutes after it is asked for and,
// rarely, a helicopter 15-25 minutes after launch. The station is in the Centro zone.
//   roster(clockMin)   { night, cc, desk, ccCars, pm, pmCars, pmFoot, boats }: who is out in this hour
//   UNIT_DEFS          the unit slots: two Carabinieri cars, a municipal car, a municipal foot pair, a reinforcement
//                      car from the mainland (by ferry), the helicopter
//   speeds(unit, mode) m/s an abstract (out of sight) unit makes over the ground in this mode
// Every number is in the registry below.
import { register, S, C, pv } from '../params.js';

register({
  tanea_2019: { t: 'Ta Nea (2 November 2019): Sifnos had three officers (two active) and one ageing vehicle; from the afternoon until morning its calls were answered on Milos (nobody at the night desk)', u: 'https://www.tanea.gr/2019/11/02/greece/astynomika/tragikes-katastaseis-sta-astynomika-tmimata-tis-perifereias/' },
  livesicilia_2021: { t: 'LiveSicilia (2021): the Carabinieri reinforced 11 minor-island stations in Sicily with 24 personnel in summer, about two per station', u: 'https://livesicilia.it/carabinieri-controlli-isole-minori/' },
  fanpage_procida: { t: 'Fanpage: the Carabinieri station on Procida responded when a school head and three municipal police were assaulted (a station and a municipal police exist)', u: 'https://www.fanpage.it/napoli/preside-picchiata-da-un-dipendente-ata-a-scuola-durante-gli-scrutini-di-fine-anno-a-procida/' },
  infonav_cg: { t: 'Informatore Navale: the Coast Guard maritime office on Procida', u: 'https://informatorenavale.it/news/il-comandante-generale-del-corpo-delle-capitanerie-porto-visita-l%e2%80%99ufficio-circondariale-marittimo-di-procida?output=pdf' },
  mattino_ports: { t: 'Il Mattino: mainland Carabinieri companies run joint checks at the Ischia and Procida ports (reinforcement comes by sea)', u: 'https://www.ilmattino.it/en/law_enforcement_operations_in_ischia_and_procida_arrests_and_seizures-7963273.html' },
  aeronautica_heli: { t: 'Aeronautica Militare: HH-139 night flights from Procida to Naples at the Prefecture\'s request (the only helicopter precedent is medical)', u: 'https://www.aeronautica.difesa.it/news/volo-durgenza-nella-notte-da-procida-a-capodichino-per-soccorrere-una-donna-in-pericolo-di-vita/' },
  npas_heli: { t: 'NPAS (January 2026): a police helicopter reaches a priority-one call in 11 min 58 s on average (England and Wales)', u: 'https://www.adsgroup.org.uk/knowledge/industry-member-news/npas-aircraft-deployment-up-in-december-2025/' },
}, {
  cc_staff: C(10, 'officers', 'livesicilia_2021', 'ESTIMATE: Carabinieri at the island station (5-20 police on an island of 5,000-10,000, bracketed by the Greek and Sicilian figures)', [8, 12]),
  cc_shifts: C(4, 'shifts', 'livesicilia_2021', 'ESTIMATE: shifts a day the station covers', [3, 4]),
  cc_night: C(2, 'officers', 'tanea_2019', 'ESTIMATE: one car and two officers at night, nobody at the desk', [2, 3]),
  pm_staff: C(8, 'officers', 'fanpage_procida', 'ESTIMATE: municipal police, day-oriented', [6, 10]),
  pm_start: C(7, 'h', 'fanpage_procida', 'ESTIMATE: municipal police on duty from', [6, 9]),
  pm_end: C(20, 'h', 'fanpage_procida', 'ESTIMATE: municipal police off duty at', [18, 22]),
  cg_boats: C(1, 'boats', 'infonav_cg', 'ESTIMATE: Coast Guard boats at the island', [1, 2]),
  reinforce_sea: C(45, 'min', 'mattino_ports', 'ESTIMATE: game minutes from the request to mainland Carabinieri landing at the ferry ramp', [30, 60]),
  heli_eta: C(20, 'min', 'npas_heli', 'ESTIMATE: game minutes from launch to over the island (a Naples-area aircraft; the English mean is 12 min)', [15, 25]),
  heli_launch: C(0.15, '', 'aeronautica_heli', 'ESTIMATE: chance a helicopter is launched for the most serious reports (rare)', [0, 0.3]),
  heli_stay: C(30, 'min', 'npas_heli', 'ESTIMATE: game minutes the helicopter stays over the search', [10, 60]),
  port_sev: C(0.7, '', 'mattino_ports', 'ESTIMATE: severity of a reported crime (or any vehicle theft) at which the control room orders the port watched', [0.4, 0.9]),
  port_hours: C(3, 'h', 'mattino_ports', 'ESTIMATE: game hours the port operation lasts with nothing new', [1, 12]),
  patrol_speed: C(8, 'm/s', 'fanpage_procida', 'ESTIMATE: ground made good by a patrolling car out of sight (island streets, stops, detours)', [5, 12]),
  respond_speed: C(11, 'm/s', 'fanpage_procida', 'ESTIMATE: ground made good by a car answering a call out of sight (straight-line distance over time)', [8, 15]),
  officer_run: C(3.0, 'm/s', 'fanpage_procida', 'ESTIMATE: an officer running in kit (a little under the lead\'s 3.1 m/s jog)', [2.5, 3.5]),
  officer_walk: C(1.3, 'm/s', 'livesicilia_2021', 'ESTIMATE: the pace of an officer on patrol (pedestrians average 1.25-1.35 m/s in the NYC counts the leads use)', [1.0, 1.5]),
  sight_hz: C(3, 'Hz', 'npas_heli', 'ESTIMATE: how often each unit looks for the suspect', [2, 4]),
  sight_fov: C(200, 'deg', 'livesicilia_2021', 'ESTIMATE: two officers between them watch about this much of the horizon', [120, 240]),
  sight_range: C(110, 'm', 'livesicilia_2021', 'ESTIMATE: farthest an officer takes notice of a person (identification is at chance by 100 m)', [80, 150]),
  arrest_reach: C(1.3, 'm', 'livesicilia_2021', 'ESTIMATE: distance at which an officer on foot tackles', [0.8, 1.8]),
  station_xz: S([-15.5, -85.5], 'm', 'fanpage_procida', 'the island has a Carabinieri station; the game places it in the Centro zone beside the main road'),
});

const shiftLen = () => 24 / Math.round(pv('cc_shifts'));
// who is out in this hour
export function roster(clockMin) {
  const h = (((clockMin / 60) % 24) + 24) % 24, L = shiftLen(), shift = Math.floor(h / L), night = shift === 0;   // the first shift spans the small hours
  const staff = Math.round(pv('cc_staff')), nShifts = Math.round(pv('cc_shifts')), nightN = Math.round(pv('cc_night'));
  // by day the staff left after the night share the day shifts (rounded down: the rest cover rest days and leave); a
  // car goes out before anyone sits at the desk
  const cc = night ? nightN : Math.floor((staff - nightN) / (nShifts - 1)), desk = night || cc < 3 ? 0 : 1, ccCars = Math.max(1, Math.floor((cc - desk) / 2));
  const pmOn = h >= pv('pm_start') && h < pv('pm_end'), pm = pmOn ? Math.round(pv('pm_staff') / 2) : 0;   // two day shifts
  const pmFoot = pm >= 2 ? 1 : 0, pmCars = pm >= 4 ? 1 : 0;
  return { night, shift, cc, desk, ccCars: Math.min(2, ccCars), pm, pmCars, pmFoot, boats: Math.round(pv('cg_boats')) };
}

// the unit slots (the force never has more out than these)
export const UNIT_DEFS = [
  { name: 'cc1', corps: 'carabinieri', kind: 'car', label: 'CARABINIERI' },
  { name: 'cc2', corps: 'carabinieri', kind: 'car', label: 'CARABINIERI' },
  { name: 'pm1', corps: 'municipale', kind: 'car', label: 'POLIZIA LOCALE' },
  { name: 'pmf', corps: 'municipale', kind: 'foot', label: 'POLIZIA LOCALE' },
  { name: 'rf1', corps: 'rinforzo', kind: 'car', label: 'CARABINIERI' },
  { name: 'heli', corps: 'elicottero', kind: 'air', label: '' },
];
// is this slot on duty by the roster? (the reinforcement and the helicopter are called, not rostered)
export function onRoster(def, R) {
  switch (def.name) {
    case 'cc1': return R.ccCars >= 1;
    case 'cc2': return R.ccCars >= 2;
    case 'pm1': return R.pmCars >= 1;
    case 'pmf': return R.pmFoot >= 1;
    default: return false;
  }
}
export function speeds(unit, mode) {
  if (unit.kind === 'air') return 40;
  if (!unit.mounted || unit.kind === 'foot') return mode === 'pursue' || mode === 'arrest' ? pv('officer_run') : mode === 'respond' ? 2.2 : pv('officer_walk');
  return mode === 'patrol' || mode === 'return' || mode === 'search' ? pv('patrol_speed') : pv('respond_speed');
}
