import { BALANCE } from './config/balance.ts';
import type { PlaceView } from './render/buildings.ts';
import { Stage } from './render/stage.ts';
import type { Action } from './sim/actions.ts';
import type { City } from './sim/city.ts';
import type { PersonDetail } from './sim/describe.ts';
import type { GoalView } from './sim/goals.ts';
import { planStroke, type Stroke, type TilePoint } from './sim/stroke.ts';
import { BudgetPanel } from './ui/budgetPanel.ts';
import { CitiesDialog, randomSeed } from './ui/citiesDialog.ts';
import { CityHallPanel } from './ui/cityHallPanel.ts';
import { DilemmaCard } from './ui/dilemmaCard.ts';
import { GoalCard } from './ui/goalCard.ts';
import { NewsFeed } from './ui/newsFeed.ts';
import { NewsPanel } from './ui/newsPanel.ts';
import type { OverlayKind } from './sim/reports.ts';
import { NEED_NAMES } from './sim/factors.ts';
import { showBankruptcy, showElection, showGoalReached } from './ui/ending.ts';
import { MoodPanel } from './ui/moodPanel.ts';
import { ClockPanel } from './ui/clockPanel.ts';
import { Controls } from './ui/controls.ts';
import { CostLabel, describePlan } from './ui/costLabel.ts';
import { Drawer } from './ui/drawer.ts';
import { byId, count, dollars, openAtTop, setText, showNotice } from './ui/page.ts';
import { personContent, placeContent, type PersonActions } from './ui/personPanel.ts';
import { Ambience, areaMix } from './ui/sound.ts';
import { FpsMeter, describeStress } from './ui/speedTest.ts';
import { Toolbar, type Hand } from './ui/toolbar.ts';
import type { FromSim, PanelData, PanelRequest, PlaceChanges, ToSim } from './worker/protocol.ts';

const STEPS_PER_SECOND = 144 / BALANCE.time.secondsPerDay;

/**
 * Connects the simulation, the 3D view, and the page. The simulation owns the
 * real city. This keeps a copy for drawing and for previewing costs.
 */
export class Game {
  readonly stage: Stage;
  readonly fps = new FpsMeter();
  city: City | null = null;
  private places: PlaceView = { kind: new Uint8Array(0), level: new Uint8Array(0) };
  private cityKey = 0;
  /** The newest step the simulation has finished. The drawing clock glides toward it. */
  private step = 0;

  private hand: Hand = null;
  /** The drag in progress. */
  private stroke: Stroke | null = null;
  /** Identifies what the preview shows, so it is only rebuilt when something changed. */
  private previewKey = '';

  /** The person in the side panel, and whether the camera is following them. */
  private selected: PersonDetail | null = null;
  private following = false;
  private panel: PanelRequest | null = null;

  private readonly worker: Worker;
  private readonly controls: Controls;
  private readonly toolbar: Toolbar;
  private readonly clock: ClockPanel;
  private readonly drawer = new Drawer();
  private readonly budget = new BudgetPanel((action) => this.act(action));
  private readonly mood = new MoodPanel((kind) => this.showOverlay(this.chosenOverlay === kind ? null : kind));
  private readonly hall = new CityHallPanel((action) => this.act(action), (card) => this.dilemma.open(card));
  private readonly dilemma = new DilemmaCard((choice) => this.act({ do: 'choose', choice }));
  private readonly paper = new NewsPanel((tile) => this.lookAt(tile));
  private readonly goal = new GoalCard(() => this.showGoals(false));
  private readonly sound = new Ambience();
  private sinceSound = 0;
  /** The day of the newest newspaper the player has opened. */
  private paperRead: number | null = null;
  private lastSpeed = 1;
  private readonly news = new NewsFeed((tile) => this.lookAt(tile));
  /** The map view the player picked, and the one on screen. They differ while a tool shows its own. */
  private chosenOverlay: OverlayKind | null = null;
  private overlay: OverlayKind | null = null;
  private readonly cost = new CostLabel();
  private over: string | null = null;
  private readonly cities: CitiesDialog;
  private readonly help = byId<HTMLDialogElement>('help');
  private readonly stress: 'people' | 'map' | null;
  private readonly personActions: PersonActions = {
    openPerson: (id) => this.openPanel({ kind: 'person', id }),
    openPlace: (tile) => {
      this.openPanel({ kind: 'place', tile });
      this.lookAt(tile);
    },
    toggleFollow: () => {
      this.following = !this.following;
      if (this.selected) this.showPanel({ kind: 'person', person: this.selected });
    },
    isFollowing: () => this.following,
  };

  constructor(canvas: HTMLCanvasElement, stress: 'people' | 'map' | null) {
    this.stress = stress;
    this.stage = new Stage(canvas);
    this.worker = new Worker(new URL('./worker/sim.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<FromSim>) => this.receive(event.data);
    this.worker.onerror = () => showNotice('The simulation stopped. Reload the page to go back to your last autosave.', 'bad');

    this.toolbar = new Toolbar((hand) => this.pick(hand), () => this.undo());
    this.clock = new ClockPanel((speed) => {
      if (speed > 0 && this.over) {
        showNotice('This game is over. Open Cities to start a new one.', 'bad');
        return this.stopTime();
      }
      this.send({ type: 'speed', speed });
    });
    this.cities = new CitiesDialog((message) => this.send(message));
    this.controls = new Controls(canvas, this.stage.rig, {
      pick: (hand) => this.pick(hand),
      undo: () => this.undo(),
      openCities: () => this.openCities(),
      togglePause: () => this.clock.togglePause(),
      inspect: () => this.inspect(),
      movedCamera: () => (this.following = false),
      toggleFps: () => this.fps.toggle(),
      press: () => this.press(),
      release: () => this.release(),
      cancel: () => this.cancel(),
    });
    this.drawer.onClosed = () => {
      this.panel = null;
      this.selected = null;
      this.following = false;
      this.send({ type: 'panel', panel: null });
    };
    byId('open-hall').addEventListener('click', () => this.togglePanel({ kind: 'hall' }));
    byId('open-news').addEventListener('click', () => this.togglePanel({ kind: 'news' }));
    byId('sound').addEventListener('click', () => this.toggleSound());
    byId('show-goals').addEventListener('click', () => {
      this.showGoals(true);
      this.help.close();
    });
    byId('open-mood').addEventListener('click', () => this.togglePanel({ kind: 'mood' }));
    byId('legend-close').addEventListener('click', () => this.showOverlay(null));
    byId('open-budget').addEventListener('click', () => this.togglePanel({ kind: 'budget' }));
    byId('tilt').addEventListener('click', () => this.stage.rig.nextTilt());
    byId('open-cities').addEventListener('click', () => this.openCities());
    byId('open-help').addEventListener('click', () => openAtTop(this.help));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.send({ type: 'save-now' });
    });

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
        return this.showCity(message);
      case 'tick':
        this.step = message.step;
        this.city!.money = message.money;
        if (message.trips) this.stage.addTrips(message.trips);
        if (message.places) this.stage.refreshTiles(this.takePlaces(message.places));
        this.toolbar.setUndoCount(message.undoCount);
        this.toolbar.setPeak(message.peak);
        if (message.over === 'broke' && !this.over) {
          this.stopTime();
          showBankruptcy(this.city!.name, this.endingActions);
        }
        this.over = message.over;
        this.stage.showTroubles(message.fires, message.protests);
        // A speed test never stops to ask questions.
        this.stage.setLamps(message.lamps);
        if (!this.stress) this.showGoal(message.over ? null : message.goal);
        this.markPaper(message.paper);
        if (!this.stress && this.dilemma.update(message.over ? null : message.dilemma)) this.stopTime();
        setText('feelings', `Happiness ${Math.round(message.happiness)}${message.poll === null ? '' : `, poll ${Math.round(message.poll * 100)}%`}`);
        setText('money', dollars(message.money));
        setText('population', count(message.population, 'person', 'people'));
        return;
      case 'tiles': {
        const city = this.city!;
        message.tiles.forEach((tile, i) => {
          city.terrain[tile] = message.terrain[i];
          city.built[tile] = message.built[i];
        });
        this.stage.refreshTiles(message.tiles);
        this.sound.thud();
        this.previewKey = '';
        return;
      }
      case 'refused':
        return showNotice(
          message.reason === 'money'
            ? `Not enough money. You need ${dollars(message.shortBy)} more, or a loan.`
            : message.reason === 'locked'
              ? `You can build that once ${message.shortBy.toLocaleString('en-US')} people live here.`
              : "You can't build there.",
          'bad',
        );
      case 'panel':
        return this.showPanel(message.data);
      case 'overlay':
        if (message.kind === this.overlay) this.stage.showOverlay(message.values);
        return;
      case 'news':
        return this.news.add(message.items);
      case 'election':
        if (this.stress) return;
        this.stopTime();
        return showElection(message.result, this.endingActions);
      case 'goal':
        if (this.stress) return;
        this.stopTime();
        return showGoalReached(this.city!.name);
      case 'panel-gone':
        this.drawer.close();
        return showNotice(message.text);
      case 'saves':
        return this.cities.list(message.saves, message.openId);
      case 'autosave': {
        const words = { saving: 'Saved', saved: 'Saved', failed: 'Not saved. Storage may be full.', off: 'Not saving' };
        const status = byId('autosave');
        status.textContent = words[message.state];
        status.className = message.state === 'failed' || message.state === 'off' ? 'bad' : '';
        return;
      }
      case 'notice':
        return showNotice(message.text, message.tone);
    }
  }

  private showCity({ city, cityKey, places, step, isNew }: Extract<FromSim, { type: 'city' }>): void {
    this.cancel();
    this.drawer.close();
    this.city = city;
    this.cityKey = cityKey;
    this.over = null;
    this.chosenOverlay = this.overlay = null;
    byId('legend').hidden = true;
    this.news.clear();
    this.goal.reset();
    this.paperRead = null;
    this.step = this.stage.clock = step;
    this.places = { kind: new Uint8Array(city.built.length), level: new Uint8Array(city.built.length) };
    this.takePlaces(places);
    this.stage.showCity(city, this.places);
    this.stage.showGrid(this.hand !== null);
    byId('city-name').textContent = city.name;
    this.clock.show(step);
    this.clock.choose(this.stress ? 2 : 0);
    this.cities.close();
    document.body.classList.remove('loading');
    if (isNew && cityKey === 1) openAtTop(this.help);
    if (this.stress) this.startStressReadout(city);
  }

  /** Copies building changes and returns the tiles they are on. */
  private takePlaces({ tiles, kind, level }: PlaceChanges): number[] {
    tiles.forEach((tile, i) => {
      this.places.kind[tile] = kind[i];
      this.places.level[tile] = level[i];
    });
    return [...tiles];
  }

  // ---- Side panel ----

  private lookAt(tile: number): void {
    const { size } = this.city!;
    this.following = false;
    this.stage.rig.lookAt((tile % size) + 0.5, Math.floor(tile / size) + 0.5);
  }

  private openPanel(panel: PanelRequest): void {
    if (panel.kind !== 'person' || this.selected?.id !== panel.id) this.following = false;
    this.panel = panel;
    this.send({ type: 'panel', panel });
  }

  private togglePanel(panel: PanelRequest): void {
    if (this.panel?.kind === panel.kind) this.drawer.close();
    else this.openPanel(panel);
  }

  private act(action: Action): void {
    this.send({ type: 'act', cityKey: this.cityKey, action });
  }

  private readonly endingActions = { newCity: () => this.openCities() };

  /** Pauses for something the player should read. */
  private stopTime(): void {
    this.clock.choose(0);
    this.cancel();
  }

  private showOverlay(kind: OverlayKind | null): void {
    this.chosenOverlay = kind;
    this.updateOverlay();
  }

  /** Station tools show where help is missing, and the park tool shows where fun is, unless the player picked a view. */
  private updateOverlay(): void {
    const forTool = this.hand === 'park' ? 'fun' : this.hand === 'fire' || this.hand === 'police' || this.hand === 'clinic' ? 'safety' : null;
    const kind = this.chosenOverlay ?? forTool;
    if (kind === this.overlay) return;
    this.overlay = kind;
    this.send({ type: 'overlay', kind });
    if (!kind) this.stage.showOverlay(null);
    byId('legend').hidden = kind === null;
    if (kind) byId('legend-title').textContent = kind === 'support' ? 'Support for you' : NEED_NAMES[kind];
  }

  private showPanel(data: PanelData): void {
    // Skip an answer to something the player has already moved on from.
    if (data.kind !== this.panel?.kind) return;
    if (data.kind === 'person') {
      if (this.panel.kind !== 'person' || this.panel.id !== data.person.id) return;
      this.selected = data.person;
      this.drawer.show(`person-${data.person.id}`, data.person.name, personContent(data.person, this.personActions));
    } else if (data.kind === 'mood') {
      this.selected = null;
      this.mood.update(data.mood, this.chosenOverlay);
      this.drawer.show('mood', 'Mood', [this.mood.element]);
    } else if (data.kind === 'news') {
      this.selected = null;
      this.paper.update(data.news, this.city!.name);
      this.paperRead = data.news.editions[0]?.day ?? null;
      this.drawer.show('news', 'News', [this.paper.element]);
    } else if (data.kind === 'hall') {
      this.selected = null;
      this.hall.update(data.hall);
      this.drawer.show('hall', 'City Hall', [this.hall.element]);
    } else if (data.kind === 'budget') {
      this.selected = null;
      this.budget.update(data.budget);
      this.drawer.show('budget', 'Budget', [this.budget.element]);
    } else {
      this.selected = null;
      this.drawer.show(`place-${data.place.tile}`, data.place.title, placeContent(data.place, this.personActions));
    }
  }

  /** A click on the map with an empty hand: a traveler if there is one under the pointer, otherwise the tile. */
  private inspect(): void {
    const point = this.controls.screenPoint();
    const ground = point && this.stage.rig.groundAt(...point);
    if (!ground || !this.city) return;
    const person = this.stage.personAt(ground.x, ground.z, this.controls.isTouch);
    if (person !== -1) return this.openPanel({ kind: 'person', id: person });
    const at = this.tileUnderPointer(false);
    if (!at) return;
    const tile = at.z * this.city.size + at.x;
    if (this.city.built[tile] === 0) return this.drawer.close();
    this.openPanel({ kind: 'place', tile });
  }

  /** Keeps the marker, and the camera if following, on the selected person. */
  private trackSelected(): void {
    const { selected, city } = this;
    if (!selected || !city) return this.stage.mark(null);
    const spot = this.stage.findPerson(selected.id);
    if (!spot && selected.traveling) return;
    const x = spot ? spot.x : (selected.place % city.size) + 0.5;
    const z = spot ? spot.z : Math.floor(selected.place / city.size) + 0.5;
    this.stage.mark({ x, z, high: spot === null });
    if (this.following) this.stage.rig.lookAt(x, z, 22);
  }

  // ---- Building ----

  private pick(hand: Hand): void {
    if (!this.toolbar.isUnlocked(hand)) return;
    this.cancel();
    this.hand = hand;
    this.controls.setHand(hand);
    this.toolbar.show(hand);
    this.stage.showGrid(hand !== null);
    this.updateOverlay();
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

  // ---- Goals, news, and sound ----

  private showGoals(on: boolean): void {
    this.act({ do: 'goals', on });
  }

  private showGoal(goal: GoalView | null): void {
    const finished = this.goal.update(goal);
    this.toolbar.suggest(goal?.tool ?? null);
    if (!finished) return;
    showNotice(`Done: ${finished[0].toLowerCase()}${finished.slice(1)}`);
    this.sound.chime();
  }

  /** A dot on the News button when there is a newspaper the player has not opened. */
  private markPaper(day: number | null): void {
    if (this.panel?.kind === 'news') this.paperRead = day;
    byId('open-news').classList.toggle('fresh', day !== null && day !== this.paperRead);
  }

  private toggleSound(): void {
    const on = this.sound.toggle();
    const button = byId('sound');
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Turn sound off' : 'Turn sound on';
  }

  private updateSound(seconds: number): void {
    this.sinceSound += seconds;
    if (this.sinceSound < 0.25 || !this.sound.isOn || !this.city) return;
    this.sinceSound = 0;
    const { x, z, distance } = this.stage.rig.view;
    const { night, weather } = this.stage.sky;
    this.sound.update(areaMix(this.city, this.places, x, z, distance), night, Math.max(weather.rain, weather.snowfall * 0.15), this.clock.speed > 0);
  }

  private frame(seconds: number): void {
    // A paused city keeps the light it had.
    if (this.clock.speed > 0) this.lastSpeed = this.clock.speed;
    this.stage.speed = this.lastSpeed;
    this.stage.building = this.hand !== null;
    this.updateSound(seconds);
    this.controls.update(seconds);
    this.moveClock(seconds);
    this.followPointer();
    this.showPreview();
    this.trackSelected();
    this.stage.render(seconds);
  }

  /** Runs the drawing clock smoothly, just behind the simulation. */
  private moveClock(seconds: number): void {
    const behind = this.step - this.stage.clock;
    if (behind <= 0) return;
    // Far behind means the tab was asleep, so skip ahead. A little behind means speed up slightly.
    if (behind > 40) this.stage.clock = this.step - 1;
    const pace = STEPS_PER_SECOND * Math.max(1, this.clock.speed) * (behind > 2 ? 1.25 : 1);
    this.stage.clock = Math.min(this.step, this.stage.clock + pace * seconds);
    this.clock.show(this.stage.clock);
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
      if (pointer) this.cost.show(describePlan(city, hand, plan, this.stroke ? to.z * city.size + to.x : undefined), pointer.x, pointer.y, controls.isTouch);
    } else if (pointer) {
      this.cost.move(pointer.x, pointer.y, controls.isTouch);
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
    if (byId('fps').hidden) this.fps.toggle();
    if (this.stress === 'map') this.stage.rig.zoom(10);
    this.fps.note = describeStress(this.stage, city.built.filter((built) => built !== 0).length);
  }
}
