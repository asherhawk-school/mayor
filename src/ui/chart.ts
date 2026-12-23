import { el } from './page.ts';

export interface Series {
  name: string;
  color: string;
  values: number[];
}

export interface ChartOptions {
  series: Series[];
  /** The name of the day at each position, such as "March, year 2". */
  label(index: number): string;
  format(value: number): string;
  /** Shorter numbers for the scale on the left. `step` is the gap between lines. */
  tick?(value: number, step: number): string;
  /** Keeps these inside the scale, such as 0 to 100 for a share. */
  low?: number;
  high?: number;
}

const WIDTH = 314;
const HEIGHT = 132;
const LEFT = 42;
const RIGHT = 8;
const TOP = 8;
const BOTTOM = 8;

/** A small line chart. Point at it, or use the arrow keys, to read any day. */
export class LineChart {
  readonly element = el('figure', { className: 'chart' });
  private readonly svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly readout = el('figcaption');
  private readonly title: string;
  private options: ChartOptions | null = null;
  /** The day being pointed at, or null for the latest. */
  private at: number | null = null;

  constructor(title: string) {
    this.title = title;
    this.svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
    this.svg.setAttribute('role', 'img');
    this.svg.tabIndex = 0;
    this.element.append(this.readout, this.svg);
    this.svg.addEventListener('pointermove', (event) => {
      const box = this.svg.getBoundingClientRect();
      this.point(((event.clientX - box.left) / box.width) * WIDTH);
    });
    this.svg.addEventListener('pointerleave', () => this.move(null));
    this.svg.addEventListener('blur', () => this.move(null));
    this.svg.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step || !this.options) return;
      event.preventDefault();
      event.stopPropagation();
      const last = this.length - 1;
      this.move(Math.min(last, Math.max(0, (this.at ?? last) + step)));
    });
  }

  show(options: ChartOptions): void {
    this.options = options;
    if (this.at !== null && this.at >= this.length) this.at = null;
    this.draw();
  }

  private get length(): number {
    return this.options?.series[0]?.values.length ?? 0;
  }

  private point(x: number): void {
    const last = this.length - 1;
    if (last < 1) return;
    this.move(Math.min(last, Math.max(0, Math.round(((x - LEFT) / (WIDTH - LEFT - RIGHT)) * last))));
  }

  private move(at: number | null): void {
    if (at === this.at) return;
    this.at = at;
    this.draw();
  }

  private draw(): void {
    const { options, length } = this;
    if (!options) return;
    if (length < 2) {
      this.readout.replaceChildren(el('strong', { textContent: this.title }), el('span', { textContent: 'The graph starts after two days.' }));
      this.svg.replaceChildren();
      this.svg.classList.add('empty');
      return;
    }
    this.svg.classList.remove('empty');
    const all = options.series.flatMap((series) => series.values);
    const scale = niceScale(options.low ?? Math.min(...all), options.high ?? Math.max(...all));
    const x = (i: number) => LEFT + (i / (length - 1)) * (WIDTH - LEFT - RIGHT);
    const y = (value: number) => TOP + (1 - (value - scale.low) / (scale.high - scale.low)) * (HEIGHT - TOP - BOTTOM);
    const tick = options.tick ?? options.format;
    const parts: SVGElement[] = [];
    for (let value = scale.low; value <= scale.high + scale.step / 2; value += scale.step) {
      parts.push(shape('line', { x1: LEFT, x2: WIDTH - RIGHT, y1: y(value), y2: y(value), class: Math.abs(value) < scale.step / 1e6 ? 'zero' : 'grid' }));
      const text = shape('text', { x: LEFT - 6, y: y(value) + 4, 'text-anchor': 'end' });
      text.textContent = tick(value, scale.step);
      parts.push(text);
    }
    const at = this.at ?? length - 1;
    if (this.at !== null) parts.push(shape('line', { x1: x(at), x2: x(at), y1: TOP, y2: HEIGHT - BOTTOM, class: 'crosshair' }));
    for (const { values, color } of options.series) {
      const points = values.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
      parts.push(shape('polyline', { points, stroke: color, class: 'line' }));
      parts.push(shape('circle', { cx: x(at), cy: y(values[at]), r: 4, fill: color, class: 'dot' }));
    }
    this.svg.replaceChildren(...parts);
    this.svg.setAttribute('aria-label', `${this.title}, ${options.label(at)}: ${options.series.map((s) => `${s.name} ${options.format(s.values[at])}`).join(', ')}`);

    const rows = options.series.map(({ name, color, values }) => {
      const row = el('span', { className: 'reading' });
      const key = el('i');
      key.style.background = color;
      row.append(key, el('b', { textContent: options.format(values[at]) }), options.series.length > 1 ? ` ${name}` : '');
      return row;
    });
    this.readout.replaceChildren(el('strong', { textContent: this.title }), el('span', { textContent: options.label(at) }), ...rows);
  }
}

function shape(tag: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

/** Round numbers for the lines behind a chart: 2 to 4 of them. */
function niceScale(low: number, high: number): { low: number; high: number; step: number } {
  if (high - low < 1e-9) {
    const room = Math.max(1, Math.abs(high) * 0.1);
    low -= room;
    high += room;
  }
  const rough = (high - low) / 3;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * size).find((n) => n >= rough)!;
  return { low: Math.floor(low / step + 1e-9) * step, high: Math.ceil(high / step - 1e-9) * step, step };
}
