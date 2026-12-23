/**
 * Balance bots: simple mayors that play whole cities with no graphics.
 *
 *   npm run bots                   100 cities for each bot
 *   npm run bots -- 20             20 cities for each bot
 *   npm run bots -- 20 fixer       only one bot
 *   npm run bots -- 1 fixer watch  one city, printed as it grows
 *
 * Cities are shared between a few processes, so 100 each takes about a minute.
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { FACTORS } from '../../src/sim/factors.ts';
import { foundTown } from '../../src/sim/town.ts';
import { DAYS_PER_TERM } from '../../src/sim/calendar.ts';
import { BOTS, complaints, dailyIncome, type BotName } from './bots.ts';

export interface Outcome {
  bot: BotName;
  seed: number;
  /** Elections won before losing, going broke, or reaching the end of the run. */
  wins: number;
  over: string | null;
  day: number;
  money: number;
  population: number;
  /** Vote share at each election. */
  votes: number[];
}

/** Long enough for two elections. */
const DAYS = DAYS_PER_TERM * 2 + 1;

export function playCity(bot: BotName, seed: number, days = DAYS, watch = false): Outcome {
  const w = foundTown(seed);
  const play = BOTS[bot](w);
  while (w.day < days && !w.state.over) {
    play(w);
    for (let i = 0; i < 144 && !w.state.over; i++) w.advance();
    if (watch && w.day % 4 === 0) {
      const { needs, happiness, support } = w.mood;
      const factors = complaints(w).slice(0, 4).join(' ');
      const lost = needs.map((n) => n.toFixed(1).padStart(4)).join(' ');
      console.log(
        `day ${String(w.day).padStart(3)}  ${String(w.people.count).padStart(4)} people  $${String(w.city.money).padStart(7)} ${String(Math.round(dailyIncome(w))).padStart(6)}/day  happy ${happiness.toFixed(0)}  support ${support.toFixed(0)}  needs ${lost}  left ${w.left}  ${factors}`,
      );
    }
  }
  return {
    bot,
    seed,
    wins: w.state.elections.filter((election) => election.won).length,
    over: w.state.over,
    day: w.day,
    money: w.city.money,
    population: w.people.count,
    votes: w.state.elections.map((election) => election.votesFor / (election.votesFor + election.votesAgainst)),
  };
}

const percent = (part: number, whole: number) => `${Math.round((part / Math.max(1, whole)) * 100)}%`.padStart(4);
const middle = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

function summarize(bot: BotName, all: Outcome[]): string {
  const votes = (n: number) => middle(all.flatMap(({ votes: list }) => (list[n] === undefined ? [] : [list[n]])));
  return [
    bot.padEnd(8),
    `lost 1st vote ${percent(all.filter((o) => o.over === 'voted out' && o.wins === 0).length, all.length)}`,
    `lost 2nd ${percent(all.filter((o) => o.over === 'voted out' && o.wins === 1).length, all.length)}`,
    `won both ${percent(all.filter((o) => o.wins >= 2).length, all.length)}`,
    `broke ${percent(all.filter((o) => o.over === 'broke').length, all.length)}`,
    `| typical vote ${(votes(0) * 100).toFixed(0)}%, ${(votes(1) * 100).toFixed(0)}%`,
    `| people ${middle(all.map((o) => o.population))}`,
    `| money $${middle(all.map((o) => o.money)).toLocaleString('en-US')}`,
  ].join('  ');
}

async function main(): Promise<void> {
  const [howMany = '100', only = 'all', mode = ''] = process.argv.slice(2);
  const names = only === 'all' ? (Object.keys(BOTS) as BotName[]) : [only as BotName];
  if (mode === 'watch') {
    console.log(playCity(names[0], Number(howMany), DAYS, true));
    return;
  }
  if (mode === 'worker') {
    // Started by the code below. Plays the cities it was given and prints one line of JSON for each.
    for (const job of process.argv.slice(5)) {
      const [bot, seed] = job.split(':');
      console.log(JSON.stringify(playCity(bot as BotName, Number(seed))));
    }
    return;
  }
  const started = performance.now();
  const jobs = names.flatMap((bot) => Array.from({ length: Number(howMany) }, (_, i) => `${bot}:${i + 1}`));
  // Half the processor, so the computer stays usable.
  const workers = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)), jobs.length);
  const outcomes = (
    await Promise.all(Array.from({ length: workers }, (_, worker) => runWorker(jobs.filter((_, i) => i % workers === worker))))
  ).flat();
  for (const bot of names) console.log(summarize(bot, outcomes.filter((outcome) => outcome.bot === bot)));
  console.log(`${outcomes.length} cities in ${((performance.now() - started) / 1000).toFixed(0)} seconds. ${FACTORS.length} factors.`);
}

function runWorker(jobs: string[]): Promise<Outcome[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '0', 'all', 'worker', ...jobs], { stdio: ['ignore', 'pipe', 'inherit'] });
    let output = '';
    child.stdout.on('data', (data) => (output += data));
    child.on('exit', (code) => {
      if (code !== 0) return reject(new Error(`A bot process stopped with code ${code}.`));
      resolve(output.trim().split('\n').map((line) => JSON.parse(line) as Outcome));
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
