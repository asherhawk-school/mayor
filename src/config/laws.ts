/**
 * The twelve laws. Each one helps some people and hurts others. The numbers
 * here are used by `src/sim/laws.ts`, and the preview on the Laws screen is
 * measured from them, not written by hand.
 */
export const LAWS = [
  {
    id: 'rentLimits',
    name: 'Rent limits',
    does: 'Landlords must charge 15% less.',
    good: 'People who struggle to pay rent',
    bad: 'Everyone in rented homes, because landlords stop making repairs. Builders also put up fewer homes.',
  },
  {
    id: 'freeBuses',
    name: 'Free buses',
    does: 'Nobody pays a fare, and buses get their own lanes.',
    good: 'People who ride the bus',
    bad: 'Drivers, who lose a lane. The city also loses the fares.',
  },
  {
    id: 'cleanFactories',
    name: 'Factory filters',
    does: 'Factories must clean their smoke.',
    good: 'People who live near factories',
    bad: 'Factory workers, who are paid 5% less to cover it',
  },
  {
    id: 'quietNights',
    name: 'Late-night noise ban',
    does: 'Shops and bars must be quiet after 10 PM.',
    good: 'People who live near shops',
    bad: 'Adults under 35, who have nowhere to go at night',
  },
  {
    id: 'visitorTax',
    name: 'Tourism tax',
    does: 'Visitors pay the city a fee, so fewer of them come.',
    good: 'The budget, and people who live near busy shops',
    bad: 'Shop workers, who are paid 6% less',
  },
  {
    id: 'minimumWage',
    name: 'Minimum wage',
    does: 'Nobody can be paid less than $88 a day.',
    good: 'The lowest-paid workers',
    bad: 'Better-paid workers, whose pay drops 4%. Companies also earn less.',
  },
  {
    id: 'parkingFees',
    name: 'Parking fees',
    does: 'Drivers pay the city to park, so some leave the car at home.',
    good: 'The budget, and people who live by busy roads',
    bad: 'Everyone who drives to work',
  },
  {
    id: 'nightPatrols',
    name: 'Night patrols',
    does: 'Police stop and question people after dark.',
    good: 'People in areas with crime',
    bad: 'Evening and night workers and people under 28, who keep getting stopped',
  },
  {
    id: 'longSchoolDay',
    name: 'Longer school day',
    does: 'School runs two hours longer.',
    good: 'Parents, who can work more and earn 6% more',
    bad: 'Students, who have less time to play. The city also pays for the hours.',
  },
  {
    id: 'truckBan',
    name: 'Truck ban',
    does: 'Trucks must stay off streets with homes.',
    good: 'People who live by busy roads',
    bad: 'Factory workers, who are paid 8% less because deliveries take longer',
  },
  {
    id: 'fastPermits',
    name: 'Fast building permits',
    does: 'Builders can start right away, at any hour.',
    good: 'Renters, whose rent is 6% lower',
    bad: 'People who can already afford their rent, because of the building noise',
  },
  {
    id: 'pensionTopUp',
    name: 'Bigger pensions',
    does: 'Retired people get $25 more a day.',
    good: 'Retired people',
    bad: 'Workers, who pay one more point of income tax',
  },
] as const;

export type LawId = (typeof LAWS)[number]['id'];

export const LAW_EFFECTS = {
  rentLimit: 0.85,
  permitRent: 0.94,
  /** Share of their usual pay. */
  filterPay: 0.95,
  truckPay: 0.92,
  visitorPay: 0.94,
  schoolPay: 1.06,
  lowestPay: 88,
  topPay: 0.96,
  topPayFrom: 105,
  pensionExtra: 25,
  pensionTax: 0.01,
  /** Share of the problem that is left. */
  smokeLeft: 0.4,
  truckFumesLeft: 0.6,
  parkingFumesLeft: 0.65,
  parkingJamLeft: 0.7,
  crimeLeft: 0.6,
  visitorNoiseLeft: 0.5,
  freeBusTripLeft: 0.65,
  /** How much a bus fare bothers a rider, compared with paying to park. */
  fareBother: 0.7,
  /** Extra minutes for drivers next to a bus lane. */
  busLaneMinutes: 4,
  /** Building noise, on the same scale as shop noise. */
  permitNoise: 1.4,
  /** How keen builders are to build homes. */
  rentLimitBuilding: 0.55,
  permitBuilding: 1.4,
  /** City money per day. */
  busFare: 2,
  visitorFee: 5,
  parkingFee: 1.5,
  rentInspectors: 0.3,
  noiseInspectors: 0.2,
  patrolCost: 0.7,
  schoolCost: 3,
  truckCost: 0.2,
  permitCost: 0.3,
} as const;
