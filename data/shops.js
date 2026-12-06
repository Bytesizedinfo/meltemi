// The town's shops: the types of OSM's 43 tagged shops on Procida (research report 2, "Prices, wages and shop hours";
// js/sim/world/lighting.js registers the counts as shop_types and the hours), the trades given to the shops OSM leaves
// untyped, the original Italian names they trade under, and what each type sells now. js/sim/economy/shops.js turns
// every ground-floor opening of the town into one of these and registers ITEMS' minutes as 'shop_min_<id>'.
// Names: invented (a prefix for the trade and a name), checked against AVOID, words known to name real businesses on
// the island or real brands; no real business name is meant.

// the kind-2 types in the research's proportions (shop_types: 7, 5, 5, 4, 22 of 43); `other` takes a trade from OTHER
export const TYPES = {
  supermarket: { label: 'supermarket', prefix: ['Supermercato', 'Market', 'Supermarket'] },
  convenience: { label: 'grocer', prefix: ['Alimentari', 'Salumeria', 'Minimarket', 'Bottega'] },
  clothes: { label: 'clothes shop', prefix: ['Moda', 'Boutique', 'Abbigliamento', 'Atelier'] },
  bakery: { label: 'bakery', prefix: ['Panificio', 'Forno', 'Panetteria'] },
  restaurant: { label: 'restaurant', prefix: ['Trattoria', 'Osteria', 'Ristorante', 'Pizzeria', 'Taverna', 'Locanda'] },
  bar: { label: 'bar', prefix: ['Bar', 'Caffè', 'Caffetteria', 'Bar Pasticceria'] },
};
// the untyped 22 of 43: trades drawn evenly (an ESTIMATE: OSM gives no split); a hairdresser and a pharmacy are
// guaranteed (shop_min_trades): both exist on the island though no hairdresser is mapped
export const OTHER = {
  hairdresser: { label: 'hairdresser', prefix: ['Parrucchiera', 'Barbiere', 'Acconciature'] },
  pharmacy: { label: 'pharmacy', prefix: ['Farmacia'], names: 'places' },
  hardware: { label: 'hardware shop', prefix: ['Ferramenta'] },
  tobacco: { label: 'tobacconist', prefix: ['Tabacchi'] },
  news: { label: 'newsagent', prefix: ['Edicola'] },
  ceramics: { label: 'ceramics shop', prefix: ['Ceramiche'] },
  haberdasher: { label: 'haberdasher', prefix: ['Merceria'] },
  jeweller: { label: 'jeweller', prefix: ['Gioielleria'] },
  optician: { label: 'optician', prefix: ['Ottica'] },
  stationer: { label: 'stationer', prefix: ['Cartoleria'] },
  perfumery: { label: 'perfumery', prefix: ['Profumeria'] },
  florist: { label: 'florist', prefix: ['Fiori'] },
};
// the estate agent (js/game/systems/property.js lists the lets and what is for sale at its counter): not drawn with the
// trades above; the untyped shop nearest the centre of the zone named `near` (data/island.js zones), other than a
// hairdresser or pharmacy, takes it (js/sim/economy/shops.js)
export const AGENCY = { label: 'estate agent', prefix: ['Immobiliare', 'Agenzia Immobiliare'], near: 'Marina Grande' };
// the names after the prefix: things of the sea, the winds, the plants and the lanes of a Gulf island
export const NAMES = [
  'il Gabbiano', 'la Vela', "l'Ancora", 'il Timone', 'lo Scoglio', 'la Lanterna', 'la Nassa', 'il Gozzo', 'la Rete',
  'il Maestrale', 'lo Scirocco', 'il Libeccio', 'il Grecale', 'la Tramontana', 'il Levante', 'il Ponente', 'la Marinella',
  'il Delfino', 'la Sirena', 'la Ginestra', 'il Glicine', 'il Gelsomino', 'il Mirto', 'il Limoneto', 'il Cedro',
  'la Zagara', 'il Fico', 'la Terrazza', 'il Cortile', "l'Arco", 'la Torre', 'la Cala', 'la Banchina', 'la Scaletta',
  'il Belvedere', 'la Rotonda', 'il Borgo', 'la Fontana', 'il Pozzo', 'la Persiana', 'il Balcone', 'la Loggia', 'il Remo',
  'la Bussola', 'la Stella Marina', 'il Polpo', 'la Ricciola', 'il Totano', 'la Lampuga', "l'Alice", 'la Cernia',
  'il Riccio', 'la Zattera', 'il Sestante', "l'Isolotto", 'la Secca', 'il Vigneto', 'la Brezza', 'il Carrubo', 'la Palma',
  'il Corbezzolo', 'la Cicala', 'il Tufo', 'la Calce', 'il Corallino', 'la Spiga', 'la Macina', 'la Madia', 'il Lievito',
];
export const PLACES = [
  'del Molo', 'della Marina', 'Centrale', 'del Borgo', 'delle Palme', "dell'Arco", 'della Torre', 'del Golfo', 'Nuova',
  'del Corso', 'della Piazza', 'degli Ulivi', 'dei Pini', 'del Ponte', 'della Fontana', 'del Belvedere', 'della Scala',
  'del Pozzo', 'delle Vele', 'del Porto Vecchio', 'della Salita', 'del Vicolo', 'della Loggia', 'del Rione',
];
// words that name real businesses on the island or real brands (from the research and common listings): never used
export const AVOID = ['lampara', 'gorgonia', 'conchiglia', 'medusa', 'caracale', 'pescatore', 'graziella', 'postino',
  'crescenzo', 'cavaliere', 'capriccio', 'pergola', 'vivara', 'corricella', 'chiaiolella', 'solchiaro', 'terra murata',
  'galeone', 'scarabeo', 'roma', 'crai', 'ottimo', 'conad', 'tammaro', 'ponente by', 'divise', 'dolce sosta', 'faro', 'approdo'];

// what each type sells now: price rows of data/prices.js; minutes on the clock per item (registered 'shop_min_<id>'):
// [id (price row), name, minutes, 'S' | 'C', source, note, range]; `two`: a meal both leads eat when the other stands by
export const ITEMS = [
  ['espresso', 'Espresso', 3, 'C', 'eurostat_tus', 'ESTIMATE: an espresso drunk standing at the counter (not measured)', [2, 10]],
  ['cappuccino', 'Cappuccino', 10, 'C', 'eurostat_tus', 'ESTIMATE: a cappuccino at the counter or a table (not measured)', [5, 20]],
  ['pastry', 'Pastry', 5, 'C', 'eurostat_tus', 'ESTIMATE: a cornetto or sfogliatella eaten at the bar (not measured)', [3, 15]],
  ['meal', 'Meal', 60, 'C', 'eurostat_tus', 'ESTIMATE: a sit-down meal at a restaurant. The time-use profile puts lunch at about 45 minutes (the lunch peak over the day\'s base, about 0.7 person-hours a person, 12:00-16:00); a restaurant meal runs longer', [45, 120]],
  ['bread', 'Bread', 3, 'C', 'eurostat_tus', 'ESTIMATE: buying a loaf at the counter (not measured)', [1, 10]],
  ['water', 'Water', 2, 'C', 'eurostat_tus', 'ESTIMATE: a bottle of water bought and drunk at the door (not measured)', [1, 5]],
  ['sandwich', 'Sandwich', 10, 'C', 'eurostat_tus', 'ESTIMATE: a filled panino made at the counter and eaten outside (not measured)', [5, 20]],
];
export const GOODS = {
  bar: ['espresso', 'cappuccino', 'pastry'],
  restaurant: ['meal'],
  bakery: ['bread', 'sandwich', 'water'],
  supermarket: ['bread', 'water', 'sandwich'],
  convenience: ['bread', 'water', 'sandwich'],
};
export const FOR_TWO = ['meal'];
