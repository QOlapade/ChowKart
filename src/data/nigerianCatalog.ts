import type {
  FoodCatalogItem,
  Market,
  MarketPrice,
  MealTemplate,
  ThemeMeta,
} from '../types/chowkart';

export const CHOWKART_THEMES: ThemeMeta[] = [
  {
    id: 'chowkart-original',
    name: 'ChowKart Original',
    subtitle: 'Warm ivory, leaf emerald, mango & roasted terracotta',
    swatches: ['#FAF3E8', '#0C6B38', '#E87532', '#A93226'],
  },
  {
    id: 'forest',
    name: 'Forest Silk',
    subtitle: 'Botanical emerald, sage glass & cedar warmth',
    swatches: ['#EFF5EE', '#1F4E36', '#4E7958', '#5E4032'],
  },
  {
    id: 'sunset',
    name: 'Zaria Sunset',
    subtitle: 'Saffron gold, burnt terracotta & sunlit linen',
    swatches: ['#FCF1E8', '#C85520', '#D9822B', '#A93226'],
  },
  {
    id: 'berry',
    name: 'Zobo Velvet',
    subtitle: 'Hibiscus burgundy, muted rose & pearl',
    swatches: ['#FAF1F4', '#7D1E3B', '#B84A6A', '#4A192C'],
  },
  {
    id: 'ocean',
    name: 'Atlantic Pearl',
    subtitle: 'Lagoon teal, sapphire mist & crisp alabaster',
    swatches: ['#EEF6F9', '#16697A', '#2E86AB', '#B83B2E'],
  },
  {
    id: 'lavender',
    name: 'Amethyst Mist',
    subtitle: 'Imperial plum, soft lilac & luminous pearl',
    swatches: ['#F4F1FA', '#5E4B8B', '#8265B5', '#41325C'],
  },
  {
    id: 'monochrome',
    name: 'Obsidian Atelier',
    subtitle: 'Gallery charcoal, warm bronze & crisp paper',
    swatches: ['#F3F3F1', '#1E1E1C', '#4B4B48', '#9B6A2E'],
  },
];

export const LUXURY_JEWEL_PRESETS: Array<{ name: string; hex: string }> = [
  { name: 'Lagos Emerald', hex: '#0D6E4E' },
  { name: 'Champagne Gold', hex: '#9A6B16' },
  { name: 'Royal Sapphire', hex: '#1B498A' },
  { name: 'Velvet Plum', hex: '#6B2D5C' },
  { name: 'Rose Terracotta', hex: '#A43B2E' },
  { name: 'Midnight Indigo', hex: '#28306E' },
  { name: 'Turquoise Lagoon', hex: '#0E6B74' },
  { name: 'Espresso Bronze', hex: '#5E3B28' },
];

export const NIGERIAN_STATES: Array<{ state: string; capitalOrHub: string; region: string }> = [
  { state: 'Abia', capitalOrHub: 'Umuahia / Aba', region: 'South-East' },
  { state: 'Adamawa', capitalOrHub: 'Yola', region: 'North-East' },
  { state: 'Akwa Ibom', capitalOrHub: 'Uyo', region: 'South-South' },
  { state: 'Anambra', capitalOrHub: 'Awka / Onitsha', region: 'South-East' },
  { state: 'Bauchi', capitalOrHub: 'Bauchi', region: 'North-East' },
  { state: 'Bayelsa', capitalOrHub: 'Yenagoa', region: 'South-South' },
  { state: 'Benue', capitalOrHub: 'Makurdi', region: 'North-Central' },
  { state: 'Borno', capitalOrHub: 'Maiduguri', region: 'North-East' },
  { state: 'Cross River', capitalOrHub: 'Calabar', region: 'South-South' },
  { state: 'Delta', capitalOrHub: 'Asaba / Warri', region: 'South-South' },
  { state: 'Ebonyi', capitalOrHub: 'Abakaliki', region: 'South-East' },
  { state: 'Edo', capitalOrHub: 'Benin City', region: 'South-South' },
  { state: 'Ekiti', capitalOrHub: 'Ado-Ekiti', region: 'South-West' },
  { state: 'Enugu', capitalOrHub: 'Enugu', region: 'South-East' },
  { state: 'FCT Abuja', capitalOrHub: 'Abuja', region: 'North-Central' },
  { state: 'Gombe', capitalOrHub: 'Gombe', region: 'North-East' },
  { state: 'Imo', capitalOrHub: 'Owerri', region: 'South-East' },
  { state: 'Jigawa', capitalOrHub: 'Dutse', region: 'North-West' },
  { state: 'Kaduna', capitalOrHub: 'Kaduna / Zaria', region: 'North-West' },
  { state: 'Kano', capitalOrHub: 'Kano', region: 'North-West' },
  { state: 'Katsina', capitalOrHub: 'Katsina', region: 'North-West' },
  { state: 'Kebbi', capitalOrHub: 'Birnin Kebbi', region: 'North-West' },
  { state: 'Kogi', capitalOrHub: 'Lokoja', region: 'North-Central' },
  { state: 'Kwara', capitalOrHub: 'Ilorin', region: 'North-Central' },
  { state: 'Lagos', capitalOrHub: 'Lagos', region: 'South-West' },
  { state: 'Nasarawa', capitalOrHub: 'Lafia', region: 'North-Central' },
  { state: 'Niger', capitalOrHub: 'Minna', region: 'North-Central' },
  { state: 'Ogun', capitalOrHub: 'Abeokuta / Sango-Ota', region: 'South-West' },
  { state: 'Ondo', capitalOrHub: 'Akure', region: 'South-West' },
  { state: 'Osun', capitalOrHub: 'Osogbo / Ile-Ife', region: 'South-West' },
  { state: 'Oyo', capitalOrHub: 'Ibadan', region: 'South-West' },
  { state: 'Plateau', capitalOrHub: 'Jos', region: 'North-Central' },
  { state: 'Rivers', capitalOrHub: 'Port Harcourt', region: 'South-South' },
  { state: 'Sokoto', capitalOrHub: 'Sokoto', region: 'North-West' },
  { state: 'Taraba', capitalOrHub: 'Jalingo', region: 'North-East' },
  { state: 'Yobe', capitalOrHub: 'Damaturu', region: 'North-East' },
  { state: 'Zamfara', capitalOrHub: 'Gusau', region: 'North-West' },
];

export const NIGERIAN_LOCATIONS = [
  { state: 'Lagos', city: 'Lagos', area: 'Ikeja / Ojodu / Berger' },
  { state: 'Lagos', city: 'Lagos', area: 'Lekki / Victoria Island / Ajah' },
  { state: 'Lagos', city: 'Lagos', area: 'Yaba / Surulere' },
  { state: 'Lagos', city: 'Lagos', area: 'Festac / Amuwo-Odofin' },
  { state: 'Lagos', city: 'Lagos', area: 'Ojo / Iyana-Ìba' },
  { state: 'Lagos', city: 'Lagos', area: 'Ketu / Mile 12 / Ikorodu' },
  { state: 'FCT Abuja', city: 'Abuja', area: 'Wuse / Garki / Maitama' },
  { state: 'FCT Abuja', city: 'Abuja', area: 'Gwarinpa / Kubwa / Utako' },
  { state: 'Rivers', city: 'Port Harcourt', area: 'GRA / Rumukrushi / Mile 1' },
  { state: 'Oyo', city: 'Ibadan', area: 'Bodija / Akobo / UI' },
  { state: 'Kano', city: 'Kano', area: 'Sabon Gari / Nassarawa' },
  { state: 'Enugu', city: 'Enugu', area: 'New Haven / Independence Layout' },
  { state: 'Anambra', capitalOrHub: 'Awka', city: 'Awka / Onitsha', area: 'Awka / Onitsha Main' },
  { state: 'Ogun', city: 'Abeokuta', area: 'Abeokuta / Sango-Ota' },
  { state: 'Kaduna', city: 'Kaduna', area: 'Barnawa / Central Market' },
  { state: 'Edo', city: 'Benin City', area: 'GRA / New Benin' },
  { state: 'Delta', city: 'Asaba / Warri', area: 'Asaba / Effurun' },
  { state: 'Kwara', city: 'Ilorin', area: 'Tanke / Oja-Oba' },
  { state: 'Cross River', city: 'Calabar', area: 'Marian / State Housing' },
  { state: 'Akwa Ibom', city: 'Uyo', area: 'Ewet Housing / Itam' },
  { state: 'Plateau', city: 'Jos', area: 'Terminus / Bukuru' },
  { state: 'Abia', city: 'Aba / Umuahia', area: 'Ariaria / Umuahia Central' },
  { state: 'Imo', city: 'Owerri', area: 'World Bank / Relief Market' },
];

/** Market used when nothing else is known (first seeded market). */
export const DEFAULT_MARKET_ID = 'mkt_mile12_lagos';
/** Select-box value for "Other — enter my local market". Never saved as a market id. */
export const CUSTOM_MARKET_ID = 'custom_market';
/** Date of the latest review of the built-in sample baseline price ranges. */
export const BASELINE_PRICE_DATE = '2026-12-03';

export const SAMPLE_MARKETS: Market[] = [
  {
    id: 'mkt_mile12_lagos',
    name: 'Mile 12 International Market',
    type: 'Open Market',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Ketu / Mile 12 / Ikorodu',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_shoprite_ikeja',
    name: 'Shoprite (Ikeja City Mall)',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Ikeja / Ojodu / Berger',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_prince_ebeano_lekki',
    name: 'Prince Ebeano Supermarket (Lekki)',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Lekki / Victoria Island / Ajah',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_spar_vi',
    name: 'SPAR Nigeria (Victoria Island)',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Lekki / Victoria Island / Ajah',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_hubmart_yaba',
    name: 'Hubmart Supermarket',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Yaba / Surulere',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_justrite_lagos',
    name: 'Justrite Supermarket',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Yaba / Surulere',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_tejuosho_yaba',
    name: 'Tejuosho Market',
    type: 'Open Market',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Yaba / Surulere',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_oyingbo_lagos',
    name: 'Oyingbo Market',
    type: 'Open Market',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Yaba / Surulere',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_market_square_festac',
    name: 'Market Square (Festac)',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Festac / Amuwo-Odofin',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_jendol_abule_egba',
    name: 'Jendol Superstores (Lagos Mainland)',
    type: 'Supermarket',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Ikeja / Ojodu / Berger',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_iyana_iba',
    name: 'Iyana-Ìba Market',
    type: 'Open Market',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Ojo / Iyana-Ìba',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_bokku_lagos',
    name: 'Bokku! Mart (Neighbourhood Outlets)',
    type: 'Mini-Mart',
    state: 'Lagos',
    city: 'Lagos',
    area: 'Ojo / Iyana-Ìba',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_wuse_abuja',
    name: 'Wuse Market',
    type: 'Open Market',
    state: 'FCT Abuja',
    city: 'Abuja',
    area: 'Wuse / Garki / Maitama',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_next_cash_abuja',
    name: 'Next Cash & Carry (Abuja)',
    type: 'Supermarket',
    state: 'FCT Abuja',
    city: 'Abuja',
    area: 'Gwarinpa / Kubwa / Utako',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_sahad_abuja',
    name: 'Sahad Stores (Garki / Central)',
    type: 'Supermarket',
    state: 'FCT Abuja',
    city: 'Abuja',
    area: 'Wuse / Garki / Maitama',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_mile1_ph',
    name: 'Mile 1 Market',
    type: 'Open Market',
    state: 'Rivers',
    city: 'Port Harcourt',
    area: 'GRA / Rumukrushi / Mile 1',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_creek_road_ph',
    name: 'Creek Road Market',
    type: 'Open Market',
    state: 'Rivers',
    city: 'Port Harcourt',
    area: 'GRA / Rumukrushi / Mile 1',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_market_square_ph',
    name: 'Market Square (Port Harcourt)',
    type: 'Supermarket',
    state: 'Rivers',
    city: 'Port Harcourt',
    area: 'GRA / Rumukrushi / Mile 1',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_bodija_ibadan',
    name: 'Bodija Market',
    type: 'Open Market',
    state: 'Oyo',
    city: 'Ibadan',
    area: 'Bodija / Akobo / UI',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_shoprite_ibadan',
    name: 'Shoprite (Palms / Cocoa Mall Ibadan)',
    type: 'Supermarket',
    state: 'Oyo',
    city: 'Ibadan',
    area: 'Bodija / Akobo / UI',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_sabon_gari_kano',
    name: 'Sabon Gari Market',
    type: 'Open Market',
    state: 'Kano',
    city: 'Kano',
    area: 'Sabon Gari / Nassarawa',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_dawanau_kano',
    name: 'Dawanau Market',
    type: 'Open Market',
    state: 'Kano',
    city: 'Kano',
    area: 'Sabon Gari / Nassarawa',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_ogbete_enugu',
    name: 'Ogbete Main Market',
    type: 'Open Market',
    state: 'Enugu',
    city: 'Enugu',
    area: 'New Haven / Independence Layout',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_roban_enugu',
    name: 'Roban Stores',
    type: 'Supermarket',
    state: 'Enugu',
    city: 'Enugu',
    area: 'New Haven / Independence Layout',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_new_benin_edo',
    name: 'New Benin Market',
    type: 'Open Market',
    state: 'Edo',
    city: 'Benin City',
    area: 'GRA / New Benin',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_oba_benin',
    name: 'Oba Market',
    type: 'Open Market',
    state: 'Edo',
    city: 'Benin City',
    area: 'GRA / New Benin',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_barnawa_kaduna',
    name: 'Barnawa Market',
    type: 'Open Market',
    state: 'Kaduna',
    city: 'Kaduna',
    area: 'Barnawa / Central Market',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_kaduna_central',
    name: 'Kaduna Central Market',
    type: 'Open Market',
    state: 'Kaduna',
    city: 'Kaduna',
    area: 'Barnawa / Central Market',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_onitsha_anambra',
    name: 'Onitsha Main Market',
    type: 'Open Market',
    state: 'Anambra',
    city: 'Awka / Onitsha',
    area: 'Awka / Onitsha Main',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
  {
    id: 'mkt_eke_awka_anambra',
    name: 'Eke Awka Market',
    type: 'Open Market',
    state: 'Anambra',
    city: 'Awka / Onitsha',
    area: 'Awka / Onitsha Main',
    partnerStatus: 'Baseline',
    isVerified: false,
    verifiedVendorsCount: 0,
    lastUpdated: BASELINE_PRICE_DATE,
  },
];

export const NIGERIAN_UNIT_GUIDE = [
  { unit: 'Cup (milk tin)', approx: 'Small milk tin; 4 cups make 1 derica of dry grains', bestFor: 'Rice, beans, garri in small amounts' },
  { unit: 'Derica', approx: '~850g of rice, about 4 milk-tin cups', bestFor: 'Rice, beans, garri' },
  { unit: 'Mudu', approx: '~1.2kg – 1.4kg (popular in Abuja & North)', bestFor: 'Grains, egusi, beans' },
  { unit: 'Bag / Half Bag', approx: '50 kg / 25 kg sack (about 60 / 30 dericas of rice)', bestFor: 'Rice, beans in bulk' },
  { unit: 'Keg', approx: '25 litres, about 33 bottles of 75cl', bestFor: 'Palm oil, vegetable oil in bulk' },
  { unit: 'Crate', approx: '30 eggs', bestFor: 'Eggs' },
  { unit: 'Paint Rubber', approx: '~3.8kg – 4.5kg (4–5 dericas)', bestFor: 'Tomatoes, bulk rice/garri' },
  { unit: 'Heap / Bunch', approx: 'Stall portion tied or stacked by vendors', bestFor: 'Onions, pepper, ugu, plantain' },
];

export const FOOD_CATALOG: FoodCatalogItem[] = [
  {
    id: 'food_rice',
    name: 'Rice (Local / Long Grain)',
    localAliases: ['rice', 'ofada', 'white rice', 'jollof rice'],
    category: 'Grains & Staples',
    defaultUnit: 'derica',
    supportedUnits: ['derica', 'cups', 'mudu', 'paint rubber', 'kg'],
    unitMultipliers: { derica: 1, cups: 0.25, mudu: 1.4, 'paint rubber': 4.5, kg: 1.2 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 180,
  },
  {
    id: 'food_beans',
    name: 'Honey Beans (Oloyin)',
    localAliases: ['beans', 'oloyin', 'ewa'],
    category: 'Grains & Staples',
    defaultUnit: 'derica',
    supportedUnits: ['derica', 'cups', 'mudu', 'paint rubber', 'kg'],
    unitMultipliers: { derica: 1, cups: 0.25, mudu: 1.35, 'paint rubber': 4.5, kg: 1.25 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 150,
  },
  {
    id: 'food_garri',
    name: 'Garri (Ijebu / Yellow)',
    localAliases: ['garri', 'eba', 'cassava flakes'],
    category: 'Grains & Staples',
    defaultUnit: 'derica',
    supportedUnits: ['derica', 'cups', 'mudu', 'paint rubber', 'congo'],
    unitMultipliers: { derica: 1, cups: 0.25, mudu: 1.4, 'paint rubber': 4.5, congo: 2.2 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 180,
  },
  {
    id: 'food_yam',
    name: 'Yam (Medium Tuber)',
    localAliases: ['yam', 'isu', 'puna yam'],
    category: 'Grains & Staples',
    defaultUnit: 'tuber',
    supportedUnits: ['tuber', 'kg'],
    unitMultipliers: { tuber: 1, kg: 0.45 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 30,
  },
  {
    id: 'food_plantain',
    name: 'Ripe Plantain',
    localAliases: ['plantain', 'dodo', 'boli'],
    category: 'Fruits',
    defaultUnit: 'bunch',
    supportedUnits: ['bunch', 'pieces'],
    unitMultipliers: { bunch: 1, pieces: 0.25 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 7,
  },
  {
    id: 'food_spaghetti',
    name: 'Spaghetti (500g Pack)',
    localAliases: ['pasta', 'spaghetti'],
    category: 'Grains & Staples',
    defaultUnit: 'pack',
    supportedUnits: ['pack'],
    unitMultipliers: { pack: 1 },
    allergenTags: ['gluten'],
    dietaryExclusion: [],
    shelfLifeDays: 365,
  },
  {
    id: 'food_semovita',
    name: 'Semovita / Wheat Flour (1kg)',
    localAliases: ['semo', 'semovita', 'swallow'],
    category: 'Grains & Staples',
    defaultUnit: 'pack',
    supportedUnits: ['pack', 'kg'],
    unitMultipliers: { pack: 1, kg: 1 },
    allergenTags: ['gluten'],
    dietaryExclusion: [],
    shelfLifeDays: 180,
  },
  {
    id: 'food_noodles',
    name: 'Instant Noodles (Super Pack)',
    localAliases: ['indomie', 'noodles'],
    category: 'Grains & Staples',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces', 'carton'],
    unitMultipliers: { pieces: 1, carton: 40 },
    allergenTags: ['gluten'],
    dietaryExclusion: [],
    shelfLifeDays: 240,
  },
  {
    id: 'food_bread',
    name: 'Agege / Sliced Bread (Loaf)',
    localAliases: ['bread', 'loaf'],
    category: 'Grains & Staples',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces'],
    unitMultipliers: { pieces: 1 },
    allergenTags: ['gluten'],
    dietaryExclusion: [],
    shelfLifeDays: 4,
  },
  {
    id: 'food_pap',
    name: 'Ogi / Akamu (Fresh Pap Wrap)',
    localAliases: ['pap', 'ogi', 'akamu'],
    category: 'Grains & Staples',
    defaultUnit: 'sachet',
    supportedUnits: ['sachet', 'pieces'],
    unitMultipliers: { sachet: 1, pieces: 1 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 5,
  },
  {
    id: 'food_tomatoes',
    name: 'Fresh Tomatoes',
    localAliases: ['tomato', 'tomatoes'],
    category: 'Vegetables',
    defaultUnit: 'paint rubber',
    supportedUnits: ['paint rubber', 'heap', 'kg'],
    unitMultipliers: { 'paint rubber': 1, heap: 0.25, kg: 0.45 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 6,
  },
  {
    id: 'food_tatashe',
    name: 'Tatashe & Rodo (Pepper Mix)',
    localAliases: ['tatashe', 'rodo', 'ata rodo', 'pepper'],
    category: 'Vegetables',
    defaultUnit: 'heap',
    supportedUnits: ['heap', 'paint rubber', 'grams'],
    unitMultipliers: { heap: 1, 'paint rubber': 3.5, grams: 0.003 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 7,
  },
  {
    id: 'food_onions',
    name: 'Red Onions',
    localAliases: ['onion', 'onions', 'alubosa'],
    category: 'Vegetables',
    defaultUnit: 'heap',
    supportedUnits: ['heap', 'pieces', 'paint rubber'],
    unitMultipliers: { heap: 1, pieces: 0.25, 'paint rubber': 3.5 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 21,
  },
  {
    id: 'food_ugu',
    name: 'Ugu (Fluted Pumpkin Leaves)',
    localAliases: ['ugu', 'vegetable', 'leaf'],
    category: 'Vegetables',
    defaultUnit: 'bunch',
    supportedUnits: ['bunch'],
    unitMultipliers: { bunch: 1 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 3,
  },
  {
    id: 'food_okro',
    name: 'Fresh Okro',
    localAliases: ['okro', 'okra', 'ila'],
    category: 'Vegetables',
    defaultUnit: 'heap',
    supportedUnits: ['heap', 'pieces'],
    unitMultipliers: { heap: 1, pieces: 0.12 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 4,
  },
  {
    id: 'food_egusi',
    name: 'Egusi (Ground Melon Seeds)',
    localAliases: ['egusi', 'melon'],
    category: 'Grains & Staples',
    defaultUnit: 'cups',
    supportedUnits: ['cups', 'derica', 'mudu'],
    unitMultipliers: { cups: 1, derica: 3.5, mudu: 4.8 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 90,
  },
  {
    id: 'food_palm_oil',
    name: 'Red Palm Oil (75cl Bottle)',
    localAliases: ['palm oil', 'epo pupa'],
    category: 'Oils & Seasonings',
    defaultUnit: 'bottle',
    supportedUnits: ['bottle', 'sachet'],
    unitMultipliers: { bottle: 1, sachet: 0.3 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 180,
  },
  {
    id: 'food_groundnut_oil',
    name: 'Groundnut / Vegetable Oil (75cl)',
    localAliases: ['groundnut oil', 'vegetable oil', 'ororo'],
    category: 'Oils & Seasonings',
    defaultUnit: 'bottle',
    supportedUnits: ['bottle', 'sachet'],
    unitMultipliers: { bottle: 1, sachet: 0.3 },
    allergenTags: ['nuts'],
    dietaryExclusion: [],
    shelfLifeDays: 240,
  },
  {
    id: 'food_eggs',
    name: 'Eggs (Fresh Poultry)',
    localAliases: ['egg', 'eggs'],
    category: 'Proteins',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces', 'crates'],
    unitMultipliers: { pieces: 1, crates: 30 },
    allergenTags: ['eggs'],
    dietaryExclusion: ['vegan'],
    shelfLifeDays: 21,
  },
  {
    id: 'food_titus_fish',
    name: 'Titus / Mackerel Fish',
    localAliases: ['titus', 'mackerel', 'fish'],
    category: 'Proteins',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces', 'kg'],
    unitMultipliers: { pieces: 1, kg: 2.2 },
    allergenTags: ['fish'],
    dietaryExclusion: ['vegetarian', 'vegan'],
    shelfLifeDays: 5,
  },
  {
    id: 'food_panla_fish',
    name: 'Panla / Hake Fish (Budget)',
    localAliases: ['panla', 'ice fish', 'fish'],
    category: 'Proteins',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces', 'kg'],
    unitMultipliers: { pieces: 1, kg: 3 },
    allergenTags: ['fish'],
    dietaryExclusion: ['vegetarian', 'vegan'],
    shelfLifeDays: 5,
  },
  {
    id: 'food_chicken',
    name: 'Chicken (Frozen Cuts)',
    localAliases: ['chicken', 'laps', 'wings'],
    category: 'Proteins',
    defaultUnit: 'kg',
    supportedUnits: ['kg', 'pieces'],
    unitMultipliers: { kg: 1, pieces: 0.45 },
    allergenTags: [],
    dietaryExclusion: ['vegetarian', 'vegan', 'pescatarian'],
    shelfLifeDays: 7,
  },
  {
    id: 'food_crayfish',
    name: 'Ground Crayfish',
    localAliases: ['crayfish'],
    category: 'Oils & Seasonings',
    defaultUnit: 'cups',
    supportedUnits: ['cups', 'sachet'],
    unitMultipliers: { cups: 1, sachet: 0.5 },
    allergenTags: ['shellfish', 'fish'],
    dietaryExclusion: ['vegetarian', 'vegan'],
    shelfLifeDays: 120,
  },
  {
    id: 'food_seasoning',
    name: 'Seasoning Cubes & Salt Pack',
    localAliases: ['maggi', 'knorr', 'seasoning', 'salt', 'curry', 'thyme'],
    category: 'Oils & Seasonings',
    defaultUnit: 'sachet',
    supportedUnits: ['sachet', 'pack'],
    unitMultipliers: { sachet: 1, pack: 2.5 },
    allergenTags: ['soy'],
    dietaryExclusion: [],
    shelfLifeDays: 365,
  },
  {
    id: 'food_tomato_paste',
    name: 'Tomato Paste (70g Sachet)',
    localAliases: ['tin tomato', 'sachet tomato', 'tomato paste'],
    category: 'Oils & Seasonings',
    defaultUnit: 'sachet',
    supportedUnits: ['sachet'],
    unitMultipliers: { sachet: 1 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 365,
  },
  {
    id: 'food_groundnut',
    name: 'Roasted Groundnut & Milk Sachet',
    localAliases: ['groundnut', 'peanuts', 'milk'],
    category: 'Other Essentials',
    defaultUnit: 'sachet',
    supportedUnits: ['sachet', 'cups'],
    unitMultipliers: { sachet: 1, cups: 1.5 },
    allergenTags: ['nuts', 'dairy'],
    dietaryExclusion: ['vegan'],
    shelfLifeDays: 90,
  },
  {
    id: 'food_oranges',
    name: 'Sweet Oranges',
    localAliases: ['orange', 'oranges', 'fruit'],
    category: 'Fruits',
    defaultUnit: 'heap',
    supportedUnits: ['heap', 'pieces'],
    unitMultipliers: { heap: 1, pieces: 0.2 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 7,
  },
  {
    id: 'food_watermelon',
    name: 'Watermelon Slice',
    localAliases: ['watermelon'],
    category: 'Fruits',
    defaultUnit: 'pieces',
    supportedUnits: ['pieces'],
    unitMultipliers: { pieces: 1 },
    allergenTags: [],
    dietaryExclusion: [],
    shelfLifeDays: 4,
  },
];

// Regional sample baselines adjusted mildly by market tier & Nigerian zone
export interface BasePrice {
  item: string;
  category: FoodCatalogItem['category'];
  unit: string;
  min: number;
  max: number;
  trend: 'stable' | 'increased' | 'reduced';
}

const BASE_PRICES: BasePrice[] = [
  { item: 'Rice (Local / Long Grain)', category: 'Grains & Staples', unit: 'derica', min: 1400, max: 1700, trend: 'stable' },
  { item: 'Honey Beans (Oloyin)', category: 'Grains & Staples', unit: 'derica', min: 1500, max: 1900, trend: 'reduced' },
  { item: 'Garri (Ijebu / Yellow)', category: 'Grains & Staples', unit: 'derica', min: 800, max: 1100, trend: 'stable' },
  { item: 'Yam (Medium Tuber)', category: 'Grains & Staples', unit: 'tuber', min: 2200, max: 3000, trend: 'increased' },
  { item: 'Ripe Plantain', category: 'Fruits', unit: 'bunch', min: 1400, max: 2000, trend: 'stable' },
  { item: 'Spaghetti (500g Pack)', category: 'Grains & Staples', unit: 'pack', min: 850, max: 1050, trend: 'stable' },
  { item: 'Semovita / Wheat Flour (1kg)', category: 'Grains & Staples', unit: 'pack', min: 1450, max: 1750, trend: 'stable' },
  { item: 'Instant Noodles (Super Pack)', category: 'Grains & Staples', unit: 'pieces', min: 350, max: 450, trend: 'increased' },
  { item: 'Agege / Sliced Bread (Loaf)', category: 'Grains & Staples', unit: 'pieces', min: 1100, max: 1400, trend: 'stable' },
  { item: 'Ogi / Akamu (Fresh Pap Wrap)', category: 'Grains & Staples', unit: 'sachet', min: 250, max: 350, trend: 'stable' },
  { item: 'Fresh Tomatoes', category: 'Vegetables', unit: 'paint rubber', min: 1800, max: 2500, trend: 'reduced' },
  { item: 'Tatashe & Rodo (Pepper Mix)', category: 'Vegetables', unit: 'heap', min: 500, max: 800, trend: 'stable' },
  { item: 'Red Onions', category: 'Vegetables', unit: 'heap', min: 500, max: 800, trend: 'increased' },
  { item: 'Ugu (Fluted Pumpkin Leaves)', category: 'Vegetables', unit: 'bunch', min: 400, max: 600, trend: 'stable' },
  { item: 'Fresh Okro', category: 'Vegetables', unit: 'heap', min: 350, max: 550, trend: 'stable' },
  { item: 'Egusi (Ground Melon Seeds)', category: 'Grains & Staples', unit: 'cups', min: 500, max: 700, trend: 'stable' },
  { item: 'Red Palm Oil (75cl Bottle)', category: 'Oils & Seasonings', unit: 'bottle', min: 1500, max: 1900, trend: 'increased' },
  { item: 'Groundnut / Vegetable Oil (75cl)', category: 'Oils & Seasonings', unit: 'bottle', min: 1800, max: 2300, trend: 'stable' },
  { item: 'Eggs (Fresh Poultry)', category: 'Proteins', unit: 'pieces', min: 200, max: 250, trend: 'stable' },
  { item: 'Titus / Mackerel Fish', category: 'Proteins', unit: 'pieces', min: 1800, max: 2400, trend: 'increased' },
  { item: 'Panla / Hake Fish (Budget)', category: 'Proteins', unit: 'pieces', min: 900, max: 1200, trend: 'stable' },
  { item: 'Chicken (Frozen Cuts)', category: 'Proteins', unit: 'kg', min: 4200, max: 5200, trend: 'increased' },
  { item: 'Ground Crayfish', category: 'Oils & Seasonings', unit: 'cups', min: 600, max: 850, trend: 'stable' },
  { item: 'Seasoning Cubes & Salt Pack', category: 'Oils & Seasonings', unit: 'sachet', min: 250, max: 350, trend: 'stable' },
  { item: 'Tomato Paste (70g Sachet)', category: 'Oils & Seasonings', unit: 'sachet', min: 180, max: 250, trend: 'stable' },
  { item: 'Roasted Groundnut & Milk Sachet', category: 'Other Essentials', unit: 'sachet', min: 350, max: 500, trend: 'stable' },
  { item: 'Sweet Oranges', category: 'Fruits', unit: 'heap', min: 500, max: 750, trend: 'reduced' },
  { item: 'Watermelon Slice', category: 'Fruits', unit: 'pieces', min: 300, max: 500, trend: 'stable' },
];

/**
 * Sample prices for every sample market: supermarkets cost a bit more,
 * Kano/Oyo a bit less, Abuja a bit more. Used for the built-in foods and for
 * foods added through the catalogue until real prices come in.
 */
export function buildSamplePrices(
  items: BasePrice[],
  idFor: (marketId: string, index: number) => string,
  sourceLabel = 'Sample Price'
): MarketPrice[] {
  return SAMPLE_MARKETS.flatMap((market) => {
    const venueMult =
      market.type === 'Supermarket' ? 1.18 : market.type === 'Mini-Mart' ? 1.08 : 1.0;
    const regionMult =
      market.state === 'FCT Abuja' ? 1.06 : market.state === 'Kano' || market.state === 'Oyo' ? 0.94 : 1.0;

    return items.map((bp, idx) => {
      const min = Math.round((bp.min * venueMult * regionMult) / 50) * 50;
      const max = Math.round((bp.max * venueMult * regionMult) / 50) * 50;
      return {
        id: idFor(market.id, idx),
        marketId: market.id,
        marketName: market.name,
        locationArea: `${market.area}, ${market.state}`,
        foodItemName: bp.item,
        category: bp.category,
        unit: bp.unit,
        priceMin: min,
        priceMax: max,
        previousPriceAvg: Math.round(
          ((min + max) / 2) * (bp.trend === 'increased' ? 0.92 : bp.trend === 'reduced' ? 1.08 : 1)
        ),
        priceTrend: bp.trend,
        verificationStatus: 'Sample Price' as const,
        sourceLabel: `${sourceLabel} · ${market.name}`,
        recordedAt: market.lastUpdated,
      };
    });
  });
}

export const SAMPLE_MARKET_PRICES: MarketPrice[] = buildSamplePrices(BASE_PRICES, (m, i) => `sp_${m}_${i}`);

/**
 * Meal recipes, written PER PERSON (baseServings: 1). Each ingredient line
 * says the real amount per adult serving in the comment; the planner scales
 * by household size (a child counts as 0.65 of an adult).
 *
 * Unit sizes used to turn those amounts into market units:
 *   derica: rice 850 g, beans 800 g, garri 650 g · paint rubber of tomatoes 4 kg
 *   heap: onions 500 g, pepper mix 300 g, okro 300 g · bunch: ugu 300 g, plantain 5 fingers
 *   medium yam tuber ≈ 2 kg usable · cup: egusi 120 g, crayfish 60 g · oil bottle 750 ml
 *   seasoning pack 10 cubes · tomato paste sachet 70 g · titus ≈ 450 g, panla ≈ 600 g per fish
 * To change a recipe, edit the per-person amount and recompute baseQty
 * (amount ÷ unit size). tests/recipes.test.ts checks portions stay realistic.
 */
export const SAMPLE_MEAL_TEMPLATES: MealTemplate[] = [
  {
    id: 'meal_jollof_plantain',
    name: 'Party-Style Jollof Rice & Fried Plantain',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 45,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.1412, unit: 'derica' }, // 120 g per person
      { itemName: 'Fresh Tomatoes', baseQty: 0.025, unit: 'paint rubber' }, // 100 g per person
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.1333, unit: 'heap' }, // 40 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.04, unit: 'bottle' }, // 30 ml per person
      { itemName: 'Tomato Paste (70g Sachet)', baseQty: 0.25, unit: 'sachet' }, // 17.5 g per person
      { itemName: 'Ripe Plantain', baseQty: 0.2, unit: 'bunch' }, // 1 finger per person
      { itemName: 'Titus / Mackerel Fish', baseQty: 0.3333, unit: 'pieces' }, // 150 g per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Blend tomatoes, tatashe, rodo, and half the onions into a smooth pepper base and boil down excess water.',
      'Fry tomato paste and pepper base in vegetable oil with sliced onions and seasoning cubes for 12–15 minutes.',
      'Stir in washed parboiled rice, add fish stock/water, cover tightly with foil and steam on low heat until tender.',
      'Slice ripe plantain diagonally and fry golden; serve alongside grilled/fried Titus fish.',
    ],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['fish'],
    dislikeTags: ['fish', 'spicy'],
    budgetTier: 'moderate',
    imagePath: '/src/assets/images/meal_jollof_plantain_1795900704846.jpg',
  },
  {
    id: 'meal_ewa_riro',
    name: 'Ewa Riro (Honey Beans) & Fried Dodo',
    periods: ['Breakfast', 'Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 50,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.1375, unit: 'derica' }, // 110 g per person
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.1333, unit: 'heap' }, // 40 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Ripe Plantain', baseQty: 0.2, unit: 'bunch' }, // 1 finger per person
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1, unit: 'pieces' }, // 1 egg per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Pick and boil honey beans with sliced onions until soft and creamy.',
      'Heat palm oil gently, sauté chopped onions and pepper mix, then fold into the beans with seasoning.',
      'Fry cubed ripe plantains (dodo) and serve with boiled eggs.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: ['eggs'],
    dislikeTags: ['beans', 'palm oil'],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
    imagePath: '/src/assets/images/meal_beans_plantain_1795900705708.jpg',
  },
  {
    id: 'meal_egusi_swallow',
    name: 'Egusi Soup & Semovita Swallow',
    periods: ['Lunch'],
    baseServings: 1,
    prepMinutes: 45,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Egusi (Ground Melon Seeds)', baseQty: 0.3333, unit: 'cups' }, // 40 g per person
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1667, unit: 'bunch' }, // 50 g per person
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Panla / Hake Fish (Budget)', baseQty: 0.25, unit: 'pieces' }, // 150 g per person
      { itemName: 'Ground Crayfish', baseQty: 0.1333, unit: 'cups' }, // 8 g per person
      { itemName: 'Red Onions', baseQty: 0.03, unit: 'heap' }, // 15 g per person
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.1, unit: 'heap' }, // 30 g per person
      { itemName: 'Semovita / Wheat Flour (1kg)', baseQty: 0.12, unit: 'pack' }, // 120 g per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Mix ground egusi with blended onion and a splash of water into a thick paste.',
      'Heat palm oil, fry pepper mix, drop in lumps of egusi paste and cook covered for 10 minutes.',
      'Add washed Panla fish, crayfish, stock, and seasoning; simmer 10 minutes then fold in sliced ugu leaves.',
      'Stir Semovita into boiling water until smooth and lump-free.',
    ],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['fish', 'shellfish', 'gluten'],
    dislikeTags: ['fish', 'palm oil'],
    budgetTier: 'moderate',
    imagePath: '/src/assets/images/meal_egusi_swallow_1795900705324.jpg',
  },
  {
    id: 'meal_white_rice_stew',
    name: 'White Rice & Tomato Stew with Egg',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 35,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.1412, unit: 'derica' }, // 120 g per person
      { itemName: 'Fresh Tomatoes', baseQty: 0.03, unit: 'paint rubber' }, // 120 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1, unit: 'pieces' }, // 1 egg per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Boil rice with a pinch of salt until fluffy.',
      'Simmer blended tomatoes, pepper, and onions in vegetable oil until oil floats on top.',
      'Season stew and add boiled eggs for budget-friendly protein.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: ['eggs'],
    dislikeTags: ['eggs'],
    budgetTier: 'budget',
    staple: true,
  },
  {
    id: 'meal_beans_garri',
    name: 'Stewed Beans & Garri Ijebu',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 45,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.1375, unit: 'derica' }, // 110 g per person
      { itemName: 'Garri (Ijebu / Yellow)', baseQty: 0.1231, unit: 'derica' }, // 80 g per person
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.02, unit: 'bottle' }, // 15 ml per person
      { itemName: 'Red Onions', baseQty: 0.04, unit: 'heap' }, // 20 g per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Cook honey beans until tender with chopped onions, palm oil, and seasoning.',
      'Serve warm with crisp Garri Ijebu soaked in cold water or sprinkled on the side.',
    ],
    dietTags: ['none', 'vegetarian', 'vegan', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: ['beans'],
    budgetTier: 'budget',
  },
  {
    id: 'meal_yam_egg_sauce',
    name: 'Boiled Yam & Fresh Tomato Egg Sauce',
    periods: ['Breakfast', 'Dinner'],
    baseServings: 1,
    prepMinutes: 22,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Yam (Medium Tuber)', baseQty: 0.15, unit: 'tuber' }, // 300 g per person
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1.5, unit: 'pieces' }, // 1.5 eggs per person
      { itemName: 'Fresh Tomatoes', baseQty: 0.02, unit: 'paint rubber' }, // 80 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.02, unit: 'bottle' }, // 15 ml per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Peel, slice, and boil yam with salt until fork-tender.',
      'Sauté chopped onions and tomatoes in oil, pour in whisked seasoned eggs, and scramble softly.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: ['eggs'],
    dislikeTags: ['eggs'],
    budgetTier: 'budget',
  },
  {
    id: 'meal_asaro_yam_porridge',
    name: 'Asaro (Yam Porridge) with Ugu & Crayfish',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 35,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Yam (Medium Tuber)', baseQty: 0.15, unit: 'tuber' }, // 300 g per person
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1333, unit: 'bunch' }, // 40 g per person
      { itemName: 'Ground Crayfish', baseQty: 0.1333, unit: 'cups' }, // 8 g per person
      { itemName: 'Red Onions', baseQty: 0.04, unit: 'heap' }, // 20 g per person
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.1, unit: 'heap' }, // 30 g per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Boil yam cubes with blended pepper, onions, crayfish, and palm oil.',
      'Mash part of the yam to thicken the porridge and stir in shredded ugu leaves for 2 minutes.',
    ],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['shellfish', 'fish'],
    dislikeTags: ['palm oil'],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_spaghetti_jollof',
    name: 'Spaghetti Jollof & Panla Fish',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 25,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Spaghetti (500g Pack)', baseQty: 0.25, unit: 'pack' }, // 125 g per person
      { itemName: 'Tomato Paste (70g Sachet)', baseQty: 0.25, unit: 'sachet' }, // 17.5 g per person
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.1333, unit: 'heap' }, // 40 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Panla / Hake Fish (Budget)', baseQty: 0.25, unit: 'pieces' }, // 150 g per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Parboil spaghetti for 5 minutes and drain.',
      'Fry onions, tomato paste, and pepper mix in oil with seasoning, add cooked flaked Panla fish and toss spaghetti through.',
    ],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['gluten', 'fish'],
    dislikeTags: ['fish'],
    budgetTier: 'budget',
  },
  {
    id: 'meal_indomie_egg',
    name: 'Quick Noodles Stir-Fry & Boiled Egg',
    periods: ['Breakfast', 'Dinner'],
    baseServings: 1,
    prepMinutes: 12,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Instant Noodles (Super Pack)', baseQty: 1, unit: 'pieces' }, // 1 pack per person
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1, unit: 'pieces' }, // 1 egg per person
      { itemName: 'Red Onions', baseQty: 0.04, unit: 'heap' }, // 20 g per person
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1, unit: 'bunch' }, // 30 g per person
    ],
    cookingSteps: [
      'Simmer noodles with sliced onions and seasoning pack for 3 minutes.',
      'Toss in a handful of chopped ugu leaves and top with a boiled or fried egg.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: ['gluten', 'eggs'],
    dislikeTags: ['eggs'],
    budgetTier: 'budget',
  },
  {
    id: 'meal_bread_egg',
    name: 'Toasted Bread & Spiced Omelette',
    periods: ['Breakfast'],
    baseServings: 1,
    prepMinutes: 10,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Agege / Sliced Bread (Loaf)', baseQty: 0.25, unit: 'pieces' }, // 150 g per person
      { itemName: 'Eggs (Fresh Poultry)', baseQty: 1.5, unit: 'pieces' }, // 1.5 eggs per person
      { itemName: 'Red Onions', baseQty: 0.04, unit: 'heap' }, // 20 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0133, unit: 'bottle' }, // 10 ml per person
    ],
    cookingSteps: [
      'Whisk eggs with diced onions, pinch of salt, and pepper.',
      'Fry omelette on low heat and serve with fresh or toasted bread.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: ['gluten', 'eggs'],
    dislikeTags: ['eggs'],
    budgetTier: 'budget',
  },
  {
    id: 'meal_pap_akara',
    name: 'Ogi (Pap) & Akara',
    periods: ['Breakfast'],
    baseServings: 1,
    prepMinutes: 35,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Ogi / Akamu (Fresh Pap Wrap)', baseQty: 1, unit: 'sachet' },
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.125, unit: 'derica' }, // approximately 100 g dry beans
      { itemName: 'Red Onions', baseQty: 0.03, unit: 'heap' },
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.05, unit: 'heap' },
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
    ],
    cookingSteps: [
      'Soak and peel the beans, then blend with onion, pepper, and a little water into a thick batter.',
      'Season the batter and fry small portions in hot oil until cooked through and golden.',
      'Prepare the pap with hot water, stirring until smooth, and serve with the akara.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: [],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_pap_plantain',
    name: 'Ogi (Pap) & Ripe Plantain',
    periods: ['Breakfast'],
    baseServings: 1,
    prepMinutes: 15,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Ogi / Akamu (Fresh Pap Wrap)', baseQty: 1, unit: 'sachet' },
      { itemName: 'Ripe Plantain', baseQty: 0.2, unit: 'bunch' },
    ],
    cookingSteps: [
      'Prepare the pap with hot water, stirring until smooth.',
      'Peel and fry or roast the ripe plantain until tender and lightly browned; serve alongside the pap.',
    ],
    dietTags: ['none', 'vegetarian', 'vegan', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: [],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_pap_moimoi',
    name: 'Ogi (Pap) & Moi Moi',
    periods: ['Breakfast'],
    baseServings: 1,
    prepMinutes: 60,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Ogi / Akamu (Fresh Pap Wrap)', baseQty: 1, unit: 'sachet' },
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.1, unit: 'derica' },
      { itemName: 'Red Onions', baseQty: 0.02, unit: 'heap' },
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.03, unit: 'heap' },
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0133, unit: 'bottle' },
    ],
    cookingSteps: [
      'Soak and peel the beans, then blend with pepper, onion and water until smooth.',
      'Stir in the oil and seasoning, portion into wraps or small containers, and steam until firm.',
      'Prepare the pap with hot water and serve with the moi moi.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: [],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_yam_ugu',
    name: 'Yam & Titus Fish Porridge',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 40,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Yam (Medium Tuber)', baseQty: 0.1, unit: 'tuber' },
      { itemName: 'Titus / Mackerel Fish', baseQty: 0.18, unit: 'pieces' },
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1, unit: 'bunch' },
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.02, unit: 'bottle' },
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.04, unit: 'heap' },
      { itemName: 'Red Onions', baseQty: 0.03, unit: 'heap' },
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' },
    ],
    cookingSteps: [
      'Clean and season the fish, then steam until just cooked.',
      'Peel and dice the yam, then simmer with pepper, onions, palm oil and a little water until tender.',
      'Add the fish and chopped ugu, then cook briefly before serving.',
    ],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['fish'],
    dislikeTags: ['fish'],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_akara_bread',
    name: 'Akara & Agege Bread',
    periods: ['Breakfast'],
    baseServings: 1,
    prepMinutes: 35,
    batchFriendly: false,
    ingredients: [
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.1, unit: 'derica' },
      { itemName: 'Agege / Sliced Bread (Loaf)', baseQty: 0.25, unit: 'pieces' },
      { itemName: 'Red Onions', baseQty: 0.02, unit: 'heap' },
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.03, unit: 'heap' },
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.02, unit: 'bottle' },
    ],
    cookingSteps: [
      'Soak and peel the beans, then blend with pepper, onions and a little water.',
      'Whisk the batter until light, then fry spoonfuls in hot oil until cooked through.',
      'Serve the akara with fresh or toasted bread.',
    ],
    dietTags: ['none', 'vegetarian', 'pescatarian', 'halal'],
    allergenTags: ['gluten'],
    dislikeTags: [],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_okro_eba',
    name: 'Okro & Ugu Soup with Eba (Garri)',
    periods: ['Lunch'],
    baseServings: 1,
    prepMinutes: 20,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Fresh Okro', baseQty: 0.25, unit: 'heap' }, // 75 g per person
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1, unit: 'bunch' }, // 30 g per person
      { itemName: 'Panla / Hake Fish (Budget)', baseQty: 0.25, unit: 'pieces' }, // 150 g per person
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Ground Crayfish', baseQty: 0.1333, unit: 'cups' }, // 8 g per person
      { itemName: 'Garri (Ijebu / Yellow)', baseQty: 0.1538, unit: 'derica' }, // 100 g per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Simmer Panla fish, crayfish, palm oil, and seasoning in a small pot of stock.',
      'Stir in chopped okro for 4 minutes (keep it crunchy), finish with ugu leaves, and serve with hot eba.',
    ],
    dietTags: ['none', 'pescatarian', 'halal'],
    allergenTags: ['fish', 'shellfish'],
    dislikeTags: ['fish', 'okro'],
    budgetTier: 'budget',
    cuisine: 'Yoruba',
  },
  {
    id: 'meal_veg_jollof_vegan',
    name: 'Vegetable Coconut-Free Jollof Rice & Beans',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 45,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.1059, unit: 'derica' }, // 90 g per person
      { itemName: 'Honey Beans (Oloyin)', baseQty: 0.05, unit: 'derica' }, // 40 g per person
      { itemName: 'Fresh Tomatoes', baseQty: 0.025, unit: 'paint rubber' }, // 100 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1, unit: 'bunch' }, // 30 g per person
      { itemName: 'Ripe Plantain', baseQty: 0.2, unit: 'bunch' }, // 1 finger per person
    ],
    cookingSteps: [
      'Boil beans until 80% tender, then cook together in spiced tomato pepper sauce with parboiled rice.',
      'Fold in chopped ugu greens at the end and serve with fried ripe plantain.',
    ],
    dietTags: ['none', 'vegetarian', 'vegan', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: ['beans'],
    budgetTier: 'budget',
  },
  {
    id: 'meal_chicken_stew_rice',
    name: 'Steamed Rice & Chicken Pepper Stew',
    periods: ['Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 45,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Rice (Local / Long Grain)', baseQty: 0.1412, unit: 'derica' }, // 120 g per person
      { itemName: 'Chicken (Frozen Cuts)', baseQty: 0.15, unit: 'kg' }, // 150 g per person
      { itemName: 'Fresh Tomatoes', baseQty: 0.03, unit: 'paint rubber' }, // 120 g per person
      { itemName: 'Tatashe & Rodo (Pepper Mix)', baseQty: 0.1333, unit: 'heap' }, // 40 g per person
      { itemName: 'Red Onions', baseQty: 0.05, unit: 'heap' }, // 25 g per person
      { itemName: 'Groundnut / Vegetable Oil (75cl)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Seasoning Cubes & Salt Pack', baseQty: 0.05, unit: 'sachet' }, // ½ cube per person
    ],
    cookingSteps: [
      'Season and steam chicken with onions until tender; reserve rich chicken stock.',
      'Fry tomato-pepper blend in oil until reduced, add chicken stock and browned chicken pieces.',
      'Serve hot over steamed white rice.',
    ],
    dietTags: ['none', 'halal'],
    allergenTags: [],
    dislikeTags: ['chicken', 'spicy'],
    budgetTier: 'rich',
  },
  {
    id: 'meal_veg_porridge_vegan',
    name: 'Plant-Based Yam & Ugu Porridge',
    periods: ['Breakfast', 'Lunch', 'Dinner'],
    baseServings: 1,
    prepMinutes: 25,
    batchFriendly: true,
    ingredients: [
      { itemName: 'Yam (Medium Tuber)', baseQty: 0.15, unit: 'tuber' }, // 300 g per person
      { itemName: 'Red Palm Oil (75cl Bottle)', baseQty: 0.0267, unit: 'bottle' }, // 20 ml per person
      { itemName: 'Ugu (Fluted Pumpkin Leaves)', baseQty: 0.1667, unit: 'bunch' }, // 50 g per person
      { itemName: 'Fresh Tomatoes', baseQty: 0.015, unit: 'paint rubber' }, // 60 g per person
      { itemName: 'Red Onions', baseQty: 0.04, unit: 'heap' }, // 20 g per person
    ],
    cookingSteps: [
      'Boil cubed yam with chopped tomatoes, onions, salt, and red palm oil until thick.',
      'Mash gently and stir in fresh ugu greens before serving.',
    ],
    dietTags: ['none', 'vegetarian', 'vegan', 'pescatarian', 'halal'],
    allergenTags: [],
    dislikeTags: ['palm oil'],
    budgetTier: 'budget',
  },
];

export const NIGERIAN_PANTRY_STAPLES = [
  'Rice (Local / Long Grain)',
  'Honey Beans (Oloyin)',
  'Garri (Ijebu / Yellow)',
  'Red Palm Oil (75cl Bottle)',
  'Groundnut / Vegetable Oil (75cl)',
  'Seasoning Cubes & Salt Pack',
  'Tomato Paste (70g Sachet)',
  'Red Onions',
  'Ground Crayfish',
  'Semovita / Wheat Flour (1kg)',
  'Eggs (Fresh Poultry)',
  'Instant Noodles (Super Pack)',
  'Agege / Sliced Bread (Loaf)',
];

export const COMMON_ALLERGIES = [
  { id: 'eggs', label: 'Eggs' },
  { id: 'fish', label: 'Fish' },
  { id: 'shellfish', label: 'Crayfish / Shellfish' },
  { id: 'nuts', label: 'Groundnuts / Peanuts' },
  { id: 'dairy', label: 'Dairy / Milk' },
  { id: 'gluten', label: 'Wheat / Gluten' },
  { id: 'soy', label: 'Soy' },
];

export const COMMON_DISLIKES = [
  { id: 'spicy', label: 'Very Spicy Pepper' },
  { id: 'fish', label: 'Fish' },
  { id: 'beans', label: 'Beans' },
  { id: 'eggs', label: 'Eggs' },
  { id: 'okro', label: 'Okro (Draw Soup)' },
  { id: 'palm oil', label: 'Heavy Palm Oil' },
  { id: 'chicken', label: 'Chicken' },
];

export const NIGERIAN_BUDGET_TIPS = [
  'Buying tomatoes, onions, and tatashe by the paint rubber or shared heap at local open markets typically beats pre-packed supermarket prices by 15%–25%.',
  'Plan meals that reuse the same tomato-pepper stew base across White Rice, Yam, and Beans to stretch cooking oil and gas.',
  'Panla (ice fish) and eggs deliver reliable protein per naira when frozen chicken spikes.',
  'Always tick off palm oil, seasoning cubes, and garri in your ChowKart Pantry before heading to market so you never double-buy staples.',
  'Reserve 5%–10% of your budget for pepper grinding, market transport, and cooking gas top-ups.',
];
