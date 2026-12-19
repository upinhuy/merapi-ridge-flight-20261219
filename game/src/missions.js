// Merapi Ridge Run — missions.js
// One job: what a sortie is for. Three missions with different goals —
// ring run, island tour, runway landing — plus the score, the timer and
// the win / crash verdicts that the HUD and the end screen read.

import { CONFIG, MISSIONS } from './config.js';
import { terrainHeight, runwayEnds } from './terrain.js';

export function createMissionState(missionId) {
  const def = MISSIONS.find((m) => m.id === missionId) ?? MISSIONS[0];
  return {
    def,
    startedAt: 0,
    elapsed: 0,
    score: 0,
    ringsPassed: 0,
    nextRing: 0,
    waypointsVisited: 0,
    visited: new Set(),
    status: 'flying', // flying | complete | crashed | out-of-fuel
    message: '',
    messageUntil: 0,
    landingQuality: '',
    events: [], // { at, text } — the sortie log the end screen shows
  };
}

export function startMission(state, now) {
  state.startedAt = now;
  state.elapsed = 0;
  state.score = 0;
  state.ringsPassed = 0;
  state.nextRing = 0;
  state.waypointsVisited = 0;
  state.visited = new Set();
  state.status = 'flying';
  state.message = '';
  state.events = [];
  state.landingQuality = '';
}

function logEvent(state, text) {
  state.events.push({ at: state.elapsed, text });
}

function announce(state, text, now, holdSeconds = 2.5) {
  state.message = text;
  state.messageUntil = now + holdSeconds;
}

/** Per-frame mission logic. Returns an event string when something big happens. */
export function updateMission(state, plane, now, dt) {
  if (state.status !== 'flying') return '';
  state.elapsed += dt;

  if (state.def.id === 'rings') return updateRings(state, plane, now, dt);
  if (state.def.id === 'tour') return updateTour(state, plane, now, dt);
  return updateLanding(state, plane, now, dt);
}

function updateRings(state, plane, now) {
  const rings = CONFIG.rings;
  if (state.nextRing >= rings.length) return complete(state, 'Ring Run complete!');
  const ring = rings[state.nextRing];
  const dx = plane.x - ring.x;
  const dy = plane.y - ring.y;
  const dz = plane.z - ring.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < ring.r) {
    state.ringsPassed++;
    state.nextRing++;
    const bonus = Math.max(0, 120 - Math.floor(state.elapsed)) * 2;
    state.score += CONFIG.score.ring + bonus;
    const text = `Ring ${state.ringsPassed} of ${rings.length} — +${CONFIG.score.ring + bonus}`;
    logEvent(state, text);
    announce(state, text, now);
    if (state.nextRing >= rings.length) return complete(state, 'All 8 rings! Ring Run complete!');
    return 'ring';
  }
  return '';
}

function updateTour(state, plane, now) {
  const marks = CONFIG.world.landmarks;
  for (let i = 0; i < marks.length; i++) {
    if (state.visited.has(i)) continue;
    const m = marks[i];
    const dx = plane.x - m.x;
    const dz = plane.z - m.z;
    const horizontal = Math.sqrt(dx * dx + dz * dz);
    const above = plane.y > m.alt - 60 && plane.y < m.alt + 160;
    if (horizontal < 130 && above) {
      state.visited.add(i);
      state.waypointsVisited++;
      state.score += CONFIG.score.waypoint;
      const text = `${m.name} visited — +${CONFIG.score.waypoint}`;
      logEvent(state, text);
      announce(state, text, now);
      if (state.visited.size >= marks.length) {
        return complete(state, 'Island Tour complete — every landmark visited!');
      }
      return 'waypoint';
    }
  }
  return '';
}

function updateLanding(state, plane, now) {
  // The landing mission is won or lost by touchDown in aircraft.js;
  // here we only coach the approach.
  const ends = runwayEnds();
  const dx = plane.x - ends.start.x;
  const dz = plane.z - ends.start.z;
  const distToThreshold = Math.sqrt(dx * dx + dz * dz);
  if (plane.landed) {
    const vs = Math.abs(plane.verticalSpeed);
    const perfect = vs < 2.5 && plane.speed < 45;
    state.landingQuality = perfect ? 'PERFECT LANDING' : 'LANDED';
    state.score += CONFIG.score.landing + (perfect ? CONFIG.score.landingPerfectBonus : 0);
    logEvent(state, `${state.landingQuality} — +${state.score}`);
    return complete(state, state.landingQuality + '! Runway Landing complete.');
  }
  if (plane.crashed) return fail(state, plane.crashReason);
  if (distToThreshold < 1500 && plane.y < 320) {
    announce(state, `On final — ${Math.round(distToThreshold)} m to the numbers, keep it slow and level`, now, 1);
  }
  return '';
}

function complete(state, text) {
  state.status = 'complete';
  state.message = text;
  logEvent(state, text);
  return 'complete';
}

function fail(state, reason) {
  state.status = 'crashed';
  state.message = reason;
  logEvent(state, reason);
  return 'crashed';
}

/** Shared crash handling for missions that end on impact. */
export function noteCrash(state, plane) {
  if (state.status === 'flying') {
    state.status = 'crashed';
    state.message = plane.crashReason || 'Crashed';
    logEvent(state, state.message);
  }
}

/** Where the next objective is, for the HUD arrow and the shot scenes. */
export function currentTarget(state) {
  if (state.def.id === 'rings') {
    return CONFIG.rings[Math.min(state.nextRing, CONFIG.rings.length - 1)];
  }
  if (state.def.id === 'tour') {
    const marks = CONFIG.world.landmarks;
    for (let i = 0; i < marks.length; i++) {
      if (!state.visited.has(i)) return marks[i];
    }
    return marks[marks.length - 1];
  }
  const ends = runwayEnds();
  return { x: ends.start.x, y: ends.elevation + 60, z: ends.start.z, name: 'Runway 09' };
}

export function missionObjectiveText(state) {
  if (state.def.id === 'rings') return `Rings ${state.ringsPassed}/${CONFIG.rings.length}`;
  if (state.def.id === 'tour') return `Landmarks ${state.waypointsVisited}/${CONFIG.world.landmarks.length}`;
  return planeLandedText(state);
}

function planeLandedText(state) {
  return state.status === 'complete' ? 'Landed — mission complete' : 'Land the plane on Runway 09';
}
