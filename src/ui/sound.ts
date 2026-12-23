import { SOUND } from '../config/view.ts';
import type { PlaceView } from '../render/buildings.ts';
import type { City } from '../sim/city.ts';
import { Built, Terrain } from '../sim/tiles.ts';

/** What can be heard from where the camera is, each from 0 to 1. */
export interface AreaMix {
  nature: number;
  water: number;
  town: number;
  traffic: number;
  industry: number;
}

/** Looks at the tiles around a spot. Close to the ground the mix is sharp, and from high up everything blends. */
export function areaMix(city: City, places: PlaceView, x: number, z: number, distance: number): AreaMix {
  const reach = Math.round(Math.min(16, 3 + distance * 0.16));
  const { size } = city;
  let tiles = 0;
  const seen = { trees: 0, water: 0, town: 0, roads: 0, industry: 0, parks: 0 };
  for (let tz = Math.floor(z) - reach; tz <= z + reach; tz++) {
    for (let tx = Math.floor(x) - reach; tx <= x + reach; tx++) {
      if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
      const tile = tz * size + tx;
      tiles++;
      const kind = city.built[tile];
      if (kind === Built.Road) seen.roads++;
      else if (kind === Built.Park) seen.parks++;
      else if (kind === Built.Industry && places.level[tile] > 0) seen.industry += places.level[tile];
      else if (kind !== Built.None && places.level[tile] > 0) seen.town += places.level[tile];
      else if (city.terrain[tile] === Terrain.Trees) seen.trees++;
      else if (city.terrain[tile] === Terrain.Water) seen.water++;
    }
  }
  const share = (amount: number, full: number) => Math.min(1, amount / Math.max(1, tiles) / full);
  const quiet = 1 - Math.min(0.9, distance / 190);
  const town = share(seen.town, 0.5);
  return {
    nature: Math.max(0.12, share(seen.trees + seen.parks * 3, 0.35)) * (1 - town * 0.55) * quiet,
    water: share(seen.water, 0.5) * quiet,
    town: town * quiet,
    traffic: share(seen.roads, 0.35) * (0.25 + town * 0.75) * quiet,
    industry: share(seen.industry, 0.25) * quiet,
  };
}

interface Layer {
  gain: GainNode;
}

/** Background sound, made on the spot from noise and simple tones. There are no sound files. */
export class Ambience {
  private audio: AudioContext | null = null;
  private master: GainNode | null = null;
  private layers: Record<keyof AreaMix | 'rain', Layer> | null = null;
  private nextBird = 0;
  private nextCricket = 0;
  isOn = false;

  /** Browsers only allow sound after a click, so this must be called from one. */
  toggle(): boolean {
    this.isOn = !this.isOn;
    if (this.isOn && !this.audio) this.build();
    if (this.audio && this.master) {
      void this.audio.resume();
      this.master.gain.setTargetAtTime(this.isOn ? SOUND.volume : 0, this.audio.currentTime, 0.25);
    }
    return this.isOn;
  }

  /** Call a few times a second. */
  update(mix: AreaMix, night: number, rain: number, running: boolean): void {
    if (!this.isOn || !this.audio || !this.layers) return;
    const now = this.audio.currentTime;
    const set = (layer: Layer, level: number) => layer.gain.gain.setTargetAtTime(level, now, 0.6);
    // People and machines stop when the clock does.
    const busy = running ? 1 - night * 0.65 : 0.15;
    set(this.layers.traffic, mix.traffic * 0.42 * busy);
    set(this.layers.town, mix.town * 0.15 * busy);
    set(this.layers.industry, mix.industry * 0.24 * (running ? 1 : 0.3));
    set(this.layers.water, mix.water * 0.1);
    set(this.layers.nature, 0.03 + mix.nature * 0.035);
    set(this.layers.rain, rain * 0.14);
    if (now > this.nextBird) {
      this.nextBird = now + 0.7 + Math.random() * 3.5;
      if (night < 0.4 && rain < 0.3 && Math.random() < mix.nature) this.chirp(now, mix.nature);
    }
    if (now > this.nextCricket) {
      this.nextCricket = now + 0.55 + Math.random() * 0.5;
      if (night > 0.5 && rain < 0.3) this.cricket(now, night * Math.max(0.15, mix.nature));
    }
  }

  /** A short knock when something is built. */
  thud(): void {
    if (!this.isOn || !this.audio || !this.master) return;
    this.tone(this.audio.currentTime, 'triangle', [170, 70], 0.13, 0.35);
  }

  /** Two soft notes for a finished goal. */
  chime(): void {
    if (!this.isOn || !this.audio) return;
    this.tone(this.audio.currentTime, 'sine', [660, 660], 0.35, 0.16);
    this.tone(this.audio.currentTime + 0.13, 'sine', [880, 880], 0.5, 0.16);
  }

  private build(): void {
    const audio = new AudioContext();
    this.audio = audio;
    this.master = audio.createGain();
    this.master.gain.value = 0;
    this.master.connect(audio.destination);
    const seconds = 3;
    const noise = audio.createBuffer(1, audio.sampleRate * seconds, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const layer = (type: BiquadFilterType, frequency: number, q: number, sway = 0): Layer => {
      const source = audio.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = audio.createBiquadFilter();
      Object.assign(filter, { type });
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = audio.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.master!);
      source.start(0, Math.random() * seconds);
      if (sway > 0) {
        // A slow drift keeps it from sounding like a machine.
        const drift = audio.createOscillator();
        const depth = audio.createGain();
        drift.frequency.value = sway;
        depth.gain.value = frequency * 0.3;
        drift.connect(depth).connect(filter.frequency);
        drift.start();
      }
      return { gain };
    };
    const hum = audio.createGain();
    hum.gain.value = 0;
    hum.connect(this.master);
    for (const [frequency, level] of [[55, 0.6], [110.7, 0.3], [164, 0.12]]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = 'triangle';
      tone.frequency.value = frequency;
      gain.gain.value = level;
      tone.connect(gain).connect(hum);
      tone.start();
    }
    this.layers = {
      traffic: layer('lowpass', 260, 0.4, 0.11),
      town: layer('bandpass', 620, 1.1, 0.23),
      nature: layer('bandpass', 1500, 0.5, 0.07),
      water: layer('lowpass', 520, 0.7, 0.19),
      rain: layer('highpass', 1800, 0.3),
      industry: { gain: hum },
    };
  }

  private chirp(at: number, loudness: number): void {
    const base = 2300 + Math.random() * 1700;
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < notes; i++) this.tone(at + i * 0.12, 'sine', [base * (1 + Math.random() * 0.2), base * (0.8 + Math.random() * 0.5)], 0.08, 0.035 + loudness * 0.05);
  }

  private cricket(at: number, loudness: number): void {
    for (let i = 0; i < 3; i++) this.tone(at + i * 0.055, 'sine', [4300, 4250], 0.035, 0.03 * loudness);
  }

  private tone(at: number, type: OscillatorType, [from, to]: [number, number], seconds: number, loudness: number): void {
    const audio = this.audio!;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = type;
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + seconds);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loudness, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    tone.connect(gain).connect(this.master!);
    tone.start(at);
    tone.stop(at + seconds + 0.02);
  }
}
