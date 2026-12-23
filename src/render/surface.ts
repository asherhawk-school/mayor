import { BufferAttribute, BufferGeometry, Color, Matrix4, MeshLambertMaterial, PlaneGeometry, type MeshLambertMaterialParameters } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Shared by every surface, so one change lights the whole city. `Sky` sets these each frame. */
export const LIGHT = {
  /** 0 by day, 1 in the dark. */
  uNight: { value: 0 },
  /** Share of windows with a light on. */
  uLit: { value: 0 },
  /** Share of street lights that work. */
  uLamps: { value: 1 },
  /** 0 is bare ground, 1 is deep snow. */
  uSnow: { value: 0 },
  uLeaf: { value: new Color(1, 1, 1) },
};

/** What the `glow` number on each corner of a shape means. Anything between 0 and 1 is a window. */
export const LAMP = 2;
export const LEAF = -1;

/** The same made-up number for every corner of one building, so its windows light up in their own pattern. */
export const PHASE = 'fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453)';

/** A surface that knows about night lights, autumn leaves, and snow. `snow` is how much of it settles here. */
export function surface(options: MeshLambertMaterialParameters & { snow?: number } = {}): MeshLambertMaterial {
  const { snow = 0, ...rest } = options;
  const material = new MeshLambertMaterial({ vertexColors: true, ...rest });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, LIGHT);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nuniform float uLit;\nuniform float uLamps;\nvarying float vGlow;\nvarying float vLeaf;\nvarying float vUp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float phase = 0.0;
        vec3 up = normal;
        #ifdef USE_INSTANCING
          phase = ${PHASE};
          up = mat3(instanceMatrix) * normal;
        #endif
        vUp = normalize(up).y;
        vGlow = glow > 1.5 ? step(phase, uLamps) : glow > 0.0 ? step(fract(glow * 7.31 + phase), uLit) : 0.0;
        vLeaf = glow < -0.5 ? step(0.4, phase) : 0.0;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform float uSnow;\nuniform vec3 uLeaf;\nvarying float vGlow;\nvarying float vLeaf;\nvarying float vUp;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.0), uLeaf, vLeaf);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), uSnow * ${snow.toFixed(2)} * smoothstep(0.35, 0.85, vUp));`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.66, 0.27) * vGlow * uNight;');
  };
  material.customProgramCacheKey = () => `surface ${snow.toFixed(2)}`;
  return material;
}

/** Gives every corner of a shape one color and one kind of glow, ready to be merged with others. */
export function paint(shape: BufferGeometry, hex: number, glow = 0): BufferGeometry {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  geometry.deleteAttribute('uv');
  const count = geometry.getAttribute('position').count;
  const color = new Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('glow', new BufferAttribute(new Float32Array(count).fill(glow), 1));
  return geometry;
}

export function join(parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts);
  if (!whole) throw new Error('These shapes do not fit together.');
  return whole;
}

/** A flat panel facing `side`: 0 front, 1 right, 2 back, 3 left. Used for windows, doors, and signs. */
export function panel(width: number, height: number, x: number, y: number, reach: number, side: number, hex: number, glow = 0): BufferGeometry {
  const shape = new PlaneGeometry(width, height).translate(x, y, reach);
  shape.applyMatrix4(new Matrix4().makeRotationY((side * Math.PI) / 2));
  return paint(shape, hex, glow);
}

/** A roof with two slopes. The ridge runs left to right, or front to back when `turned`. */
export function gable(width: number, height: number, depth: number, x: number, y: number, z: number, hex: number, turned = false): BufferGeometry {
  const w = width / 2;
  const d = depth / 2;
  const a = [-w, 0, d];
  const b = [w, 0, d];
  const c = [w, 0, -d];
  const e = [-w, 0, -d];
  const left = turned ? [0, height, -d] : [-w, height, 0];
  const right = turned ? [0, height, d] : [w, height, 0];
  const faces = turned
    ? [a, b, right, c, e, left, b, c, left, b, left, right, e, a, right, e, right, left]
    : [a, b, right, a, right, left, c, e, left, c, left, right, b, c, right, e, a, left];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(faces.flat()), 3));
  geometry.computeVertexNormals();
  return paint(geometry.translate(x, y, z), hex);
}
