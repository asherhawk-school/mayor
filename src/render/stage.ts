import { Color, ConeGeometry, Fog, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CAMERA, COLORS } from '../config/view.ts';
import type { City } from '../sim/city.ts';
import type { StrokePlan, Tool } from '../sim/stroke.ts';
import type { TripBatch } from '../sim/trips.ts';
import type { PlaceView } from './buildings.ts';
import { heightOf } from './models.ts';
import { Sky } from './sky.ts';
import { LIGHT } from './surface.ts';
import { CameraRig } from './cameraRig.ts';
import { CityLayers } from './cityLayers.ts';
import { Crowd, type Spot } from './crowd.ts';
import { Overlay } from './overlay.ts';
import { Preview } from './preview.ts';
import { Shadows } from './shadows.ts';
import { Troubles } from './troubles.ts';

/** Owns everything that is drawn in 3D. */
export class Stage {
  readonly rig: CameraRig;
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  readonly sky: Sky;
  readonly shadows: Shadows;
  /** How fast the game is going, which decides how strong night looks. */
  speed = 1;
  /** Keeps the map light while the player builds. */
  building = false;
  private seed = 0;
  private overlayOn = false;
  private readonly camera = new PerspectiveCamera(CAMERA.fov, 1, 0.5, 600);
  private layers: CityLayers | null = null;
  private preview: Preview | null = null;
  private crowd: Crowd | null = null;
  private overlay: Overlay | null = null;
  private troubles: Troubles | null = null;
  private places: PlaceView | null = null;
  /** Real seconds since the page opened, for things that move even when the game is paused. */
  private time = 0;
  private readonly marker = new Mesh(
    new ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI),
    new MeshBasicMaterial({ color: 0xe8452f, depthTest: false }),
  );
  /** The time being drawn, in steps, with a fraction for the time between steps. */
  clock = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new Color(COLORS.desk);
    this.scene.fog = new Fog(COLORS.desk, 180, 420);
    this.sky = new Sky(this.scene);
    this.scene.add(this.sky.group);
    this.shadows = new Shadows(this.renderer, this.sky.sun);
    this.marker.visible = false;
    this.marker.renderOrder = 5;
    this.scene.add(this.marker);
    this.rig = new CameraRig(128);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  showCity(city: City, places: PlaceView): void {
    this.places = places;
    this.seed = city.seed;
    if (this.layers) {
      this.layers.show(city, places);
    } else {
      this.layers = new CityLayers(city, places);
      this.preview = new Preview(city.size);
      this.crowd = new Crowd(city.size);
      this.overlay = new Overlay(city.size);
      this.troubles = new Troubles(city.size);
      this.scene.add(this.troubles.group);
      this.scene.add(this.layers.group, this.preview.group, this.crowd.group, this.overlay.mesh);
    }
    this.crowd!.clear();
    this.showOverlay(null);
    this.rig.reset(city.size);
  }

  refreshTiles(tiles: number[]): void {
    this.layers?.refresh(tiles);
  }

  /** Colors the ground by trouble and presses the buildings flat so it can be seen. */
  showOverlay(values: Uint8Array | null): void {
    this.overlay?.show(values);
    this.layers?.flatten(values !== null);
    this.overlayOn = values !== null;
  }

  /** Share of street lights that work, 0 to 1. */
  setLamps(share: number): void {
    LIGHT.uLamps.value = share;
  }

  /** Tiles on fire, and roads blocked by protesters. */
  showTroubles(fires: number[], protests: number[]): void {
    this.troubles?.show(fires, protests);
  }

  addTrips(batch: TripBatch): void {
    this.crowd?.add(batch);
  }

  /** Where a traveling person is on the map right now, or null if they are indoors. */
  findPerson(person: number): Spot | null {
    return this.crowd?.find(person, this.clock) ?? null;
  }

  /** The traveler under a spot on the ground, or -1. */
  personAt(x: number, z: number, isTouch = false): number {
    const reach = (0.25 + this.rig.view.distance * 0.012) * (isTouch ? 1.8 : 1);
    return this.crowd?.nearest(x, z, reach, this.clock, this.rig.view) ?? -1;
  }

  /** Points at the selected person. `high` clears the roof when they are indoors. */
  mark(spot: { x: number; z: number; high: boolean } | null): void {
    this.marker.visible = spot !== null;
    if (!spot) return;
    const size = Math.max(1, this.rig.view.distance / 28);
    this.marker.scale.setScalar(size);
    this.marker.position.set(spot.x, (spot.high ? 1.1 : 0.55) + 0.2 * size + Math.sin(performance.now() / 260) * 0.05, spot.z);
  }

  showGrid(visible: boolean): void {
    this.preview?.showGrid(visible);
  }

  showPreview(tool: Tool, plan: StrokePlan): void {
    this.preview?.show(tool, plan);
  }

  clearPreview(): void {
    this.preview?.clear();
  }

  render(seconds: number): void {
    this.rig.update(seconds);
    this.time += seconds;
    this.crowd?.update(this.clock, this.rig.view);
    const { places } = this;
    if (places) this.troubles?.update(this.time, (tile) => heightOf(places.kind[tile], places.level[tile]));
    this.sky.update(this.clock, seconds, this.time, this.speed, this.seed, this.rig.view, this.building || this.overlayOn);
    if (this.layers) this.shadows.update(this.rig, this.layers.size, this.overlayOn ? 0 : this.sky.shade, this.sky.sunStep, this.layers.version, seconds);
    this.layers?.showLampLight(this.sky.night > 0.02 && !this.overlayOn);
    const { x, y, z } = this.rig.position();
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.rig.view.x, 0, this.rig.view.z);
    this.renderer.render(this.scene, this.camera);
  }

  /** Waits for the graphics card to finish, so a speed test measures the whole frame. */
  finishFrame(): void {
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  drawInfo(): { calls: number; triangles: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles };
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.rig.aspect = this.camera.aspect;
  }
}
