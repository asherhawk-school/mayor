import { CAMERA } from '../config/view.ts';
import type { CameraRig, GroundPoint } from '../render/cameraRig.ts';
import { Toolbar, type Hand } from './toolbar.ts';
import { TwoFingers, middleOf, type Spot } from './twoFingers.ts';

export interface ControlEvents {
  pick(hand: Hand): void;
  undo(): void;
  openCities(): void;
  togglePause(): void;
  /** Something on the map was clicked with an empty hand. */
  inspect(): void;
  /** The player moved the camera themselves. */
  movedCamera(): void;
  toggleFps(): void;
  /** The build button went down, came up, or the drag was called off. */
  press(): void;
  release(): void;
  /** Returns false when there was no drag to call off. */
  cancel(): boolean;
}

type Drag =
  | { kind: 'build' }
  | { kind: 'pan'; grabbed: GroundPoint; from: Spot; moved: boolean }
  | { kind: 'turn' }
  | { kind: 'pinch'; grabbed: GroundPoint; fingers: TwoFingers };

/** Turns mouse, trackpad, touch, and keyboard input into camera moves and building. */
export class Controls {
  /** Where the pointer is, in pixels, or null when it is off the map. */
  pointer: Spot | null = null;
  /** True when the last thing to touch the map was a finger. */
  isTouch = false;
  private readonly canvas: HTMLCanvasElement;
  private readonly rig: CameraRig;
  private readonly events: ControlEvents;
  private readonly keys = new Set<string>();
  private drag: Drag | null = null;
  /** Every finger on the map, in the order they came down. */
  private readonly fingers = new Map<number, Spot>();
  private hand: Hand = null;
  /** When Space went down, or 0 once it has been used to drag the map. */
  private spaceDownAt = 0;

  constructor(canvas: HTMLCanvasElement, rig: CameraRig, events: ControlEvents) {
    this.canvas = canvas;
    this.rig = rig;
    this.events = events;
    canvas.addEventListener('pointerdown', (event) => this.down(event));
    canvas.addEventListener('pointermove', (event) => this.move(event));
    canvas.addEventListener('pointerup', (event) => this.up(event));
    canvas.addEventListener('pointercancel', (event) => {
      this.fingers.delete(event.pointerId);
      this.stop();
    });
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) this.pointer = null;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
    addEventListener('keydown', (event) => this.keyDown(event));
    addEventListener('keyup', (event) => this.keyUp(event));
    addEventListener('blur', () => {
      this.keys.clear();
      this.fingers.clear();
      this.stop();
    });
    this.showCursor();
  }

  get isBuilding(): boolean {
    return this.drag?.kind === 'build';
  }

  /** True while the camera is being dragged, when a build preview would be in the way. */
  get isMovingCamera(): boolean {
    return this.drag !== null && this.drag.kind !== 'build';
  }

  setHand(hand: Hand): void {
    this.hand = hand;
    this.showCursor();
  }

  /** The pointer as the camera wants it: -1 to 1 across the canvas, y up. */
  screenPoint(): [number, number] | null {
    if (!this.pointer) return null;
    const { clientWidth, clientHeight } = this.canvas;
    return [(this.pointer.x / clientWidth) * 2 - 1, 1 - (this.pointer.y / clientHeight) * 2];
  }

  /** Moves the camera for any keys being held. */
  update(seconds: number): void {
    const held = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
    const right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
    const step = CAMERA.panSpeed * seconds * (right && forward ? Math.SQRT1_2 : 1);
    if (right || forward) {
      this.rig.pan(right * step, forward * step);
      this.events.movedCamera();
    }
    const yaw = held('KeyE') - held('KeyQ');
    const pitch = held('KeyR') - held('KeyF');
    if (yaw || pitch) this.rig.turn(yaw * CAMERA.turnSpeed * seconds, pitch * CAMERA.turnSpeed * 0.6 * seconds);
    const zoom = held('Minus', 'NumpadSubtract') - held('Equal', 'NumpadAdd');
    if (zoom) this.rig.zoom(Math.exp(zoom * CAMERA.keyZoomPerSecond * seconds));
  }

  private down(event: PointerEvent): void {
    this.isTouch = event.pointerType === 'touch';
    if (this.isTouch) {
      this.fingers.set(event.pointerId, this.spotOf(event));
      if (this.fingers.size === 2) return this.startPinch(event);
      if (this.fingers.size > 2) return;
    }
    this.track(event);
    // Pressing another button during a drag calls it off.
    if (this.drag) return this.stop();
    this.canvas.focus({ preventScroll: true });
    this.canvas.setPointerCapture(event.pointerId);
    // Control-click is the right button on a Mac with a one-button mouse.
    const isRight = event.button === 2 || (event.button === 0 && event.ctrlKey);
    if (isRight) {
      this.drag = { kind: 'turn' };
    } else if (event.button === 1 || this.keys.has('Space') || this.hand === null) {
      const grabbed = this.ground();
      this.spaceDownAt = 0;
      if (grabbed) this.drag = { kind: 'pan', grabbed, from: { ...this.pointer! }, moved: false };
    } else if (event.button === 0) {
      this.drag = { kind: 'build' };
      this.events.press();
    }
    this.showCursor();
  }

  /** A second finger always means the camera. It also calls off anything the first finger was drawing. */
  private startPinch(event: PointerEvent): void {
    this.canvas.setPointerCapture(event.pointerId);
    this.stop();
    const [a, b] = this.fingers.values();
    this.pointer = middleOf(a, b);
    const grabbed = this.ground();
    if (grabbed) this.drag = { kind: 'pinch', grabbed, fingers: new TwoFingers(a, b) };
    this.events.movedCamera();
  }

  private move(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      if (!this.fingers.has(event.pointerId)) return;
      this.fingers.set(event.pointerId, this.spotOf(event));
      if (this.drag?.kind === 'pinch') {
        const [a, b] = this.fingers.values();
        const { middle, zoom, turn } = this.drag.fingers.move(a, b);
        this.pointer = middle;
        return this.rig.pinch(this.drag.grabbed, ...this.screenPoint()!, zoom, turn);
      }
      // One finger left over from two does nothing until it is lifted.
      if (!this.drag) return;
    }
    const before = this.pointer;
    this.track(event);
    if (!this.drag || !before || !this.pointer) return;
    if (this.drag.kind === 'turn') {
      this.rig.turn(-(this.pointer.x - before.x) * CAMERA.dragTurn, (this.pointer.y - before.y) * CAMERA.dragTurn);
    } else if (this.drag.kind === 'pan') {
      const { from } = this.drag;
      if (!this.drag.moved && Math.hypot(this.pointer.x - from.x, this.pointer.y - from.y) < (this.isTouch ? CAMERA.tapSlop : CAMERA.clickSlop)) return;
      if (!this.drag.moved) this.events.movedCamera();
      this.drag.moved = true;
      this.rig.dragTo(this.drag.grabbed, ...this.screenPoint()!);
    }
  }

  private up(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      this.fingers.delete(event.pointerId);
      if (this.drag?.kind === 'pinch') return this.endPinch();
      if (!this.drag) return;
    }
    this.track(event);
    if (this.drag?.kind === 'build') this.events.release();
    if (this.drag?.kind === 'pan' && !this.drag.moved && this.hand === null) this.events.inspect();
    this.drag = null;
    this.liftOff();
    this.showCursor();
  }

  /** With nothing in hand, the finger that stays down goes on moving the map. */
  private endPinch(): void {
    this.drag = null;
    const [left] = this.fingers.values();
    if (this.hand === null && left) {
      this.pointer = { ...left };
      const grabbed = this.ground();
      if (grabbed) this.drag = { kind: 'pan', grabbed, from: { ...left }, moved: true };
    }
    this.liftOff();
  }

  /** A finger that has left the glass is not hovering over anything. */
  private liftOff(): void {
    if (this.isTouch && !this.drag) this.pointer = null;
  }

  private stop(): void {
    if (this.drag?.kind === 'build') this.events.cancel();
    this.drag = null;
    this.liftOff();
    this.showCursor();
  }

  private wheel(event: WheelEvent): void {
    event.preventDefault();
    this.track(event);
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
    const step = clamp(pixels, 120) * (event.ctrlKey ? CAMERA.pinchZoomPerPixel : CAMERA.zoomPerPixel);
    this.rig.zoom(Math.exp(step), ...this.screenPoint()!);
  }

  private keyDown(event: KeyboardEvent): void {
    if (document.querySelector('dialog[open]')) return;
    const command = event.metaKey || event.ctrlKey;
    if (command && event.code === 'KeyZ' && !event.shiftKey) {
      event.preventDefault();
      return this.events.undo();
    }
    if (command && event.code === 'KeyS') {
      event.preventDefault();
      return this.events.openCities();
    }
    if (command || event.altKey) return;

    if (event.code === 'Escape') {
      const canceled = this.events.cancel();
      this.drag = null;
      if (!canceled) this.events.pick(null);
      return this.showCursor();
    }
    if (event.code === 'KeyP' && !event.repeat) return this.events.toggleFps();
    const number = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
    const hand = number ? Toolbar.handForNumber(Number(number[1])) : undefined;
    if (hand !== undefined) return this.events.pick(hand);

    // Space still presses a button that was reached with the Tab key.
    const onButton = event.target instanceof HTMLButtonElement;
    if (event.code === 'Space' && onButton) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (event.code === 'Space' && !event.repeat) this.spaceDownAt = performance.now();
    this.keys.add(event.code);
    this.showCursor();
  }

  private keyUp(event: KeyboardEvent): void {
    // Macs send no key-up for keys released while Command is held, so let go of everything.
    if (event.key === 'Meta') this.keys.clear();
    if (event.code === 'Space' && this.keys.has('Space') && performance.now() - this.spaceDownAt < 300) this.events.togglePause();
    this.keys.delete(event.code);
    this.showCursor();
  }

  private track(event: MouseEvent): void {
    this.pointer = this.spotOf(event);
  }

  private spotOf(event: MouseEvent): Spot {
    const box = this.canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  private ground(): GroundPoint | null {
    const point = this.screenPoint();
    return point && this.rig.groundAt(...point);
  }

  private showCursor(): void {
    const panReady = this.hand === null || this.keys.has('Space');
    this.canvas.dataset.hand = this.isMovingCamera ? 'grabbing' : panReady && !this.isBuilding ? 'grab' : 'build';
  }
}

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}
