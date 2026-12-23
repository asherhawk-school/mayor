/** Every tunable game number lives here. All of them are starting values. */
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

  time: {
    secondsPerDay: 60,
    speeds: [0, 1, 3, 10],
    daysPerYear: 12,
    yearsPerElection: 4,
    minutesPerStep: 10,
  },

  /** Lists run from level 1 to level 3: small, medium, and tall buildings. */
  buildings: {
    /** Households that fit. A crowded building can hold half as many again. */
    homeUnits: [2, 8, 20],
    shopJobs: [6, 14, 30],
    factoryJobs: [12, 24, 48],
    /** Jobs open on the first day. */
    shopStartJobs: 3,
    factoryStartJobs: 6,
    schoolSeats: 150,
  },

  travel: {
    walkMinutesPerTile: 4,
    driveMinutesPerTile: 2,
    /** Getting in and out of the car. */
    parkingMinutes: 4,
    /** Trips up to this many tiles are walked. */
    walkTiles: 5,
    childWalkTiles: 8,
    /** Cars one road tile can take in a step before it slows down. */
    roadCapacity: 14,
    /** How much of the recent traffic is still on the road one step later. */
    flowKept: 0.7,
    /** Share of remembered routes planned again each day. */
    replanPerDay: 0.05,
    /** New routes worked out per step, so a rush hour cannot freeze the game. */
    routesPerStep: 60,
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

  residents: {
    maxFriends: 6,
    maxMemories: 12,
    adultAge: 18,
    schoolAge: 5,
    retireAge: 66,
    /** Steps of 10 minutes. */
    sleepSteps: 48,
    workSteps: 48,
    schoolSteps: 42,
    /** Shift starts: 8:00, 15:00, and 22:00, and how many workers have each. */
    shiftStart: [48, 90, 132],
    shiftShare: [0.78, 0.13, 0.09],
    /** Bedtime comes this long before the next shift. */
    bedBeforeShift: [60, 78, 84],
    dayOffChance: 1 / 7,
  },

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
