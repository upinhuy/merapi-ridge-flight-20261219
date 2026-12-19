// Merapi Ridge Run — aircraft.js
// One job: how the aeroplane flies. Arcade energy model — throttle sets a
// target speed, pitch trades speed for altitude, bank turns the heading,
// and the wing quits below stall speed. Fuel and damage live here too.

import { CONFIG } from './config.js';
import { terrainHeight, onRunway, runwayOffset } from './terrain.js';

const F = CONFIG.flight;

export function createAircraft() {
  return {
    // Position in metres: x east, y up, z south. Heading 0 = north (-z).
    x: -1150,
    y: 16,
    z: 1450,
    heading: Math.PI / 2, // east, down the runway
    pitch: 0, // rad, nose up positive
    roll: 0, // rad, right wing down positive
    speed: 0, // m/s
    throttle: 0, // 0..1
    fuel: F.fuelCapacity,
    damage: 0, // 0..100
    verticalSpeed: 0,
    onGround: true,
    airborne: false, // true once the wheels have left the ground this sortie
    landed: false,
    crashed: false,
    crashReason: '',
    // Smoothed stick values, so the controls feel weighted, not twitchy.
    stickPitch: 0,
    stickRoll: 0,
  };
}

/** Place the aircraft somewhere to start a sortie. */
export function placeAircraft(p, { x, y, z, headingDeg, speed, throttle }) {
  p.x = x;
  p.y = y;
  p.z = z;
  p.heading = (headingDeg * Math.PI) / 180;
  p.pitch = 0;
  p.roll = 0;
  p.speed = speed;
  p.throttle = throttle;
  p.fuel = F.fuelCapacity;
  p.damage = 0;
  p.verticalSpeed = 0;
  p.onGround = y <= terrainHeight(x, z) + 2;
  p.airborne = y > terrainHeight(x, z) + 8;
  p.landed = false;
  p.crashed = false;
  p.crashReason = '';
  p.stickPitch = 0;
  p.stickRoll = 0;
}

/**
 * One physics step. `input` carries stick values in -1..1:
 * pitch (up positive), roll (right positive), throttleDelta, rudder.
 * Returns an event string ('stall' | 'landed' | 'crashed' | 'fuel-empty') or ''.
 */
export function updateAircraft(p, input, dt) {
  if (p.crashed || p.landed) return '';
  dt = Math.min(dt, 0.05);

  // --- throttle ---
  if (p.fuel > 0) {
    p.throttle = Math.max(0, Math.min(1, p.throttle + input.throttleDelta * dt));
  } else {
    p.throttle = 0;
  }
  const targetSpeed = F.minSpeed + p.throttle * (F.cruiseSpeed - F.minSpeed);
  const accel = (targetSpeed - p.speed) * 0.45 - F.drag * p.speed * 0.02;
  p.speed += accel * dt * 2.2;
  p.speed = Math.max(0, Math.min(F.maxSpeed, p.speed));

  // --- stick smoothing: controls answer at every speed, but heavily at low speed ---
  const authority = p.speed < F.stallSpeed ? 0.35 + (0.65 * p.speed) / F.stallSpeed : 1;
  const smooth = 1 - Math.exp(-dt * 7);
  p.stickPitch += (input.pitch * authority - p.stickPitch) * smooth;
  p.stickRoll += (input.roll * authority - p.stickRoll) * smooth;

  // --- attitude ---
  const pitchTarget = p.stickPitch * 0.5;
  p.pitch += (pitchTarget - p.pitch) * (1 - Math.exp(-dt * 2.2));
  // Stall: below stall speed the nose drops no matter what the stick says.
  if (p.speed < F.stallSpeed && !p.onGround) {
    p.pitch -= (F.stallSpeed - p.speed) * 0.003 * dt * 10;
  }
  const rollTarget = p.stickRoll * 1.1;
  p.roll += (rollTarget - p.roll) * (1 - Math.exp(-dt * 3.2));
  // Coordinated turn: bank turns the heading, faster when slow.
  const turnRate = (F.gravity * Math.tan(p.roll) * F.turnFactor) / Math.max(p.speed, 20);
  p.heading += turnRate * dt;
  p.heading += input.rudder * 0.25 * dt;

  // --- motion ---
  const climb = Math.sin(p.pitch);
  const lift = p.speed >= F.stallSpeed ? 1 : p.speed / F.stallSpeed;
  const vy = p.speed * climb * lift - (p.onGround ? 0 : (1 - lift) * 6);
  p.verticalSpeed = vy;
  const fx = Math.sin(p.heading);
  const fz = -Math.cos(p.heading);
  const groundSpeed = p.speed * Math.cos(p.pitch);
  p.x += fx * groundSpeed * dt;
  p.z += fz * groundSpeed * dt;
  p.y += vy * dt;

  // --- fuel ---
  const burn = F.fuelBurnIdle + p.throttle * p.throttle * F.fuelBurnFull;
  p.fuel = Math.max(0, p.fuel - burn * dt);

  // --- ground ---
  const ground = terrainHeight(p.x, p.z);
  if (p.y <= ground + 1.6) {
    p.y = ground + 1.6;
    const wasAirborne = p.airborne;
    p.onGround = true;
    p.airborne = false;
    if (!wasAirborne) {
      // Parked or taxiing: the wheels are already down, so this is not a
      // landing — just roll, with a little rolling resistance.
      p.verticalSpeed = 0;
      p.speed *= Math.max(0, 1 - 0.25 * dt);
      return '';
    }
    return touchDown(p, ground, -p.verticalSpeed);
  }
  p.onGround = false;
  if (p.y > ground + 8) p.airborne = true;
  return '';
}

/** What happens when the wheels meet the ground after being airborne. */
function touchDown(p, ground, vs) {
  const overRunway = onRunway(p.x, p.z);
  const off = runwayOffset(p.x, p.z);
  const headingErr = Math.abs(angleDiff(p.heading, Math.PI / 2));
  const aligned = headingErr < (F.landingMaxHeadingErrorDeg * Math.PI) / 180;

  if (!overRunway) {
    // Off-runway ground contact at speed is a crash; a gentle roll-out on
    // flat grass at taxi speed is just a rough stop.
    if (p.speed > 22 || vs > 2) {
      return crash(p, 'Terrain impact — off the runway');
    }
    p.speed *= 0.9;
    return '';
  }

  // On the runway: a landing is judged on descent rate, speed, wings and line.
  if (vs > F.crashVerticalSpeed || p.speed > 95) {
    return crash(p, 'Hard impact on the runway');
  }
  if (Math.abs(p.roll) > F.landingMaxRoll) {
    return crash(p, 'Wingtip strike — wings were not level');
  }
  if (p.speed > F.landingMaxSpeed && !aligned) {
    return crash(p, 'Fast and crossed up on the runway');
  }
  if (p.speed <= F.landingMaxSpeed) {
    p.landed = true;
    p.speed *= 0.92;
    return 'landed';
  }
  // Too fast to stop yet: keep rolling, bleed speed.
  p.speed *= 0.985;
  return '';
}

function crash(p, reason) {
  p.crashed = true;
  p.crashReason = reason;
  p.damage = 100;
  p.speed = 0;
  return 'crashed';
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d -= Math.PI * 2;
  return d;
}

/** Heading in degrees, 0 = north, clockwise. */
export function headingDeg(p) {
  return ((p.heading * 180) / Math.PI % 360 + 360) % 360;
}

/** Compass point for a heading in degrees. */
export function compassPoint(deg) {
  const pts = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return pts[Math.round(deg / 22.5) % 16];
}

export { angleDiff };
