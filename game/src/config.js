// Merapi Ridge Run — config.js
// One job: every tunable number of the game in one place. No other file
// hard-codes a gameplay constant; it reads it from here.

export const CONFIG = {
  // World: a fictional volcanic island, roughly 6 km across.
  world: {
    islandRadius: 2700,
    seaLevel: 0,
    volcano: { x: 350, z: -750, peak: 540, radius: 950 },
    runway: {
      // Flat strip on the south-east coastal plain, heading east (90 deg).
      x: -1150, z: 1450, length: 700, width: 34, headingDeg: 90, elevation: 16,
    },
    // Terraced rice fields fan out south of the volcano.
    terraces: { x: -150, z: 950, radius: 620, steps: 9 },
    // Named landmarks the Island Tour mission visits.
    landmarks: [
      { name: 'Merapi Peak', x: 350, z: -750, alt: 620 },
      { name: 'Rice Terraces', x: -150, z: 950, alt: 260 },
      { name: 'Turtle Beach', x: 1850, z: 1250, alt: 180 },
      { name: 'Lighthouse Point', x: -1950, z: -350, alt: 220 },
      { name: 'Old Crater Lake', x: -650, z: -1150, alt: 300 },
    ],
  },

  // Flight model (arcade, but honest about energy).
  flight: {
    minSpeed: 28, // m/s: below this the wing stops flying
    cruiseSpeed: 95, // m/s at full throttle, level flight
    maxSpeed: 128,
    throttleAccel: 26, // m/s^2 toward target speed
    drag: 0.12,
    pitchRate: 0.85, // rad/s at full stick
    rollRate: 1.9,
    turnFactor: 1.2, // how much bank turns the heading (arcade-boosted)
    stallSpeed: 34,
    gravity: 9.81,
    fuelCapacity: 100,
    fuelBurnIdle: 0.02, // per second
    fuelBurnFull: 0.32, // per second at full throttle
    damagePerHardHit: 34,
    crashVerticalSpeed: 7.5, // m/s down at touchdown = a crash
    landingMaxSpeed: 58,
    landingMaxRoll: 0.30,
    landingMaxHeadingErrorDeg: 18,
  },

  // Ring Run: eight rings threaded down the valley and over the ridge.
  rings: [
    { x: -700, z: 1200, y: 150, r: 34 },
    { x: -350, z: 700, y: 190, r: 32 },
    { x: 100, z: 250, y: 240, r: 30 },
    { x: 420, z: -250, y: 320, r: 30 },
    { x: 350, z: -750, y: 470, r: 34 },
    { x: -100, z: -1150, y: 330, r: 30 },
    { x: -900, z: -900, y: 260, r: 32 },
    { x: -1250, z: -100, y: 210, r: 34 },
  ],

  // Scoring.
  score: {
    ring: 500,
    ringTimeBonusPerSecond: 25,
    waypoint: 400,
    landing: 1500,
    landingPerfectBonus: 800,
    crashPenalty: 0,
  },

  // Rendering.
  render: {
    width: 1280,
    height: 720,
    fov: 1.05, // radians, vertical
    cameraDistance: 30,
    cameraHeight: 8,
    terrainCell: 130, // metres per terrain sample
    terrainRange: 3200, // metres drawn ahead
    terrainSide: 2600,
    skyTop: '#2e6fb0',
    skyHorizon: '#cfe8f5',
    sea: '#2b7fb8',
    seaDeep: '#1d5f92',
    sand: '#e8d9a0',
    grass: '#5da24a',
    grassDark: '#4a8a3c',
    terrace: '#7fb84f',
    rock: '#8a7a6b',
    volcanoDark: '#6e5a4e',
    runway: '#3a3f46',
    runwayMark: '#f2f2e8',
  },

  audio: {
    engineBaseHz: 62,
    engineMaxHz: 150,
    masterGain: 0.16,
  },
};

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Ring Run',
    blurb: 'Thread all 8 rings down the valley and over the ridge. Fast and clean beats fast and sloppy.',
    keys: '1',
  },
  {
    id: 'tour',
    name: 'Island Tour',
    blurb: 'Visit all 5 landmarks: the peak, the terraces, the beach, the lighthouse and the crater lake.',
    keys: '2',
  },
  {
    id: 'landing',
    name: 'Runway Landing',
    blurb: 'Bring her home. Flare over the numbers, keep the wings level, and touch down gentle.',
    keys: '3',
  },
];
