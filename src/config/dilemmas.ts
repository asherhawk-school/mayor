/**
 * Offers and problems that land on the mayor's desk. Some choices are secrets.
 * A secret can come out later as a scandal, unless the mayor comes clean first.
 */
export interface Choice {
  label: string;
  /** What the mayor is told before choosing. */
  hint: string;
  /** City money, for a town of 1,000. Grows and shrinks with the city. */
  money?: number;
  /** Points of support right away, from everyone or from the neighborhood it is about. */
  support?: number;
  secret?: { text: string; points: number };
  effect?: 'cameras' | 'endProtest';
}

export interface Dilemma {
  id: string;
  title: string;
  /** `{area}` becomes the neighborhood, and `{money}` the amount in the first choice that has one. */
  text: string;
  minPeople: number;
  choices: Choice[];
  /** What happens if the mayor never answers. */
  otherwise: number;
  /** Set for cards that only come up when something else happens. */
  special?: true;
}

export const DILEMMAS: readonly Dilemma[] = [
  {
    id: 'developer',
    title: 'A developer makes an offer',
    text: 'A developer will give the city {money} if nobody checks the safety of their new homes.',
    minPeople: 120,
    choices: [
      { label: 'Take the money', hint: 'If this gets out, people will be furious.', money: 14_000, secret: { text: "took a developer's money and skipped safety checks", points: -13 } },
      { label: 'Say no', hint: 'Nothing changes.' },
    ],
    otherwise: 1,
  },
  {
    id: 'leak',
    title: 'A factory is leaking',
    text: 'An inspector found a leak at a factory in {area}. Cleaning it up costs {money}. Only the two of you know.',
    minPeople: 120,
    choices: [
      { label: 'Pay for the cleanup', hint: 'People there will be grateful.', money: -4_000, support: 3 },
      { label: 'Keep it quiet', hint: 'Free for now. If this gets out, people will be furious.', secret: { text: 'hid a leak at a factory', points: -12 } },
    ],
    otherwise: 0,
  },
  {
    id: 'cousin',
    title: 'Your cousin needs a job',
    text: 'Your cousin wants to run the parks office. They have never done it before, but they can raise {money} from friends.',
    minPeople: 150,
    choices: [
      { label: 'Hire your cousin', hint: 'If this gets out, people will say you help your family first.', money: 7_000, secret: { text: 'gave a city job to a cousin', points: -9 } },
      { label: 'Say no', hint: 'Nothing changes.' },
    ],
    otherwise: 1,
  },
  {
    id: 'donor',
    title: 'Someone wants to help you win',
    text: 'A factory owner will pay for ads about how good you are. They do not want anyone to know who paid.',
    minPeople: 200,
    choices: [
      { label: 'Accept the ads', hint: 'Support goes up now. If this gets out, it will go down by much more.', support: 4, secret: { text: 'let a factory owner pay for secret ads', points: -12 } },
      { label: 'Say no', hint: 'Nothing changes.' },
    ],
    otherwise: 1,
  },
  {
    id: 'cameras',
    title: 'The police want hidden cameras',
    text: 'The police chief wants to hide cameras around the city. Crime would drop by a quarter for two years.',
    minPeople: 400,
    choices: [
      { label: 'Allow it', hint: 'Safer streets. If this gets out, people will feel spied on.', effect: 'cameras', secret: { text: 'hid cameras around the city', points: -11 } },
      { label: 'Say no', hint: 'Nothing changes.' },
    ],
    otherwise: 1,
  },
  {
    id: 'protest',
    title: 'Protesters block a road',
    text: 'People in {area} are blocking a road. They want you to do something about {problem}. Meeting them and fixing the worst of it would cost {money}.',
    minPeople: 0,
    choices: [
      { label: 'Meet them and pay', hint: 'The road opens, and people there feel heard.', money: -3_000, support: 6, effect: 'endProtest' },
      { label: 'Send the police', hint: 'The road opens right away. People there will remember it.', support: -7, effect: 'endProtest' },
      { label: 'Wait', hint: 'The road stays blocked until tomorrow.' },
    ],
    otherwise: 2,
    special: true,
  },
];
