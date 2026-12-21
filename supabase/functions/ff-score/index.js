// supabase/functions/ff-score/handler.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/core/templates.ts
var freq = (id, name, emoji, category, unit, description, max = 14) => ({
  id,
  name,
  emoji,
  category,
  type: "frequency",
  description,
  unit,
  direction: "up",
  range: { min: 1, max, step: 1 },
  stretchFloor: 2,
  baselinePrompt: `How many ${unit} do you do in a typical week now?`,
  targetPrompt: `How many ${unit} per week is your goal?`
});
var cumulative = (id, name, emoji, category, unit, description, weekly) => ({
  id,
  name,
  emoji,
  category,
  type: "cumulative",
  description,
  unit,
  direction: "up",
  range: { min: weekly.step, max: weekly.max, step: weekly.step },
  stretchFloor: weekly.floor,
  baselinePrompt: `How many ${unit} do you do in a typical week now?`,
  targetPrompt: `How many total ${unit} this season?`
});
var habit = (id, name, emoji, category, description, threshold) => ({
  id,
  name,
  emoji,
  category,
  type: "habit",
  description,
  unit: threshold ? threshold.unit : "check",
  direction: "up",
  range: { min: 1, max: 7, step: 1 },
  threshold,
  stretchFloor: 2,
  baselinePrompt: "How many days a week do you manage this now?",
  targetPrompt: "How many days a week is your goal?"
});
var reduce = (id, name, emoji, unit, description, max) => ({
  id,
  name,
  emoji,
  category: "reduce",
  type: "reduce",
  description,
  unit,
  direction: "down",
  range: { min: 0, max, step: 1 },
  stretchFloor: 2,
  baselinePrompt: `How many ${unit} in a typical week now?`,
  targetPrompt: `What's your weekly limit?`
});
var progressive = (id, name, emoji, unit, description, opts) => ({
  id,
  name,
  emoji,
  category: "strength",
  type: "progressive",
  description,
  unit,
  direction: opts.direction ?? "up",
  format: opts.format,
  range: { min: opts.min ?? opts.step, max: opts.max, step: opts.step },
  stretchFloor: opts.step,
  stretchScale: opts.scale,
  baselinePrompt: "What can you do today?",
  targetPrompt: "What do you want to hit by the end of the season?"
});
var outcome = (id, name, emoji, unit, description, opts) => ({
  id,
  name,
  emoji,
  category: "body",
  type: "outcome",
  description,
  unit,
  direction: opts.direction,
  range: { min: opts.min, max: opts.max, step: opts.step },
  stretchFloor: opts.maxWeeklyRate,
  maxWeeklyRate: opts.maxWeeklyRate,
  baselinePrompt: "What is your starting measurement?",
  targetPrompt: "Where do you want to be at the end of the season?"
});
var TEMPLATES = [
  // ── Cardio ──────────────────────────────────────────────────────────────
  cumulative("run_distance", "Run distance", "\u{1F3C3}", "cardio", "miles", "Log every run. Miles add up over the season.", { max: 100, step: 0.5, floor: 3 }),
  cumulative("bike_distance", "Bike distance", "\u{1F6B4}", "cardio", "miles", "Outdoor or indoor rides.", { max: 400, step: 1, floor: 10 }),
  cumulative("swim_distance", "Swim distance", "\u{1F3CA}", "cardio", "yards", "Pool or open water.", { max: 4e4, step: 100, floor: 1e3 }),
  cumulative("row_distance", "Row distance", "\u{1F6A3}", "cardio", "meters", "Erg or on the water.", { max: 1e5, step: 500, floor: 5e3 }),
  cumulative("walk_distance", "Walk / hike distance", "\u{1F97E}", "cardio", "miles", "Walks and hikes.", { max: 100, step: 0.5, floor: 3 }),
  cumulative("cardio_minutes", "Cardio minutes", "\u2764\uFE0F", "cardio", "minutes", "Any sustained cardio.", { max: 1200, step: 5, floor: 60 }),
  cumulative("zone2_minutes", "Zone 2 minutes", "\u{1FAC0}", "cardio", "minutes", "Easy, conversational-pace cardio.", { max: 1200, step: 5, floor: 60 }),
  freq("runs_per_week", "Runs per week", "\u{1F45F}", "cardio", "runs", "Any run counts."),
  progressive("time_5k", "5K time", "\u23F1\uFE0F", "seconds", "Best 5K time, logged as m:ss.", { max: 3600, step: 1, direction: "down", format: "duration", scale: 4, min: 600 }),
  progressive("time_mile", "Mile time", "\u23F1\uFE0F", "seconds", "Best mile time, logged as m:ss.", { max: 1200, step: 1, direction: "down", format: "duration", scale: 4, min: 240 }),
  // ── Strength ────────────────────────────────────────────────────────────
  freq("strength_sessions", "Strength sessions", "\u{1F3CB}\uFE0F", "strength", "sessions", "Lifting, bodyweight or resistance training."),
  progressive("bench_press", "Bench press", "\u{1F3CB}\uFE0F", "lbs", "Your best set at the rep count you choose (e.g. 5RM).", { max: 600, step: 5, scale: 3 }),
  progressive("squat", "Squat", "\u{1F9B5}", "lbs", "Your best set at the rep count you choose.", { max: 800, step: 5, scale: 3 }),
  progressive("deadlift", "Deadlift", "\u{1F3CB}\uFE0F", "lbs", "Your best set at the rep count you choose.", { max: 900, step: 5, scale: 3 }),
  progressive("overhead_press", "Overhead press", "\u{1F4AA}", "lbs", "Your best set at the rep count you choose.", { max: 400, step: 5, scale: 3 }),
  progressive("max_pullups", "Max pull-ups", "\u{1F9D7}", "reps", "Most strict pull-ups in one set.", { max: 60, step: 1, scale: 1.5, min: 0 }),
  progressive("max_pushups", "Max push-ups", "\u{1F938}", "reps", "Most push-ups in one set.", { max: 150, step: 1, scale: 1.5, min: 0 }),
  progressive("plank_hold", "Plank hold", "\u{1F9F1}", "seconds", "Longest plank, logged as m:ss.", { max: 1800, step: 5, format: "duration", scale: 1.5 }),
  cumulative("total_pushups", "Total push-ups", "\u{1F938}", "strength", "reps", "Every push-up counts toward the season total.", { max: 3e3, step: 10, floor: 100 }),
  cumulative("total_squats", "Total bodyweight squats", "\u{1F9B5}", "strength", "reps", "Every squat counts toward the season total.", { max: 3e3, step: 10, floor: 100 }),
  // ── General activity ────────────────────────────────────────────────────
  freq("workouts_any", "Workouts per week", "\u{1F525}", "activity", "workouts", "Any intentional workout of 20+ minutes."),
  habit("daily_steps", "Daily steps", "\u{1F6B6}", "activity", "Days you hit your step count.", { label: "Steps per day", unit: "steps", default: 1e4, range: { min: 2e3, max: 3e4, step: 500 }, direction: "up" }),
  cumulative("active_minutes", "Active minutes", "\u26A1", "activity", "minutes", "Any exercise or vigorous activity.", { max: 1500, step: 5, floor: 60 }),
  freq("classes", "Classes attended", "\u{1F9D8}", "activity", "classes", "Yoga, spin, HIIT, dance\u2026 any class."),
  freq("sport_sessions", "Sport sessions", "\u{1F3C0}", "activity", "sessions", "Pickleball, hoops, soccer, golf, climbing\u2026"),
  freq("active_commute", "Active commutes", "\u{1F6B2}", "activity", "trips", "Walk or bike instead of driving.", 20),
  // ── Mobility & recovery ─────────────────────────────────────────────────
  habit("stretching", "Stretching / mobility", "\u{1F938}", "recovery", "Days with a stretch or mobility session.", { label: "Minutes per day", unit: "minutes", default: 10, range: { min: 5, max: 60, step: 5 }, direction: "up" }),
  freq("yoga_sessions", "Yoga sessions", "\u{1F9D8}", "recovery", "sessions", "Any yoga practice."),
  freq("rest_days", "Planned rest days", "\u{1F60C}", "recovery", "days", "Real rest days. Recovery counts!", 4),
  freq("cold_heat", "Cold plunge / sauna", "\u{1F9CA}", "recovery", "sessions", "Cold exposure or sauna sessions."),
  habit("foam_rolling", "Foam rolling", "\u{1F9FB}", "recovery", "Days you foam roll."),
  // ── Nutrition ───────────────────────────────────────────────────────────
  habit("protein_target", "Hit protein target", "\u{1F969}", "nutrition", "Days you hit your protein goal.", { label: "Grams per day", unit: "g protein", default: 140, range: { min: 40, max: 300, step: 5 }, direction: "up" }),
  habit("log_food", "Log all food", "\u{1F4DD}", "nutrition", "Days you track everything you eat."),
  habit("calorie_target", "Stay under calorie target", "\u{1F37D}\uFE0F", "nutrition", "Days at or under your calorie target.", { label: "Calories per day", unit: "kcal", default: 2200, range: { min: 1200, max: 5e3, step: 50 }, direction: "down" }),
  habit("water_intake", "Water intake", "\u{1F4A7}", "nutrition", "Days you drink enough water.", { label: "Ounces per day", unit: "oz", default: 80, range: { min: 32, max: 200, step: 4 }, direction: "up" }),
  habit("fruit_veg", "Fruit & veg servings", "\u{1F966}", "nutrition", "Days you hit your servings.", { label: "Servings per day", unit: "servings", default: 5, range: { min: 1, max: 15, step: 1 }, direction: "up" }),
  freq("home_cooked", "Home-cooked meals", "\u{1F373}", "nutrition", "meals", "Meals made at home.", 21),
  habit("no_added_sugar", "No added sugar", "\u{1F6AB}", "nutrition", "Days with no added sugar."),
  habit("no_late_snacking", "No late-night snacking", "\u{1F319}", "nutrition", "Days with nothing after your cutoff time."),
  // ── Sleep ───────────────────────────────────────────────────────────────
  habit("sleep_duration", "Sleep duration", "\u{1F634}", "sleep", "Nights you get enough sleep.", { label: "Hours per night", unit: "hours", default: 7, range: { min: 5, max: 10, step: 0.5 }, direction: "up" }),
  habit("consistent_bedtime", "Consistent bedtime", "\u{1F6CF}\uFE0F", "sleep", "Nights in bed by your target time."),
  habit("no_screens_bed", "No screens before bed", "\u{1F4F5}", "sleep", "Nights screen-free for the last 30+ minutes."),
  // ── Mind ────────────────────────────────────────────────────────────────
  habit("meditation", "Meditation", "\u{1F9E0}", "mind", "Days you meditate.", { label: "Minutes per day", unit: "minutes", default: 10, range: { min: 1, max: 60, step: 1 }, direction: "up" }),
  habit("journaling", "Journaling", "\u{1F4D3}", "mind", "Days you journal."),
  cumulative("time_outdoors", "Time outdoors", "\u{1F332}", "mind", "minutes", "Time spent outside.", { max: 2e3, step: 10, floor: 60 }),
  habit("reading", "Reading", "\u{1F4DA}", "mind", "Days you read.", { label: "Minutes per day", unit: "minutes", default: 20, range: { min: 5, max: 120, step: 5 }, direction: "up" }),
  habit("screen_time", "Daily screen time limit", "\u{1F4F1}", "mind", "Days under your phone screen-time limit.", { label: "Max hours per day", unit: "hours", default: 3, range: { min: 0.5, max: 10, step: 0.5 }, direction: "down" }),
  // ── Reduce / quit ───────────────────────────────────────────────────────
  reduce("alcohol", "Alcoholic drinks", "\u{1F37A}", "drinks", "Keep weekly drinks at or under your limit.", 50),
  reduce("takeout", "Fast food / takeout", "\u{1F354}", "meals", "Keep takeout meals at or under your limit.", 21),
  reduce("sugary_drinks", "Sugary drinks", "\u{1F964}", "drinks", "Soda, juice, sweet coffee drinks\u2026", 40),
  reduce("desserts", "Desserts & sweets", "\u{1F370}", "servings", "Keep sweets at or under your limit.", 30),
  habit("nicotine_free", "Nicotine-free days", "\u{1F6AD}", "reduce", "Days with no nicotine."),
  habit("alcohol_free_days", "Alcohol-free days", "\u{1FAD7}", "reduce", "Days with no alcohol."),
  // ── Body / outcome (max 1 per member) ───────────────────────────────────
  outcome("lose_weight", "Lose weight", "\u2696\uFE0F", "lbs", "Scored on your 7-day average weight. Max 1 lb/week.", { direction: "down", maxWeeklyRate: 1, min: 80, max: 500, step: 0.5 }),
  outcome("gain_weight", "Gain weight (lean bulk)", "\u{1F357}", "lbs", "Scored on your 7-day average weight. Max 0.5 lb/week.", { direction: "up", maxWeeklyRate: 0.5, min: 80, max: 500, step: 0.5 }),
  outcome("waist", "Reduce waist", "\u{1F4CF}", "inches", "Measured at the navel. Max 0.25 in/week.", { direction: "down", maxWeeklyRate: 0.25, min: 20, max: 70, step: 0.25 }),
  outcome("body_fat", "Lower body fat %", "\u{1F4C9}", "%", "Same scale, same conditions. Max 0.5%/week.", { direction: "down", maxWeeklyRate: 0.5, min: 3, max: 60, step: 0.1 })
];
var BY_ID = new Map(TEMPLATES.map((t) => [t.id, t]));
function getTemplate(id) {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`Unknown goal template: ${id}`);
  return t;
}

// src/core/goals.ts
var round2 = (n) => Math.round(n * 100) / 100;
function defaultPlan(spec, nWeeks) {
  const avg = spec.target / nWeeks;
  return avg > spec.baseline * 1.2 ? "ramp" : "steady";
}
function weeklyTargets(spec, nWeeks, template = getTemplate(spec.templateId)) {
  const weeks = Array.from({ length: nWeeks }, (_, i) => i);
  switch (template.type) {
    case "frequency":
    case "habit":
    case "reduce":
      return weeks.map(() => spec.target);
    case "cumulative": {
      const avg = spec.target / nWeeks;
      const plan = spec.plan ?? defaultPlan(spec, nWeeks);
      if (plan === "steady" || nWeeks === 1) return weeks.map(() => round2(avg));
      const w1 = Math.min((spec.baseline + avg) / 2, avg);
      const wN = 2 * avg - w1;
      return weeks.map((k) => round2(w1 + (wN - w1) * k / (nWeeks - 1)));
    }
    case "progressive":
      return weeks.map((k) => round2(spec.baseline + (spec.target - spec.baseline) * (k + 1) / nWeeks));
    case "outcome":
      return weeks.map(() => round2(Math.abs(spec.target - spec.baseline) / nWeeks));
  }
}
var TIER_MULTIPLIER = {
  maintain: 1,
  push: 1.15,
  stretch: 1.3,
  beast: 1.5
};
function tierForStretch(stretch) {
  if (stretch < 0.1) return "maintain";
  if (stretch < 0.35) return "push";
  if (stretch < 0.75) return "stretch";
  return "beast";
}
function outcomeTier(rate, maxRate) {
  const frac = rate / maxRate;
  if (frac <= 0.25 + 1e-9) return "maintain";
  if (frac <= 0.5 + 1e-9) return "push";
  return "stretch";
}
function difficulty(spec, nWeeks, template = getTemplate(spec.templateId)) {
  const t = template;
  const floor = (b) => Math.max(b, t.stretchFloor);
  let stretch;
  switch (t.type) {
    case "frequency":
    case "habit":
      stretch = (spec.target - spec.baseline) / floor(spec.baseline);
      break;
    case "cumulative":
      stretch = (spec.target / nWeeks - spec.baseline) / floor(spec.baseline);
      break;
    case "reduce":
      stretch = (spec.baseline - spec.target) / floor(spec.baseline);
      break;
    case "progressive": {
      const gain = t.direction === "up" ? spec.target - spec.baseline : spec.baseline - spec.target;
      stretch = gain / floor(spec.baseline) * (t.stretchScale ?? 1);
      break;
    }
    case "outcome": {
      const rate = Math.abs(spec.target - spec.baseline) / nWeeks;
      const tier2 = outcomeTier(rate, t.maxWeeklyRate ?? 1);
      return { stretch: round2(rate / (t.maxWeeklyRate ?? 1)), tier: tier2, multiplier: TIER_MULTIPLIER[tier2], belowBaseline: false };
    }
  }
  const tier = tierForStretch(stretch);
  return { stretch: round2(stretch), tier, multiplier: TIER_MULTIPLIER[tier], belowBaseline: stretch < 0 };
}

// src/core/scoring.ts
var PCT_FLOOR = 25;
var PCT_CAP = 120;
var MIN_WEIGH_INS = 3;
var round1 = (n) => Math.round(n * 10) / 10;
function finalizePct(raw) {
  if (!Number.isFinite(raw) || raw < PCT_FLOOR) return 0;
  return Math.min(raw, PCT_CAP);
}
function dailyTotals(logs) {
  const m = /* @__PURE__ */ new Map();
  for (const l of logs) m.set(l.date, (m.get(l.date) ?? 0) + l.value);
  return m;
}
var sum = (logs) => logs.reduce((a, l) => a + l.value, 0);
var mean = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
function habitHitDays(template, spec, logs) {
  const th = template.threshold;
  const threshold = spec.threshold ?? th?.default;
  let hits = 0;
  for (const total of dailyTotals(logs).values()) {
    if (!th || threshold === void 0) hits += total > 0 ? 1 : 0;
    else if (th.direction === "up") hits += total >= threshold ? 1 : 0;
    else hits += total <= threshold ? 1 : 0;
  }
  return Math.min(hits, 7);
}
function averageMeasurement(logs) {
  return mean(logs.map((l) => l.value));
}
function outcomeReference(weeklyLogs, weekIndex, baseline) {
  for (let w = weekIndex - 1; w >= 0; w--) {
    const avg = averageMeasurement(weeklyLogs[w] ?? []);
    if (Number.isFinite(avg)) return avg;
  }
  return baseline;
}
function rawPercent(template, input) {
  const { spec, weekTarget, logs } = input;
  switch (template.type) {
    case "frequency":
    case "cumulative": {
      const actual = sum(logs);
      return { actual, rawPct: weekTarget > 0 ? actual / weekTarget * 100 : 0 };
    }
    case "habit": {
      const actual = habitHitDays(template, spec, logs);
      return { actual, rawPct: weekTarget > 0 ? actual / weekTarget * 100 : 0 };
    }
    case "reduce": {
      if (logs.length === 0) return { actual: NaN, rawPct: 0 };
      const actual = sum(logs);
      if (actual <= weekTarget) return { actual, rawPct: 100 };
      const span = spec.baseline - weekTarget;
      const rawPct = span > 0 ? Math.max(0, 100 - 100 * (actual - weekTarget) / span) : 0;
      return { actual, rawPct };
    }
    case "progressive": {
      if (logs.length === 0) return { actual: NaN, rawPct: 0 };
      const values = logs.map((l) => l.value);
      const up = template.direction === "up";
      const best = up ? Math.max(...values) : Math.min(...values);
      const gained = up ? best - spec.baseline : spec.baseline - best;
      const needed = up ? weekTarget - spec.baseline : spec.baseline - weekTarget;
      return { actual: best, rawPct: needed > 0 ? Math.max(0, gained / needed * 100) : 0 };
    }
    case "outcome": {
      const avg = averageMeasurement(logs);
      if (logs.length < MIN_WEIGH_INS) return { actual: avg, rawPct: 0 };
      const ref = input.reference ?? spec.baseline;
      const change = template.direction === "down" ? ref - avg : avg - ref;
      return { actual: avg, rawPct: weekTarget > 0 ? Math.max(0, change / weekTarget * 100) : 0 };
    }
  }
}
function scoreGoalWeek(input, nWeeks, multiplier) {
  const template = getTemplate(input.spec.templateId);
  const { actual, rawPct } = rawPercent(template, input);
  const pct = finalizePct(rawPct);
  const m = multiplier ?? difficulty(input.spec, nWeeks, template).multiplier;
  return { actual, rawPct: round1(rawPct), pct: round1(pct), multiplier: m, score: round1(pct * m) };
}
function weeklyScore(goalScores) {
  if (goalScores.length === 0) return 0;
  return round1(mean(goalScores));
}

// src/core/league.ts
var MEDIAN = "median";
function median(xs) {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2 * 10) / 10;
}
function compareScores(a, b) {
  const ra = Math.round(a * 10);
  const rb = Math.round(b * 10);
  return ra > rb ? "W" : ra < rb ? "L" : "T";
}
function weekResults(pairings, scores, vsMedian) {
  const active = [...scores.entries()].filter((e) => e[1] !== null);
  const med = median(active.map(([, s]) => s));
  const results = [];
  const vsMed = (u, s) => ({
    userId: u,
    opponent: MEDIAN,
    outcome: compareScores(s, med),
    pointsFor: s,
    pointsAgainst: med
  });
  const hadH2HMedian = /* @__PURE__ */ new Set();
  for (const { home, away } of pairings) {
    const hs = scores.get(home) ?? null;
    const as = away === null ? null : scores.get(away) ?? null;
    if (hs !== null && as !== null && away !== null) {
      results.push({ userId: home, opponent: away, outcome: compareScores(hs, as), pointsFor: hs, pointsAgainst: as });
      results.push({ userId: away, opponent: home, outcome: compareScores(as, hs), pointsFor: as, pointsAgainst: hs });
    } else {
      for (const [u, s] of [[home, hs], [away, as]]) {
        if (u !== null && s !== null && !vsMedian) {
          results.push(vsMed(u, s));
          hadH2HMedian.add(u);
        }
      }
    }
  }
  if (vsMedian) {
    for (const [u, s] of active) if (!hadH2HMedian.has(u)) results.push(vsMed(u, s));
  }
  return results;
}
function standings(memberIds, results, weeklyScores) {
  const rows = new Map(
    memberIds.map((u) => [u, { userId: u, wins: 0, losses: 0, ties: 0, winPct: 0, pointsFor: 0, pointsAgainst: 0 }])
  );
  const h2h = /* @__PURE__ */ new Map();
  for (const { userId, score: score2 } of weeklyScores) {
    const row = rows.get(userId);
    if (row) row.pointsFor = Math.round((row.pointsFor + score2) * 10) / 10;
  }
  for (const r of results) {
    const row = rows.get(r.userId);
    if (!row) continue;
    if (r.outcome === "W") row.wins++;
    else if (r.outcome === "L") row.losses++;
    else row.ties++;
    if (r.opponent !== MEDIAN) {
      row.pointsAgainst = Math.round((row.pointsAgainst + r.pointsAgainst) * 10) / 10;
      const k = `${r.userId}|${r.opponent}`;
      h2h.set(k, (h2h.get(k) ?? 0) + (r.outcome === "W" ? 1 : r.outcome === "L" ? -1 : 0));
    }
  }
  for (const row of rows.values()) {
    const games = row.wins + row.losses + row.ties;
    row.winPct = games ? (row.wins + row.ties / 2) / games : 0;
  }
  return [...rows.values()].sort(
    (a, b) => b.winPct - a.winPct || b.pointsFor - a.pointsFor || (h2h.get(`${b.userId}|${a.userId}`) ?? 0) - (h2h.get(`${a.userId}|${b.userId}`) ?? 0)
  );
}

// src/core/dates.ts
var toUTC = (d) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
};
var fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);
var DAY = 864e5;
function addDays(date, n) {
  return fromUTC(toUTC(date) + n * DAY);
}
function daysBetween(from, to) {
  return Math.round((toUTC(to) - toUTC(from)) / DAY);
}
function weekIndexFor(startMonday, date) {
  const d = daysBetween(startMonday, date);
  return d < 0 ? -1 : Math.floor(d / 7);
}
var LOCK_HOUR = 12;
function tzOffsetMs(timeZone, at) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).formatToParts(at);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUTC - Math.floor(at.getTime() / 1e3) * 1e3;
}
function zonedTime(date, hour, minute, timeZone) {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const off1 = tzOffsetMs(timeZone, new Date(guess));
  let t = guess - off1;
  const off2 = tzOffsetMs(timeZone, new Date(t));
  if (off2 !== off1) t = guess - off2;
  return new Date(t);
}
function weekLockTime(startMonday, weekIndex, timeZone) {
  return zonedTime(addDays(startMonday, (weekIndex + 1) * 7), LOCK_HOUR, 0, timeZone);
}

// src/core/draft.ts
var TIER_ORDER = ["maintain", "push", "stretch", "beast"];
function tierCap(spec) {
  return getTemplate(spec.templateId).type === "outcome" ? "stretch" : "beast";
}
function votedTier(natural, votes, cap = "beast") {
  if (!votes.length) return null;
  const max = TIER_ORDER.indexOf(cap);
  const nat = Math.min(TIER_ORDER.indexOf(natural), max);
  const xs = votes.map((v) => Math.min(v ? TIER_ORDER.indexOf(v) : nat, max)).sort((a, b) => a - b);
  const mid = Math.floor(xs.length / 2);
  if (xs.length % 2) return TIER_ORDER[xs[mid]];
  const [lo, hi] = [xs[mid - 1], xs[mid]];
  return TIER_ORDER[Math.abs(hi - nat) < Math.abs(lo - nat) ? hi : lo];
}
function effectiveDifficulty(spec, nWeeks, tierOverride, tierVotes = []) {
  const d = difficulty(spec, nWeeks);
  const cap = tierCap(spec);
  const clamp = (t) => TIER_ORDER[Math.min(TIER_ORDER.indexOf(t), TIER_ORDER.indexOf(cap))];
  const voted = votedTier(d.tier, tierVotes, cap);
  const [tier, source] = tierOverride ? [clamp(tierOverride), "commissioner"] : voted && voted !== d.tier ? [voted, "voted"] : [d.tier, "calculated"];
  return {
    ...d,
    tier,
    multiplier: TIER_MULTIPLIER[tier],
    overridden: source === "commissioner" && tier !== d.tier,
    naturalTier: d.tier,
    source,
    votedTier: voted
  };
}

// src/core/week.ts
function logsByGoalAndWeek(input) {
  const out = /* @__PURE__ */ new Map();
  const total = Math.max(input.totalWeeks ?? input.nWeeks, input.nWeeks);
  for (const g of input.goals) out.set(g.id, Array.from({ length: total }, () => []));
  for (const l of input.logs) {
    const w = weekIndexFor(input.startDate, l.date);
    const weeks = out.get(l.goalId);
    if (weeks && w >= 0 && w < total) weeks[w].push({ date: l.date, value: Number(l.value) });
  }
  return out;
}
function scoreSeasonWeek(input, weekIndex) {
  const byGoal = logsByGoalAndWeek(input);
  return input.members.filter((u) => !input.irUsers?.has(u)).map((userId) => {
    const goals = input.goals.filter((g) => g.userId === userId).map((g) => {
      const t = getTemplate(g.spec.templateId);
      const weekly = byGoal.get(g.id) ?? [];
      const weekTarget = weeklyTargets(g.spec, input.nWeeks, t)[Math.min(weekIndex, input.nWeeks - 1)];
      const reference = t.type === "outcome" ? outcomeReference(weekly, weekIndex, g.spec.baseline) : void 0;
      const multiplier = effectiveDifficulty(g.spec, input.nWeeks, g.tierOverride, g.tierVotes).multiplier;
      const r = scoreGoalWeek({ spec: g.spec, weekTarget, logs: weekly[weekIndex] ?? [], reference }, input.nWeeks, multiplier);
      return { ...r, goalId: g.id, weekTarget };
    });
    return { userId, score: weeklyScore(goals.map((g) => g.score)), goals };
  });
}
function resolveWeek(input, weekIndex) {
  const scores = scoreSeasonWeek(input, weekIndex);
  const map = new Map(input.members.map((u) => [u, null]));
  for (const s of scores) map.set(s.userId, s.score);
  return { scores, results: weekResults(input.pairings, map, input.vsMedian) };
}

// src/core/playoffs.ts
function playoffRounds(size) {
  return size === 6 ? 3 : size === 4 ? 2 : 0;
}
function totalWeeks(nWeeks, playoffSize) {
  return nWeeks + playoffRounds(playoffSize);
}
function bracket(seeds, size, nWeeks, scoreFor) {
  const field = seeds.slice(0, size);
  const out = { seeds: field, rounds: [] };
  const rounds = playoffRounds(size);
  if (!rounds || field.length < size) return out;
  const seedOf = new Map(field.map((u, i) => [u, i]));
  const bySeed = (a, b) => seedOf.get(a) - seedOf.get(b);
  let pow = 1;
  while (pow * 2 <= field.length) pow *= 2;
  const nByes = field.length === pow ? 0 : 2 * pow - field.length;
  let byes = field.slice(0, nByes);
  let playing = field.slice(nByes);
  for (let r = 0; r < rounds; r++) {
    const week = nWeeks + r;
    const games = [];
    for (let i = 0; i < playing.length / 2; i++) {
      const home = playing[i];
      const away = playing[playing.length - 1 - i];
      const g = { home, away };
      const hs = scoreFor(week, home);
      const as = scoreFor(week, away);
      if (hs !== void 0 && as !== void 0) {
        g.homeScore = hs;
        g.awayScore = as;
        g.winner = compareScores(hs, as) === "L" ? away : home;
      }
      games.push(g);
    }
    out.rounds.push({ week, games, byes });
    if (games.some((g) => !g.winner)) return out;
    const next = [...byes, ...games.map((g) => g.winner)].sort(bySeed);
    if (next.length === 1) {
      const final = games[0];
      out.champion = final.winner;
      out.runnerUp = final.winner === final.home ? final.away : final.home;
      return out;
    }
    byes = [];
    playing = next;
  }
  return out;
}

// supabase/functions/ff-score/handler.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
var Fail = class extends Error {
};
var must = (r) => {
  if (r.error) throw new Fail(r.error.message);
  return r.data;
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let seasonId;
  try {
    seasonId = String((await req.json()).season_id ?? "");
  } catch {
    return json({ error: "body must be JSON with season_id" }, 400);
  }
  if (!/^[0-9a-f-]{36}$/i.test(seasonId)) return json({ error: "season_id required" }, 400);
  const url = Deno.env.get("SUPABASE_URL");
  const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false }
  });
  const { data: visible, error: visErr } = await asCaller.from("ff_seasons").select("id").eq("id", seasonId).maybeSingle();
  if (visErr) return json({ error: visErr.message }, 401);
  if (!visible) return json({ error: "season not found" }, 404);
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  try {
    return json(await score(db, seasonId));
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
async function score(db, seasonId) {
  const season = must(
    await db.from("ff_seasons").select("id, league_id, status, start_date, n_weeks, playoff_size, vs_median, last_scored_week, playoff_seeds, league:ff_leagues(timezone)").eq("id", seasonId).single()
  );
  if (season.status !== "active" && season.status !== "playoffs") {
    return { scored: [], last_scored_week: season.last_scored_week, status: season.status };
  }
  const tz = season.league.timezone;
  const nWeeks = season.n_weeks;
  const total = totalWeeks(nWeeks, season.playoff_size);
  const [members, goals, logs, matchups, irRows, scoreRows, resultRows] = await Promise.all([
    db.from("ff_league_members").select("user_id").eq("league_id", season.league_id),
    db.from("ff_goals").select("id, user_id, template_id, baseline, target, plan, threshold, tier_override, reviews:ff_goal_reviews(verdict, tier_vote)").eq("season_id", seasonId),
    db.from("ff_logs").select("goal_id, logged_for, value").eq("season_id", seasonId).eq("voided", false),
    db.from("ff_matchups").select("week_index, home_id, away_id").eq("season_id", seasonId).eq("is_playoff", false),
    db.from("ff_ir_weeks").select("user_id, week_index").eq("season_id", seasonId),
    db.from("ff_weekly_scores").select("week_index, user_id, score").eq("season_id", seasonId),
    db.from("ff_game_results").select("week_index, user_id, opponent, outcome, points_for, points_against").eq("season_id", seasonId)
  ]).then((rs) => rs.map((r) => must(r)));
  const memberIds = members.map((m) => m.user_id);
  const seasonGoals = goals.map((g) => ({
    id: g.id,
    userId: g.user_id,
    tierOverride: g.tier_override,
    tierVotes: (g.reviews ?? []).filter((r) => r.verdict === "approve").map((r) => r.tier_vote ?? null),
    spec: {
      templateId: g.template_id,
      baseline: Number(g.baseline),
      target: Number(g.target),
      plan: g.plan ?? void 0,
      threshold: g.threshold === null ? void 0 : Number(g.threshold)
    }
  }));
  const seasonLogs = logs.map((l) => ({ goalId: l.goal_id, date: l.logged_for, value: Number(l.value) }));
  const weekScores = /* @__PURE__ */ new Map();
  const addScore = (w, u, s) => {
    if (!weekScores.has(w)) weekScores.set(w, /* @__PURE__ */ new Map());
    weekScores.get(w).set(u, s);
  };
  for (const r of scoreRows) addScore(r.week_index, r.user_id, Number(r.score));
  const regularResults = resultRows.filter((r) => r.week_index < nWeeks).map((r) => ({
    userId: r.user_id,
    opponent: r.opponent,
    outcome: r.outcome,
    pointsFor: Number(r.points_for),
    pointsAgainst: Number(r.points_against)
  }));
  const scoreFor = (w, u) => weekScores.get(w)?.get(u);
  let last = season.last_scored_week;
  let status = season.status;
  let seeds = season.playoff_seeds;
  const hasPlayoffs = playoffRounds(season.playoff_size) > 0 && memberIds.length >= season.playoff_size;
  async function sync() {
    if (last < nWeeks - 1) return;
    if (!hasPlayoffs) {
      const regular = [...weekScores.entries()].filter(([w]) => w < nWeeks).flatMap(([, m]) => [...m].map(([userId, score2]) => ({ userId, score: score2 })));
      return complete(standings(memberIds, regularResults, regular)[0]?.userId ?? null);
    }
    if (!seeds) {
      const regular = [...weekScores.entries()].filter(([w]) => w < nWeeks).flatMap(([, m]) => [...m].map(([userId, score2]) => ({ userId, score: score2 })));
      const ranked = standings(memberIds, regularResults, regular).map((r) => r.userId);
      must(await db.from("ff_seasons").update({ playoff_seeds: ranked.slice(0, season.playoff_size) }).eq("id", seasonId).is("playoff_seeds", null));
      seeds = must(await db.from("ff_seasons").select("playoff_seeds").eq("id", seasonId).single()).playoff_seeds;
    }
    if (status === "active") {
      must(await db.from("ff_seasons").update({ status: "playoffs" }).eq("id", seasonId).eq("status", "active"));
      status = "playoffs";
    }
    const b = bracket(seeds, season.playoff_size, nWeeks, scoreFor);
    const rows = b.rounds.flatMap(
      (r) => r.games.map((g) => ({ season_id: seasonId, week_index: r.week, home_id: g.home, away_id: g.away, is_playoff: true }))
    );
    if (rows.length) must(await db.from("ff_matchups").upsert(rows, { onConflict: "season_id,week_index,home_id", ignoreDuplicates: true }));
    if (b.champion && last >= total - 1) await complete(b.champion);
  }
  async function complete(champion) {
    must(
      await db.from("ff_seasons").update({ status: "complete", champion_id: champion, completed_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", seasonId).in("status", ["active", "playoffs"])
    );
    status = "complete";
  }
  await sync();
  const scored = [];
  const now = Date.now();
  while (status !== "complete" && last + 1 < total && now >= weekLockTime(season.start_date, last + 1, tz).getTime()) {
    const w = last + 1;
    const playoff = w >= nWeeks;
    let pairings;
    if (playoff) {
      const round = bracket(seeds, season.playoff_size, nWeeks, scoreFor).rounds[w - nWeeks];
      if (!round) throw new Fail(`playoff round for week ${w} is not set`);
      pairings = round.games.map((g) => ({ home: g.home, away: g.away }));
    } else {
      pairings = matchups.filter((m) => m.week_index === w).map((m) => ({ home: m.home_id, away: m.away_id }));
    }
    const irUsers = playoff ? void 0 : new Set(irRows.filter((r) => r.week_index === w).map((r) => r.user_id));
    const { scores, results } = resolveWeek(
      {
        startDate: season.start_date,
        nWeeks,
        totalWeeks: total,
        members: memberIds,
        goals: seasonGoals,
        logs: seasonLogs,
        irUsers,
        // Playoff weeks: bracket games only, no median game.
        vsMedian: playoff ? false : season.vs_median,
        pairings
      },
      w
    );
    const computedAt = (/* @__PURE__ */ new Date()).toISOString();
    must(
      await db.from("ff_weekly_scores").upsert(scores.map((s) => ({ season_id: seasonId, week_index: w, user_id: s.userId, score: s.score, goals: s.goals, computed_at: computedAt })))
    );
    must(
      await db.from("ff_game_results").upsert(
        results.map((r) => ({
          season_id: seasonId,
          week_index: w,
          user_id: r.userId,
          opponent: r.opponent,
          outcome: r.outcome,
          points_for: r.pointsFor,
          points_against: r.pointsAgainst
        }))
      )
    );
    const advanced = must(
      await db.from("ff_seasons").update({ last_scored_week: w }).eq("id", seasonId).eq("last_scored_week", w - 1).select("id")
    );
    if (!advanced.length) break;
    last = w;
    for (const s of scores) addScore(w, s.userId, s.score);
    if (!playoff) regularResults.push(...results);
    scored.push(w);
    await sync();
  }
  return { scored, last_scored_week: last, status };
}
