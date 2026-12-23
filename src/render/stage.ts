import { Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CAMERA, COLORS } from '../config/view.ts';
import type { City } from '../sim/city.ts';
import type { StrokePlan, Tool } from '../sim/stroke.ts';
import { CameraRig } from './cameraRig.ts';
import { CityLayers } from './cityLayers.ts';
import { Preview } from './preview.ts';

/** Owns everything that is drawn in 3D. */
export class Stage {
  readonly rig: CameraRig;
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(CAMERA.fov, 1, 0.5, 600);
  private layers: CityLayers | null = null;
  private preview: Preview | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new Color(COLORS.desk);
    this.scene.fog = new Fog(COLORS.desk, 180, 420);
    const sun = new DirectionalLight(0xfff3dc, 2.4);
    sun.position.set(-0.6, 1, 0.35);
    this.scene.add(new HemisphereLight(0xf4f8ff, 0xa89f86, 1.7), sun);
    this.rig = new CameraRig(128);
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  showCity(city: City): void {
    if (this.layers) {
      this.layers.show(city);
    } else {
      this.layers = new CityLayers(city);
      this.preview = new Preview(city.size);
      this.scene.add(this.layers.group, this.preview.group);
    }
    this.rig.reset(city.size);
  }

  refreshTiles(tiles: number[]): void {
    this.layers?.refresh(tiles);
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
