import type { Category, GoalTemplate, GoalType } from './types';

/**
 * The goal catalog. Adding a goal = adding an entry here.
 * Template ids are stored in the database, so never rename an existing id.
 */

const freq = (
  id: string,
  name: string,
  emoji: string,
  category: Category,
  unit: string,
  description: string,
  max = 14,
): GoalTemplate => ({
  id,
  name,
  emoji,
  category,
  type: 'frequency',
  description,
  unit,
  direction: 'up',
  range: { min: 1, max, step: 1 },
  stretchFloor: 2,
  baselinePrompt: `How many ${unit} do you do in a typical week now?`,
  targetPrompt: `How many ${unit} per week is your goal?`,
});

const cumulative = (
  id: string,
  name: string,
  emoji: string,
  category: Category,
  unit: string,
  description: string,
  weekly: { max: number; step: number; floor: number },
): GoalTemplate => ({
  id,
  name,
  emoji,
  category,
  type: 'cumulative',
  description,
  unit,
  direction: 'up',
  range: { min: weekly.step, max: weekly.max, step: weekly.step },
  stretchFloor: weekly.floor,
  baselinePrompt: `How many ${unit} do you do in a typical week now?`,
  targetPrompt: `How many total ${unit} this season?`,
});

const habit = (
  id: string,
  name: string,
  emoji: string,
  category: Category,
  description: string,
  threshold?: GoalTemplate['threshold'],
): GoalTemplate => ({
  id,
  name,
  emoji,
  category,
  type: 'habit',
  description,
  unit: threshold ? threshold.unit : 'check',
  direction: 'up',
  range: { min: 1, max: 7, step: 1 },
  threshold,
  stretchFloor: 2,
  baselinePrompt: 'How many days a week do you manage this now?',
  targetPrompt: 'How many days a week is your goal?',
});

const reduce = (
  id: string,
  name: string,
  emoji: string,
  unit: string,
  description: string,
  max: number,
): GoalTemplate => ({
  id,
  name,
  emoji,
  category: 'reduce',
  type: 'reduce',
  description,
  unit,
  direction: 'down',
  range: { min: 0, max, step: 1 },
  stretchFloor: 2,
  baselinePrompt: `How many ${unit} in a typical week now?`,
  targetPrompt: `What's your weekly limit?`,
});

const progressive = (
  id: string,
  name: string,
  emoji: string,
  unit: string,
  description: string,
  opts: {
    max: number;
    step: number;
    direction?: 'up' | 'down';
    format?: 'duration';
    scale: number;
    min?: number;
  },
): GoalTemplate => ({
  id,
  name,
  emoji,
  category: 'strength',
  type: 'progressive',
  description,
  unit,
  direction: opts.direction ?? 'up',
  format: opts.format,
  range: { min: opts.min ?? opts.step, max: opts.max, step: opts.step },
  stretchFloor: opts.step,
  stretchScale: opts.scale,
  baselinePrompt: 'What can you do today?',
  targetPrompt: 'What do you want to hit by the end of the season?',
});

const outcome = (
  id: string,
  name: string,
  emoji: string,
  unit: string,
  description: string,
  opts: { direction: 'up' | 'down'; maxWeeklyRate: number; min: number; max: number; step: number },
): GoalTemplate => ({
  id,
  name,
  emoji,
  category: 'body',
  type: 'outcome',
  description,
  unit,
  direction: opts.direction,
  range: { min: opts.min, max: opts.max, step: opts.step },
  stretchFloor: opts.maxWeeklyRate,
  maxWeeklyRate: opts.maxWeeklyRate,
  baselinePrompt: 'What is your starting measurement?',
  targetPrompt: 'Where do you want to be at the end of the season?',
});

export const TEMPLATES: GoalTemplate[] = [
  // ── Cardio ──────────────────────────────────────────────────────────────
  cumulative('run_distance', 'Run distance', '🏃', 'cardio', 'miles', 'Log every run. Miles add up over the season.', { max: 100, step: 0.5, floor: 3 }),
  cumulative('bike_distance', 'Bike distance', '🚴', 'cardio', 'miles', 'Outdoor or indoor rides.', { max: 400, step: 1, floor: 10 }),
  cumulative('swim_distance', 'Swim distance', '🏊', 'cardio', 'yards', 'Pool or open water.', { max: 40000, step: 100, floor: 1000 }),
  cumulative('row_distance', 'Row distance', '🚣', 'cardio', 'meters', 'Erg or on the water.', { max: 100000, step: 500, floor: 5000 }),
  cumulative('walk_distance', 'Walk / hike distance', '🥾', 'cardio', 'miles', 'Walks and hikes.', { max: 100, step: 0.5, floor: 3 }),
  cumulative('cardio_minutes', 'Cardio minutes', '❤️', 'cardio', 'minutes', 'Any sustained cardio.', { max: 1200, step: 5, floor: 60 }),
  cumulative('zone2_minutes', 'Zone 2 minutes', '🫀', 'cardio', 'minutes', 'Easy, conversational-pace cardio.', { max: 1200, step: 5, floor: 60 }),
  freq('runs_per_week', 'Runs per week', '👟', 'cardio', 'runs', 'Any run counts.'),
  progressive('time_5k', '5K time', '⏱️', 'seconds', 'Best 5K time, logged as m:ss.', { max: 3600, step: 1, direction: 'down', format: 'duration', scale: 4, min: 600 }),
  progressive('time_mile', 'Mile time', '⏱️', 'seconds', 'Best mile time, logged as m:ss.', { max: 1200, step: 1, direction: 'down', format: 'duration', scale: 4, min: 240 }),

  // ── Strength ────────────────────────────────────────────────────────────
  freq('strength_sessions', 'Strength sessions', '🏋️', 'strength', 'sessions', 'Lifting, bodyweight or resistance training.'),
  progressive('bench_press', 'Bench press', '🏋️', 'lbs', 'Your best set at the rep count you choose (e.g. 5RM).', { max: 600, step: 5, scale: 3 }),
  progressive('squat', 'Squat', '🦵', 'lbs', 'Your best set at the rep count you choose.', { max: 800, step: 5, scale: 3 }),
  progressive('deadlift', 'Deadlift', '🏋️', 'lbs', 'Your best set at the rep count you choose.', { max: 900, step: 5, scale: 3 }),
  progressive('overhead_press', 'Overhead press', '💪', 'lbs', 'Your best set at the rep count you choose.', { max: 400, step: 5, scale: 3 }),
  progressive('max_pullups', 'Max pull-ups', '🧗', 'reps', 'Most strict pull-ups in one set.', { max: 60, step: 1, scale: 1.5, min: 0 }),
  progressive('max_pushups', 'Max push-ups', '🤸', 'reps', 'Most push-ups in one set.', { max: 150, step: 1, scale: 1.5, min: 0 }),
  progressive('plank_hold', 'Plank hold', '🧱', 'seconds', 'Longest plank, logged as m:ss.', { max: 1800, step: 5, format: 'duration', scale: 1.5 }),
  cumulative('total_pushups', 'Total push-ups', '🤸', 'strength', 'reps', 'Every push-up counts toward the season total.', { max: 3000, step: 10, floor: 100 }),
  cumulative('total_squats', 'Total bodyweight squats', '🦵', 'strength', 'reps', 'Every squat counts toward the season total.', { max: 3000, step: 10, floor: 100 }),

  // ── General activity ────────────────────────────────────────────────────
  freq('workouts_any', 'Workouts per week', '🔥', 'activity', 'workouts', 'Any intentional workout of 20+ minutes.'),
  habit('daily_steps', 'Daily steps', '🚶', 'activity', 'Days you hit your step count.', { label: 'Steps per day', unit: 'steps', default: 10000, range: { min: 2000, max: 30000, step: 500 }, direction: 'up' }),
  cumulative('active_minutes', 'Active minutes', '⚡', 'activity', 'minutes', 'Any exercise or vigorous activity.', { max: 1500, step: 5, floor: 60 }),
  freq('classes', 'Classes attended', '🧘', 'activity', 'classes', 'Yoga, spin, HIIT, dance… any class.'),
  freq('sport_sessions', 'Sport sessions', '🏀', 'activity', 'sessions', 'Pickleball, hoops, soccer, golf, climbing…'),
  freq('active_commute', 'Active commutes', '🚲', 'activity', 'trips', 'Walk or bike instead of driving.', 20),

  // ── Mobility & recovery ─────────────────────────────────────────────────
  habit('stretching', 'Stretching / mobility', '🤸', 'recovery', 'Days with a stretch or mobility session.', { label: 'Minutes per day', unit: 'minutes', default: 10, range: { min: 5, max: 60, step: 5 }, direction: 'up' }),
  freq('yoga_sessions', 'Yoga sessions', '🧘', 'recovery', 'sessions', 'Any yoga practice.'),
  freq('rest_days', 'Planned rest days', '😌', 'recovery', 'days', 'Real rest days. Recovery counts!', 4),
  freq('cold_heat', 'Cold plunge / sauna', '🧊', 'recovery', 'sessions', 'Cold exposure or sauna sessions.'),
  habit('foam_rolling', 'Foam rolling', '🧻', 'recovery', 'Days you foam roll.'),

  // ── Nutrition ───────────────────────────────────────────────────────────
  habit('protein_target', 'Hit protein target', '🥩', 'nutrition', 'Days you hit your protein goal.', { label: 'Grams per day', unit: 'g protein', default: 140, range: { min: 40, max: 300, step: 5 }, direction: 'up' }),
  habit('log_food', 'Log all food', '📝', 'nutrition', 'Days you track everything you eat.'),
  habit('calorie_target', 'Stay under calorie target', '🍽️', 'nutrition', 'Days at or under your calorie target.', { label: 'Calories per day', unit: 'kcal', default: 2200, range: { min: 1200, max: 5000, step: 50 }, direction: 'down' }),
  habit('water_intake', 'Water intake', '💧', 'nutrition', 'Days you drink enough water.', { label: 'Ounces per day', unit: 'oz', default: 80, range: { min: 32, max: 200, step: 4 }, direction: 'up' }),
  habit('fruit_veg', 'Fruit & veg servings', '🥦', 'nutrition', 'Days you hit your servings.', { label: 'Servings per day', unit: 'servings', default: 5, range: { min: 1, max: 15, step: 1 }, direction: 'up' }),
  freq('home_cooked', 'Home-cooked meals', '🍳', 'nutrition', 'meals', 'Meals made at home.', 21),
  habit('no_added_sugar', 'No added sugar', '🚫', 'nutrition', 'Days with no added sugar.'),
  habit('no_late_snacking', 'No late-night snacking', '🌙', 'nutrition', 'Days with nothing after your cutoff time.'),

  // ── Sleep ───────────────────────────────────────────────────────────────
  habit('sleep_duration', 'Sleep duration', '😴', 'sleep', 'Nights you get enough sleep.', { label: 'Hours per night', unit: 'hours', default: 7, range: { min: 5, max: 10, step: 0.5 }, direction: 'up' }),
  habit('consistent_bedtime', 'Consistent bedtime', '🛏️', 'sleep', 'Nights in bed by your target time.'),
  habit('no_screens_bed', 'No screens before bed', '📵', 'sleep', 'Nights screen-free for the last 30+ minutes.'),

  // ── Mind ────────────────────────────────────────────────────────────────
  habit('meditation', 'Meditation', '🧠', 'mind', 'Days you meditate.', { label: 'Minutes per day', unit: 'minutes', default: 10, range: { min: 1, max: 60, step: 1 }, direction: 'up' }),
  habit('journaling', 'Journaling', '📓', 'mind', 'Days you journal.'),
  cumulative('time_outdoors', 'Time outdoors', '🌲', 'mind', 'minutes', 'Time spent outside.', { max: 2000, step: 10, floor: 60 }),
  habit('reading', 'Reading', '📚', 'mind', 'Days you read.', { label: 'Minutes per day', unit: 'minutes', default: 20, range: { min: 5, max: 120, step: 5 }, direction: 'up' }),
  habit('screen_time', 'Daily screen time limit', '📱', 'mind', 'Days under your phone screen-time limit.', { label: 'Max hours per day', unit: 'hours', default: 3, range: { min: 0.5, max: 10, step: 0.5 }, direction: 'down' }),

  // ── Reduce / quit ───────────────────────────────────────────────────────
  reduce('alcohol', 'Alcoholic drinks', '🍺', 'drinks', 'Keep weekly drinks at or under your limit.', 50),
  reduce('takeout', 'Fast food / takeout', '🍔', 'meals', 'Keep takeout meals at or under your limit.', 21),
  reduce('sugary_drinks', 'Sugary drinks', '🥤', 'drinks', 'Soda, juice, sweet coffee drinks…', 40),
  reduce('desserts', 'Desserts & sweets', '🍰', 'servings', 'Keep sweets at or under your limit.', 30),
  habit('nicotine_free', 'Nicotine-free days', '🚭', 'reduce', 'Days with no nicotine.'),
  habit('alcohol_free_days', 'Alcohol-free days', '🫗', 'reduce', 'Days with no alcohol.'),

  // ── Body / outcome (max 1 per member) ───────────────────────────────────
  outcome('lose_weight', 'Lose weight', '⚖️', 'lbs', 'Scored on your 7-day average weight. Max 1 lb/week.', { direction: 'down', maxWeeklyRate: 1, min: 80, max: 500, step: 0.5 }),
  outcome('gain_weight', 'Gain weight (lean bulk)', '🍗', 'lbs', 'Scored on your 7-day average weight. Max 0.5 lb/week.', { direction: 'up', maxWeeklyRate: 0.5, min: 80, max: 500, step: 0.5 }),
  outcome('waist', 'Reduce waist', '📏', 'inches', 'Measured at the navel. Max 0.25 in/week.', { direction: 'down', maxWeeklyRate: 0.25, min: 20, max: 70, step: 0.25 }),
  outcome('body_fat', 'Lower body fat %', '📉', '%', 'Same scale, same conditions. Max 0.5%/week.', { direction: 'down', maxWeeklyRate: 0.5, min: 3, max: 60, step: 0.1 }),
];

const BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));

export function getTemplate(id: string): GoalTemplate {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`Unknown goal template: ${id}`);
  return t;
}

export function findTemplate(id: string): GoalTemplate | undefined {
  return BY_ID.get(id);
}

export const CATEGORY_LABELS: Record<Category, string> = {
  cardio: 'Cardio',
  strength: 'Strength',
  activity: 'Activity',
  recovery: 'Mobility & Recovery',
  nutrition: 'Nutrition',
  sleep: 'Sleep',
  mind: 'Mind',
  reduce: 'Reduce / Quit',
  body: 'Body',
};

export const TYPE_LABELS: Record<GoalType, string> = {
  frequency: 'Times per week',
  habit: 'Days per week',
  cumulative: 'Season total',
  reduce: 'Weekly limit',
  progressive: 'Performance',
  outcome: 'Body measurement',
};

/** Behavior goals: what an outcome goal must be paired with. */
export const BEHAVIOR_TYPES: GoalType[] = ['frequency', 'habit', 'cumulative'];
