export type ThemeId =
  | 'chowkart-original'
  | 'forest'
  | 'sunset'
  | 'berry'
  | 'ocean'
  | 'lavender'
  | 'monochrome'
  | 'custom';

export type DietType = 'none' | 'vegetarian' | 'vegan' | 'pescatarian' | 'halal';

export type CookingStyle = 'all' | 'quick' | 'batch';

export type PriceVerificationStatus =
  | 'Sample Price'
  | 'Community Unverified'
  | 'Verified Price'
  | 'Partner Supermarket';

export type GroceryCategory =
  | 'Grains & Staples'
  | 'Vegetables'
  | 'Proteins'
  | 'Oils & Seasonings'
  | 'Fruits'
  | 'Other Essentials';

export type MealPeriod = 'Breakfast' | 'Lunch' | 'Dinner';

export interface ThemeMeta {
  id: Exclude<ThemeId, 'custom'>;
  name: string;
  subtitle: string;
  swatches: [string, string, string, string];
}

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  themePreference: ThemeId;
  customThemeColor?: string | null;
  locationState: string;
  locationCity: string;
  locationArea: string;
  preferredMarketId: string;
  preferredMarketName: string;
  householdAdults: number;
  householdChildren: number;
  /** Each child's age in years (0-17), first child first. Shorter than householdChildren when some are unset. */
  householdChildAges?: number[];
  defaultBudgetNgn: number;
  defaultDurationDays: number;
  defaultSelectedDays?: string[];
  pantryItems: string[];
  allergies: string[];
  dislikes: string[];
  dietType: DietType;
  homeCuisines?: string[];
  includeHomeCuisines?: boolean;
  healthConditions?: string[];
  /** How they usually cook; new plans start from it (profiles.default_cooking_style). */
  defaultCookingStyle?: CookingStyle;
  foodNotes: string;
  onboardingCompleted: boolean;
  deletionRequested?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Market {
  id: string;
  name: string;
  type: 'Open Market' | 'Supermarket' | 'Mini-Mart';
  state: string;
  city: string;
  area: string;
  address?: string;
  partnerStatus?: 'Partnered' | 'Pending' | 'Baseline';
  isVerified: boolean;
  verifiedVendorsCount: number;
  lastUpdated: string;
}

export interface FoodCatalogItem {
  id: string;
  name: string;
  localAliases: string[];
  category: GroceryCategory;
  defaultUnit: string;
  supportedUnits: string[];
  unitMultipliers: Record<string, number>;
  allergenTags: string[];
  dietaryExclusion: DietType[];
  shelfLifeDays: number;
}

export interface MarketVendor {
  id: string;
  marketId: string;
  name: string;
  stallLocation: string;
  specialty: string;
  phone?: string | null;
  isVerified: boolean;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
}

export interface MarketPrice {
  id: string;
  marketId: string;
  marketName: string;
  locationArea: string;
  foodItemName: string;
  category: GroceryCategory;
  unit: string;
  priceMin: number;
  priceMax: number;
  previousPriceAvg?: number | null;
  priceTrend: 'stable' | 'increased' | 'reduced';
  verificationStatus: PriceVerificationStatus;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  submittedBy?: string | null;
  approvedBy?: string | null;
  approvedAt?: string | null;
  sourceLabel: string;
  recordedAt: string;
}

export interface PriceContribution {
  id: string;
  submittedByUid: string;
  marketName: string;
  locationArea: string;
  itemName: string;
  category: GroceryCategory;
  unit: string;
  priceMin: number;
  priceMax: number;
  dateObserved: string;
  notes?: string;
  moderationStatus: 'pending' | 'approved' | 'rejected' | 'flagged';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MealIngredientSpec {
  itemName: string;
  baseQty: number;
  unit: string;
}

export interface MealTemplate {
  id: string;
  name: string;
  periods: MealPeriod[];
  baseServings: number;
  ingredients: MealIngredientSpec[];
  cookingSteps: string[];
  dietTags: DietType[];
  allergenTags: string[];
  dislikeTags: string[];
  budgetTier: 'budget' | 'moderate' | 'rich';
  prepMinutes?: number;
  batchFriendly?: boolean;
  imagePath?: string;
  /** The home cuisine this dish belongs to (see lib/cuisines.ts); unset for everyday dishes eaten everywhere. */
  cuisine?: string;
  /** Plain rice-and-stew staple: the planner allows these more often than other dishes (10 vs 7 in 30 days). */
  staple?: boolean;
  /** The signed-in user's own (unpublished) recipe: the planner tries these first. */
  ownRecipe?: boolean;
}

export interface Plan {
  id: string;
  userId: string;
  title: string;
  totalBudget: number;
  durationDays: number;
  selectedDays: string[];
  householdAdults: number;
  householdChildren: number;
  locationArea: string;
  marketId: string;
  marketName: string;
  dietType: DietType;
  allergies: string[];
  dislikes: string[];
  pantryItems: string[];
  status: 'active' | 'archived' | 'completed';
  estimatedMinTotal: number;
  estimatedMaxTotal: number;
  actualSpentTotal: number;
  itemCount: number;
  purchasedCount: number;
  /** Budget strategy the plan was built with; unset on plans saved before it was stored. */
  focusMode?: PlanFocusMode;
  /** Cooking rhythm the plan was built with. */
  cookingStyle?: CookingStyle;
  /** Meals cooked each day; unset or empty means breakfast, lunch and dinner. */
  mealPeriods?: MealPeriod[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PlanFocusMode = 'balanced' | 'stretch_budget' | 'high_protein' | 'quick_student';

export interface GroceryItem {
  id: string;
  planId: string;
  userId: string;
  name: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  unitPriceMin: number;
  unitPriceMax: number;
  lineTotalMin: number;
  lineTotalMax: number;
  priceSource: PriceVerificationStatus;
  priceUpdatedAt: string;
  isPurchased: boolean;
  actualPaid: number | null;
  linkedMealIds: string[];
  isCustom?: boolean;
}

export interface PlannedMeal {
  id: string;
  planId: string;
  userId: string;
  dayIndex: number;
  dayLabel: string;
  period: MealPeriod;
  name: string;
  /** The recipe's id (db_… for catalogue rows); meals saved before this existed have none. */
  recipeId?: string | null;
  servings: number;
  ingredients: string[];
  pantryIngredients: string[];
  neededIngredients: string[];
  estimatedCostMin: number;
  estimatedCostMax: number;
  cookingSteps: string[];
  tags: string[];
  /** When the meal was marked as cooked (its ingredients then came out of kitchen stock). */
  cookedAt?: string | null;
  /** What cooking took from kitchen stock, so it can be put back. */
  stockDeductions?: Array<{ stockId: string; quantity: number }>;
}

export interface BudgetRescueOption {
  id: string;
  title: string;
  description: string;
  estimatedSavingsMin: number;
  estimatedSavingsMax: number;
  actionType: 'swap_proteins' | 'reduce_days' | 'reduce_meals' | 'raise_budget' | 'switch_market' | 'student_staples';
  payload: Record<string, unknown>;
}

export interface ProposedChowieAction {
  id: string;
  type:
    | 'propose_add_grocery_item'
    | 'propose_remove_grocery_item'
    | 'propose_replace_grocery_item'
    | 'propose_adjust_quantity'
    | 'propose_swap_meal'
    | 'propose_adjust_meal_servings'
    | 'propose_regenerate_plan';
  payload: Record<string, unknown>;
}

export interface ChowieThread {
  id: string;
  userId: string;
  title: string;
  planId?: string | null;
  messageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChowieMessage {
  id: string;
  threadId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  actionStatus?: 'none' | 'pending' | 'applied' | 'dismissed';
  proposedActions?: ProposedChowieAction[];
  createdAt?: unknown;
}
