// Schedules, matchup results, the league median and standings.

export type Outcome = 'W' | 'L' | 'T';
export const MEDIAN = 'median' as const;

export interface Pairing {
  home: string;
  /** null = no opponent this week (odd member count). */
  away: string | null;
}

/** Small deterministic PRNG (mulberry32) so a seed always gives the same schedule. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], seed: number): T[] {
  const r = rng(seed);
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Round-robin (circle method). Repeats the cycle if the season has more weeks
 * than there are opponents. Home/away flips each time the cycle repeats.
 */
export function generateSchedule(memberIds: string[], nWeeks: number, seed = 1): Pairing[][] {
  if (memberIds.length < 2) throw new Error('Need at least 2 members to make a schedule');
  const players: (string | null)[] = shuffle(memberIds, seed);
  if (players.length % 2 === 1) players.push(null);
  const n = players.length;
  const rounds: Pairing[][] = [];

  const ring = [...players];
  for (let r = 0; r < n - 1; r++) {
    const pairs: Pairing[] = [];
    for (let i = 0; i < n / 2; i++) {
      let a = ring[i];
      let b = ring[n - 1 - i];
      if (r % 2 === 1) [a, b] = [b, a];
      if (a === null) [a, b] = [b, a];
      pairs.push({ home: a as string, away: b });
    }
    rounds.push(pairs);
    // Keep ring[0] fixed, rotate the rest clockwise.
    ring.splice(1, 0, ring.pop()!);
  }

  return Array.from({ length: nWeeks }, (_, w) => {
    const cycle = Math.floor(w / rounds.length);
    const base = rounds[w % rounds.length];
    if (cycle % 2 === 0) return base;
    return base.map((p) => (p.away === null ? p : { home: p.away, away: p.home }));
  });
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round(((s[mid - 1] + s[mid]) / 2) * 10) / 10;
}

export function compareScores(a: number, b: number): Outcome {
  const ra = Math.round(a * 10);
  const rb = Math.round(b * 10);
  return ra > rb ? 'W' : ra < rb ? 'L' : 'T';
}

export interface GameResult {
  userId: string;
  /** Opponent's user id, or 'median'. */
  opponent: string;
  outcome: Outcome;
  pointsFor: number;
  pointsAgainst: number;
}

/**
 * All results for one week.
 * `scores`: userId → weekly score, or null if the member declared an IR week.
 *
 * Rules:
 *  - IR members get no results that week.
 *  - With vsMedian on, every active member also plays the league median.
 *  - If you have no active opponent (bye or opponent on IR), your head-to-head
 *    game is played against the median. If vsMedian is already on, you
 *    just get the one median game.
 */
export function weekResults(pairings: Pairing[], scores: Map<string, number | null>, vsMedian: boolean): GameResult[] {
  const active = [...scores.entries()].filter((e): e is [string, number] => e[1] !== null);
  const med = median(active.map(([, s]) => s));
  const results: GameResult[] = [];
  const vsMed = (u: string, s: number): GameResult => ({
    userId: u,
    opponent: MEDIAN,
    outcome: compareScores(s, med),
    pointsFor: s,
    pointsAgainst: med,
  });

  const hadH2HMedian = new Set<string>();
  for (const { home, away } of pairings) {
    const hs = scores.get(home) ?? null;
    const as = away === null ? null : (scores.get(away) ?? null);
    if (hs !== null && as !== null && away !== null) {
      results.push({ userId: home, opponent: away, outcome: compareScores(hs, as), pointsFor: hs, pointsAgainst: as });
      results.push({ userId: away, opponent: home, outcome: compareScores(as, hs), pointsFor: as, pointsAgainst: hs });
    } else {
      for (const [u, s] of [[home, hs], [away, as]] as [string | null, number | null][]) {
        if (u !== null && s !== null && !vsMedian) {
          results.push(vsMed(u, s));
          hadH2HMedian.add(u);
        }
      }
    }
  }
  if (vsMedian) for (const [u, s] of active) if (!hadH2HMedian.has(u)) results.push(vsMed(u, s));
  return results;
}

export interface StandingRow {
  userId: string;
  wins: number;
  losses: number;
  ties: number;
  winPct: number;
  pointsFor: number;
  pointsAgainst: number;
}

/**
 * Standings. Tiebreakers: win %, then total points scored, then head-to-head.
 * `weeklyScores` has one entry per member per scored (non-IR) week. Points For
 * comes from it, so the median game never double-counts a week.
 */
export function standings(
  memberIds: string[],
  results: GameResult[],
  weeklyScores: { userId: string; score: number }[],
): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    memberIds.map((u) => [u, { userId: u, wins: 0, losses: 0, ties: 0, winPct: 0, pointsFor: 0, pointsAgainst: 0 }]),
  );
  const h2h = new Map<string, number>(); // "a|b" → net wins of a over b

  for (const { userId, score } of weeklyScores) {
    const row = rows.get(userId);
    if (row) row.pointsFor = Math.round((row.pointsFor + score) * 10) / 10;
  }

  for (const r of results) {
    const row = rows.get(r.userId);
    if (!row) continue;
    if (r.outcome === 'W') row.wins++;
    else if (r.outcome === 'L') row.losses++;
    else row.ties++;
    if (r.opponent !== MEDIAN) {
      row.pointsAgainst = Math.round((row.pointsAgainst + r.pointsAgainst) * 10) / 10;
      const k = `${r.userId}|${r.opponent}`;
      h2h.set(k, (h2h.get(k) ?? 0) + (r.outcome === 'W' ? 1 : r.outcome === 'L' ? -1 : 0));
    }
  }
  for (const row of rows.values()) {
    const games = row.wins + row.losses + row.ties;
    row.winPct = games ? (row.wins + row.ties / 2) / games : 0;
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.winPct - a.winPct ||
      b.pointsFor - a.pointsFor ||
      (h2h.get(`${b.userId}|${a.userId}`) ?? 0) - (h2h.get(`${a.userId}|${b.userId}`) ?? 0),
  );
}
