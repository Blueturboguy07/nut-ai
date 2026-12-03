/**
 * The sources of every piece of health information in the app (App Store
 * Guideline 1.4.1, rejection of 0.1.9 on Dec 1 2026: "Include citations in
 * the app of the sources of the recommendations or information, such as links
 * to those sources. The citations to the sources should be easy for the user
 * to find.").
 *
 * The rules:
 *
 *   - A topic cites the formula or the numbers the CODE uses (packages/goals,
 *     packages/totals, src/exercise/met.ts), never a formula the app does not
 *     use. When a number is the app's own choice and no source gives it, the
 *     topic says so in its own words ("Nut AI's own rule").
 *   - Every source has a stable https link (PubMed, a .gov site, the
 *     publisher). scripts/check-source-urls.mjs opens each one.
 *   - Every screen that shows a health number or a health statement has a
 *     "Sources" link (src/components/SourcesLink.tsx) that opens app/sources.tsx
 *     with the topics of that screen first: one tap to the citation, a second
 *     tap opens the source page. Profile → Sources lists all of them.
 *
 * Pure: no React Native imports, so health-sources.test.ts runs it in node.
 */

export type SourceId =
  | 'mifflin-1990'
  | 'activity-factors'
  | 'wishnofsky-1958'
  | 'hall-2011'
  | 'cdc-losing-weight'
  | 'helms-2014'
  | 'harvard-calorie-floor'
  | 'issn-protein-2017'
  | 'nasem-dri-2005'
  | 'fao-food-energy-2003'
  | 'cdc-bmi-categories'
  | 'cdc-bmi-about'
  | 'orsama-2014'
  | 'usda-fdc'
  | 'compendium-2024'
  | 'compendium-2011'

export interface Source {
  id: SourceId
  /** The citation as the app shows it: authors or publisher, title, journal, year. */
  citation: string
  /** A stable https link that opens the source. */
  url: string
}

export type TopicId =
  | 'resting-calories'
  | 'activity'
  | 'calorie-target'
  | 'pace'
  | 'calorie-floor'
  | 'macros'
  | 'bmi'
  | 'weight-trend'
  | 'adaptive-target'
  | 'food-values'
  | 'exercise'

export interface HealthTopic {
  id: TopicId
  /** A short name, as on the screen. */
  title: string
  /** What the app does or says, in plain words, with the numbers it uses. */
  statement: string
  sources: readonly SourceId[]
}

/** The screens that show health numbers or health statements, each with a Sources link. */
export type SourceScreen =
  | 'plan'
  | 'home'
  | 'progress'
  | 'profile'
  | 'edit-goals'
  | 'log-weight'
  | 'desired-weight'
  | 'onboarding'
  | 'food'
  | 'result'
  | 'exercise'

export const SOURCES: Readonly<Record<SourceId, Source>> = {
  'mifflin-1990': {
    id: 'mifflin-1990',
    citation:
      'Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr. 1990;51(2):241-247.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/2305711/',
  },
  'activity-factors': {
    id: 'activity-factors',
    citation: 'TO VERIFY',
    url: 'https://example.invalid/',
  },
  'wishnofsky-1958': {
    id: 'wishnofsky-1958',
    citation: 'Wishnofsky M. Caloric equivalents of gained or lost weight. Am J Clin Nutr. 1958;6(5):542-546.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/13594881/',
  },
  'hall-2011': {
    id: 'hall-2011',
    citation: 'TO VERIFY',
    url: 'https://example.invalid/',
  },
  'cdc-losing-weight': {
    id: 'cdc-losing-weight',
    citation: 'Centers for Disease Control and Prevention (CDC). Losing Weight.',
    url: 'https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html',
  },
  'helms-2014': {
    id: 'helms-2014',
    citation:
      'Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr. 2014;11:20.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/24864135/',
  },
  'harvard-calorie-floor': {
    id: 'harvard-calorie-floor',
    citation: 'TO VERIFY',
    url: 'https://example.invalid/',
  },
  'issn-protein-2017': {
    id: 'issn-protein-2017',
    citation:
      'Jäger R, Kerksick CM, Campbell BI, et al. International Society of Sports Nutrition Position Stand: protein and exercise. J Int Soc Sports Nutr. 2017;14:20.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28642676/',
  },
  'nasem-dri-2005': {
    id: 'nasem-dri-2005',
    citation:
      'Institute of Medicine (National Academies). Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids. Washington, DC: The National Academies Press; 2005.',
    url: 'https://doi.org/10.17226/10490',
  },
  'fao-food-energy-2003': {
    id: 'fao-food-energy-2003',
    citation:
      'Food and Agriculture Organization of the United Nations (FAO). Food energy – methods of analysis and conversion factors. FAO Food and Nutrition Paper 77. Rome; 2003.',
    url: 'https://www.fao.org/4/y5022e/y5022e00.htm',
  },
  'cdc-bmi-categories': {
    id: 'cdc-bmi-categories',
    citation: 'Centers for Disease Control and Prevention (CDC). Adult BMI Categories.',
    url: 'https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html',
  },
  'cdc-bmi-about': {
    id: 'cdc-bmi-about',
    citation: 'TO VERIFY',
    url: 'https://example.invalid/',
  },
  'orsama-2014': {
    id: 'orsama-2014',
    citation: 'TO VERIFY',
    url: 'https://example.invalid/',
  },
  'usda-fdc': {
    id: 'usda-fdc',
    citation:
      'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central: Foundation Foods (release April 2026) and SR Legacy (April 2018).',
    url: 'https://fdc.nal.usda.gov/',
  },
  'compendium-2024': {
    id: 'compendium-2024',
    citation: 'TO VERIFY',
    url: 'https://example.invalid/',
  },
  'compendium-2011': {
    id: 'compendium-2011',
    citation:
      'Ainsworth BE, Haskell WL, Herrmann SD, et al. 2011 Compendium of Physical Activities: a second update of codes and MET values. Med Sci Sports Exerc. 2011;43(8):1575-1581.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/21681120/',
  },
}

export const HEALTH_TOPICS: readonly HealthTopic[] = [
  {
    id: 'resting-calories',
    title: 'Calories your body uses at rest',
    statement:
      'Mifflin-St Jeor equation: 10 × weight (kg) + 6.25 × height (cm) − 5 × age (years), then +5 for men and −161 for women. For "Other", Nut AI uses −78, the middle of the two; no study gives this value.',
    sources: ['mifflin-1990'],
  },
  {
    id: 'activity',
    title: 'Activity level',
    statement: 'TO VERIFY',
    sources: ['activity-factors'],
  },
  {
    id: 'calorie-target',
    title: 'Daily calorie target',
    statement:
      'Your daily target = calories at rest × activity factor, minus (to lose) or plus (to gain) the calories of your chosen pace. Nut AI counts 1 lb of body weight as 3,500 kcal. This rule is a simplification: real weight change is usually slower over time.',
    sources: ['wishnofsky-1958', 'hall-2011'],
  },
  {
    id: 'pace',
    title: 'Pace of weight change',
    statement: 'TO VERIFY',
    sources: ['cdc-losing-weight', 'helms-2014'],
  },
  {
    id: 'calorie-floor',
    title: 'Lowest calorie target',
    statement: 'TO VERIFY',
    sources: ['harvard-calorie-floor'],
  },
  {
    id: 'macros',
    title: 'Protein, fat and carbs targets',
    statement: 'TO VERIFY',
    sources: ['issn-protein-2017', 'nasem-dri-2005', 'fao-food-energy-2003'],
  },
  {
    id: 'bmi',
    title: 'Body mass index (BMI)',
    statement: 'TO VERIFY',
    sources: ['cdc-bmi-categories', 'cdc-bmi-about'],
  },
  {
    id: 'weight-trend',
    title: 'Weight trend',
    statement: 'TO VERIFY',
    sources: ['orsama-2014'],
  },
  {
    id: 'adaptive-target',
    title: 'Adaptive target',
    statement: 'TO VERIFY',
    sources: ['wishnofsky-1958', 'hall-2011'],
  },
  {
    id: 'food-values',
    title: 'Nutrition values of foods',
    statement: 'TO VERIFY',
    sources: ['usda-fdc'],
  },
  {
    id: 'exercise',
    title: 'Calories burned in exercise',
    statement: 'TO VERIFY',
    sources: ['compendium-2024'],
  },
]

/** The topics each screen shows first on the Sources page (its "Sources" link). */
export const SCREEN_TOPICS: Readonly<Record<SourceScreen, readonly TopicId[]>> = {
  plan: ['resting-calories', 'activity', 'calorie-target', 'pace', 'calorie-floor', 'macros'],
  home: ['calorie-target', 'macros', 'adaptive-target', 'food-values', 'exercise'],
  progress: ['weight-trend', 'bmi', 'adaptive-target', 'calorie-target'],
  profile: ['resting-calories', 'activity', 'calorie-target', 'calorie-floor', 'macros'],
  'edit-goals': ['macros', 'calorie-target', 'calorie-floor'],
  'log-weight': ['weight-trend', 'adaptive-target'],
  'desired-weight': ['bmi', 'calorie-floor', 'pace'],
  onboarding: ['weight-trend', 'calorie-target', 'resting-calories', 'activity'],
  food: ['food-values', 'macros'],
  result: ['food-values', 'macros'],
  exercise: ['exercise'],
}

/** Why the plan raised a target to the floor (app/onboarding/plan.tsx), in the words of its source. */
export const FLOOR_REASON = 'TO VERIFY'

/** The note under the BMI on Progress, in the words of the CDC (topic "bmi"). */
export const BMI_NOTE = 'BMI is a screening measure, not a diagnosis. It does not tell muscle from fat.'

/** The note on the goal-weight step when the goal is below a BMI of 18.5 (topics "bmi" and "calorie-floor"). */
export const UNDERWEIGHT_NOTE = 'TO VERIFY'

/** The source line of a food's nutrition values (topic "food-values"). */
export const FOOD_VALUES_LINE = 'Nutrition values: USDA FoodData Central.'

/** Under a meal result: where each row's numbers come from (topic "food-values"). */
export const RESULT_VALUES_LINE =
  'Nutrition values come from USDA FoodData Central, a printed label, or the web page a row names. A row marked AI ESTIMATE is a guess.'

/** Under the intensity choice of Run and Weight lifting (topic "exercise"). */
export const EXERCISE_FORMULA_LINE = 'TO VERIFY'

/** The short line beside a Sources link on every screen that shows a target or a health number. */
export const NOT_MEDICAL_ADVICE = 'Estimates, not medical advice.'

export function topicById(id: TopicId): HealthTopic {
  const t = HEALTH_TOPICS.find((x) => x.id === id)
  if (!t) throw new Error(`No health topic ${id}`)
  return t
}

/** A Sources page query value: a screen key, or null for an unknown value. */
export function sourceScreenOf(v: unknown): SourceScreen | null {
  const s = Array.isArray(v) ? v[0] : v
  return typeof s === 'string' && Object.prototype.hasOwnProperty.call(SCREEN_TOPICS, s) ? (s as SourceScreen) : null
}

/**
 * The Sources page in order: the topics of the screen it was opened from
 * first, then all the others. Each topic once.
 */
export function topicsInOrder(screen: SourceScreen | null): { first: HealthTopic[]; rest: HealthTopic[] } {
  const firstIds = screen ? SCREEN_TOPICS[screen] : []
  const first = firstIds.map(topicById)
  const rest = HEALTH_TOPICS.filter((t) => !firstIds.includes(t.id))
  return { first, rest }
}

/** Only the links in SOURCES ever open from the Sources page. */
export function isCitedUrl(url: unknown): url is string {
  return typeof url === 'string' && Object.values(SOURCES).some((s) => s.url === url)
}
