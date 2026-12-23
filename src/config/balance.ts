/**
 * Every tunable game number lives here. All of them are starting values.
 *
 * Stage 1 reads only `map`, `money.start`, `build`, and `undoLimit`. The rest
 * are copied from mayor-plan.md so later stages have one place to look.
 */
export const BALANCE = {
  map: {
    size: 128,
    /** Share of all tiles. The generator hits these on every seed. */
    waterShare: 0.13,
    hillShare: 0.1,
    /** Share of the remaining land. */
    treeShare: 0.24,
    /** Tiles around the center that are always buildable, so every seed is playable. */
    startRadius: 13,
    /** Lakes and hills smaller than this are smoothed away. */
    minFeatureTiles: 10,
  },

  build: {
    road: 100,
    /** Not in the plan: a small price so zoning the whole map is a real choice. */
    zone: 10,
    /** Not in the plan: added per tile when building over trees. */
    clearTrees: 20,
    /** Not in the plan: taking out a road costs a little, a zone is free. */
    removeRoad: 10,
    removeZone: 0,
    park: 500,
    fireStation: 5_000,
    policeStation: 6_000,
    clinic: 6_000,
    school: 8_000,
  },

  undoLimit: 200,

  // ---- Not used until later stages ----

  time: {
    secondsPerDay: 60,
    speeds: [0, 1, 3, 10],
    daysPerYear: 12,
    yearsPerElection: 4,
    minutesPerStep: 10,
  },

  dailyCost: {
    road: 1,
    park: 15,
    fireStation: 120,
    policeStation: 150,
    clinic: 120,
    school: 150,
  },

  money: {
    start: 50_000,
    averageWage: 120,
    startTax: 0.09,
    maxTax: 0.2,
    maxRentChangePerMonth: 0.05,
    bankruptBelow: -20_000,
    bankruptMonths: 3,
  },

  residents: { maxFriends: 6, maxMemories: 12 },

  happinessWeights: {
    housing: 20,
    job: 20,
    safety: 20,
    commute: 15,
    fun: 15,
    air: 10,
  },

  growthSteps: [50, 250, 1_000, 2_500, 5_000],
} as const;
