/**
 * The Nigerian starter catalogue: foods and recipes from every region that are
 * not in the core catalogue (nigerianCatalog.ts). It is loaded into the
 * database (supabase/migrations/*_starter_catalog.sql, built by
 * `npm run build:catalog-seed`) so admins can edit, add to or unpublish
 * any of it from the Catalogue admin screen. The app does not import this file.
 *
 * Recipes are written PER PERSON in grams / ml / pieces (the `size` of each
 * food says how much one market unit holds), and their diet and allergen tags
 * are worked out from the ingredients, so they cannot drift.
 */
import type { DietType, GroceryCategory, MealPeriod } from '../types/chowkart';
import type { FoodGroup } from '../lib/nutrition';
import { coreFoods, deriveRecipeTags, foodFromRow, type CatalogFoodRow, type CatalogRecipeRow } from '../lib/catalog';

export interface StarterFood {
  name: string;
  aliases: string[];
  category: GroceryCategory;
  unit: string;
  /** Grams (or ml, or pieces) in one market unit. */
  size: number;
  priceMin: number;
  priceMax: number;
  groups: FoodGroup[];
  allergens: string[];
  excludedFor: DietType[];
  shelfLifeDays: number;
}

const MEAT: DietType[] = ['vegetarian', 'vegan', 'pescatarian'];
const FISH: DietType[] = ['vegetarian', 'vegan'];
const ANIMAL: DietType[] = ['vegan'];

const f = (
  name: string, aliases: string[], category: GroceryCategory, unit: string, size: number,
  priceMin: number, priceMax: number, groups: FoodGroup[], shelfLifeDays: number,
  allergens: string[] = [], excludedFor: DietType[] = []
): StarterFood => ({ name, aliases, category, unit, size, priceMin, priceMax, groups, allergens, excludedFor, shelfLifeDays });

export const STARTER_FOODS: StarterFood[] = [
  // Swallows, grains and tubers
  f('Amala Flour (Elubo Isu)', ['elubo', 'amala', 'yam flour'], 'Grains & Staples', 'derica', 600, 1500, 1900, ['energy'], 180),
  f('Poundo Yam Flour (1kg)', ['poundo', 'pounded yam', 'iyan'], 'Grains & Staples', 'pack', 1000, 2600, 3200, ['energy'], 270),
  f('Fufu / Akpu (Wet Wrap)', ['fufu', 'akpu', 'santana'], 'Grains & Staples', 'pieces', 400, 300, 450, ['energy'], 4),
  f('Starch (Usi)', ['starch', 'usi', 'cassava starch'], 'Grains & Staples', 'cups', 200, 500, 800, ['energy'], 90),
  f('Ofada Rice (Local)', ['ofada', 'abakaliki rice', 'local rice'], 'Grains & Staples', 'derica', 800, 2000, 2500, ['energy'], 180),
  f('Black-Eyed Beans (Drum)', ['drum beans', 'white beans', 'ewa funfun', 'akara beans'], 'Grains & Staples', 'derica', 800, 1300, 1700, ['protein', 'energy'], 270),
  f('Fresh Maize (Cob)', ['corn', 'agbado', 'oka', 'masara'], 'Grains & Staples', 'pieces', 1, 250, 400, ['energy'], 4),
  f('Maize Flour (Garin Masara)', ['tuwo flour', 'garin masara', 'corn flour'], 'Grains & Staples', 'derica', 650, 900, 1300, ['energy'], 120),
  f('Cocoyam (Ede / Ede Ofe)', ['cocoyam', 'ede', 'taro'], 'Grains & Staples', 'heap', 1000, 1200, 1700, ['energy'], 21),
  f('Sweet Potatoes', ['sweet potato', 'anamo', 'dankali'], 'Grains & Staples', 'heap', 1500, 1500, 2100, ['energy'], 21),
  f('Irish Potatoes', ['irish potato', 'potatoes'], 'Grains & Staples', 'heap', 1500, 2500, 3300, ['energy'], 21),
  f('Unripe Plantain', ['green plantain', 'agbagba'], 'Grains & Staples', 'bunch', 5, 1200, 1700, ['energy'], 10),
  f('Oats (500g Pack)', ['oats', 'oatmeal'], 'Grains & Staples', 'pack', 500, 2200, 2800, ['energy'], 270, ['gluten']),
  f('Custard Powder (400g)', ['custard'], 'Grains & Staples', 'pack', 400, 1900, 2400, ['energy'], 365),
  f('Abacha (Dried Cassava Shreds)', ['abacha', 'african salad'], 'Grains & Staples', 'cups', 150, 500, 800, ['energy'], 120),
  // Leaves and vegetables
  f('Efo Shoko / Tete (Spinach)', ['efo', 'shoko', 'tete', 'spinach', 'green'], 'Vegetables', 'bunch', 300, 300, 500, ['vegetables'], 3),
  f('Bitterleaf (Washed)', ['bitterleaf', 'onugbu', 'ewuro'], 'Vegetables', 'bunch', 150, 400, 600, ['vegetables'], 4),
  f('Oha Leaves', ['oha', 'ora'], 'Vegetables', 'bunch', 100, 500, 800, ['vegetables'], 3),
  f('Afang / Okazi Leaves (Sliced)', ['afang', 'okazi', 'ukazi'], 'Vegetables', 'bunch', 100, 600, 900, ['vegetables'], 4),
  f('Waterleaf', ['waterleaf', 'gbure', 'mmong mmong ikong'], 'Vegetables', 'bunch', 500, 300, 500, ['vegetables'], 2),
  f('Ewedu (Jute Leaves)', ['ewedu', 'jute', 'ahihara', 'rama'], 'Vegetables', 'bunch', 300, 300, 500, ['vegetables'], 2),
  f('Scent Leaf (Nchanwu / Efirin)', ['scent leaf', 'nchanwu', 'efirin', 'basil'], 'Vegetables', 'bunch', 50, 200, 300, [], 3),
  f('Garden Egg', ['garden egg', 'anara', 'igba', 'yalo'], 'Vegetables', 'heap', 400, 500, 800, ['vegetables'], 7),
  f('Cabbage', ['cabbage', 'kabeji'], 'Vegetables', 'pieces', 1000, 900, 1300, ['vegetables'], 14),
  f('Carrots', ['carrot'], 'Vegetables', 'heap', 500, 500, 800, ['vegetables'], 14),
  f('Green Beans', ['green beans'], 'Vegetables', 'heap', 300, 400, 700, ['vegetables'], 5),
  f('Kuka (Baobab Leaf Powder)', ['kuka', 'baobab'], 'Vegetables', 'cups', 60, 400, 600, ['vegetables'], 180),
  // Soup bases and seasonings
  f('Ogbono (Ground)', ['ogbono', 'apon', 'draw soup seed'], 'Oils & Seasonings', 'cups', 120, 2000, 2600, ['fats'], 120),
  f('Palm Fruit Concentrate (Banga Tin)', ['banga', 'palm nut', 'ofe akwu', 'abak'], 'Oils & Seasonings', 'tin', 400, 1600, 2100, ['fats'], 365),
  f('Locust Beans (Iru / Dawadawa)', ['iru', 'dawadawa', 'ogiri', 'locust beans'], 'Oils & Seasonings', 'pieces', 50, 200, 350, [], 30, ['soy']),
  f('Pepper Soup Spice (Sachet)', ['pepper soup spice', 'pepper soup seasoning'], 'Oils & Seasonings', 'sachet', 1, 300, 500, [], 365),
  f('Ginger & Garlic', ['ginger', 'garlic', 'citta', 'tafarnuwa'], 'Oils & Seasonings', 'heap', 200, 500, 800, [], 21),
  f('Curry & Thyme (Sachets)', ['curry', 'thyme'], 'Oils & Seasonings', 'sachet', 1, 150, 250, [], 365),
  f('Sugar (500g Pack)', ['sugar'], 'Other Essentials', 'pack', 500, 900, 1200, [], 365),
  // Fruits
  f('Bananas (Hand)', ['banana', 'ogede'], 'Fruits', 'bunch', 10, 1000, 1500, ['fruit'], 5),
  f('Pawpaw', ['pawpaw', 'papaya', 'gwanda'], 'Fruits', 'pieces', 8, 900, 1500, ['fruit'], 4),
  f('Pineapple', ['pineapple', 'ope oyinbo', 'abarba'], 'Fruits', 'pieces', 8, 1000, 1600, ['fruit'], 5),
  f('Mango (Seasonal)', ['mango', 'mangoro'], 'Fruits', 'heap', 4, 600, 1000, ['fruit'], 5),
  f('Coconut', ['coconut', 'agbon', 'kwakwa'], 'Fruits', 'pieces', 1, 500, 800, ['fats'], 30),
  // Proteins
  f('Beef (With Bone)', ['beef', 'meat', 'eran malu', 'nama'], 'Proteins', 'kg', 1000, 6500, 8000, ['protein'], 3, [], MEAT),
  f('Goat Meat', ['goat meat', 'eran ewure', 'anu ewu'], 'Proteins', 'kg', 1000, 8500, 10500, ['protein'], 3, [], MEAT),
  f('Ponmo (Cow Skin)', ['ponmo', 'kpomo', 'kanda'], 'Proteins', 'pieces', 100, 300, 500, ['protein'], 5, [], MEAT),
  f('Stockfish (Okporoko)', ['stockfish', 'okporoko', 'panla gbigbe'], 'Proteins', 'pieces', 50, 1000, 1600, ['protein'], 180, ['fish'], FISH),
  f('Smoked Catfish (Dried)', ['smoked fish', 'dried fish', 'eja kika'], 'Proteins', 'pieces', 150, 1800, 2600, ['protein'], 60, ['fish'], FISH),
  f('Fresh Catfish', ['catfish', 'point and kill', 'eja aro'], 'Proteins', 'kg', 1000, 4000, 5000, ['protein'], 2, ['fish'], FISH),
  f('Periwinkle (Shelled)', ['periwinkle', 'isam', 'nkonko'], 'Proteins', 'cups', 150, 1000, 1500, ['protein'], 3, ['shellfish'], FISH),
  f('Sardines (Tin)', ['sardine', 'sardines'], 'Proteins', 'tin', 125, 1000, 1300, ['protein'], 730, ['fish'], FISH),
  f('Evaporated Milk (Small Tin)', ['milk', 'evaporated milk', 'peak milk'], 'Proteins', 'tin', 160, 700, 900, ['protein'], 365, ['dairy'], ANIMAL),
  f('Wara (Local Soft Cheese)', ['wara', 'wagashi', 'beske', 'cheese'], 'Proteins', 'pieces', 150, 400, 600, ['protein'], 3, ['dairy'], ANIMAL),
  f('Tea Bags (Lipton, 25-Pack)', ['tea', 'lipton', 'tea bag'], 'Other Essentials', 'pack', 25, 1100, 1500, [], 365),
  f('Millet (Gero / Hura)', ['millet', 'gero', 'hura', 'dawa'], 'Grains & Staples', 'derica', 700, 1600, 2000, ['energy'], 270),
  f('Pumpkin (Kabewa)', ['pumpkin', 'kabewa', 'elegede'], 'Vegetables', 'pieces', 1500, 1000, 1700, ['vegetables'], 10),
  f('Groundnut (Raw, Shelled)', ['groundnut', 'peanut', 'gyada'], 'Proteins', 'cups', 150, 600, 900, ['protein', 'fats'], 180, ['nuts']),
];

/** Sizes of the core-catalogue foods the starter recipes also use. */
const CORE_SIZE: Record<string, number> = {
  'Rice (Local / Long Grain)': 850, 'Honey Beans (Oloyin)': 800, 'Garri (Ijebu / Yellow)': 650, 'Yam (Medium Tuber)': 2000,
  'Ripe Plantain': 5, 'Spaghetti (500g Pack)': 500, 'Agege / Sliced Bread (Loaf)': 600, 'Ogi / Akamu (Fresh Pap Wrap)': 1,
  'Fresh Tomatoes': 4000, 'Tatashe & Rodo (Pepper Mix)': 300, 'Red Onions': 500, 'Ugu (Fluted Pumpkin Leaves)': 300,
  'Red Palm Oil (75cl Bottle)': 750, 'Groundnut / Vegetable Oil (75cl)': 750, 'Eggs (Fresh Poultry)': 1,
  'Titus / Mackerel Fish': 450, 'Chicken (Frozen Cuts)': 1000, 'Ground Crayfish': 60, 'Seasoning Cubes & Salt Pack': 10,
  'Tomato Paste (70g Sachet)': 70, 'Roasted Groundnut & Milk Sachet': 1,
  'Egusi (Ground Melon Seeds)': 120, 'Fresh Okro': 300,
};

export const STARTER_SIZE: Record<string, number> = {
  ...CORE_SIZE,
  ...Object.fromEntries(STARTER_FOODS.map((x) => [x.name, x.size])),
};

export interface StarterRecipe {
  name: string;
  periods: MealPeriod[];
  budgetTier: 'budget' | 'moderate' | 'rich';
  prepMinutes: number;
  batchFriendly: boolean;
  region: string;
  /** [food, grams / ml / pieces per person] */
  ingredients: Array<[string, number]>;
  steps: string[];
  dislikeTags?: string[];
}

const RICE = 'Rice (Local / Long Grain)';
const OLOYIN = 'Honey Beans (Oloyin)';
const GARRI = 'Garri (Ijebu / Yellow)';
const YAM = 'Yam (Medium Tuber)';
const DODO = 'Ripe Plantain';
const BREAD = 'Agege / Sliced Bread (Loaf)';
const PAP = 'Ogi / Akamu (Fresh Pap Wrap)';
const TOMATO = 'Fresh Tomatoes';
const PEPPER = 'Tatashe & Rodo (Pepper Mix)';
const ONION = 'Red Onions';
const UGU = 'Ugu (Fluted Pumpkin Leaves)';
const PALM = 'Red Palm Oil (75cl Bottle)';
const VEG_OIL = 'Groundnut / Vegetable Oil (75cl)';
const EGG = 'Eggs (Fresh Poultry)';
const TITUS = 'Titus / Mackerel Fish';
const CHICKEN = 'Chicken (Frozen Cuts)';
const CRAY = 'Ground Crayfish';
const CUBE = 'Seasoning Cubes & Salt Pack';
const PASTE = 'Tomato Paste (70g Sachet)';
const GNUT_MILK = 'Roasted Groundnut & Milk Sachet';

const r = (
  name: string, region: string, periods: MealPeriod[], budgetTier: StarterRecipe['budgetTier'], prepMinutes: number,
  ingredients: StarterRecipe['ingredients'], steps: string[], batchFriendly = false
): StarterRecipe => ({ name, region, periods, budgetTier, prepMinutes, batchFriendly, ingredients, steps });

const LD: MealPeriod[] = ['Lunch', 'Dinner'];
const B: MealPeriod[] = ['Breakfast'];
const ANYTIME: MealPeriod[] = ['Breakfast', 'Lunch', 'Dinner'];
const EGUSI = 'Egusi (Ground Melon Seeds)';
const CATFISH_DRY = 'Smoked Catfish (Dried)';
const SUGAR = 'Sugar (500g Pack)';
const MILK = 'Evaporated Milk (Small Tin)';
const BEANS_DRUM = 'Black-Eyed Beans (Drum)';
const SPAG = 'Spaghetti (500g Pack)';
const CURRY = 'Curry & Thyme (Sachets)';
const MILLET = 'Millet (Gero / Hura)';
const GNUT = 'Groundnut (Raw, Shelled)';
const PUMPKIN = 'Pumpkin (Kabewa)';
const AMALA = 'Amala Flour (Elubo Isu)';
const POUNDO = 'Poundo Yam Flour (1kg)';
const CAT = 'Fresh Catfish';
const SOUP_SPICE = 'Pepper Soup Spice (Sachet)';
const SCENT = 'Scent Leaf (Nchanwu / Efirin)';
const MAIZE_FLOUR = 'Maize Flour (Garin Masara)';
/** Swallow meals (eba, amala, poundo, fufu, starch, tuwo) are heavy: lunch only. */
const NOON: MealPeriod[] = ['Lunch'];

export const STARTER_RECIPES: StarterRecipe[] = [
  r('Efo Riro & Poundo Yam with Ponmo & Smoked Fish', 'South-West', NOON, 'moderate', 50, [
    ['Poundo Yam Flour (1kg)', 120], ['Efo Shoko / Tete (Spinach)', 150], [PEPPER, 40], [ONION, 25], [PALM, 25],
    ['Locust Beans (Iru / Dawadawa)', 5], [CRAY, 5], ['Ponmo (Cow Skin)', 50], ['Smoked Catfish (Dried)', 40], [CUBE, 0.5],
  ], [
    'Blend the pepper mix with half the onions; boil it down until thick.',
    'Fry the rest of the onions and the iru in palm oil, add the pepper and fry 10 minutes.',
    'Add the ponmo, smoked fish, crayfish and seasoning; simmer 5 minutes.',
    'Stir in the washed, chopped efo and cook 3 minutes, no longer.',
    'Stir poundo flour into boiling water until smooth and stretchy; serve with the efo.',
  ], true),
  r('Ogbono Soup & Eba with Beef', 'South-East', NOON, 'moderate', 45, [
    [GARRI, 100], ['Ogbono (Ground)', 20], [PALM, 20], ['Beef (With Bone)', 100], [UGU, 50], [CRAY, 5],
    ['Stockfish (Okporoko)', 10], [PEPPER, 20], [ONION, 15], [CUBE, 0.5],
  ], [
    'Boil the beef and stockfish with onions and seasoning until soft; keep the stock.',
    'Melt the palm oil on low heat, take it off the fire and stir in the ogbono until dissolved.',
    'Add the stock bit by bit, stirring until the soup draws; add pepper and crayfish.',
    'Add the meat and fish, simmer 10 minutes, then stir in the sliced ugu.',
    'Make eba by stirring garri into hot water; serve with the soup.',
  ], true),
  r('Banga Soup & Starch with Catfish', 'South-South', NOON, 'moderate', 60, [
    ['Starch (Usi)', 120], ['Palm Fruit Concentrate (Banga Tin)', 100], ['Fresh Catfish', 150],
    ['Scent Leaf (Nchanwu / Efirin)', 5], [PEPPER, 20], [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Clean the catfish with hot water and salt; cut into pieces.',
    'Boil the banga concentrate with water for 20 minutes until the oil rises.',
    'Add pepper, onions, crayfish and seasoning, then the catfish; cook gently 15 minutes.',
    'Add the sliced scent leaf and cook 2 minutes.',
    'Cook the starch with a little palm oil, stirring until thick and glossy; serve with the soup.',
  ]),
  r('Afang Soup & Fufu', 'South-South', NOON, 'rich', 75, [
    ['Fufu / Akpu (Wet Wrap)', 350], ['Afang / Okazi Leaves (Sliced)', 40], ['Waterleaf', 100], [PALM, 25],
    ['Beef (With Bone)', 80], ['Periwinkle (Shelled)', 30], ['Stockfish (Okporoko)', 10], [CRAY, 5], [PEPPER, 20],
    [ONION, 15], [CUBE, 0.5],
  ], [
    'Boil the beef and stockfish with onions and seasoning until soft.',
    'Pound or blend the afang leaves.',
    'Add the waterleaf to the meat and cook until it wilts, then add palm oil, pepper, crayfish and periwinkle.',
    'Stir in the afang and cook 5 minutes on low heat.',
    'Steam the fufu until hot, then knead smooth; serve with the soup.',
  ], true),
  r('Edikang Ikong & Poundo Yam', 'South-South', NOON, 'rich', 60, [
    ['Poundo Yam Flour (1kg)', 120], [UGU, 120], ['Waterleaf', 100], [PALM, 25], ['Beef (With Bone)', 80],
    ['Periwinkle (Shelled)', 30], ['Stockfish (Okporoko)', 10], [CRAY, 5], [PEPPER, 20], [ONION, 15], [CUBE, 0.5],
  ], [
    'Boil the beef and stockfish with onions and seasoning until soft; keep very little stock.',
    'Add the waterleaf and cook until it wilts, then the palm oil, pepper, crayfish and periwinkle.',
    'Add the sliced ugu, stir and take off the heat after 3 minutes.',
    'Make poundo yam with boiling water; serve with the soup.',
  ], true),
  r('Oha Soup & Fufu', 'South-East', NOON, 'moderate', 60, [
    ['Fufu / Akpu (Wet Wrap)', 350], ['Oha Leaves', 25], ['Cocoyam (Ede / Ede Ofe)', 50], [PALM, 25],
    ['Beef (With Bone)', 60], ['Stockfish (Okporoko)', 10], ['Smoked Catfish (Dried)', 20], [CRAY, 5], [PEPPER, 15],
    [CUBE, 0.5],
  ], [
    'Boil the cocoyam until soft, peel and pound to a paste.',
    'Boil the beef and stockfish with seasoning; add the smoked fish.',
    'Add palm oil, pepper and crayfish, then dissolve the cocoyam paste in the pot to thicken.',
    'Tear in the oha leaves by hand and cook 3 minutes.',
    'Serve with hot fufu.',
  ], true),
  r('Bitterleaf Soup (Ofe Onugbu) & Fufu', 'South-East', NOON, 'moderate', 60, [
    ['Fufu / Akpu (Wet Wrap)', 350], ['Bitterleaf (Washed)', 40], ['Cocoyam (Ede / Ede Ofe)', 50], [PALM, 25],
    ['Beef (With Bone)', 60], ['Stockfish (Okporoko)', 10], ['Smoked Catfish (Dried)', 20], [CRAY, 5], [PEPPER, 15],
    [CUBE, 0.5],
  ], [
    'Boil the cocoyam until soft, peel and pound to a paste.',
    'Boil the beef and stockfish with seasoning; add the smoked fish.',
    'Add palm oil, pepper and crayfish, then the cocoyam paste to thicken.',
    'Add the washed bitterleaf and cook 5 minutes.',
    'Serve with hot fufu.',
  ], true),
  r('Gbegiri, Ewedu & Amala with Ponmo', 'South-West', NOON, 'budget', 60, [
    ['Amala Flour (Elubo Isu)', 120], ['Black-Eyed Beans (Drum)', 50], ['Ewedu (Jute Leaves)', 60], [PALM, 20],
    ['Locust Beans (Iru / Dawadawa)', 5], [CRAY, 5], ['Ponmo (Cow Skin)', 50], [PEPPER, 30], [TOMATO, 40],
    [ONION, 15], [CUBE, 0.5],
  ], [
    'Peel the beans, boil until very soft and mash smooth; season with palm oil, crayfish and pepper (gbegiri).',
    'Boil the ewedu leaves with iru, then whisk until slimy and smooth (ewedu).',
    'Fry tomatoes, pepper and onions in a little palm oil with the ponmo for a quick stew.',
    'Stir amala flour into boiling water until smooth; serve with the three soups.',
  ], true),
  r('Catfish Pepper Soup & Boiled Yam', 'South-South', LD, 'moderate', 40, [
    [YAM, 300], ['Fresh Catfish', 180], ['Pepper Soup Spice (Sachet)', 0.125], ['Scent Leaf (Nchanwu / Efirin)', 5],
    [PEPPER, 15], [ONION, 15], [CUBE, 0.5],
  ], [
    'Clean the catfish with hot water and salt; cut into steaks.',
    'Boil water with onions, pepper, seasoning and pepper soup spice for 5 minutes.',
    'Add the fish and cook gently 15 minutes without stirring; add scent leaf at the end.',
    'Boil the peeled yam in salted water until soft; serve with the soup.',
  ]),
  r('Goat Meat Pepper Soup & White Rice', 'Nationwide', LD, 'rich', 60, [
    [RICE, 120], ['Goat Meat', 150], ['Pepper Soup Spice (Sachet)', 0.125], ['Scent Leaf (Nchanwu / Efirin)', 5],
    [PEPPER, 15], [ONION, 15], ['Ginger & Garlic', 10], [CUBE, 0.5],
  ], [
    'Wash the goat meat and steam it with onions, ginger, garlic and seasoning for 10 minutes.',
    'Add water, pepper and pepper soup spice; cook until the meat is tender (about 40 minutes).',
    'Add the scent leaf and cook 2 more minutes.',
    'Boil the rice and serve with the pepper soup.',
  ]),
  r('Tuwo Masara & Miyan Kuka', 'North', NOON, 'budget', 45, [
    ['Maize Flour (Garin Masara)', 130], ['Kuka (Baobab Leaf Powder)', 15], ['Locust Beans (Iru / Dawadawa)', 5],
    ['Smoked Catfish (Dried)', 30], [PEPPER, 15], [ONION, 20], [VEG_OIL, 15], [CUBE, 0.5],
  ], [
    'Boil water with onions, pepper, dawadawa, the smoked fish and seasoning for 10 minutes.',
    'Sprinkle the kuka powder in slowly while whisking so it does not form lumps; add the oil and simmer 5 minutes.',
    'For tuwo, make a thin pap with some maize flour, then add the rest and turn until thick and smooth.',
    'Shape the tuwo into balls and serve with the miyan kuka.',
  ], true),
  r('Ofada Rice & Ayamase-Style Pepper Sauce', 'South-West', LD, 'moderate', 60, [
    ['Ofada Rice (Local)', 120], [PEPPER, 60], [ONION, 30], [PALM, 30], ['Locust Beans (Iru / Dawadawa)', 5],
    ['Ponmo (Cow Skin)', 40], ['Beef (With Bone)', 60], [EGG, 1], [CUBE, 0.5],
  ], [
    'Pick and wash the ofada rice well, then boil until soft.',
    'Boil the beef and ponmo with seasoning; boil the eggs.',
    'Bleach the palm oil for a few minutes (open window!), fry the onions and iru, then the coarsely blended pepper for 20 minutes.',
    'Add the meat, ponmo and eggs; simmer 5 minutes and serve with the rice.',
  ], true),
  r('Nigerian Fried Rice & Chicken', 'Nationwide', LD, 'moderate', 60, [
    [RICE, 120], [CHICKEN, 150], ['Carrots', 40], ['Green Beans', 30], [ONION, 20], [VEG_OIL, 20],
    ['Curry & Thyme (Sachets)', 0.1], [CUBE, 0.5],
  ], [
    'Boil the chicken with onions, curry, thyme and seasoning; keep the stock and fry or grill the chicken.',
    'Parboil the rice in the chicken stock until almost done.',
    'Stir-fry the diced carrots, green beans and onions in oil, add the rice and fry in batches.',
    'Serve with the chicken.',
  ], true),
  r('Coconut Rice & Fried Titus', 'South-South', LD, 'moderate', 50, [
    [RICE, 120], ['Coconut', 0.25], [TITUS, 110], [PEPPER, 30], [ONION, 20], [TOMATO, 40], [VEG_OIL, 20],
    [CRAY, 5], [CUBE, 0.5],
  ], [
    'Grate the coconut, add warm water and squeeze out the milk.',
    'Season the fish and fry until golden.',
    'Fry onions, tomatoes and pepper in oil, add the coconut milk, crayfish and seasoning, then the washed rice.',
    'Cover and cook on low heat until the rice is soft; serve with the fish.',
  ], true),
  r('Rice & Beans with Pepper Stew & Ponmo', 'Nationwide', LD, 'budget', 50, [
    [RICE, 80], [OLOYIN, 50], [TOMATO, 60], [PEPPER, 30], [ONION, 20], [VEG_OIL, 20], ['Ponmo (Cow Skin)', 50],
    [CUBE, 0.5],
  ], [
    'Boil the beans until half done, add the washed rice and cook together until soft.',
    'Blend tomatoes and pepper; fry with onions in oil until the oil floats.',
    'Add the ponmo and seasoning to the stew and simmer 10 minutes.',
    'Serve the rice and beans with the stew.',
  ], true),
  r('Moi Moi & Hot Pap', 'Nationwide', ['Breakfast'], 'budget', 70, [
    ['Black-Eyed Beans (Drum)', 80], [PEPPER, 25], [ONION, 15], [VEG_OIL, 15], [CRAY, 5], [EGG, 0.5], [PAP, 1],
    ['Sugar (500g Pack)', 10], [CUBE, 0.5],
  ], [
    'Soak and peel the beans, then blend smooth with pepper and onions.',
    'Mix in oil, crayfish, seasoning and a little warm water; pour into wraps or tins with slices of boiled egg.',
    'Steam for 45 minutes until firm.',
    'Make the pap with hot water, sweeten lightly and serve with the moi moi.',
  ], true),
  r('Akara & Pap', 'Nationwide', ['Breakfast'], 'budget', 40, [
    ['Black-Eyed Beans (Drum)', 70], [PEPPER, 15], [ONION, 15], [VEG_OIL, 30], [PAP, 1], ['Sugar (500g Pack)', 10],
  ], [
    'Soak and peel the beans, then blend thick with pepper and onions.',
    'Whisk the paste until light and fluffy; add salt.',
    'Fry spoonfuls in hot oil until golden on both sides.',
    'Make the pap with hot water and serve with the akara.',
  ]),
  r('Akara & Agege Bread', 'South-West', ['Breakfast'], 'budget', 40, [
    ['Black-Eyed Beans (Drum)', 70], [PEPPER, 15], [ONION, 15], [VEG_OIL, 30], [BREAD, 150],
  ], [
    'Soak and peel the beans, then blend thick with pepper and onions.',
    'Whisk the paste until light and fluffy; add salt.',
    'Fry spoonfuls in hot oil until golden on both sides.',
    'Serve inside or beside the bread.',
  ]),
  r('Ewa Agoyin & Agege Bread', 'South-West', ['Breakfast', 'Lunch'], 'budget', 90, [
    [OLOYIN, 100], [PALM, 30], [PEPPER, 30], [ONION, 30], [CUBE, 0.5], [BREAD, 150],
  ], [
    'Boil the beans until very soft, then mash lightly with salt.',
    'Fry plenty of sliced onions in palm oil until dark, add the blended pepper and fry slowly 20 minutes (agoyin sauce).',
    'Season the sauce and pour it over the beans.',
    'Serve with the bread.',
  ], true),
  r('Adalu (Beans & Sweet Corn Porridge)', 'South-West', LD, 'budget', 60, [
    [OLOYIN, 100], ['Fresh Maize (Cob)', 1], [PALM, 20], [PEPPER, 20], [ONION, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the beans until soft.',
    'Cut the corn off the cob and add it with pepper, onions, palm oil and crayfish.',
    'Season and simmer 10 minutes until thick.',
  ], true),
  r('Fried Yam, Egg & Pepper Sauce', 'Nationwide', ['Breakfast', 'Dinner'], 'budget', 30, [
    [YAM, 300], [VEG_OIL, 30], [PEPPER, 40], [ONION, 20], [EGG, 1], [CUBE, 0.3],
  ], [
    'Peel and slice the yam, rinse and salt lightly.',
    'Fry the yam in hot oil until golden outside and soft inside.',
    'Fry onions and the coarsely blended pepper in a little of the oil; stir in the beaten egg until set.',
    'Serve the yam with the sauce.',
  ]),
  r('Unripe Plantain Porridge with Smoked Fish', 'Nationwide', LD, 'moderate', 45, [
    ['Unripe Plantain', 2], [PALM, 20], [PEPPER, 20], [ONION, 15], [UGU, 50], ['Smoked Catfish (Dried)', 40],
    [CRAY, 5], [CUBE, 0.5],
  ], [
    'Peel and cut the plantain into chunks.',
    'Boil with water, pepper, onions, crayfish, seasoning and the smoked fish until soft.',
    'Add the palm oil and cook until thick, mashing a few pieces.',
    'Stir in the sliced ugu and cook 2 minutes.',
  ]),
  r('Sweet Potato & Egg Sauce', 'Nationwide', ['Breakfast'], 'budget', 30, [
    ['Sweet Potatoes', 300], [EGG, 1], [TOMATO, 60], [PEPPER, 15], [ONION, 15], [VEG_OIL, 15], [CUBE, 0.3],
  ], [
    'Peel and boil the sweet potatoes in salted water until soft.',
    'Fry onions, chopped tomatoes and pepper in oil.',
    'Stir in the beaten egg and seasoning until set; serve with the potatoes.',
  ]),
  r('Boiled Yam & Garden Egg Sauce', 'South-East', ['Breakfast', 'Lunch'], 'moderate', 35, [
    [YAM, 300], ['Garden Egg', 100], [PALM, 20], [PEPPER, 20], [ONION, 15], ['Smoked Catfish (Dried)', 30],
    [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the peeled yam in salted water until soft.',
    'Boil the garden eggs for 5 minutes, peel and mash.',
    'Fry onions and pepper in palm oil, add the flaked smoked fish, crayfish and seasoning, then the garden egg.',
    'Cook 5 minutes and serve with the yam.',
  ]),
  r('Abacha (African Salad) with Smoked Fish', 'South-East', ['Lunch'], 'moderate', 30, [
    ['Abacha (Dried Cassava Shreds)', 100], [PALM, 25], ['Garden Egg', 50], [ONION, 20], [PEPPER, 15],
    ['Smoked Catfish (Dried)', 40], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Soak the abacha in warm water for 5 minutes, then drain.',
    'Mix palm oil with a little potash water or warm water until it turns yellow and thick.',
    'Add pepper, crayfish, seasoning and the abacha; mix well.',
    'Top with sliced onions, garden egg and the flaked smoked fish.',
  ]),
  r('Irish Potato & Egg Sauce', 'Nationwide', ['Breakfast'], 'moderate', 30, [
    ['Irish Potatoes', 300], [EGG, 1.5], [TOMATO, 60], [PEPPER, 15], [ONION, 20], [VEG_OIL, 15], [CUBE, 0.3],
  ], [
    'Peel and boil the potatoes in salted water until soft.',
    'Fry onions, chopped tomatoes and pepper in oil.',
    'Stir in the beaten eggs and seasoning until set; serve with the potatoes.',
  ]),
  r('Custard with Milk & Akara', 'Nationwide', ['Breakfast'], 'moderate', 40, [
    ['Custard Powder (400g)', 50], ['Evaporated Milk (Small Tin)', 40], ['Sugar (500g Pack)', 10],
    ['Black-Eyed Beans (Drum)', 60], [PEPPER, 10], [ONION, 10], [VEG_OIL, 25],
  ], [
    'Make akara: blend peeled beans with pepper and onions, whisk, and fry spoonfuls in hot oil.',
    'Mix custard powder with a little cold water, then pour in boiling water while stirring until it thickens.',
    'Add the milk and sugar; serve with the akara.',
  ]),
  r('Oats with Milk & Banana', 'Nationwide', ['Breakfast'], 'budget', 10, [
    ['Oats (500g Pack)', 60], ['Evaporated Milk (Small Tin)', 40], ['Sugar (500g Pack)', 10], ['Bananas (Hand)', 1],
  ], [
    'Boil the oats in water for 5 minutes, stirring.',
    'Stir in the milk and a little sugar.',
    'Slice the banana on top.',
  ]),
  r('Stir-Fried Spaghetti with Sardine & Vegetables', 'Nationwide', LD, 'budget', 30, [
    ['Spaghetti (500g Pack)', 125], ['Sardines (Tin)', 60], ['Cabbage', 60], ['Carrots', 30], [ONION, 20],
    [PEPPER, 20], [VEG_OIL, 15], ['Curry & Thyme (Sachets)', 0.1], [CUBE, 0.5],
  ], [
    'Boil the spaghetti in salted water until just soft; drain.',
    'Stir-fry onions, pepper, sliced carrots and cabbage in oil with curry, thyme and seasoning.',
    'Add the sardines and the spaghetti and toss until hot.',
  ]),
  r('Beef Stew, White Rice & Dodo', 'Nationwide', LD, 'moderate', 60, [
    [RICE, 120], ['Beef (With Bone)', 100], [TOMATO, 100], [PEPPER, 30], [ONION, 25], [VEG_OIL, 25], [DODO, 1],
    [PASTE, 10], [CUBE, 0.5],
  ], [
    'Boil the beef with onions and seasoning until soft; fry it briefly.',
    'Blend tomatoes and pepper, boil down, then fry with onions and paste in oil until the oil floats.',
    'Add the beef and some stock; simmer 10 minutes.',
    'Boil the rice and fry the sliced plantain; serve together.',
  ], true),
  r('Titus Fish Stew & Boiled Yam', 'Nationwide', LD, 'moderate', 45, [
    [YAM, 300], [TITUS, 110], [TOMATO, 100], [PEPPER, 30], [ONION, 25], [VEG_OIL, 25], [CUBE, 0.5],
  ], [
    'Clean and season the fish; fry lightly or steam.',
    'Blend tomatoes and pepper, boil down, then fry with onions in oil until the oil floats.',
    'Add the fish and simmer 10 minutes without stirring.',
    'Boil the peeled yam in salted water; serve with the stew.',
  ], true),
  r('Sardine Egg Sauce & Bread', 'Nationwide', ['Breakfast'], 'budget', 15, [
    [BREAD, 150], ['Sardines (Tin)', 30], [EGG, 1], [TOMATO, 40], [PEPPER, 10], [ONION, 15], [VEG_OIL, 10],
  ], [
    'Fry onions, chopped tomatoes and pepper in oil.',
    'Add the mashed sardine and the beaten egg; stir until set.',
    'Serve with the bread.',
  ]),
  r('Ukodo (Yam & Goat Meat Pepper Soup)', 'South-South', LD, 'rich', 60, [
    [YAM, 300], ['Goat Meat', 120], ['Pepper Soup Spice (Sachet)', 0.125], [PEPPER, 15], [ONION, 15],
    ['Ginger & Garlic', 10], ['Scent Leaf (Nchanwu / Efirin)', 5], [CUBE, 0.5],
  ], [
    'Steam the goat meat with onions, ginger, garlic and seasoning.',
    'Add water, pepper and pepper soup spice and cook until nearly tender.',
    'Add the peeled yam chunks and cook until soft and the broth thickens a little.',
    'Finish with scent leaf.',
  ]),
  r('Waterleaf & Ugu Vegetable Soup with Eba', 'South-South', NOON, 'moderate', 40, [
    [GARRI, 100], [UGU, 100], ['Waterleaf', 150], [PALM, 20], ['Ponmo (Cow Skin)', 40], ['Smoked Catfish (Dried)', 30],
    [CRAY, 5], [PEPPER, 15], [ONION, 15], [CUBE, 0.5],
  ], [
    'Boil the ponmo with onions and seasoning; add the smoked fish.',
    'Add the waterleaf and cook until it wilts; add palm oil, pepper and crayfish.',
    'Add the sliced ugu and cook 3 minutes.',
    'Make eba with hot water and serve with the soup.',
  ], true),
  r('Wara Stew & White Rice', 'North', LD, 'budget', 40, [
    [RICE, 120], ['Wara (Local Soft Cheese)', 100], [TOMATO, 80], [PEPPER, 30], [ONION, 20], [VEG_OIL, 20],
    [CUBE, 0.5],
  ], [
    'Cut the wara into cubes and fry until golden.',
    'Blend tomatoes and pepper, boil down, then fry with onions in oil until the oil floats.',
    'Add the wara and seasoning and simmer 5 minutes.',
    'Boil the rice and serve with the stew.',
  ], true),
  r('Fried Dodo & Scrambled Egg', 'South-West', B, 'budget', 20, [
    [DODO, 2], [EGG, 2], [PEPPER, 15], [ONION, 15], [VEG_OIL, 25], [CUBE, 0.5],
  ], [
    'Slice the ripe plantain and fry in hot oil until golden; drain.',
    'Fry onions and pepper in a little oil, pour in the beaten eggs and stir until set.',
    'Serve the eggs with the dodo.',
  ]),
  r('Boiled Unripe Plantain & Egg Sauce', 'South-East', B, 'budget', 30, [
    ['Unripe Plantain', 2], [EGG, 2], [TOMATO, 80], [PEPPER, 20], [ONION, 15], [VEG_OIL, 20], [CUBE, 0.5],
  ], [
    'Peel the unripe plantain, cut into chunks and boil with salt until soft.',
    'Fry onions, chopped tomatoes and pepper in oil until the water dries.',
    'Pour in the beaten eggs and stir until set; serve over the plantain.',
  ]),
  r('Bread, Tea & Fried Egg', 'Nationwide', B, 'budget', 10, [
    [BREAD, 120], ['Tea Bags (Lipton, 25-Pack)', 1], [SUGAR, 10], [MILK, 20], [EGG, 1], [VEG_OIL, 10],
  ], [
    'Brew the tea, then add the milk and sugar.',
    'Fry the egg in a little oil with a pinch of salt.',
    'Serve the egg and the sliced bread with the tea.',
  ]),
  r('Fried Spaghetti & Egg', 'Nationwide', B, 'budget', 20, [
    [SPAG, 100], [EGG, 1], [TOMATO, 50], [PEPPER, 20], [ONION, 15], [VEG_OIL, 20], [CUBE, 0.5],
  ], [
    'Boil the spaghetti until just soft and drain.',
    'Fry onions, tomatoes and pepper in oil; scramble in the egg.',
    'Toss in the spaghetti and seasoning and fry 3 minutes.',
  ]),
  r('Boiled Yam & Sardine Sauce', 'Nationwide', ANYTIME, 'budget', 30, [
    [YAM, 250], ['Sardines (Tin)', 40], [TOMATO, 80], [PEPPER, 20], [ONION, 20], [VEG_OIL, 20], [CUBE, 0.5],
  ], [
    'Peel the yam, cut into slices and boil with salt until soft.',
    'Fry onions, tomatoes and pepper in oil until the oil floats.',
    'Stir in the sardine and simmer 3 minutes; serve with the yam.',
  ]),
  r('Custard & Moi Moi', 'Nationwide', B, 'moderate', 70, [
    ['Custard Powder (400g)', 40], [MILK, 30], [SUGAR, 10], [BEANS_DRUM, 80], [PEPPER, 25], [ONION, 15], [VEG_OIL, 15],
    [CRAY, 5], [EGG, 0.5],
  ], [
    'Soak and peel the beans, then blend smooth with pepper and onions.',
    'Mix in oil, crayfish and seasoning; pour into wraps with a slice of boiled egg and steam 45 minutes.',
    'Make the custard with hot water, add the milk and sugar, and serve with the moi moi.',
  ], true),
  r('Boiled Corn with Coconut & Groundnut', 'Nationwide', B, 'budget', 30, [
    ['Fresh Maize (Cob)', 2], ['Coconut', 0.25], [GNUT_MILK, 0.5],
  ], [
    'Boil the corn in salted water for 20 minutes until tender.',
    'Break the coconut into pieces.',
    'Serve the corn with the coconut and groundnut.',
  ]),
  r('Fried Sweet Potato & Akara', 'Nationwide', B, 'budget', 40, [
    ['Sweet Potatoes', 250], [BEANS_DRUM, 60], [PEPPER, 10], [ONION, 10], [VEG_OIL, 35],
  ], [
    'Peel the sweet potato, slice and fry until golden.',
    'Blend peeled beans with pepper and onions, whisk until light and fry spoonfuls into akara.',
    'Serve together.',
  ]),
  r('Beans Porridge & Agege Bread', 'South-West', ANYTIME, 'budget', 70, [
    [OLOYIN, 90], [PALM, 20], [PEPPER, 25], [ONION, 20], [CRAY, 5], [BREAD, 120], [CUBE, 0.5],
  ], [
    'Boil the beans with half the onions until very soft.',
    'Heat the palm oil, fry the rest of the onions and the pepper, then stir in the crayfish and seasoning.',
    'Fold into the beans and simmer 10 minutes; serve with the bread.',
  ], true),
  r('Jollof Rice & Boiled Egg', 'Nationwide', LD, 'budget', 45, [
    [RICE, 130], [TOMATO, 100], [PEPPER, 40], [ONION, 25], [VEG_OIL, 30], [PASTE, 17.5], [EGG, 1], [CUBE, 0.5],
    [CURRY, 0.25],
  ], [
    'Blend tomatoes, pepper and half the onions; boil down until thick.',
    'Fry the paste and the rest of the onions in oil, add the pepper base, curry and seasoning and fry 12 minutes.',
    'Add the washed rice and water, cover tightly and steam on low heat until soft.',
    'Boil the eggs and serve with the rice.',
  ], true),
  r('Jollof Rice & Fried Chicken', 'Nationwide', LD, 'moderate', 60, [
    [RICE, 130], [TOMATO, 100], [PEPPER, 40], [ONION, 25], [VEG_OIL, 40], [PASTE, 17.5], [CHICKEN, 150], [CUBE, 0.5],
    [CURRY, 0.25],
  ], [
    'Boil the chicken with onions and seasoning until tender, then fry until golden.',
    'Blend tomatoes, pepper and half the onions; boil down until thick.',
    'Fry the paste and the rest of the onions in oil, add the pepper base and the chicken stock and bring to the boil.',
    'Add the washed rice, cover tightly and steam on low heat until soft; serve with the chicken.',
  ], true),
  r('Yam & Beans Porridge (Ewa ati Isu)', 'South-West', LD, 'budget', 60, [
    [YAM, 200], [OLOYIN, 60], [PALM, 25], [PEPPER, 25], [ONION, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the beans until half soft.',
    'Add the diced yam and cook until both are soft and the pot thickens.',
    'Stir in palm oil, blended pepper, onions, crayfish and seasoning; simmer 10 minutes.',
  ], true),
  r('Rice, Beans & Fried Dodo', 'Nationwide', LD, 'budget', 60, [
    [RICE, 80], [OLOYIN, 60], [TOMATO, 60], [PEPPER, 30], [ONION, 20], [VEG_OIL, 25], [DODO, 1], [CUBE, 0.5],
  ], [
    'Boil the beans until nearly soft, add the rice and cook together until done.',
    'Fry onions, tomatoes and pepper in oil until the oil floats; stir into the rice and beans.',
    'Fry the sliced plantain and serve on the side.',
  ], true),
  r('White Rice & Tomato Stew with Fried Titus', 'Nationwide', LD, 'moderate', 45, [
    [RICE, 130], [TITUS, 120], [TOMATO, 100], [PEPPER, 30], [ONION, 25], [VEG_OIL, 25], [PASTE, 10], [CUBE, 0.5],
  ], [
    'Season the titus and fry until crisp.',
    'Blend tomatoes and pepper, boil down, then fry with onions and paste in oil until the oil floats.',
    'Boil the rice; serve with the stew and fish.',
  ], true),
  r('Spaghetti & Egg Stew', 'Nationwide', LD, 'budget', 30, [
    [SPAG, 120], [EGG, 1], [TOMATO, 80], [PEPPER, 25], [ONION, 20], [VEG_OIL, 20], [CUBE, 0.5],
  ], [
    'Boil the spaghetti until just soft and drain.',
    'Fry onions, tomatoes and pepper in oil until the oil floats; add the seasoning.',
    'Boil the eggs, slice into the stew and serve over the spaghetti.',
  ]),
  r('Chicken Pepper Soup & Boiled Yam', 'South-South', LD, 'moderate', 50, [
    [YAM, 250], [CHICKEN, 150], ['Pepper Soup Spice (Sachet)', 0.125], [PEPPER, 15], [ONION, 15], ['Ginger & Garlic', 10],
    ['Scent Leaf (Nchanwu / Efirin)', 5], [CUBE, 0.5],
  ], [
    'Steam the chicken with onions, ginger, garlic and seasoning.',
    'Add water, pepper and pepper soup spice and cook until the chicken is tender.',
    'Boil the yam separately; add scent leaf to the soup and serve with the yam.',
  ]),
  r('Banga Rice with Catfish', 'South-South', LD, 'moderate', 60, [
    [RICE, 120], ['Palm Fruit Concentrate (Banga Tin)', 80], ['Fresh Catfish', 130], ['Scent Leaf (Nchanwu / Efirin)', 5],
    [PEPPER, 20], [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Clean the catfish with hot water and salt.',
    'Boil the banga concentrate with water for 20 minutes until the oil rises.',
    'Add pepper, onions, crayfish, seasoning and the catfish; cook gently 15 minutes, then add scent leaf.',
    'Boil the rice and serve with the banga soup.',
  ], true),
  r('Moi Moi with Fried Fish & Hot Pap', 'Nationwide', LD, 'moderate', 70, [
    [BEANS_DRUM, 100], [PEPPER, 30], [ONION, 15], [VEG_OIL, 30], [CRAY, 5], [EGG, 0.5], [TITUS, 80], [PAP, 1], [CUBE, 0.5],
  ], [
    'Soak and peel the beans, blend smooth with pepper and onions, then mix in oil, crayfish and seasoning.',
    'Pour into wraps with a slice of boiled egg and steam for 45 minutes.',
    'Season and fry the titus; make the pap with hot water and serve everything together.',
  ], true),
  r('Egusi Soup & Eba (Garri)', 'Nationwide', NOON, 'moderate', 50, [
    [GARRI, 120], [EGUSI, 30], [PALM, 25], [PEPPER, 20], [ONION, 15], [UGU, 50], [CRAY, 5], [CATFISH_DRY, 30], [CUBE, 0.5],
  ], [
    'Fry the onions and pepper in palm oil for 5 minutes.',
    'Mix the egusi with a little water into a paste, drop in clumps and cook without stirring for 10 minutes.',
    'Add crayfish, smoked fish, seasoning and some water; simmer 10 minutes, then add the sliced ugu.',
    'Make eba with hot water and serve with the soup.',
  ], true),
  r('Egusi Soup & Poundo Yam with Beef', 'Nationwide', NOON, 'rich', 55, [
    ['Poundo Yam Flour (1kg)', 120], [EGUSI, 30], ['Beef (With Bone)', 100], [PALM, 25], [PEPPER, 20], [ONION, 15], [UGU, 50],
    [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the beef with onions and seasoning until soft; keep the stock.',
    'Fry the onions and pepper in palm oil, add the egusi paste in clumps and cook 10 minutes.',
    'Add the beef, stock and crayfish; simmer 10 minutes, then add the sliced ugu.',
    'Stir poundo flour into boiling water until smooth; serve with the soup.',
  ], true),
  r('Efo Riro & Eba (Garri)', 'South-West', NOON, 'moderate', 45, [
    [GARRI, 110], ['Efo Shoko / Tete (Spinach)', 150], [PALM, 25], [PEPPER, 40], [ONION, 20], ['Locust Beans (Iru / Dawadawa)', 5],
    [CRAY, 5], [CATFISH_DRY, 30], [CUBE, 0.5],
  ], [
    'Blend the pepper with half the onions and boil it down until thick.',
    'Fry the rest of the onions and the iru in palm oil, add the pepper and fry 10 minutes.',
    'Add the smoked fish, crayfish and seasoning, then the washed efo; cook 3 minutes.',
    'Make eba with hot water and serve with the efo.',
  ], true),
  r('Okro Soup with Smoked Fish & Poundo Yam', 'South-South', NOON, 'moderate', 40, [
    ['Poundo Yam Flour (1kg)', 120], ['Fresh Okro', 100], [PALM, 20], [PEPPER, 20], [ONION, 15], [CRAY, 5], [CATFISH_DRY, 40],
    ['Locust Beans (Iru / Dawadawa)', 5], [CUBE, 0.5],
  ], [
    'Chop or grate the okro.',
    'Boil water with the smoked fish, pepper, onions, iru and seasoning for 10 minutes.',
    'Add palm oil, crayfish and the okro; cook 5 minutes without covering.',
    'Stir poundo flour into boiling water until smooth; serve with the soup.',
  ]),
  r('Ogbono Soup & Amala with Ponmo', 'South-West', NOON, 'moderate', 45, [
    ['Amala Flour (Elubo Isu)', 100], ['Ogbono (Ground)', 20], [PALM, 20], ['Ponmo (Cow Skin)', 50], [UGU, 50], [PEPPER, 20],
    [ONION, 15], [CRAY, 5], ['Stockfish (Okporoko)', 10], [CUBE, 0.5],
  ], [
    'Boil the ponmo and stockfish with onions and seasoning until soft.',
    'Melt the palm oil on low heat, take it off the fire and stir in the ogbono until dissolved.',
    'Add the stock, pepper, crayfish, ponmo and fish; simmer 10 minutes, then stir in the sliced ugu.',
    'Stir amala flour into hot water until smooth and serve with the soup.',
  ], true),

  // Hausa
  r('Fura da Nono', 'North', B, 'budget', 20, [
    [MILLET, 60], [MILK, 80], [SUGAR, 15], ['Ginger & Garlic', 5],
  ], [
    'Wash and grind the millet with a little ginger, steam into a dough and roll into small balls.',
    'Crumble the balls into a bowl and stir in the milk and sugar.',
    'Serve cold.',
  ]),
  r('Kosai & Koko', 'North', B, 'budget', 40, [
    [BEANS_DRUM, 70], [PEPPER, 15], [ONION, 15], [VEG_OIL, 35], [MILLET, 40], [SUGAR, 10], ['Ginger & Garlic', 3],
  ], [
    'Blend peeled beans with pepper and onions, whisk until light and fry spoonfuls into kosai.',
    'Mix the ground millet with water, boil into koko (pap) and flavour with a little ginger and sugar.',
    'Serve the kosai with the hot koko.',
  ]),
  r('Waina (Rice Cakes) with Yaji', 'North', B, 'budget', 40, [
    [RICE, 90], [VEG_OIL, 30], [SUGAR, 5], [PEPPER, 15], [ONION, 15], [GNUT, 10],
  ], [
    'Soak the rice, blend smooth with a little water and leave to ferment for a few hours.',
    'Pour spoonfuls into a hot oiled pan and cook both sides until golden.',
    'Serve with onions and pepper mixed with ground groundnut (yaji).',
  ]),
  r('Masa & Miyan Taushe', 'North', ['Breakfast', 'Dinner'], 'moderate', 60, [
    [RICE, 90], [PUMPKIN, 80], [GNUT, 15], ['Efo Shoko / Tete (Spinach)', 60], [PEPPER, 20], [ONION, 15], [VEG_OIL, 30],
    ['Locust Beans (Iru / Dawadawa)', 5], [CUBE, 0.5],
  ], [
    'Blend soaked rice, ferment overnight and fry spoonfuls in a hot oiled pan into masa.',
    'Boil the pumpkin until soft; fry onions and pepper in oil, add the pumpkin, ground groundnut, dawadawa and seasoning.',
    'Stir in the spinach for 3 minutes and serve with the masa.',
  ]),
  r('Tuwo Shinkafa & Miyan Kuka', 'North', NOON, 'moderate', 50, [
    [RICE, 150], ['Kuka (Baobab Leaf Powder)', 25], ['Beef (With Bone)', 60], [CATFISH_DRY, 20], ['Locust Beans (Iru / Dawadawa)', 5],
    [PEPPER, 20], [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the beef and smoked fish with onions and seasoning until soft.',
    'Add pepper, dawadawa and crayfish, then stir in the kuka a little at a time until the soup draws.',
    'Cook the rice soft with extra water, mash and turn into smooth tuwo; serve with the soup.',
  ], true),
  r('Tuwo Shinkafa & Miyan Taushe', 'North', NOON, 'moderate', 60, [
    [RICE, 150], [PUMPKIN, 100], [GNUT, 20], ['Efo Shoko / Tete (Spinach)', 60], ['Beef (With Bone)', 60], [PEPPER, 20],
    [ONION, 15], [VEG_OIL, 25], ['Locust Beans (Iru / Dawadawa)', 5], [CUBE, 0.5],
  ], [
    'Boil the beef with onions and seasoning until soft.',
    'Add the pumpkin, pepper and ground groundnut and cook until the pumpkin breaks down; add oil and dawadawa.',
    'Stir in the spinach for 3 minutes.',
    'Cook the rice soft, mash into tuwo and serve with the soup.',
  ], true),
  r('Dan Wake with Yaji & Oil', 'North', LD, 'budget', 50, [
    [MAIZE_FLOUR, 60], [BEANS_DRUM, 50], [PEPPER, 20], [ONION, 20], [VEG_OIL, 30], [GNUT, 10], [CUBE, 0.5],
  ], [
    'Mix the maize flour with ground beans and water into a firm dough and roll into small dumplings.',
    'Boil the dumplings until they float.',
    'Serve with fried onions, pepper and ground groundnut (yaji) in hot oil.',
  ]),
  r('Dambu Shinkafa (Shredded Rice) with Veg', 'North', LD, 'budget', 40, [
    [RICE, 110], ['Cabbage', 60], ['Carrots', 30], [GNUT, 15], [PEPPER, 15], [ONION, 15], [VEG_OIL, 25], [CUBE, 0.5],
  ], [
    'Grind the rice coarsely and steam until just cooked.',
    'Fry onions and pepper in oil, add the shredded cabbage and carrots and cook 3 minutes.',
    'Toss in the steamed rice and ground groundnut.',
  ]),
  r('Shinkafa da Wake (Rice & Beans) with Mai & Yaji', 'North', LD, 'budget', 55, [
    [RICE, 90], [OLOYIN, 60], [VEG_OIL, 30], [PEPPER, 30], [ONION, 20], [GNUT, 10], [CUBE, 0.5],
  ], [
    'Boil the beans until nearly soft, add the rice and cook together until done.',
    'Fry onions and pepper in oil and pour over the rice and beans.',
    'Sprinkle with ground groundnut (yaji) and serve.',
  ], true),
  // Igbo
  r('Ofe Nsala (White Soup) & Poundo Yam', 'South-East', NOON, 'rich', 55, [
    [POUNDO, 120], [CAT, 130], [SOUP_SPICE, 0.125], [SCENT, 5], [CRAY, 5], ['Stockfish (Okporoko)', 10], [PEPPER, 15],
    [ONION, 15], [CUBE, 0.5],
  ], [
    'Boil the stockfish and catfish with onions and seasoning; keep the stock.',
    'Add pepper soup spice, pepper and crayfish and simmer 10 minutes.',
    'Add the scent leaf; thicken lightly with a spoon of the poundo paste.',
    'Stir poundo flour into boiling water until smooth; serve with the soup.',
  ]),
  r('Ofe Egusi & Akpu (Fufu)', 'South-East', NOON, 'moderate', 55, [
    ['Fufu / Akpu (Wet Wrap)', 350], [EGUSI, 30], [PALM, 25], [UGU, 50], [CRAY, 5], [CATFISH_DRY, 30], [PEPPER, 20],
    [ONION, 15], [CUBE, 0.5],
  ], [
    'Fry onions in palm oil, add pepper and the egusi paste and cook 10 minutes.',
    'Add crayfish, smoked fish, seasoning and some water; simmer 10 minutes, then the sliced ugu.',
    'Steam the fufu until hot and serve with the soup.',
  ], true),
  r('Ofe Akwu (Palm Fruit Stew) & Rice', 'South-East', LD, 'moderate', 55, [
    [RICE, 130], ['Palm Fruit Concentrate (Banga Tin)', 80], [CATFISH_DRY, 40], [PEPPER, 20], [ONION, 15], [CRAY, 5],
    [SCENT, 5], [CUBE, 0.5],
  ], [
    'Boil the palm fruit concentrate with water for 20 minutes until the oil rises.',
    'Add pepper, onions, crayfish, seasoning and the smoked fish; cook 10 minutes and finish with scent leaf.',
    'Boil the rice and serve with the stew.',
  ], true),
  r('Ji Mmiri Oku (Yam in Pepper Soup)', 'South-East', ANYTIME, 'moderate', 45, [
    [YAM, 250], [CATFISH_DRY, 40], [SOUP_SPICE, 0.125], [SCENT, 5], [PEPPER, 20], [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the smoked fish with pepper, onions, pepper soup spice and crayfish for 10 minutes.',
    'Add the diced yam and cook until soft and the broth thickens.',
    'Finish with scent leaf.',
  ]),
  r('Ede Ofe (Cocoyam Porridge) with Smoked Fish', 'South-East', ANYTIME, 'budget', 50, [
    ['Cocoyam (Ede / Ede Ofe)', 250], [PALM, 25], [CATFISH_DRY, 35], [UGU, 50], [PEPPER, 20], [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the cocoyam until very soft and mash lightly.',
    'Add palm oil, pepper, onions, crayfish, smoked fish and seasoning; simmer 10 minutes.',
    'Stir in the sliced ugu and cook 3 minutes.',
  ], true),
  r('Nkwobi-Style Ponmo in Palm Oil Sauce', 'South-East', ['Lunch', 'Dinner'], 'moderate', 40, [
    ['Ponmo (Cow Skin)', 150], [PALM, 35], [PEPPER, 25], [ONION, 25], [CRAY, 5], [SCENT, 5], [CUBE, 0.5],
  ], [
    'Boil the ponmo with onions and seasoning until soft; cut into chunks.',
    'Warm the palm oil, stir in ground pepper and crayfish into a thick sauce.',
    'Toss the ponmo in the sauce, top with sliced onions and scent leaf.',
  ]),
  // Yoruba
  r('Ikokore-Style Yam Porridge with Smoked Fish', 'South-West', LD, 'moderate', 55, [
    [YAM, 250], [CATFISH_DRY, 40], [PALM, 25], [PEPPER, 30], [ONION, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Grate or finely dice the yam and mix with water into a loose batter.',
    'Boil pepper, onions, palm oil, crayfish, smoked fish and seasoning for 10 minutes.',
    'Drop in spoonfuls of the yam and simmer without stirring for 20 minutes, then stir gently.',
  ], true),
  r('Ekuru (Steamed Beans) & Pepper Sauce', 'South-West', ANYTIME, 'budget', 60, [
    [BEANS_DRUM, 100], [PEPPER, 40], [ONION, 20], [PALM, 25], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Soak, peel and grind the beans to a thick paste without adding much water.',
    'Wrap in leaves or tins and steam for 40 minutes until firm.',
    'Fry onions and ground pepper in palm oil with crayfish and seasoning; serve over the ekuru.',
  ], true),
  r('Moin Moin & Eko', 'South-West', B, 'moderate', 70, [
    [BEANS_DRUM, 80], [PEPPER, 25], [ONION, 15], [VEG_OIL, 20], [CRAY, 5], [EGG, 0.5], [MAIZE_FLOUR, 50], [SUGAR, 5],
  ], [
    'Make moin moin: grind peeled beans with pepper and onions, add oil and crayfish, and steam in wraps with egg.',
    'Cook the maize flour into a thick pap with a little sugar and wrap to set (eko).',
    'Serve the moin moin with the eko.',
  ], true),
  r('Efo Elegusi & Amala', 'South-West', NOON, 'moderate', 50, [
    [AMALA, 100], ['Efo Shoko / Tete (Spinach)', 120], [EGUSI, 20], [PALM, 25], [PEPPER, 30], [ONION, 15], [CRAY, 5],
    [CATFISH_DRY, 30], [CUBE, 0.5],
  ], [
    'Fry onions and pepper in palm oil, add the egusi paste in clumps and cook 10 minutes.',
    'Add crayfish, smoked fish and seasoning, then the washed efo; cook 3 minutes.',
    'Stir amala flour into hot water until smooth and serve with the soup.',
  ], true),
  r('Ila Alasepo (Okro Stew) & Amala', 'South-West', NOON, 'moderate', 45, [
    [AMALA, 100], ['Fresh Okro', 100], [PALM, 25], [PEPPER, 25], [ONION, 15], ['Ponmo (Cow Skin)', 40], [CATFISH_DRY, 30],
    ['Locust Beans (Iru / Dawadawa)', 5], [CUBE, 0.5],
  ], [
    'Fry onions, pepper and iru in palm oil for 10 minutes.',
    'Add the ponmo, smoked fish and seasoning with a little water; simmer 10 minutes.',
    'Add the chopped okro and cook 5 minutes; serve with amala made with hot water.',
  ]),
  // Niger Delta and Efik / Ibibio
  r('Onunu (Mashed Yam & Plantain) with Fish Sauce', 'South-South', ANYTIME, 'moderate', 45, [
    [YAM, 150], ['Unripe Plantain', 1.5], [PALM, 25], [CATFISH_DRY, 35], [PEPPER, 25], [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the yam and unripe plantain until soft and mash together with a little palm oil.',
    'Fry onions and pepper in palm oil, add the smoked fish, crayfish and seasoning.',
    'Serve the sauce with the mash.',
  ]),
  r('Fisherman Soup & Boiled Plantain', 'South-South', LD, 'rich', 50, [
    ['Unripe Plantain', 2], [CAT, 120], [PALM, 25], ['Periwinkle (Shelled)', 20], [PEPPER, 25], [ONION, 15], [SCENT, 5], [CRAY, 5],
    [CUBE, 0.5],
  ], [
    'Boil the unripe plantain until soft.',
    'Boil pepper, onions, palm oil and seasoning with water for 10 minutes; add the catfish and periwinkle.',
    'Cook gently 15 minutes, add scent leaf and serve with the plantain.',
  ]),
  r('Ekpang Nkukwo-Style Cocoyam & Ugu', 'South-South', LD, 'moderate', 60, [
    ['Cocoyam (Ede / Ede Ofe)', 250], [UGU, 80], [PALM, 30], [CATFISH_DRY, 35], ['Periwinkle (Shelled)', 15], [PEPPER, 20],
    [ONION, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Grate the cocoyam and mix with a little water and salt.',
    'Wrap spoonfuls in ugu leaves and arrange in a pot with palm oil, pepper, onions, crayfish, smoked fish and periwinkle.',
    'Add a little water and simmer on low heat for 40 minutes.',
  ]),
  r('Afia Efere (Efik White Soup) & Poundo Yam', 'South-South', NOON, 'rich', 50, [
    [POUNDO, 120], [CAT, 120], [SOUP_SPICE, 0.125], [SCENT, 5], ['Periwinkle (Shelled)', 15], [PEPPER, 15], [ONION, 15], [CRAY, 5],
    [CUBE, 0.5],
  ], [
    'Boil the catfish with onions, seasoning and pepper soup spice for 10 minutes.',
    'Add the periwinkle, crayfish and pepper and simmer 10 minutes; finish with scent leaf.',
    'Stir poundo flour into boiling water until smooth and serve with the soup.',
  ]),
  // Cheap everyday dishes so a small budget can stay under the repeat caps
  r('Eko & Akara', 'South-West', B, 'budget', 40, [
    [MAIZE_FLOUR, 60], [SUGAR, 5], [BEANS_DRUM, 60], [PEPPER, 15], [ONION, 15], [VEG_OIL, 25], [CUBE, 0.5],
  ], [
    'Cook the maize flour into a thick pap with a little sugar, scoop into wraps and leave to set (eko).',
    'Soak and peel the beans, blend thick with pepper and onions and whisk until light; add salt.',
    'Fry spoonfuls in hot oil until golden and serve with the eko.',
  ]),
  r('Bread & Tea', 'Nationwide', B, 'budget', 10, [
    [BREAD, 120], ['Tea Bags (Lipton, 25-Pack)', 1], [SUGAR, 10], [MILK, 20],
  ], [
    'Brew the tea and add the milk and sugar.',
    'Serve with sliced Agege bread.',
  ]),
  r('Boiled Yam & Pepper Sauce', 'South-West', ANYTIME, 'budget', 35, [
    [YAM, 200], [PEPPER, 30], [ONION, 15], [PALM, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Peel the yam, cut into slices and boil with salt until soft.',
    'Fry onions and ground pepper in palm oil with crayfish and seasoning until the oil floats.',
    'Serve the sauce over the yam.',
  ]),
  r('Boiled Sweet Potato & Pepper Sauce', 'Nationwide', ANYTIME, 'budget', 30, [
    ['Sweet Potatoes', 250], [PEPPER, 30], [ONION, 15], [PALM, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Peel the sweet potatoes, cut into chunks and boil with a pinch of salt until soft.',
    'Fry onions and ground pepper in palm oil with crayfish and seasoning until the oil floats.',
    'Serve the sauce with the sweet potato.',
  ]),
  r('White Rice & Plain Tomato Stew', 'Nationwide', LD, 'budget', 35, [
    [RICE, 120], [TOMATO, 120], [ONION, 25], [VEG_OIL, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the rice with a pinch of salt until fluffy.',
    'Simmer blended tomatoes, pepper and onions in oil until the oil floats; season with crayfish and seasoning.',
    'Serve the rice with the stew.',
  ], true),
  r('Moin Moin & White Rice', 'South-West', LD, 'budget', 70, [
    [BEANS_DRUM, 80], [RICE, 100], [PEPPER, 25], [ONION, 15], [VEG_OIL, 15], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Soak and peel the beans, then blend smooth with pepper and onions; mix in oil, crayfish and seasoning.',
    'Pour into wraps or tins and steam for 45 minutes until firm.',
    'Boil the rice until fluffy and serve with the moin moin.',
  ], true),
  r('Pepper-Fried Spaghetti', 'Nationwide', ANYTIME, 'budget', 20, [
    [SPAG, 100], [TOMATO, 50], [PEPPER, 20], [ONION, 15], [VEG_OIL, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the spaghetti until just soft and drain.',
    'Fry onions, tomatoes and pepper in oil until the water dries; add crayfish and seasoning.',
    'Toss in the spaghetti and fry 3 minutes.',
  ]),
  r('Plain Jollof Rice', 'Nationwide', LD, 'budget', 45, [
    [RICE, 120], [TOMATO, 80], [PASTE, 10], [PEPPER, 25], [ONION, 20], [VEG_OIL, 20], [CURRY, 0.1], [CUBE, 0.5],
  ], [
    'Blend the tomatoes and pepper; fry with onions, tomato paste and oil until the oil floats.',
    'Add water, curry, thyme and seasoning, then the washed rice.',
    'Cover and cook on low heat until the rice is soft.',
  ], true),
  r('Rice & Beans with Pepper Stew', 'Nationwide', LD, 'budget', 50, [
    [RICE, 80], [OLOYIN, 50], [TOMATO, 60], [PEPPER, 30], [ONION, 20], [VEG_OIL, 20], [CRAY, 5], [CUBE, 0.5],
  ], [
    'Boil the beans until half done, add the washed rice and cook together until soft.',
    'Blend tomatoes and pepper; fry with onions in oil until the oil floats, then add crayfish and seasoning.',
    'Serve the rice and beans with the stew.',
  ], true),
  // Cheap lunch and dinner dishes with a real protein (DR7), for 2 people at Mile 1 prices.
  r('Sardine Stew & White Rice', 'Nationwide', LD, 'budget', 35, [
    [RICE, 110], ['Sardines (Tin)', 60], [TOMATO, 80], [PEPPER, 20], [ONION, 15], [VEG_OIL, 15], [CUBE, 0.5],
  ], [
    'Boil the rice with a pinch of salt until fluffy.',
    'Fry onions, blended tomatoes and pepper in oil until the oil floats; season.',
    'Flake in the sardines with their oil, simmer 3 minutes and serve over the rice.',
  ], true),
  r('Beans & Fried Titus (Ewa ati Eja)', 'South-West', LD, 'budget', 60, [
    [OLOYIN, 90], [TITUS, 50], [PALM, 15], [PEPPER, 25], [ONION, 15], [VEG_OIL, 10], [CUBE, 0.5],
  ], [
    'Boil the beans until soft and mash a little.',
    'Fry onions and pepper in palm oil, stir into the beans and season.',
    'Season and fry the titus until crisp; serve on the beans.',
  ], true),
  r('Chicken Stew & White Rice', 'Nationwide', LD, 'budget', 50, [
    [RICE, 110], [CHICKEN, 80], [TOMATO, 80], [PEPPER, 25], [ONION, 20], [VEG_OIL, 20], [CURRY, 0.1], [CUBE, 0.5],
  ], [
    'Season and boil the chicken with onion, curry and thyme; keep the stock.',
    'Fry the chicken briefly, then fry blended tomatoes and pepper in the oil until it floats; add the stock.',
    'Simmer the chicken in the stew and serve with boiled rice.',
  ], true),
  r('Ofada Rice & Ofada Stew with Boiled Egg', 'South-West', LD, 'budget', 55, [
    ['Ofada Rice (Local)', 110], [EGG, 1], [PEPPER, 40], [ONION, 20], [PALM, 20], ['Locust Beans (Iru / Dawadawa)', 5], [CUBE, 0.5],
  ], [
    'Wash and boil the ofada rice until soft.',
    'Bleach the palm oil briefly, fry onions, blended pepper and iru, and season.',
    'Boil the eggs, peel and add to the stew; serve with the rice.',
  ]),
  r('Egg Stew & Boiled Plantain', 'Nationwide', LD, 'budget', 30, [
    ['Unripe Plantain', 1], [EGG, 1.5], [TOMATO, 70], [PEPPER, 15], [ONION, 15], [VEG_OIL, 15], [CUBE, 0.3],
  ], [
    'Peel and boil the plantain until soft.',
    'Fry onions, tomatoes and pepper in oil until thick; season.',
    'Stir in the beaten eggs until just set and serve with the plantain.',
  ]),
  r('Sardine Jollof Rice', 'Nationwide', LD, 'budget', 45, [
    [RICE, 110], ['Sardines (Tin)', 50], [TOMATO, 60], [PASTE, 10], [PEPPER, 20], [ONION, 15], [VEG_OIL, 15], [CURRY, 0.1], [CUBE, 0.5],
  ], [
    'Fry onions, tomato paste, blended tomatoes and pepper in oil until the oil floats.',
    'Add water, curry, thyme, seasoning and the washed rice; cook covered on low heat.',
    'Fold in the flaked sardines when the rice is nearly done.',
  ], true),
  r('Boiled Yam & Titus Pepper Sauce', 'South-West', LD, 'budget', 35, [
    [YAM, 200], [TITUS, 50], [PEPPER, 30], [ONION, 15], [PALM, 15], [CUBE, 0.5],
  ], [
    'Peel, slice and boil the yam with salt until soft.',
    'Fry the titus pieces, then fry onions and pepper in palm oil and season.',
    'Stir the fish into the sauce and serve over the yam.',
  ]),
  r('Jollof Spaghetti & Boiled Egg', 'Nationwide', LD, 'budget', 30, [
    [SPAG, 100], [EGG, 1], [TOMATO, 50], [PASTE, 5], [PEPPER, 20], [ONION, 15], [VEG_OIL, 15], [CUBE, 0.5],
  ], [
    'Fry onions, tomato paste, tomatoes and pepper in oil until the oil floats; add water and season.',
    'Break in the spaghetti and cook in the sauce until soft and dry.',
    'Serve with a boiled egg.',
  ]),
  r('Moin Moin & Boiled Yam', 'South-West', LD, 'budget', 70, [
    [BEANS_DRUM, 80], [YAM, 150], [PEPPER, 25], [ONION, 15], [VEG_OIL, 15], [CUBE, 0.5],
  ], [
    'Soak and peel the beans, blend smooth with pepper and onions, then mix in oil and seasoning.',
    'Steam in wraps or tins for 45 minutes until firm.',
    'Boil the yam with salt and serve with the moin moin.',
  ], true),
  r('Egg Fried Rice', 'Nationwide', LD, 'budget', 35, [
    [RICE, 110], [EGG, 1.5], ['Carrots', 30], ['Green Beans', 20], [ONION, 15], [VEG_OIL, 20], [CURRY, 0.1], [CUBE, 0.5],
  ], [
    'Parboil the rice with curry and seasoning until just done.',
    'Scramble the eggs in oil, then fry the onions, carrots and green beans.',
    'Toss in the rice and fry together for 5 minutes.',
  ]),
  r('Boiled Ripe Plantain & Egg Sauce', 'South-West', B, 'budget', 25, [
    [DODO, 1], [EGG, 1], [TOMATO, 40], [PEPPER, 10], [ONION, 10], [VEG_OIL, 10], [CUBE, 0.25],
  ], [
    'Boil the ripe plantain until tender.',
    'Fry the onions, tomatoes and pepper in a little oil, then stir in the beaten egg until set.',
    'Serve the egg sauce with the boiled plantain.',
  ]),
  r('Akara & Ripe Plantain', 'South-West', B, 'budget', 35, [
    [DODO, 1], [BEANS_DRUM, 50], [PEPPER, 10], [ONION, 10], [VEG_OIL, 15],
  ], [
    'Peel and fry or roast the ripe plantain until tender.',
    'Soak and peel the beans, blend with pepper and onion, then whisk until light.',
    'Fry spoonfuls of the bean batter until golden and serve with the plantain.',
  ]),  r('Rice & Beans with Tomato Sauce', 'South-West', LD, 'budget', 35, [
    ['Rice (Local / Long Grain)', 150], ['Honey Beans (Oloyin)', 60], [TOMATO, 40],
    [PEPPER, 10], [ONION, 10], [VEG_OIL, 15], [CUBE, 0.25],
  ], [
    'Rinse and cook the rice and beans until tender.',
    'Fry onions, tomatoes and pepper in a little oil, then season.',
    'Serve the rice and beans with the tomato sauce.',
  ]),];

/** Which home cuisine a dish belongs to; dishes eaten everywhere are left out. Stored in catalog_recipes.cuisine. */
export const CUISINE_OF: Record<string, string> = {
  'Efo Riro & Poundo Yam with Ponmo & Smoked Fish': 'Yoruba', 'Gbegiri, Ewedu & Amala with Ponmo': 'Yoruba',
  'Ewa Agoyin & Agege Bread': 'Yoruba', 'Akara & Agege Bread': 'Yoruba', 'Ofada Rice & Ayamase-Style Pepper Sauce': 'Yoruba',
  'Adalu (Beans & Sweet Corn Porridge)': 'Yoruba', 'Beans Porridge & Agege Bread': 'Yoruba',
  'Yam & Beans Porridge (Ewa ati Isu)': 'Yoruba', 'Efo Riro & Eba (Garri)': 'Yoruba', 'Ogbono Soup & Amala with Ponmo': 'Yoruba',
  'Ikokore-Style Yam Porridge with Smoked Fish': 'Yoruba', 'Ekuru (Steamed Beans) & Pepper Sauce': 'Yoruba',
  'Moin Moin & Eko': 'Yoruba', 'Efo Elegusi & Amala': 'Yoruba', 'Ila Alasepo (Okro Stew) & Amala': 'Yoruba',
  'Ogbono Soup & Eba with Beef': 'Igbo', 'Oha Soup & Fufu': 'Igbo', 'Bitterleaf Soup (Ofe Onugbu) & Fufu': 'Igbo',
  'Abacha (African Salad) with Smoked Fish': 'Igbo', 'Unripe Plantain Porridge with Smoked Fish': 'Igbo',
  'Boiled Yam & Garden Egg Sauce': 'Igbo', 'Ofe Nsala (White Soup) & Poundo Yam': 'Igbo', 'Ofe Egusi & Akpu (Fufu)': 'Igbo',
  'Ofe Akwu (Palm Fruit Stew) & Rice': 'Igbo', 'Ji Mmiri Oku (Yam in Pepper Soup)': 'Igbo',
  'Ede Ofe (Cocoyam Porridge) with Smoked Fish': 'Igbo', 'Nkwobi-Style Ponmo in Palm Oil Sauce': 'Igbo',
  'Tuwo Masara & Miyan Kuka': 'Hausa', 'Wara Stew & White Rice': 'Hausa', 'Fura da Nono': 'Hausa', 'Kosai & Koko': 'Hausa',
  'Waina (Rice Cakes) with Yaji': 'Hausa', 'Masa & Miyan Taushe': 'Hausa', 'Tuwo Shinkafa & Miyan Kuka': 'Hausa',
  'Tuwo Shinkafa & Miyan Taushe': 'Hausa', 'Dan Wake with Yaji & Oil': 'Hausa', 'Dambu Shinkafa (Shredded Rice) with Veg': 'Hausa',
  'Shinkafa da Wake (Rice & Beans) with Mai & Yaji': 'Hausa',
  'Banga Soup & Starch with Catfish': 'Niger Delta', 'Ukodo (Yam & Goat Meat Pepper Soup)': 'Niger Delta',
  'Banga Rice with Catfish': 'Niger Delta', 'Onunu (Mashed Yam & Plantain) with Fish Sauce': 'Niger Delta',
  'Fisherman Soup & Boiled Plantain': 'Niger Delta',
  'Eko & Akara': 'Yoruba', 'Moin Moin & White Rice': 'Yoruba', 'Boiled Yam & Pepper Sauce': 'Yoruba',
  'Beans & Fried Titus (Ewa ati Eja)': 'Yoruba', 'Ofada Rice & Ofada Stew with Boiled Egg': 'Yoruba',
  'Boiled Yam & Titus Pepper Sauce': 'Yoruba', 'Moin Moin & Boiled Yam': 'Yoruba',
  'Afang Soup & Fufu': 'Efik / Ibibio', 'Edikang Ikong & Poundo Yam': 'Efik / Ibibio',
  'Ekpang Nkukwo-Style Cocoyam & Ugu': 'Efik / Ibibio', 'Afia Efere (Efik White Soup) & Poundo Yam': 'Efik / Ibibio',
};

/** Plain rice-and-stew dishes (catalog_recipes.staple): the planner allows these up to 10 times in 30 days. */
export const STAPLE_DISHES = new Set([
  'White Rice & Tomato Stew with Fried Titus', 'Jollof Rice & Boiled Egg', 'White Rice & Plain Tomato Stew', 'Plain Jollof Rice',
]);

/**
 * The starter set as database rows (what the seed migration inserts, and what
 * the tests load through applyCatalog). Ids are stable so re-seeding is safe.
 */
export function starterCatalogRows(): { foods: CatalogFoodRow[]; recipes: CatalogRecipeRow[] } {
  const stamp = '2026-12-01T00:00:00.000Z';
  const foods: CatalogFoodRow[] = STARTER_FOODS.map((x, i) => ({
    id: `00000000-0000-4000-a000-${String(i + 1).padStart(12, '0')}`,
    ownerId: null,
    status: 'approved',
    name: x.name,
    localAliases: x.aliases,
    category: x.category,
    defaultUnit: x.unit,
    supportedUnits: [x.unit],
    unitMultipliers: { [x.unit]: 1 },
    allergenTags: x.allergens,
    dietaryExclusion: x.excludedFor,
    foodGroups: x.groups,
    shelfLifeDays: x.shelfLifeDays,
    priceMin: x.priceMin,
    priceMax: x.priceMax,
    notes: null,
    reviewNote: null,
    reviewedAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  const allFoods = [...coreFoods(), ...foods.map(foodFromRow)];
  const recipes: CatalogRecipeRow[] = STARTER_RECIPES.map((x, i) => {
    const ingredients = x.ingredients.map(([name, amount]) => {
      const food = allFoods.find((a) => a.name === name);
      const size = STARTER_SIZE[name];
      if (!food || !size) throw new Error(`${x.name}: unknown food or size for ${name}`);
      return { itemName: name, baseQty: Math.round((amount / size) * 10000) / 10000, unit: food.defaultUnit };
    });
    const tags = deriveRecipeTags(ingredients.map((g) => g.itemName), allFoods);
    return {
      id: `00000000-0000-4000-b000-${String(i + 1).padStart(12, '0')}`,
      ownerId: null,
      status: 'approved',
      name: x.name,
      periods: x.periods,
      baseServings: 1,
      ingredients,
      cookingSteps: x.steps,
      dietTags: tags.dietTags,
      allergenTags: tags.allergenTags,
      dislikeTags: x.dislikeTags ?? [],
      budgetTier: x.budgetTier,
      prepMinutes: x.prepMinutes,
      batchFriendly: x.batchFriendly,
      region: x.region,
      cuisine: CUISINE_OF[x.name] ?? null,
      staple: STAPLE_DISHES.has(x.name),
      notes: null,
      reviewNote: null,
      reviewedAt: stamp,
      createdAt: stamp,
      updatedAt: stamp,
    };
  });
  return { foods, recipes };
}
