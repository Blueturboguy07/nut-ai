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
  | 'csu-activity-factors'
  | 'carabuena-2022'
  | 'wishnofsky-1958'
  | 'hall-2008'
  | 'medlineplus-500-kcal'
  | 'cdc-losing-weight'
  | 'nhlbi-1998'
  | 'helms-2014'
  | 'harvard-calorie-floor'
  | 'issn-protein-2017'
  | 'dga-2020'
  | 'fao-food-energy-2003'
  | 'cdc-bmi-categories'
  | 'cdc-bmi-about'
  | 'who-obesity'
  | 'turicchi-2020'
  | 'usda-fdc'
  | 'compendium-2024'
  | 'compendium-running'
  | 'compendium-walking'
  | 'compendium-conditioning'
  | 'compendium-units'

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
  /** The same for a person who chose kg. Only where the statement names a body weight in lb. */
  metric?: string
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
  'csu-activity-factors': {
    id: 'csu-activity-factors',
    citation:
      'Colorado State University Extension (Golden Plains Area). Basal Metabolic Rate (BMR) & Eating Plan. Lists the activity factors 1.2, 1.375, 1.55, 1.725 and 1.9.',
    url: 'https://goldenplains.extension.colostate.edu/wp-content/uploads/sites/56/2022/01/Lsn-2-BMR-and-Eating-Plan.pdf',
  },
  'carabuena-2022': {
    id: 'carabuena-2022',
    citation:
      'Carabuena TJ, Boege HL, Bhatti MZ, Whyte KJ, Cheng B, St-Onge MP. Delaying mealtimes reduces fat oxidation: a randomized, crossover, controlled feeding study. Obesity (Silver Spring). 2022;30(12):2386-2395. (Methods: the same five activity factors.)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9691571/',
  },
  'wishnofsky-1958': {
    id: 'wishnofsky-1958',
    citation: 'Wishnofsky M. Caloric equivalents of gained or lost weight. Am J Clin Nutr. 1958;6(5):542-546.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/13594881/',
  },
  'hall-2008': {
    id: 'hall-2008',
    citation: 'Hall KD. What is the required energy deficit per unit weight loss? Int J Obes (Lond). 2008;32(3):573-576.',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2376744/',
  },
  'medlineplus-500-kcal': {
    id: 'medlineplus-500-kcal',
    citation: 'MedlinePlus, U.S. National Library of Medicine (NIH). 10 ways to cut 500 calories a day.',
    url: 'https://medlineplus.gov/ency/patientinstructions/000892.htm',
  },
  'cdc-losing-weight': {
    id: 'cdc-losing-weight',
    citation: 'Centers for Disease Control and Prevention (CDC). Steps for Losing Weight.',
    url: 'https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html',
  },
  'nhlbi-1998': {
    id: 'nhlbi-1998',
    citation:
      'National Heart, Lung, and Blood Institute (NHLBI), NIH. Clinical Guidelines on the Identification, Evaluation, and Treatment of Overweight and Obesity in Adults. 1998.',
    url: 'https://www.nhlbi.nih.gov/files/docs/guidelines/ob_gdlns.pdf',
  },
  'helms-2014': {
    id: 'helms-2014',
    citation:
      'Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr. 2014;11:20.',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4033492/',
  },
  'harvard-calorie-floor': {
    id: 'harvard-calorie-floor',
    citation: 'Harvard Health Publishing, Harvard Medical School. Calorie counting made easy.',
    url: 'https://www.harvardhealth.org/healthy-aging-and-longevity/calorie-counting-made-easy',
  },
  'issn-protein-2017': {
    id: 'issn-protein-2017',
    citation:
      'Jäger R, Kerksick CM, Campbell BI, et al. International Society of Sports Nutrition Position Stand: protein and exercise. J Int Soc Sports Nutr. 2017;14:20.',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/',
  },
  'dga-2020': {
    id: 'dga-2020',
    citation:
      'U.S. Department of Agriculture and U.S. Department of Health and Human Services. Dietary Guidelines for Americans, 2020-2025. Appendix 1, Table A1-2 (fat: 20 to 35% of calories for adults). PDF.',
    url: 'https://www.dietaryguidelines.gov/sites/default/files/2021-03/Dietary_Guidelines_for_Americans-2020-2025.pdf',
  },
  'fao-food-energy-2003': {
    id: 'fao-food-energy-2003',
    citation:
      'Food and Agriculture Organization of the United Nations (FAO). Food energy – methods of analysis and conversion factors. FAO Food and Nutrition Paper 77. Rome; 2003. Chapter 3.',
    url: 'https://www.fao.org/4/y5022e/y5022e04.htm',
  },
  'cdc-bmi-categories': {
    id: 'cdc-bmi-categories',
    citation: 'Centers for Disease Control and Prevention (CDC). Adult BMI Categories.',
    url: 'https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html',
  },
  'cdc-bmi-about': {
    id: 'cdc-bmi-about',
    citation: 'Centers for Disease Control and Prevention (CDC). About Body Mass Index (BMI).',
    url: 'https://www.cdc.gov/bmi/about/index.html',
  },
  'who-obesity': {
    id: 'who-obesity',
    citation: 'World Health Organization (WHO). Obesity and overweight (fact sheet).',
    url: 'https://www.who.int/news-room/fact-sheets/detail/obesity-and-overweight',
  },
  'turicchi-2020': {
    id: 'turicchi-2020',
    citation:
      "Turicchi J, O'Driscoll R, Horgan G, et al. Weekly, seasonal and holiday body weight fluctuation patterns among individuals engaged in a European multi-centre behavioural weight loss maintenance intervention. PLoS One. 2020;15(4):e0232152.",
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7192384/',
  },
  'usda-fdc': {
    id: 'usda-fdc',
    citation:
      'U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData Central: Foundation Foods (April 2026) and SR Legacy (April 2018).',
    url: 'https://fdc.nal.usda.gov/',
  },
  'compendium-2024': {
    id: 'compendium-2024',
    citation:
      'Herrmann SD, Willis EA, Ainsworth BE, et al. 2024 Adult Compendium of Physical Activities: a third update of the energy costs of human activities. J Sport Health Sci. 2024;13(1):6-12.',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10818145/',
  },
  'compendium-running': {
    id: 'compendium-running',
    citation: 'Compendium of Physical Activities (2024). Running: codes 12050 and 12100.',
    url: 'https://pacompendium.com/running/',
  },
  'compendium-walking': {
    id: 'compendium-walking',
    citation: 'Compendium of Physical Activities (2024). Walking: code 17190.',
    url: 'https://pacompendium.com/walking/',
  },
  'compendium-conditioning': {
    id: 'compendium-conditioning',
    citation: 'Compendium of Physical Activities (2024). Conditioning exercise: codes 02050, 02052 and 02054 (resistance training).',
    url: 'https://pacompendium.com/conditioning-exercise/',
  },
  'compendium-units': {
    id: 'compendium-units',
    citation: 'Compendium of Physical Activities. Unit conversions: METs to kcal per minute = MET × 3.5 × body weight (kg) ÷ 200.',
    url: 'https://pacompendium.com/unite-conversions/',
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
    statement:
      'Calories at rest × an activity factor: 1.2 (little or no exercise), 1.375 (light, 0 to 2 workouts a week), 1.55 (moderate, 3 to 5), 1.725 (very active, 6 or more) or 1.9 (extra active). These are the standard factors; the two sources below list the same five values.',
    sources: ['csu-activity-factors', 'carabuena-2022'],
  },
  {
    id: 'calorie-target',
    title: 'Daily calorie target',
    statement:
      'Your daily target = calories at rest × activity factor, minus (to lose) or plus (to gain) the calories of your chosen pace. Nut AI counts 1 lb of body weight as 3,500 kcal, so 500 kcal a day is about 1 lb a week. This rule is a simplification: real weight change is usually slower over time.',
    metric:
      'Your daily target = calories at rest × activity factor, minus (to lose) or plus (to gain) the calories of your chosen pace. Nut AI counts 1 kg of body weight as about 7,700 kcal (3,500 kcal for 1 lb), so 500 kcal a day is about 0.45 kg a week. This rule is a simplification: real weight change is usually slower over time.',
    sources: ['wishnofsky-1958', 'hall-2008', 'medlineplus-500-kcal'],
  },
  {
    id: 'pace',
    title: 'Pace of weight change',
    statement:
      'The plan sets a pace of the weight to change ÷ 12 weeks, at least 0.25 and at most 1 lb a week. Nut AI warns you when a pace needs a gap of more than 1,000 kcal a day, or is faster than 1% of your body weight a week. NHLBI: 1 to 2 lb a week is a deficit of 500 to 1,000 kcal a day. CDC: a gradual pace of about 1 to 2 lb a week. Helms 2014: about 0.5 to 1% of body weight a week.',
    metric:
      'The plan sets a pace of the weight to change ÷ 12 weeks, at least 0.11 and at most 0.45 kg a week. Nut AI warns you when a pace needs a gap of more than 1,000 kcal a day, or is faster than 1% of your body weight a week. NHLBI: 0.45 to 0.9 kg (1 to 2 lb) a week is a deficit of 500 to 1,000 kcal a day. CDC: a gradual pace of about 0.45 to 0.9 kg (1 to 2 lb) a week. Helms 2014: about 0.5 to 1% of body weight a week.',
    sources: ['nhlbi-1998', 'cdc-losing-weight', 'helms-2014'],
  },
  {
    id: 'calorie-floor',
    title: 'Lowest calorie target',
    statement:
      'Nut AI never sets a daily target below 1,200 kcal (women, and "Other") or 1,500 kcal (men), and never below 1.2 × your calories at rest. Harvard Health: calorie intake should not fall below 1,200 a day in women or 1,500 a day in men, except under the care of a health professional. The 1.2 × rule and the 1,200 kcal for "Other" are Nut AI\'s own choices.',
    sources: ['harvard-calorie-floor'],
  },
  {
    id: 'macros',
    title: 'Protein, fat and carbs targets',
    statement:
      'Protein: 2.2 g per kg of body weight to lose weight, 1.9 g per kg to keep or gain. The ISSN gives 1.4 to 2.0 g per kg a day for people who exercise, and up to 2.3 to 3.1 g per kg in a calorie deficit; 2.2 is Nut AI\'s own value between the two. Fat: 25% of calories (27.5% to keep weight), and at least 0.6 g per kg (0.8 to gain), inside the 20 to 35% range of the Dietary Guidelines. Carbs: the calories left. Energy: 4 kcal per gram of protein and of carbs, 9 kcal per gram of fat (FAO).',
    sources: ['issn-protein-2017', 'helms-2014', 'dga-2020', 'fao-food-energy-2003'],
  },
  {
    id: 'bmi',
    title: 'Body mass index (BMI)',
    statement:
      'BMI = weight (kg) ÷ height (m)². Adult categories of the CDC and WHO: below 18.5 underweight, 18.5 to below 25 healthy weight, 25 to below 30 overweight, 30 or more obesity. The CDC calls BMI a screening measure. It does not tell fat, muscle and bone apart.',
    sources: ['cdc-bmi-categories', 'cdc-bmi-about', 'who-obesity'],
  },
  {
    id: 'weight-trend',
    title: 'Weight trend',
    statement:
      'Body weight goes up and down from day to day and across the week: Turicchi 2020 measured a swing of about 0.35% within a week, higher after weekends. So Progress shows a trend line: each weigh-in moves the trend 10% of the way toward it, and a day with no weigh-in keeps the trend where it was. This smoothing method is Nut AI\'s own choice.',
    sources: ['turicchi-2020'],
  },
  {
    id: 'adaptive-target',
    title: 'Adaptive target',
    statement:
      'When adaptive targets are on, Nut AI needs at least 5 weigh-ins and 5 fully logged days in the last 3 weeks. It estimates the calories you burn from your average logged calories and your weight trend (trend change in lb a week × 3,500 ÷ 7). It moves your target a small step toward that estimate, shows a change only when it is 75 kcal or more, and never goes below the lowest target. This method is Nut AI\'s own; the 3,500 kcal rule is cited here.',
    metric:
      'When adaptive targets are on, Nut AI needs at least 5 weigh-ins and 5 fully logged days in the last 3 weeks. It estimates the calories you burn from your average logged calories and your weight trend (trend change in kg a week × about 7,700 ÷ 7). It moves your target a small step toward that estimate, shows a change only when it is 75 kcal or more, and never goes below the lowest target. This method is Nut AI\'s own; the rule of 3,500 kcal for 1 lb (about 7,700 kcal for 1 kg) is cited here.',
    sources: ['wishnofsky-1958', 'hall-2008'],
  },
  {
    id: 'food-values',
    title: 'Nutrition values of foods',
    statement:
      'Food search values come from USDA FoodData Central: Foundation Foods (April 2026 release) and SR Legacy (April 2018, its final release). A meal result can also use a printed label or the web page a row names. A row marked AI ESTIMATE is a guess by the AI model and has no source.',
    sources: ['usda-fdc'],
  },
  {
    id: 'exercise',
    title: 'Calories burned in exercise',
    statement:
      'Calories burned = MET × 3.5 × body weight (kg) ÷ 200 × minutes. MET values of the 2024 Adult Compendium of Physical Activities. Run: high 12.5 (code 12100, running 8.6 mph), medium 9.3 (code 12050, running 6 to 6.3 mph), low 3.8 (code 17190, walking 2.8 to 3.4 mph). Weight lifting: high 6.0 (code 02050, vigorous effort), medium 5.0 (code 02052, squats or deadlifts), low 3.5 (code 02054, several exercises, 8 to 15 reps). Describe your exercise is an AI estimate.',
    sources: ['compendium-2024', 'compendium-running', 'compendium-walking', 'compendium-conditioning', 'compendium-units'],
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
export const FLOOR_REASON =
  'Harvard Health: calorie intake should not fall below 1,200 a day in women or 1,500 in men, except under the care of a health professional.'

/** The note under the BMI on Progress, in the words of the CDC (topic "bmi"). */
export const BMI_NOTE = 'The CDC calls BMI a screening measure. It does not tell fat, muscle and bone apart.'

/** The note on the goal-weight step when the goal is below a BMI of 18.5 (topics "bmi" and "calorie-floor"). */
export const UNDERWEIGHT_NOTE =
  'That goal is below a BMI of 18.5, which the CDC calls underweight. You can still choose it. Nut AI never sets a calorie target below its lowest target.'

/** The source line of a food's nutrition values (topic "food-values"). */
export const FOOD_VALUES_LINE = 'Nutrition values: USDA FoodData Central.'

/** Under a meal result: where each row's numbers come from (topic "food-values"). */
export const RESULT_VALUES_LINE =
  'Nutrition values come from USDA FoodData Central, a printed label, or the web page a row names. A row marked AI ESTIMATE is a guess.'

/** Under the intensity choice of Run and Weight lifting (topic "exercise"). */
export const EXERCISE_FORMULA_LINE =
  'Calories burned = MET × 3.5 × body weight (kg) ÷ 200 × minutes. MET values: 2024 Compendium of Physical Activities.'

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
