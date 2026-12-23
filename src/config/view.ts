/** Camera, color, and save settings. These change how the game looks and feels, not how it plays. */
export const CAMERA = {
  fov: 45,
  minDistance: 6,
  maxDistance: 165,
  startDistance: 34,
  /** Radians above the horizon. */
  minPitch: 0.56,
  maxPitch: 1.45,
  startPitch: 0.86,
  startYaw: Math.PI / 4,
  /** Where the Tilt button on touch screens stops: low, normal, and from above. */
  tilts: [0.6, 0.86, 1.4],
  /** Higher settles faster. */
  smoothing: 14,
  /** Keyboard pan, in view-distances per second. */
  panSpeed: 0.85,
  /** Radians per second. */
  turnSpeed: 1.7,
  /** Radians per pixel dragged. */
  dragTurn: 0.0055,
  zoomPerPixel: 0.0016,
  pinchZoomPerPixel: 0.012,
  keyZoomPerSecond: 1.6,
  /** A pointer that moves less than this many pixels is a click, not a drag. Fingers are less steady than a mouse. */
  clickSlop: 5,
  tapSlop: 12,
} as const;

export const COLORS = {
  desk: 0xded6c4,
  grass: 0xa7ba86,
  forestFloor: 0x8fa974,
  shore: 0xd9cda3,
  lakeBed: 0x6f9aa6,
  water: 0x4f93ad,
  hillLow: 0xa39b82,
  hillHigh: 0xd8d3c6,
  earth: 0x8a7558,
  tree: 0x4e7d52,
  trunk: 0x7a5d43,
  road: 0x454b50,
  roadLine: 0xe9e4d2,
  homes: 0xf2b134,
  shops: 0x2f7fc1,
  industry: 0x9a4f86,
  remove: 0xfaf6ea,
  blocked: 0xd3372b,
  grid: 0x2c3b33,
  park: 0x7fb069,
  service: 0xe8e2d4,
  lot: 0xc9c7ab,
} as const;

export const SAVES = {
  /** Oldest autosaves beyond this many cities are deleted. Named saves are never deleted for you. */
  maxAutosaves: 10,
  /** While time is running. Every change you make is also saved right away. */
  autosaveSeconds: 10,
} as const;

/** From fine to bad, for the map views. One warm hue that only gets darker. */
export const TROUBLE_RAMP = [0xf7ecd0, 0xefb277, 0xd4663c, 0x8f1f1c] as const;

/** For lines on charts, in this order. Checked for color blindness against the panel color. */
export const SERIES_COLORS = ['#2a6fb0', '#c4622d'] as const;

export const SKY = {
  /** How strong nights look at 3x speed, and while building. 1 is a full night. */
  nightAt3x: 0.7,
  nightWhenBuilding: 0.35,
  /** Share of days with some rain or snow. */
  wetDays: 0.3,
  drops: 2600,
} as const;

export const SHADOWS = {
  /** 1 is as dark as shade gets. */
  strength: 0.85,
  /** Dots along one side of the shadow picture. More is sharper and uses more graphics memory. */
  mapSize: { computer: 3072, phone: 2048 },
  /** Half the width of the ground that has shadows, when zoomed all the way out. */
  maxReach: 94,
  /** Each larger area is this many times the last. */
  step: 1.25,
  /** How far up the screen shadows are needed, from -1 to 1. */
  top: 0.75,
  /** Below this many frames a second, the game tries turning shadows off, and keeps them off if it gets this much faster. */
  slowFps: 45,
  worthIt: 1.2,
  watchSeconds: 4,
} as const;

/** Sound is off until the player turns it on. */
export const SOUND = { volume: 0.5 } as const;

/** How many moving things are drawn at once. Only those near the middle of the view are shown. */
export const CROWD = {
  maxPeople: 300,
  maxCars: 900,
  /** People are too small to see from farther away than this. */
  peopleDistance: 75,
} as const;
