import { ShaderChunk, type DirectionalLight, type WebGLRenderer } from 'three';
import { SHADOWS } from '../config/view.ts';
import type { CameraRig } from './cameraRig.ts';
import { ShadowJudge, shadowArea } from './shadowPlan.ts';

/**
 * Three.js takes five samples for every dot on screen, which took a third of the
 * frame. One sample of a sharper picture looks as good here. Shadows also fade
 * out toward the edge of the area that has them, so there is no line where they stop.
 */
export function simplerShadows(code: string): string {
  const quick = 'shadow = texture( shadowMap, shadowCoord.xyz );';
  const faded = `vec2 inside = smoothstep( 0.0, 0.1, shadowCoord.xy ) * smoothstep( 0.0, 0.1, 1.0 - shadowCoord.xy );
			return mix( 1.0, shadow, shadowIntensity * inside.x * inside.y );`;
  return code
    .replace(/vec2 texelSize = [^;]*;(?:(?!float getShadow)[\s\S])*?vogelDiskSample\( 4, 5[\s\S]*?\) \* 0\.2;/, quick)
    .replace('return mix( 1.0, shadow, shadowIntensity );', faded);
}

const chunks = ShaderChunk as Record<string, string>;
chunks.shadowmap_pars_fragment = simplerShadows(chunks.shadowmap_pars_fragment);

/** How far away the sun stands, in tiles. Only its direction matters. */
const FAR = 150;

/** Draws the sun's shadows, and only draws them again when something that casts or shapes them has changed. */
export class Shadows {
  private readonly renderer: WebGLRenderer;
  private readonly sun: DirectionalLight;
  private readonly judge = new ShadowJudge();
  private drawn = '';
  /** Dots along one side of the shadow picture. */
  private readonly dots: number;

  constructor(renderer: WebGLRenderer, sun: DirectionalLight) {
    this.renderer = renderer;
    this.sun = sun;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    sun.castShadow = true;
    const { mapSize } = SHADOWS;
    this.dots = matchMedia('(pointer: coarse)').matches ? mapSize.phone : mapSize.computer;
    sun.shadow.mapSize.set(this.dots, this.dots);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = FAR * 2;
    sun.shadow.bias = -0.0004;
  }

  get on(): boolean {
    return this.judge.on;
  }

  /**
   * Call after the sun has been given its direction. `strength` is 0 to 1, `minute`
   * changes when the sun has moved enough to notice, and `version` when the city has.
   */
  update(rig: CameraRig, mapSize: number, strength: number, minute: number, version: number, seconds: number): void {
    const { sun } = this;
    this.judge.frame(seconds);
    if (sun.castShadow !== this.judge.on) sun.castShadow = this.judge.on;
    if (!this.judge.on) return;
    sun.shadow.intensity = strength * SHADOWS.strength;
    const { x, z, reach } = shadowArea(rig, mapSize);
    sun.position.normalize().multiplyScalar(FAR);
    sun.position.x += x;
    sun.position.z += z;
    sun.target.position.set(x, 0, z);
    const key = `${x} ${z} ${reach} ${minute} ${version}`;
    if (key === this.drawn || strength < 0.02) return;
    this.drawn = key;
    const { camera } = sun.shadow;
    camera.left = camera.bottom = -reach;
    camera.right = camera.top = reach;
    camera.updateProjectionMatrix();
    // About one dot of the shadow picture, which keeps walls from shading themselves.
    sun.shadow.normalBias = ((reach * 2) / this.dots) * 1.5;
    this.renderer.shadowMap.needsUpdate = true;
  }
}
