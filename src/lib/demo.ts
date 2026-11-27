import { addDays, type DateKey, startOfWeek, weekday } from './dates';
import { DEFAULT_PREFS, type Prefs, type Profile } from './profile';
import type { Entry, WeighIn } from './store';

/**
 * Local-development demo mode: with no real session, the app opens as a sample user with ~30 days of
 * mock logs so the dashboard can be explored without a backend. Never active in production builds
 * (`__DEV__` is false there); set `EXPO_PUBLIC_DEMO=0` to get the normal sign-in screen in dev.
 */
export const DEMO_ENABLED = __DEV__ && process.env.EXPO_PUBLIC_DEMO !== '0';
export const DEMO_EMAIL = 'demo@healthos.test';
export const isDemo = (email: string | null | undefined) => DEMO_ENABLED && email === DEMO_EMAIL;

export const DEMO_PROFILE: Profile = {
  sex: 'male',
  age: 29,
  heightCm: 178,
  weightKg: 81.7,
  targetWeightKg: 76,
  units: 'metric',
  activity: 'moderate',
  knownMaintenance: null,
  goal: 'lose',
  ratePerWeekKg: 0.5,
};

export const DEMO_PREFS: Prefs = {
  ...DEFAULT_PREFS,
  diet: 'omnivore',
  allowances: [
    {
      id: 'demo-choc',
      foodKey: 'custom:Dark chocolate',
      label: 'Dark chocolate',
      unit: 'square',
      kcal: 55,
      protein: 1,
      carbs: 5,
      fat: 3.5,
      perWeek: 6,
      days: [6, 0],
    },
  ],
};

/** Small seeded PRNG so the mock data is the same on every load. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Meal = { name: string; detail: string; share: number; split: [number, number, number] };

// `split` is the share of calories from protein / carbs / fat.
const MEALS: Meal[] = [
  { name: 'Oats with milk & banana', detail: '1 bowl', share: 0.25, split: [0.16, 0.6, 0.24] },
  { name: 'Dal, rice & sabzi', detail: '1 plate', share: 0.35, split: [0.17, 0.58, 0.25] },
  { name: 'Roasted chana & fruit', detail: '1 serving', share: 0.1, split: [0.2, 0.62, 0.18] },
  { name: 'Paneer, roti & salad', detail: '1 plate', share: 0.3, split: [0.22, 0.4, 0.38] },
];

const BASE_KCAL = 2150;
const DAYS_BACK = 30;

export const demoCalibrationStart = (today: DateKey) => addDays(today, -DAYS_BACK);

/** About a month of logs: a normal week, a heavy week, gaps on a few days, and a partly logged today. */
export function demoEntries(today: DateKey, weekStartsOn: 0 | 1 = 1): Entry[] {
  const rand = rng(42);
  const heavyWeek = addDays(startOfWeek(today, weekStartsOn), -14);
  const skipped = new Set([9, 17, 25]);
  const entries: Entry[] = [];

  const add = (date: DateKey, meal: Meal, kcal: number, slot: number) => {
    const [p, c, f] = meal.split;
    entries.push({
      id: `demo-${date}-${slot}`,
      date,
      name: meal.name,
      detail: meal.detail,
      kcal: Math.round(kcal),
      protein: Math.round((kcal * p) / 4),
      carbs: Math.round((kcal * c) / 4),
      fat: Math.round((kcal * f) / 9),
      source: 'manual',
      createdAt: new Date(`${date}T${String(8 + slot * 4).padStart(2, '0')}:00:00`).getTime(),
    });
  };

  for (let back = DAYS_BACK; back >= 1; back--) {
    if (skipped.has(back)) continue;
    const date = addDays(today, -back);
    const weekend = weekday(date) === 0 || weekday(date) === 6;
    const heavy = startOfWeek(date, weekStartsOn) === heavyWeek;
    const factor = 0.92 + rand() * 0.16 + (weekend ? 0.12 : 0) + (heavy ? 0.28 : 0);
    MEALS.forEach((m, i) => add(date, m, BASE_KCAL * factor * m.share, i));
  }
  // Today: breakfast and lunch so far.
  MEALS.slice(0, 2).forEach((m, i) => add(today, m, BASE_KCAL * m.share, i));
  return entries;
}

export function demoWeighIns(today: DateKey): WeighIn[] {
  const kg = [82.6, 82.4, 82.3, 82.0, 82.1, 81.9, 81.7];
  return kg.map((v, i) => ({ date: addDays(today, -DAYS_BACK + 2 + i * 4), kg: v }));
}
