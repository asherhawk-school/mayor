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
    /** Not in the plan: a road tile over water. */
    bridge: 600,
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
    busStop: 1_500,
  },

  /** The most people the city has ever had must reach this before a tool can be used. */
  unlockAt: { fire: 250, police: 250, clinic: 250, school: 250, bus: 1_000, apartments: 1_000, towers: 2_500, laws: 1_000, areaLaws: 2_500 },

  undoLimit: 200,

  time: {
    secondsPerDay: 60,
    speeds: [0, 1, 3, 10],
    daysPerYear: 12,
    /** A new city begins on an April morning. January is month 0. */
    startMonth: 3,
    startHour: 8,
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
    /** Buses: how close a stop must be, the wait, and how much room a rider takes on the road. */
    busReach: 7,
    busWait: 8,
    busShare: 0.1,
    /** New routes worked out per step, so a rush hour cannot freeze the game. */
    routesPerStep: 60,
  },

  dailyCost: {
    road: 1,
    bridge: 6,
    park: 15,
    fireStation: 120,
    policeStation: 150,
    clinic: 120,
    school: 150,
    busStop: 40,
    /** Water, trash, and city staff. Cost per person, plus more per person as the city grows. */
    adminPerPerson: 2.6,
    adminGrowth: 0.8,
  },

  money: {
    start: 50_000,
    averageWage: 120,
    startTax: 0.09,
    maxTax: 0.2,
    maxRentChangePerMonth: 0.05,
    bankruptBelow: -20_000,
    bankruptMonths: 3,
    /** Months between the warning and the end of the game. */
    graceMonths: 3,
    /** Department budgets, as a share of normal. */
    minFunding: 0.5,
    maxFunding: 1.5,
    loanStep: 10_000,
    /** The most you can owe: this much, plus an amount per person. */
    loanBase: 30_000,
    loanPerPerson: 20,
    loanInterestPerDay: 0.008,
    /** Paid once each time the city first reaches the next growth step. */
    growthGrants: [0, 5_000, 10_000, 20_000, 50_000],
  },

  /** Money that people and businesses handle. All amounts are per day. */
  economy: {
    pension: 70,
    benefit: 25,
    /** Pay compared with the average wage. */
    shopPay: 0.92,
    factoryPay: 1.04,
    /** What an adult and a child would like to spend in shops, and the least they get by on. */
    adultSpending: 40,
    childSpending: 12,
    basicSpending: 0.35,
    startSavings: 400,
    /** Sales one shop worker can handle, and what one factory worker makes. */
    salesPerWorker: 190,
    outputPerWorker: 172,
    shopCost: 60,
    factoryCost: 140,
    /** Factory orders swing this much above and below normal, over this many days. */
    orderSwing: 0.13,
    /** The number of people at which a city feels the full swing. */
    fullSwingAt: 600,
    orderDays: 38,
    startCash: 2_000,
    closeBelow: -1_500,
    /** Business tax above the starting rate puts companies off by this much per point. */
    taxDrag: 6,
  },

  rent: {
    start: 42,
    lowest: 20,
    /** Builders start homes once rent covers their costs. Land costs more in a bigger city: this much per doubling past 125 people. */
    toBuild: 28,
    toBuildPerDoubling: 5,
    /** Rent stays put when this share of homes is empty. */
    normalVacancy: 0.07,
    /** Landlords stop raising rent at this share of the average household's pay. */
    highestShare: 0.72,
  },

  growth: {
    /** No new factories open while orders are below this. */
    ordersToOpen: 0.92,
    /** Families who would like to move in each day: a fixed number plus a share of the population. */
    familiesPerDay: 1.2,
    familiesPerPerson: 0.013,
    /** New buildings per day: at least this many, or a share of what is there. */
    buildingsPerDay: 2,
    buildingShare: 0.06,
    /** The village that settles a map where nobody has ever lived, at most. */
    founders: { people: 50, homes: 10, shops: 3, factories: 1 },
    /** Days a building must stand before it can be replaced by a bigger one. */
    upgradeAge: 8,
    /** Days a family puts up with having no home, or no money, before leaving. */
    /** Below this happiness, families start to leave. Nobody moves to a city this unhappy. */
    leaveBelow: 42,
    leaveChance: 0.05,
    homelessDays: 4,
    brokeDays: 6,
    noJobDays: 12,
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
    /** The latest anyone goes to bed, counted from when they last did. */
    latestBedSteps: 158,
    dayOffChance: 1 / 7,
    /** Skill a school leaver gains for each extra 100% of school budget, or loses for each cut. */
    schoolSkill: 0.3,
  },

  happinessWeights: {
    housing: 20,
    job: 20,
    safety: 20,
    commute: 15,
    fun: 15,
    air: 10,
  },

  /** What counts as good and bad for each need. The points come from `src/sim/factors.ts`. */
  mood: {
    /** Share of the gap closed each day, so one bad day does not ruin anyone. */
    speed: 0.25,
    fairRent: 0.25,
    pointsPerRentShare: 52,
    /** Daily pay that is fine, and pay that is as bad as it gets. */
    fairPay: 100,
    poorPay: 55,
    fairTax: 0.05,
    /** A village of this many people expects no stations. A town of the second size expects them all. */
    villageSize: 180,
    townSize: 420,
    goodMinutes: 12,
    slowMinutes: 18,
    noHelpMinutes: 60,
    minutesPerRoadTile: 1.1,
    peoplePerStation: 1_300,
    /** Minutes to work. */
    /** Points a parent loses when a child has no school. */
    parentWorry: 2,
    shortTrip: 30,
    longTrip: 90,
    badJam: 18,
    /** Tiles from home. */
    nearPark: 6,
    farPark: 16,
    nearShop: 9,
    farShop: 22,
    smokeReach: 7,
    smokePerLevel: 0.34,
    badSmoke: 1.6,
    /** Cars passing at the busiest time. */
    quietRoad: 8,
    busyRoad: 40,
    baseCrime: 0.08,
    crimeFromJobless: 1.6,
    crimeWithoutPolice: 0.5,
    crimeSpeed: 0.2,
  },

  /** What people think of the mayor, 0 to 100. */
  opinion: {
    start: 50,
    /** How far newcomers already lean toward what the locals think of the mayor, 0 to 1. */
    hearsay: 0.6,
    /** Share of the gap to their happiness closed each day. */
    drift: 0.08,
    friendPull: 0.04,
    forgetBelow: 0.4,
    /** Days the biggest problem can go on with the mayor doing nothing at all. */
    patience: 6,
    ignored: -9,
    /** Extra anger for each day since the mayor last did anything. */
    ignoredPerDay: -0.22,
    afterWin: 3,
    homeTornDown: -18,
    /** Laws are remembered by the points of happiness they add or take, times this. */
    lawMemory: 0.8,
    mostLawMemory: 6,
    laidOff: -4,
    newPark: 4,
    newStation: 5,
    /** Reach of those good memories, in tiles. */
    newPlaceReach: 10,
    /** For each point of tax. */
    taxPoint: -1.6,
    taxCutPoint: 0.9,
  },

  promises: {
    mostOpen: 3,
    daysBetween: 6,
    /** Deadlines to choose from, in days. */
    lengths: [12, 24],
    made: 3,
    kept: 8,
    broken: -12,
  },

  /** The tutorial. */
  goals: {
    jobLots: 4,
    homeLots: 12,
    /** The first village has 32 tiles of road. Above this, the player has drawn some. */
    firstRoads: 37,
    sizes: [100, 175, 250],
  },

  /** The newspaper comes out once a season. */
  paper: { daysBetween: 3, kept: 16 },

  trouble: {
    /** Nothing goes wrong until people have been warned for this many days. */
    warnDays: 2,
    /** Risk below this is normal life. For fire, it is a crew about 17 minutes away. */
    worryAt: 0.3,
    /** Chance of a fire per day for each risky building, and the most for a whole city. */
    fireRate: 0.0016,
    mostFires: 0.45,
    factoryFires: 2.5,
    badRepairsRisk: 0.5,
    /** Steps of 10 minutes. A tall building takes 2 longer for each level. */
    stepsToBurn: 7,
    stepsToSpread: 4,
    spreadChance: 0.07,
    /** With no fire crew, neighbors with buckets take this many times longer. */
    noCrewSlower: 2,
    fireLost: -16,
    fireNearby: -3,
    fireSaved: 5,
    /** Crime below this level is only a feeling. Above it, people get robbed. */
    crimeFrom: 0.3,
    crimeRate: 0.9,
    shopLoss: 600,
    leastStolen: 80,
    shareStolen: 0.3,
    robbed: -8,
    crimeNearby: -1.5,
    /** A neighborhood takes to the streets when support stays below this for more than this many days. */
    protestBelow: 38,
    protestAdults: 25,
    angryDays: 3,
    protestSteps: 132,
    protestMinutes: 15,
    protestRest: 10,
  },

  dilemmas: {
    firstDay: 9,
    daysBetween: 11,
    chance: 0.3,
    daysToAnswer: 5,
    leakChance: 0.8,
    leastSecretDays: 8,
    moreSecretDays: 16,
    /** Reporters start asking this many days before a story runs. */
    rumorDays: 3,
    /** Admitting it yourself costs this share of what a scandal would. */
    confessShare: 0.35,
    cameraDays: 24,
    cameraCrimeLeft: 0.75,
  },

  elections: {
    /** The opinion a mayor needs for an even chance at someone's vote. */
    rivalAppeal: 66,
    /** Some rivals are up to this much better or worse than that. */
    rivalSpread: 7,
    /** Extra pull of a rival who talks about what is bothering you, per point lost. */
    campaignPull: 0.5,
    /** Smaller means people vote more predictably. */
    certainty: 7,
    pollEvery: 7,
    pollSize: 400,
    campaignDays: 24,
    /** Attack ads run in the last days before a vote. */
    adDays: 12,
    adPoints: -2.2,
    /** A need must cost voters this many points before a rival can make an ad about it. */
    adFrom: 2.5,
  },

  growthSteps: [50, 250, 1_000, 2_500, 5_000],
} as const;
