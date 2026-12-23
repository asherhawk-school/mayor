/** Who runs against the mayor. Each kind of rival is strong in a different way. */
export const PERSONALITIES = [
  { id: 'loud', about: 'a loud radio host', style: 'Their ads hit hard, but many people find them annoying.', strength: -3, adPower: 1.6, adEvery: 3 },
  { id: 'kind', about: 'a well-loved school principal', style: 'People like them, so they start ahead. Their ads are gentle.', strength: 3, adPower: 0.6, adEvery: 4 },
  { id: 'rich', about: 'a wealthy business owner', style: 'They can pay for ads almost every day.', strength: 0, adPower: 0.8, adEvery: 2 },
  { id: 'careful', about: 'a lawyer who reads everything', style: 'They dig up broken promises and secrets.', strength: -1, adPower: 1, adEvery: 3 },
] as const;

export type Personality = (typeof PERSONALITIES)[number]['id'];
