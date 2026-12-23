import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, LineSegments, Points, ShaderMaterial, Vector3, type Fog, type Scene,
} from 'three';
import { BALANCE } from '../config/balance.ts';
import { COLORS, SKY } from '../config/view.ts';
import { hash2 } from '../sim/rng.ts';
import type { View } from './cameraRig.ts';
import { LIGHT, PHASE } from './surface.ts';

const STEPS_PER_DAY = 144;
const smooth = (value: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export interface Weather {
  /** 0 to 1. */
  rain: number;
  snowfall: number;
  /** Snow lying on the ground. */
  snow: number;
}

/** 0 is the start of January, and 11.5 is the middle of December. */
export function monthAt(clock: number): number {
  return (clock / STEPS_PER_DAY + BALANCE.time.startMonth) % 12;
}

/** How dark it is, from 0 to 1. `clock` is in steps. */
export function darkness(clock: number): number {
  const hour = ((clock % STEPS_PER_DAY) / STEPS_PER_DAY) * 24;
  return 1 - smooth(hour, 5, 7.5) * (1 - smooth(hour, 18.5, 21));
}

/** Rain and snow come from the map seed and the date, so a day always looks the same. They are only for looks. */
export function weatherAt(seed: number, clock: number): Weather {
  const day = Math.floor(clock / STEPS_PER_DAY);
  const month = monthAt(clock);
  const snow = Math.max(smooth(month, 11, 11.7), 1 - smooth(month, 1.7, 2.5));
  const start = 0.05 + hash2(seed, day, 21) * 0.45;
  const length = 0.25 + hash2(seed, day, 22) * 0.25;
  const time = (clock / STEPS_PER_DAY) % 1;
  const strength = smooth(time, start, start + 0.06) * (1 - smooth(time, start + length, start + length + 0.06));
  const falls = hash2(seed, day, 23) < SKY.wetDays ? strength : 0;
  return { rain: falls * (1 - snow), snowfall: falls * snow, snow: snow * 0.85 };
}

/** Sunlight, night, seasons, rain, and snow. */
export class Sky {
  readonly group = new Group();
  weather: Weather = { rain: 0, snowfall: 0, snow: 0 };
  /** How dark it looks right now, after everything that softens it. */
  night = 0;
  /** How clear the shadows are, 0 to 1. Clouds and moonlight soften them. */
  shade = 1;
  /** Counts up each time the sun has moved enough to notice. */
  sunStep = 0;
  private readonly scene: Scene;
  readonly sun = new DirectionalLight(0xfff3dc, 2.4);
  private readonly air = new HemisphereLight(0xf4f8ff, 0xa89f86, 1.7);
  private readonly rain = fallingRain();
  private readonly flakes = fallingSnow();
  /** 1 shows the full difference between day and night, and 0 is always noon. */
  private strength = 0;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(scene: Scene) {
    this.scene = scene;
    this.group.add(this.sun, this.sun.target, this.air, this.rain, this.flakes);
  }

  /** `bright` keeps the map easy to read while the player is building or studying a map view. */
  update(clock: number, seconds: number, time: number, speed: number, seed: number, view: View, bright: boolean): void {
    // At high speed whole days pass in seconds, and flashing between light and dark would hurt to look at.
    const calm = this.still.matches ? 0 : speed >= 10 ? 0 : speed >= 3 ? SKY.nightAt3x : 1;
    const goal = calm * (bright ? SKY.nightWhenBuilding : 1);
    this.strength += (goal - this.strength) * Math.min(1, seconds * 2.5);
    const dark = darkness(clock) * this.strength;
    this.night = dark;
    this.weather = weatherAt(seed, clock);
    const { rain, snowfall, snow } = this.weather;
    const gray = Math.max(rain, snowfall * 0.6) * (calm > 0 ? 1 : 0);

    const hour = ((clock % STEPS_PER_DAY) / STEPS_PER_DAY) * 24;
    const across = (Math.min(20, Math.max(6, hour)) - 13) / 7;
    const low = smooth(Math.abs(across), 0.45, 1) * this.strength * (1 - dark);
    this.sun.position.set(-0.55 + across * 0.5 * this.strength, 1 - low * 0.35, 0.35);
    // Where the sun stands does not matter to the light, only where it points.
    this.sun.target.position.set(0, 0, 0);
    this.sunStep = Math.round((this.sun.position.x + this.sun.position.y) * 40);
    this.shade = (1 - dark * 0.6) * (1 - gray * 0.6);
    this.sun.color.copy(NOON).lerp(DUSK, low).lerp(MOON, dark);
    this.sun.intensity = 2.4 - dark * 1.75 - gray * 0.75;
    this.air.color.copy(DAY_AIR).lerp(NIGHT_AIR, dark);
    this.air.groundColor.copy(DAY_GROUND).lerp(NIGHT_GROUND, dark);
    this.air.intensity = 1.7 - dark * 0.95 - gray * 0.2;
    (this.scene.background as Color).copy(DESK).lerp(DESK_DUSK, low * 0.6).lerp(DESK_NIGHT, dark).multiplyScalar(1 - gray * 0.12);
    (this.scene.fog as Fog).color.copy(this.scene.background as Color);

    LIGHT.uNight.value = dark;
    // Most people are up in the evening. Few are at 3 in the morning.
    LIGHT.uLit.value = hour > 12 ? 0.72 - smooth(hour, 21.5, 24) * 0.4 : 0.32 - smooth(hour, 0, 2) * 0.2 + smooth(hour, 4.5, 6) * 0.4;
    LIGHT.uSnow.value = snow;
    const month = monthAt(clock);
    const autumn = smooth(month, 8.4, 9.4) * (1 - smooth(month, 11, 11.8));
    const spring = smooth(month, 2, 3) * (1 - smooth(month, 5, 6));
    LIGHT.uLeaf.value.setRGB(1 + autumn * 2.4 + spring * 0.18, 1 + autumn * 0.1 + spring * 0.22, 1 - autumn * 0.6);

    this.fall(this.rain, calm > 0 ? rain : 0, time, view, dark);
    this.fall(this.flakes, calm > 0 ? snowfall : 0, time, view, dark);
  }

  private fall(drops: LineSegments | Points, amount: number, time: number, view: View, dark: number): void {
    drops.visible = amount > 0.02;
    if (!drops.visible) return;
    const { uniforms } = drops.material as ShaderMaterial;
    uniforms.uTime.value = time;
    uniforms.uAmount.value = amount;
    uniforms.uDark.value = dark;
    uniforms.uCenter.value.set(view.x, 0, view.z);
    uniforms.uSpan.value = Math.min(90, view.distance * 1.5 + 8);
  }
}

const NOON = new Color(0xfff3dc);
const DUSK = new Color(0xffb27a);
const MOON = new Color(0x9fb6ee);
const DAY_AIR = new Color(0xf4f8ff);
const NIGHT_AIR = new Color(0x7f97d6);
const DAY_GROUND = new Color(0xa89f86);
const NIGHT_GROUND = new Color(0x3d4560);
const DESK = new Color(COLORS.desk);
const DESK_DUSK = new Color(0xe5bd97);
const DESK_NIGHT = new Color(0x262d40);

const uniforms = () => ({ uTime: { value: 0 }, uAmount: { value: 0 }, uDark: { value: 0 }, uCenter: { value: new Vector3() }, uSpan: { value: 40 } });

/** Drops stay put on the map while the camera moves over them. */
const SPREAD = `
  uniform float uTime; uniform float uAmount; uniform float uSpan; uniform vec3 uCenter;
  varying float vShow;
  vec3 spread(float speed) {
    vec2 at = (fract(position.xz - uCenter.xz / uSpan) - 0.5) * uSpan + uCenter.xz;
    vShow = step(fract(position.x * 37.7 + position.z * 11.3), uAmount);
    float top = uSpan * 0.45;
    return vec3(at.x, fract(position.y - uTime * speed / top) * top, at.y);
  }`;

function fallingRain(): LineSegments {
  const count = SKY.drops;
  const positions = new Float32Array(count * 6);
  const ends = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) positions[i * 6 + axis] = positions[i * 6 + 3 + axis] = hash2(i, axis, 5);
    ends[i * 2 + 1] = 1;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('end', new BufferAttribute(ends, 1));
  const material = new ShaderMaterial({
    uniforms: uniforms(),
    vertexShader: `attribute float end;${SPREAD}
      void main() {
        vec3 p = spread(16.0);
        p += vec3(0.08, 1.0, 0.0) * end * (uSpan / 45.0 + 0.4);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uDark; varying float vShow;
      void main() {
        if (vShow < 0.5) discard;
        gl_FragColor = vec4(mix(vec3(0.16, 0.28, 0.38), vec3(0.55, 0.66, 0.85), uDark), 0.6);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.visible = false;
  return lines;
}

function fallingSnow(): Points {
  const count = SKY.drops;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) positions[i] = hash2(i, 3, 9);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new ShaderMaterial({
    uniforms: uniforms(),
    vertexShader: `${SPREAD}
      void main() {
        vec3 p = spread(1.6);
        p.x += sin(uTime * 0.9 + position.x * 60.0) * 0.35;
        p.z += cos(uTime * 0.7 + position.z * 60.0) * 0.35;
        vec4 seen = viewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(190.0 / -seen.z, 2.5, 11.0);
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: `varying float vShow;
      void main() {
        if (vShow < 0.5 || length(gl_PointCoord - 0.5) > 0.5) discard;
        gl_FragColor = vec4(1.0, 1.0, 1.0, 0.92);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  return points;
}

/** The round patch of light under a street lamp. */
export function lampLight(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: LIGHT,
    vertexShader: `uniform float uLamps; varying vec2 vAt; varying float vOn;
      void main() {
        vAt = position.xz;
        vOn = step(${PHASE}, uLamps);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform float uNight; varying vec2 vAt; varying float vOn;
      void main() {
        float fade = max(0.0, 1.0 - length(vAt));
        gl_FragColor = vec4(vec3(1.0, 0.62, 0.26) * fade * fade * uNight * vOn * 0.5, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
