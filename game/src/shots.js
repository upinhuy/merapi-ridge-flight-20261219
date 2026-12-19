// Merapi Ridge Run — shots.js
// One job: the deterministic scenes behind ?shot=start|play|landing|end.
// Each shot places the aeroplane, the mission and the camera in one fixed
// pose, so a screenshot is the same render every time it is taken.

import { CONFIG } from './config.js';
import { placeAircraft } from './aircraft.js';
import { createMissionState, startMission } from './missions.js';

export const SHOTS = {
  start: {
    mission: 'rings',
    place: { x: -1100, y: 62, z: 1450, headingDeg: 90, speed: 55, throttle: 0.65 },
    score: 0,
    note: 'Just lifted off Runway 09, the island ahead.',
  },
  play: {
    mission: 'rings',
    place: { x: -250, y: 245, z: 500, headingDeg: 40, speed: 78, throttle: 0.72 },
    score: 1250,
    ringsPassed: 2,
    note: 'Mid-flight, threading the third ring over the valley.',
  },
  landing: {
    mission: 'landing',
    place: { x: -1850, y: 95, z: 1450, headingDeg: 90, speed: 52, throttle: 0.3 },
    score: 0,
    note: 'On final for Runway 09, gear down in spirit, flare coming.',
  },
  end: {
    mission: 'rings',
    place: { x: -1250, y: 210, z: -100, headingDeg: 300, speed: 62, throttle: 0.5 },
    score: 5450,
    ringsPassed: 8,
    complete: true,
    note: 'Ring Run complete — every ring threaded.',
  },
};

/** Apply a named shot to a fresh plane + mission. Returns the mission state. */
export function applyShot(name, plane) {
  const shot = SHOTS[name] ?? SHOTS.start;
  placeAircraft(plane, shot.place);
  const mission = createMissionState(shot.mission);
  startMission(mission, 0);
  mission.score = shot.score;
  mission.ringsPassed = shot.ringsPassed ?? 0;
  mission.nextRing = shot.ringsPassed ?? 0;
  if (shot.complete) {
    mission.status = 'complete';
    mission.message = 'All 8 rings! Ring Run complete!';
    mission.elapsed = 187;
  } else {
    mission.elapsed = name === 'play' ? 64 : name === 'landing' ? 41 : 0;
  }
  // The end shot shows the completed sortie; the others hold their pose.
  return { mission, frozen: true, mode: shot.complete ? 'complete' : 'flying' };
}

/** Parse ?shot=...&seed=... from the page URL. */
export function shotFromUrl() {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get('shot');
  if (!shot || !SHOTS[shot]) return null;
  return { shot, seed: Number(q.get('seed') ?? 1) };
}
