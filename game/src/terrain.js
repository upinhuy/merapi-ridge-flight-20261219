// Merapi Ridge Run — terrain.js
// One job: the island itself. A deterministic heightfield (volcano cone,
// terraced valley, coastline, flattened runway strip) plus the land-type
// of any point, so the renderer can paint recognisable ground.

import { CONFIG } from './config.js';

// --- tiny deterministic value noise (seeded, no Math.random in the world) ---
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) >>> 0;
  return h / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

function fbm(x, z) {
  // Three octaves of rolling hills, 0..1.
  return (
    valueNoise(x, z) * 0.55 +
    valueNoise(x * 2.13 + 7.7, z * 2.13 + 3.1) * 0.3 +
    valueNoise(x * 4.31 + 13.5, z * 4.31 + 9.4) * 0.15
  );
}

const { world } = CONFIG;
const { volcano, runway, terraces } = world;

function dist2(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Raw island height before the runway is flattened. */
function baseHeight(x, z) {
  const d = Math.sqrt(x * x + z * z);
  // Island mask: high in the middle, sinking into the sea at the edge.
  const mask = Math.max(0, 1 - Math.pow(d / world.islandRadius, 2.4));
  const hills = fbm(x / 620 + 11, z / 620 + 5) * 170 * mask;
  // The volcano cone dominates the north.
  const dv = dist2(x, z, volcano.x, volcano.z);
  const cone = Math.max(0, 1 - dv / volcano.radius);
  const coneH = volcano.peak * cone * cone;
  // A ridge running south-west from the cone.
  const ridge = Math.max(0, 1 - Math.abs(x + 900 + z * 0.35) / 420) * 90 * mask;
  return hills + coneH + ridge;
}

/** Height of the ground at (x, z), metres above sea level. */
export function terrainHeight(x, z) {
  let h = baseHeight(x, z);
  // Terraces: stepped shelves on the south slope.
  const dt = dist2(x, z, terraces.x, terraces.z);
  if (dt < terraces.radius && h > 20) {
    const step = Math.floor((h / 26) % 1 * terraces.steps) / terraces.steps;
    h = Math.floor(h / 26) * 26 + step * 8 + 6;
  }
  // Runway strip: flattened to its elevation, with a smooth blend at the edges.
  // The flattening extends 400 m past each threshold, so the final approach
  // flies over flat ground, not a hillside.
  const rx = x - runway.x;
  const rz = z - runway.z;
  const along = Math.abs(rx);
  const across = Math.abs(rz);
  if (along < runway.length / 2 + 400 && across < runway.width / 2 + 60) {
    const edge = Math.max(
      Math.max(0, along - runway.length / 2) / 400,
      Math.max(0, across - runway.width / 2) / 60,
    );
    const w = Math.min(1, edge);
    h = h * w + runway.elevation * (1 - w);
  }
  return h;
}

/** Land type at (x, z): 'sea' | 'sand' | 'grass' | 'terrace' | 'rock' | 'runway'. */
export function terrainType(x, z) {
  const h = terrainHeight(x, z);
  if (h < 2) return 'sea';
  const rx = x - runway.x;
  const rz = z - runway.z;
  if (Math.abs(rx) < runway.length / 2 && Math.abs(rz) < runway.width / 2) return 'runway';
  if (h < 6) return 'sand';
  const dt = dist2(x, z, terraces.x, terraces.z);
  if (dt < terraces.radius && h > 20 && h < 190) return 'terrace';
  const dv = dist2(x, z, volcano.x, volcano.z);
  if (dv < volcano.radius * 0.55 && h > 300) return 'rock';
  return 'grass';
}

/** Runway centreline endpoints, for the renderer and the landing check. */
export function runwayEnds() {
  const half = runway.length / 2;
  return {
    start: { x: runway.x - half, z: runway.z },
    end: { x: runway.x + half, z: runway.z },
    elevation: runway.elevation,
    headingDeg: runway.headingDeg,
  };
}

/** Is (x, z) over the paved runway strip? */
export function onRunway(x, z) {
  const rx = x - runway.x;
  const rz = z - runway.z;
  return Math.abs(rx) < runway.length / 2 && Math.abs(rz) < runway.width / 2;
}

/** Distance from the runway centreline, for approach guidance. */
export function runwayOffset(x, z) {
  return { along: x - runway.x, across: z - runway.z };
}

export { fbm, hash2 };
