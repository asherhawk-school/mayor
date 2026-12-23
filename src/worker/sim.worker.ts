import { claimCity } from './cityLock.ts';
import type { FromSim, ToSim } from './protocol.ts';
import { SaveStore } from './saveStore.ts';
import { SimHost } from './simHost.ts';

const scope = self as unknown as {
  postMessage(message: FromSim): void;
  onmessage: ((event: MessageEvent<ToSim>) => void) | null;
};

const host = new SimHost((message) => scope.postMessage(message), () => SaveStore.open(), claimCity);
scope.onmessage = (event) => void host.receive(event.data);

let last = performance.now();
setInterval(() => {
  const now = performance.now();
  // A gap over a second means the tab was asleep. The city waits rather than rushing to catch up.
  host.elapse(Math.min(1, (now - last) / 1000));
  last = now;
}, 25);
