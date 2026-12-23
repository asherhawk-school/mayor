import { Stage } from './render/stage.ts';
import type { City } from './sim/city.ts';
import { planStroke, type Stroke, type TilePoint } from './sim/stroke.ts';
import { CitiesDialog, randomSeed } from './ui/citiesDialog.ts';
import { Controls } from './ui/controls.ts';
import { CostLabel, describePlan } from './ui/costLabel.ts';
import { byId, dollars, showNotice } from './ui/page.ts';
import { FpsMeter, describeStress } from './ui/speedTest.ts';
import { Toolbar, type Hand } from './ui/toolbar.ts';
import type { FromSim, ToSim } from './worker/protocol.ts';

/**
 * Connects the simulation, the 3D view, and the page. The simulation owns the
 * real city. This keeps a copy for drawing and for previewing costs.
 */
export class Game {
  readonly stage: Stage;
  readonly fps = new FpsMeter();
  city: City | null = null;
  private cityKey = 0;
  private hand: Hand = null;
  /** The drag in progress. */
  private stroke: Stroke | null = null;
  /** Identifies what the preview shows, so it is only rebuilt when something changed. */
  private previewKey = '';

  private readonly worker: Worker;
  private readonly controls: Controls;
  private readonly toolbar: Toolbar;
  private readonly cost = new CostLabel();
  private readonly cities: CitiesDialog;
  private readonly help = byId<HTMLDialogElement>('help');
  private readonly stress: boolean;

  constructor(canvas: HTMLCanvasElement, stress: boolean) {
    this.stress = stress;
    this.stage = new Stage(canvas);
    this.worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<FromSim>) => this.receive(event.data);
    this.worker.onerror = () => showNotice('The simulation stopped. Reload the page to go back to your last autosave.', 'bad');

    this.toolbar = new Toolbar((hand) => this.pick(hand), () => this.undo());
    this.cities = new CitiesDialog((message) => this.send(message));
    this.controls = new Controls(canvas, this.stage.rig, {
      pick: (hand) => this.pick(hand),
      undo: () => this.undo(),
      openCities: () => this.openCities(),
      toggleFps: () => this.fps.toggle(),
      press: () => this.press(),
      release: () => this.release(),
      cancel: () => this.cancel(),
    });
    byId('open-cities').addEventListener('click', () => this.openCities());
    byId('open-help').addEventListener('click', () => this.help.showModal());

    this.pick(null);
    this.send({ type: 'start', newSeed: stress ? 1 : randomSeed(), stress });
    let last = performance.now();
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      this.fps.frame(now - last);
      this.frame(Math.min(0.1, Math.max(0, now - last) / 1000));
      last = now;
    };
    requestAnimationFrame(frame);
  }

  private send(message: ToSim): void {
    this.worker.postMessage(message);
  }

  private receive(message: FromSim): void {
    switch (message.type) {
      case 'city':
        this.cancel();
        this.city = message.city;
        this.cityKey = message.cityKey;
        this.stage.showCity(message.city);
        this.stage.showGrid(this.hand !== null);
        this.toolbar.setUndoCount(0);
        byId('city-name').textContent = message.city.name;
        byId('money').textContent = dollars(message.city.money);
        this.cities.close();
        document.body.classList.remove('loading');
        if (message.isNew && message.cityKey === 1) this.help.showModal();
        if (this.stress) this.startStressReadout(message.city);
        break;
      case 'tiles': {
        const city = this.city!;
        message.tiles.forEach((tile, i) => {
          city.terrain[tile] = message.terrain[i];
          city.built[tile] = message.built[i];
        });
        city.money = message.money;
        this.stage.refreshTiles(message.tiles);
        this.toolbar.setUndoCount(message.undoCount);
        byId('money').textContent = dollars(message.money);
        this.previewKey = '';
        break;
      }
      case 'refused':
        showNotice(
          message.reason === 'money' ? `Not enough money. You need ${dollars(message.shortBy)} more.` : "You can't build there.",
          'bad',
        );
        break;
      case 'saves':
        this.cities.list(message.saves, message.openId);
        break;
      case 'autosave': {
        const words = { saving: 'Saving…', saved: 'Saved', failed: 'Not saved. Storage may be full.', off: 'Not saving' };
        const status = byId('autosave');
        status.textContent = words[message.state];
        status.className = message.state === 'failed' || message.state === 'off' ? 'bad' : '';
        break;
      }
      case 'notice':
        showNotice(message.text, message.tone);
        break;
    }
  }

  private pick(hand: Hand): void {
    this.cancel();
    this.hand = hand;
    this.controls.setHand(hand);
    this.toolbar.show(hand);
    this.stage.showGrid(hand !== null);
  }

  private undo(): void {
    if (!this.cancel()) this.send({ type: 'undo', cityKey: this.cityKey });
  }

  private openCities(): void {
    if (this.city) this.cities.open(this.city);
  }

  private press(): void {
    const at = this.tileUnderPointer(false);
    if (at && this.hand) this.stroke = { tool: this.hand, from: at, to: at };
  }

  private release(): void {
    this.followPointer();
    if (this.stroke) this.send({ type: 'stroke', cityKey: this.cityKey, stroke: this.stroke });
    this.cancel();
  }

  private cancel(): boolean {
    const wasBuilding = this.stroke !== null;
    this.stroke = null;
    this.previewKey = '';
    this.stage.clearPreview();
    this.cost.hide();
    return wasBuilding;
  }

  private frame(seconds: number): void {
    this.controls.update(seconds);
    this.followPointer();
    this.showPreview();
    this.stage.render(seconds);
  }

  /** Stretches the current drag to the tile under the pointer. */
  private followPointer(): void {
    const { stroke } = this;
    const at = stroke && this.tileUnderPointer(true);
    if (!stroke || !at) return;
    const dx = at.x - stroke.from.x;
    const dz = at.z - stroke.from.z;
    // Remember which way the drag set off, so a corner bends the way it was drawn.
    if (dx !== 0 && dz === 0) stroke.bend = 'x';
    else if (dz !== 0 && dx === 0) stroke.bend = 'z';
    else if (dx === 0 && dz === 0) stroke.bend = undefined;
    stroke.to = at;
  }

  private showPreview(): void {
    const { city, hand, controls } = this;
    if (!city || !hand) return;
    let stroke = this.stroke;
    if (!stroke && !controls.isMovingCamera && !controls.isBuilding) {
      const at = this.tileUnderPointer(false);
      if (at) stroke = { tool: hand, from: at, to: at };
    }
    if (!stroke) {
      if (this.previewKey !== '') this.cancel();
      return;
    }
    const { from, to, bend } = stroke;
    const key = [hand, from.x, from.z, to.x, to.z, bend].join();
    const pointer = controls.pointer;
    if (key !== this.previewKey) {
      this.previewKey = key;
      const plan = planStroke(city, stroke);
      this.stage.showPreview(hand, plan);
      if (pointer) this.cost.show(describePlan(city, hand, plan), pointer.x, pointer.y);
    } else if (pointer) {
      this.cost.move(pointer.x, pointer.y);
    }
  }

  /** With `clamp`, a pointer past the edge of the map counts as the nearest edge tile. */
  private tileUnderPointer(clamp: boolean): TilePoint | null {
    const point = this.controls.screenPoint();
    const ground = point && this.stage.rig.groundAt(...point);
    if (!ground || !this.city) return null;
    const last = this.city.size - 1;
    const x = Math.floor(ground.x);
    const z = Math.floor(ground.z);
    if (clamp) return { x: Math.min(last, Math.max(0, x)), z: Math.min(last, Math.max(0, z)) };
    return x < 0 || z < 0 || x > last || z > last ? null : { x, z };
  }

  private startStressReadout(city: City): void {
    this.fps.toggle();
    this.stage.rig.zoom(10);
    for (let i = 0; i < 60; i++) this.stage.rig.update(0.1);
    this.fps.note = describeStress(this.stage, city.built.filter((built) => built !== 0).length);
  }
}
