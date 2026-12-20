// Playoffs: single elimination after the regular season.
//
// 4 teams: 1v4, 2v3, then the final (2 weeks).
// 6 teams: seeds 1–2 get a bye; 3v6, 4v5; then 1 vs the lowest seed left and
// 2 vs the other; then the final (3 weeks).
// The better seed is always "home" and wins a tie.
// Playoff weeks reuse the final regular-season week's targets (see week.ts).

import { compareScores } from './league';

export const PLAYOFF_SIZES = [0, 4, 6] as const;

export function playoffRounds(size: number): number {
  return size === 6 ? 3 : size === 4 ? 2 : 0;
}

/** Regular season plus playoff weeks. */
export function totalWeeks(nWeeks: number, playoffSize: number): number {
  return nWeeks + playoffRounds(playoffSize);
}

export interface BracketGame {
  home: string; // better seed
  away: string;
  homeScore?: number;
  awayScore?: number;
  /** Set once both scores are final. */
  winner?: string;
}

export interface BracketRound {
  /** Season week index this round is played in. */
  week: number;
  games: BracketGame[];
  /** Seeds sitting this round out. */
  byes: string[];
}

export interface Bracket {
  /** Seed order, best first. */
  seeds: string[];
  /** Rounds known so far (a round appears once its teams are known). */
  rounds: BracketRound[];
  champion?: string;
  runnerUp?: string;
}

/**
 * The bracket as far as it can be worked out.
 * `seeds`: top `size` members, best first (from the regular-season standings).
 * `scoreFor(week, userId)`: the final weekly score, or undefined if not final yet.
 */
export function bracket(
  seeds: string[],
  size: number,
  nWeeks: number,
  scoreFor: (week: number, userId: string) => number | undefined,
): Bracket {
  const field = seeds.slice(0, size);
  const out: Bracket = { seeds: field, rounds: [] };
  const rounds = playoffRounds(size);
  if (!rounds || field.length < size) return out;
  const seedOf = new Map(field.map((u, i) => [u, i]));
  const bySeed = (a: string, b: string) => seedOf.get(a)! - seedOf.get(b)!;

  // Byes bring the first round to a power of two.
  let pow = 1;
  while (pow * 2 <= field.length) pow *= 2;
  const nByes = field.length === pow ? 0 : 2 * pow - field.length;
  let byes = field.slice(0, nByes);
  let playing = field.slice(nByes);

  for (let r = 0; r < rounds; r++) {
    const week = nWeeks + r;
    const games: BracketGame[] = [];
    for (let i = 0; i < playing.length / 2; i++) {
      const home = playing[i];
      const away = playing[playing.length - 1 - i];
      const g: BracketGame = { home, away };
      const hs = scoreFor(week, home);
      const as = scoreFor(week, away);
      if (hs !== undefined && as !== undefined) {
        g.homeScore = hs;
        g.awayScore = as;
        g.winner = compareScores(hs, as) === 'L' ? away : home;
      }
      games.push(g);
    }
    out.rounds.push({ week, games, byes });
    if (games.some((g) => !g.winner)) return out;

    const next = [...byes, ...games.map((g) => g.winner!)].sort(bySeed);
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
