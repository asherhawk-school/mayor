import { BALANCE } from '../config/balance.ts';
import type { LawId } from '../config/laws.ts';
import { dilemmaView, type DilemmaView } from './dilemmas.ts';
import type { LawEffect, LawPreviews } from './laws.ts';
import { areaName } from './names.ts';
import { possiblePromises, promiseProgress, speechProblem, type MayorPromise, type PromiseKind } from './promises.ts';
import type { World } from './world.ts';

/** Everything the City Hall screen shows: promises and laws. */
export interface CityHallReport {
  promises: { id: number; text: string; status: MayorPromise['status']; progress: string; daysLeft: number }[];
  /** Why no speech can be given today, or null. */
  speechProblem: string | null;
  options: { kind: PromiseKind; text: string }[];
  /** People needed before laws can be passed, or null when they can. */
  lawsAt: number | null;
  areaLawsAt: number | null;
  laws: { id: LawId; areas: number[] | null | undefined; effect: LawEffect }[];
  neighborhoods: { area: number; name: string; people: number }[];
  dilemma: DilemmaView | null;
  /** Things the mayor could still admit. */
  secrets: { id: number; text: string; cost: number }[];
}

export function cityHallReport(w: World, previews: LawPreviews): CityHallReport {
  const { state, maps, city } = w;
  const { unlockAt } = BALANCE;
  const neighborhoods = [...maps.areaPeople]
    .map((people, area) => ({ area, name: areaName(city.seed, area), people }))
    .filter(({ people }) => people > 0)
    .sort((a, b) => b.people - a.people);
  const newestFirst = [...state.promises].reverse();
  return {
    promises: [...newestFirst.filter(({ status }) => status === 'open'), ...newestFirst.filter(({ status }) => status !== 'open').slice(0, 4)].map(
      (promise) => ({
        id: promise.id,
        text: promise.text,
        status: promise.status,
        progress: promise.status === 'open' ? promiseProgress(w, promise) : '',
        daysLeft: promise.due - w.day,
      }),
    ),
    speechProblem: speechProblem(w),
    options: possiblePromises(w),
    lawsAt: state.peak >= unlockAt.laws ? null : unlockAt.laws,
    areaLawsAt: state.peak >= unlockAt.areaLaws ? null : unlockAt.areaLaws,
    laws: previews.all().map(({ id, effect }) => ({ id, areas: state.laws.find((law) => law.id === id)?.areas, effect })),
    neighborhoods,
    dilemma: dilemmaView(w),
    secrets: state.secrets
      .filter(({ status }) => status === 'hidden')
      .map(({ id, text, points }) => ({ id, text, cost: Math.round(-points * BALANCE.dilemmas.confessShare) })),
  };
}
