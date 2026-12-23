import type { FromSim, ToSim } from './protocol.ts';
import { SaveStore } from './saveStore.ts';
import { SimHost } from './simHost.ts';

const scope = self as unknown as {
  postMessage(message: FromSim): void;
  onmessage: ((event: MessageEvent<ToSim>) => void) | null;
};

const host = new SimHost((message) => scope.postMessage(message), () => SaveStore.open());
scope.onmessage = (event) => void host.receive(event.data);
