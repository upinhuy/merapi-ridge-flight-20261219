// Merapi Ridge Run — main.js
// One job: the game loop and the screens around it. Boots the canvas,
// owns the menu / flying / paused / complete / crashed states, steps the
// flight model and the missions, and carries the self-test hook (?selftest=1)
// and a small autopilot the tests (and a demo) steer with.

import { CONFIG, MISSIONS } from './config.js';
import { createAircraft, updateAircraft, placeAircraft, headingDeg } from './aircraft.js';
import { createInput, attachInput, readStick, setSynthetic, clearSynthetic, keyPressed } from './input.js';
import { renderScene } from './render.js';
import { createMissionState, startMission, updateMission, noteCrash } from './missions.js';
import { terrainHeight } from './terrain.js';
import { createAudio, ensureAudio, updateAudio, playRingChime, playWaypointChime, playLandingThump, playCrash, playClick, toggleMute } from './audio.js';
import { applyShot, shotFromUrl } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const plane = createAircraft();
const input = createInput();
const audio = createAudio();
attachInput(input, canvas);

let mode = 'menu'; // menu | flying | paused | complete | crashed
let mission = createMissionState('rings');
let selectedMission = 0;
let time = 0;
let lastTs = 0;
let shotFrozen = false;
let endShownAt = 0;

function announceStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function beginSortie(missionId) {
  const ends = { x: -1400, y: 18, z: 1450, headingDeg: 90, speed: 0, throttle: 0.15 };
  if (missionId === 'landing') {
    placeAircraft(plane, { x: -2600, y: 320, z: 1450, headingDeg: 90, speed: 62, throttle: 0.42 });
  } else if (missionId === 'tour') {
    placeAircraft(plane, { x: -1400, y: 18, z: 1450, headingDeg: 90, speed: 0, throttle: 0.15 });
  } else {
    placeAircraft(plane, ends);
  }
  mission = createMissionState(missionId);
  startMission(mission, time);
  mode = 'flying';
  announceStatus(`${mission.def.name} — ${mission.def.blurb}`);
}

input.onKey = (code) => {
  ensureAudio(audio);
  if (code === 'KeyM') {
    const muted = toggleMute(audio);
    announceStatus(muted ? 'Sound off' : 'Sound on');
    return;
  }
  if (mode === 'menu') {
    if (code === 'Digit1' || code === 'Numpad1') selectedMission = 0;
    if (code === 'Digit2' || code === 'Numpad2') selectedMission = 1;
    if (code === 'Digit3' || code === 'Numpad3') selectedMission = 2;
    if (code === 'Enter' || code === 'Space') {
      playClick(audio);
      beginSortie(MISSIONS[selectedMission].id);
    }
    return;
  }
  if (code === 'KeyP' && (mode === 'flying' || mode === 'paused')) {
    mode = mode === 'flying' ? 'paused' : 'flying';
    announceStatus(mode === 'paused' ? 'Paused' : 'Flying');
    return;
  }
  if ((mode === 'complete' || mode === 'crashed') && (code === 'Enter' || code === 'KeyR')) {
    playClick(audio);
    mode = 'menu';
    placeAircraft(plane, { x: -1400, y: 18, z: 1450, headingDeg: 90, speed: 0, throttle: 0.15 });
    mission = createMissionState(MISSIONS[selectedMission].id);
    return;
  }
};

input.onMouseClick = () => {
  ensureAudio(audio);
  if (mode === 'menu') {
    playClick(audio);
    beginSortie(MISSIONS[selectedMission].id);
  } else if (mode === 'complete' || mode === 'crashed') {
    mode = 'menu';
  }
};

/** A small autopilot: steer toward a point, hold an altitude. Used by the self-test. */
export function autopilotToward(plane, target, dt) {
  const dx = target.x - plane.x;
  const dz = target.z - plane.z;
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  let rel = ((bearing - headingDeg(plane) + 540) % 360) - 180;
  const roll = Math.max(-1, Math.min(1, rel * 0.03));
  const altErr = (target.y ?? 200) - plane.y;
  const pitch = Math.max(-0.4, Math.min(0.4, altErr * 0.003));
  // Slow down for a hard turn: throttle and turn discipline is the game.
  const wantSpeed = Math.abs(rel) > 35 ? 55 : 85;
  const throttleDelta = plane.speed < wantSpeed ? 1 : plane.speed > wantSpeed + 8 ? -1 : 0;
  return { pitch, roll, throttleDelta, rudder: 0 };
}

function step(dt) {
  if (mode !== 'flying') return;
  const stick = readStick(input);
  const event = updateAircraft(plane, stick, dt);
  const mev = updateMission(mission, plane, time, dt);
  if (event === 'crashed' || mev === 'crashed') {
    mode = 'crashed';
    endShownAt = time;
    noteCrash(mission, plane);
    playCrash(audio);
    announceStatus(`Crashed — ${plane.crashReason}`);
  } else if (event === 'landed') {
    playLandingThump(audio);
  } else if (mev === 'ring') {
    playRingChime(audio);
  } else if (mev === 'waypoint') {
    playWaypointChime(audio);
  } else if (mev === 'complete') {
    mode = 'complete';
    endShownAt = time;
    playWaypointChime(audio);
    announceStatus(`Mission complete — score ${mission.score}`);
  }
  if (plane.fuel <= 0 && mission.status === 'flying' && !plane.onGround) {
    mission.message = 'FUEL EMPTY — find the runway or a field';
    mission.messageUntil = time + 1;
  }
  updateAudio(audio, plane);
}

function drawMenu() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.fillStyle = 'rgba(4, 16, 28, 0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3d6';
  ctx.shadowColor = '#ff9d00';
  ctx.shadowBlur = 22;
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('MERAPI RIDGE RUN', w / 2, h * 0.24);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#7df9ff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('A flight game over a volcanic island — rings, landmarks, and one runway home.', w / 2, h * 0.24 + 36);
  MISSIONS.forEach((m, i) => {
    const y = h * 0.42 + i * 74;
    const sel = i === selectedMission;
    ctx.fillStyle = sel ? 'rgba(125, 249, 255, 0.16)' : 'rgba(6, 18, 28, 0.55)';
    ctx.strokeStyle = sel ? '#7df9ff' : 'rgba(125,249,255,0.35)';
    ctx.lineWidth = sel ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 330, y - 26, 660, 60, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = sel ? '#ffb347' : '#d9fbff';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}. ${m.name}`, w / 2 - 310, y - 2);
    ctx.fillStyle = '#cfeeff';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(m.blurb, w / 2 - 310, y + 20);
  });
  ctx.fillStyle = '#d9fbff';
  ctx.font = '15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Fly: arrows or WASD pitch & roll · mouse (hold) steers · Shift throttle up · Ctrl throttle down · Q/E rudder', w / 2, h * 0.42 + 3 * 74 + 16);
  ctx.fillText('P pause · M sound · Enter or click to fly the selected mission', w / 2, h * 0.42 + 3 * 74 + 40);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Merapi Ridge Run — an original game. No network, no files but its own.', w / 2, h - 22);
}

function drawEndScreen() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const crashed = mode === 'crashed';
  ctx.fillStyle = crashed ? 'rgba(40, 4, 4, 0.4)' : 'rgba(4, 28, 16, 0.38)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = crashed ? '#ff6b5e' : '#7df9ff';
  ctx.shadowColor = crashed ? '#ff3b30' : '#19b8d6';
  ctx.shadowBlur = 18;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(crashed ? 'CRASHED' : 'MISSION COMPLETE', w / 2, h * 0.3);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(crashed ? plane.crashReason : mission.message, w / 2, h * 0.3 + 36);
  ctx.fillStyle = '#ffb347';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`SCORE ${mission.score}`, w / 2, h * 0.3 + 84);
  ctx.fillStyle = '#d9fbff';
  ctx.font = '16px system-ui, sans-serif';
  const mm = String(Math.floor(mission.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(mission.elapsed % 60)).padStart(2, '0');
  ctx.fillText(`Time ${mm}:${ss}  ·  Fuel left ${Math.round(plane.fuel)}  ·  Rings ${mission.ringsPassed}  ·  Landmarks ${mission.waypointsVisited}`, w / 2, h * 0.3 + 116);
  if (mission.events.length) {
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#9fd8e8';
    mission.events.slice(-5).forEach((e, i) => {
      ctx.fillText(e.text, w / 2, h * 0.3 + 152 + i * 22);
    });
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Press Enter or click to return to the menu', w / 2, h * 0.3 + 152 + Math.min(5, mission.events.length) * 22 + 24);
}

function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  time += dt;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!shotFrozen) step(dt);
  renderScene(ctx, w, h, plane, mission, time, mode);
  if (mode === 'menu') drawMenu();
  if (mode === 'complete' || mode === 'crashed') drawEndScreen();
  if (mode === 'paused') {
    ctx.fillStyle = 'rgba(4, 16, 28, 0.5)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED — press P to fly on', w / 2, h / 2);
  }
  requestAnimationFrame(frame);
}

// --- Shot mode: a frozen, deterministic pose for screenshots. ---
const shot = shotFromUrl();
if (shot) {
  const applied = applyShot(shot.shot, plane);
  mission = applied.mission;
  shotFrozen = applied.frozen;
  mode = applied.mode;
  time = mission.elapsed;
  document.title = `Merapi Ridge Run — shot ${shot.shot}`;
} else {
  // Menu backdrop: the plane parked at the runway threshold.
  placeAircraft(plane, { x: -1400, y: 18, z: 1450, headingDeg: 90, speed: 0, throttle: 0 });
  mission = createMissionState(MISSIONS[selectedMission].id);
}

// --- Self-test (?selftest=1): scripted checks, results in #testout + title. ---
if (new URLSearchParams(window.location.search).has('selftest')) {
  runSelfTest();
}

function runSelfTest() {
  const results = {};
  const note = (k, v) => {
    results[k] = v;
  };
  try {
    // 1. Throttle answers: speed rises with throttle.
    const p1 = createAircraft();
    placeAircraft(p1, { x: -1400, y: 18, z: 1450, headingDeg: 90, speed: 0, throttle: 0 });
    for (let i = 0; i < 120; i++) updateAircraft(p1, { pitch: 0, roll: 0, throttleDelta: 1.4, rudder: 0 }, 1 / 60);
    note('throttle_speed_after_2s', Math.round(p1.speed * 10) / 10);
    note('throttle_answers', p1.speed > 25);

    // 2. Roll answers at low and high speed.
    const p2 = createAircraft();
    placeAircraft(p2, { x: 0, y: 300, z: 0, headingDeg: 0, speed: 40, throttle: 0.5 });
    const h0 = p2.heading;
    for (let i = 0; i < 120; i++) updateAircraft(p2, { pitch: 0, roll: 1, throttleDelta: 0, rudder: 0 }, 1 / 60);
    note('turn_low_speed_deg', Math.round(((p2.heading - h0) * 180) / Math.PI * 10) / 10);
    const p3 = createAircraft();
    placeAircraft(p3, { x: 0, y: 300, z: 0, headingDeg: 0, speed: 110, throttle: 0.9 });
    const h1 = p3.heading;
    for (let i = 0; i < 120; i++) updateAircraft(p3, { pitch: 0, roll: 1, throttleDelta: 0, rudder: 0 }, 1 / 60);
    note('turn_high_speed_deg', Math.round(((p3.heading - h1) * 180) / Math.PI * 10) / 10);

    // 3. Ring pass: autopilot flies the first ring.
    const p4 = createAircraft();
    placeAircraft(p4, { x: -1400, y: 18, z: 1450, headingDeg: 90, speed: 0, throttle: 0.15 });
    const m4 = createMissionState('rings');
    startMission(m4, 0);
    let ringEvent = '';
    for (let i = 0; i < 60 * 90; i++) {
      const stick = autopilotToward(p4, CONFIG.rings[0], 1 / 60);
      updateAircraft(p4, stick, 1 / 60);
      ringEvent = updateMission(m4, p4, i / 60, 1 / 60);
      if (p4.crashed || m4.ringsPassed > 0) break;
    }
    note('ring_passed', m4.ringsPassed > 0);
    note('ring_crashed', p4.crashed);

    // 4. Landing: gentle touchdown on the runway reads as a landing.
    // Short final over the flattened approach corridor, on the centreline.
    const p5 = createAircraft();
    placeAircraft(p5, { x: -1750, y: 70, z: 1450, headingDeg: 90, speed: 50, throttle: 0.3 });
    const m5 = createMissionState('landing');
    startMission(m5, 0);
    let landed = false;
    for (let i = 0; i < 60 * 30; i++) {
      const stick = autopilotToward(p5, { x: -1150, y: 60, z: 1450 }, 1 / 60);
      updateAircraft(p5, { pitch: stick.pitch * 0.4 - 0.06, roll: stick.roll, throttleDelta: -0.1, rudder: 0 }, 1 / 60);
      updateMission(m5, p5, i / 60, 1 / 60);
      if (p5.landed) { landed = true; break; }
      if (p5.crashed) break;
    }
    note('landing_success', landed);
    note('landing_crashed', p5.crashed);

    // 5. Crash: a hard dive onto the runway reads as a crash.
    const p6 = createAircraft();
    placeAircraft(p6, { x: -1150, y: 120, z: 1450, headingDeg: 90, speed: 80, throttle: 0.8 });
    for (let i = 0; i < 60 * 10; i++) {
      updateAircraft(p6, { pitch: -0.9, roll: 0, throttleDelta: 0, rudder: 0 }, 1 / 60);
      if (p6.crashed) break;
    }
    note('crash_detected', p6.crashed);
    note('crash_reason', p6.crashReason);

    // 6. Fuel drains and empties.
    const p7 = createAircraft();
    placeAircraft(p7, { x: 0, y: 300, z: 0, headingDeg: 0, speed: 90, throttle: 1 });
    for (let i = 0; i < 60 * 10; i++) updateAircraft(p7, { pitch: 0, roll: 0, throttleDelta: 0, rudder: 0 }, 1 / 60);
    note('fuel_after_10s_full_throttle', Math.round(p7.fuel * 10) / 10);

    // 7. Terrain sanity: runway is flat, volcano is high, sea is low.
    note('terrain_runway_h', Math.round(terrainHeight(-1150, 1450)));
    note('terrain_volcano_h', Math.round(terrainHeight(350, -750)));
    note('terrain_sea_h', Math.round(terrainHeight(4000, 4000)));

    results.ok = results.throttle_answers && results.ring_passed && results.landing_success && results.crash_detected && !results.ring_crashed;
  } catch (err) {
    results.error = String(err && err.message ? err.message : err);
    results.ok = false;
  }
  const pre = document.createElement('pre');
  pre.id = 'testout';
  pre.textContent = JSON.stringify(results, null, 2);
  document.body.appendChild(pre);
  document.title = `SELFTEST ${results.ok ? 'PASS' : 'FAIL'} ${JSON.stringify(results)}`;
}

requestAnimationFrame(frame);
