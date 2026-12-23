import { BALANCE } from '../config/balance.ts';

export const NEEDS = ['housing', 'job', 'safety', 'commute', 'fun', 'air'] as const;
export type Need = (typeof NEEDS)[number];

export const NEED_NAMES: Record<Need, string> = {
  housing: 'Housing',
  job: 'Job and money',
  safety: 'Safety',
  commute: 'Commute',
  fun: 'Fun',
  air: 'Clean air',
};

export const NEED_WEIGHTS: Record<Need, number> = BALANCE.happinessWeights;

/**
 * Everything that can take points off someone's happiness. A person starts at
 * 100 and loses points for each one, up to `most`. The mosts are set so that a
 * need can never lose more than its weight in the plan. For example, someone
 * with no home pays no rent, so `noHome` never adds to `rent`.
 */
export const FACTORS = [
  { id: 'noHome', need: 'housing', most: 20, complaint: 'homelessness' },
  { id: 'rent', need: 'housing', most: 14, complaint: 'high rent' },
  { id: 'crowding', need: 'housing', most: 2, complaint: 'crowded homes' },
  { id: 'noise', need: 'housing', most: 2, complaint: 'noise' },
  { id: 'repairs', need: 'housing', most: 2, complaint: 'run-down buildings' },
  { id: 'noJob', need: 'job', most: 13, complaint: 'unemployment' },
  { id: 'lowPay', need: 'job', most: 7, complaint: 'low pay' },
  { id: 'taxes', need: 'job', most: 6, complaint: 'high taxes' },
  { id: 'broke', need: 'job', most: 5, complaint: 'empty bank accounts' },
  { id: 'noSchool', need: 'job', most: 12, complaint: 'poor schools' },
  { id: 'crime', need: 'safety', most: 8, complaint: 'crime' },
  { id: 'fire', need: 'safety', most: 5, complaint: 'slow fire crews' },
  { id: 'police', need: 'safety', most: 4, complaint: 'slow police' },
  { id: 'clinic', need: 'safety', most: 3, complaint: 'a lack of clinics' },
  { id: 'distance', need: 'commute', most: 10, complaint: 'long trips to work' },
  { id: 'jams', need: 'commute', most: 3.5, complaint: 'traffic' },
  { id: 'parking', need: 'commute', most: 1.5, complaint: 'the cost of getting around' },
  { id: 'parks', need: 'fun', most: 5, complaint: 'a lack of parks' },
  { id: 'shops', need: 'fun', most: 4, complaint: 'a lack of shops' },
  { id: 'friends', need: 'fun', most: 3, complaint: 'loneliness' },
  { id: 'quietNights', need: 'fun', most: 1.5, complaint: 'dull nights' },
  { id: 'patrols', need: 'fun', most: 1.5, complaint: 'being watched' },
  { id: 'smoke', need: 'air', most: 6.5, complaint: 'factory smoke' },
  { id: 'fumes', need: 'air', most: 3.5, complaint: 'busy roads' },
] as const satisfies readonly { id: string; need: Need; most: number; complaint: string }[];

export type FactorId = (typeof FACTORS)[number]['id'];
export const FACTOR_COUNT = FACTORS.length;

/** The position of each factor in a person's list. */
export const F = Object.fromEntries(FACTORS.map((factor, i) => [factor.id, i])) as Record<FactorId, number>;

/** The need each factor belongs to, as a number, for fast adding up. */
export const NEED_OF = Uint8Array.from(FACTORS, (factor) => NEEDS.indexOf(factor.need));
