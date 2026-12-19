// Merapi Ridge Run — render.js
// One job: everything the eye sees. A chase camera behind the aeroplane,
// a perspective projection of the island (sea, beach, terraces, volcano,
// runway), the built-looking aircraft in frame, the rings and waypoints,
// and a lit HUD: altitude, speed, heading, throttle, fuel and vertical speed.

import { CONFIG } from './config.js';
import { terrainHeight, terrainType, runwayEnds, onRunway } from './terrain.js';
import { headingDeg, compassPoint } from './aircraft.js';
import { currentTarget, missionObjectiveText } from './missions.js';

const R = CONFIG.render;
const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Camera: behind and above the plane, yaw locked to the heading, so it never fights the pilot. */
function cameraFor(plane) {
  const fx = Math.sin(plane.heading);
  const fz = -Math.cos(plane.heading);
  return {
    x: plane.x - fx * R.cameraDistance,
    y: plane.y + R.cameraHeight - Math.sin(plane.pitch) * 6,
    z: plane.z - fz * R.cameraDistance,
    heading: plane.heading,
    pitch: plane.pitch * 0.35,
  };
}

function makeProjector(cam, w, h) {
  const focal = (h / 2) / Math.tan(R.fov / 2);
  const cx = w / 2;
  const cy = h * 0.46;
  const cosH = Math.cos(cam.heading);
  const sinH = Math.sin(cam.heading);
  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  return function project(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    // Camera space: right = (cosH, 0, sinH), forward = (sinH, 0, -cosH).
    let rx = dx * cosH + dz * sinH;
    let fwd = dx * sinH - dz * cosH;
    let up = dy;
    // Apply camera pitch.
    const up2 = up * cosP - fwd * sinP;
    const fwd2 = up * sinP + fwd * cosP;
    fwd = fwd2;
    up = up2;
    if (fwd < 2) return null;
    const s = focal / fwd;
    return { x: cx + rx * s, y: cy - up * s, z: fwd, s };
  };
}

const TERRAIN_COLORS = {
  sea: ['#2b7fb8', '#1d5f92', '#3a90c4'],
  sand: ['#e8d9a0', '#dcc987', '#efe3b2'],
  grass: ['#5da24a', '#4a8a3c', '#6cb457'],
  terrace: ['#7fb84f', '#6aa843', '#93c763'],
  rock: ['#8a7a6b', '#756557', '#9a887a'],
  runway: ['#3a3f46', '#34383f', '#41464e'],
};

function shadeFor(type, x, z, h) {
  const c = TERRAIN_COLORS[type];
  // Smooth low-frequency variation so the ground reads as fields and
  // slopes, never as a checkerboard of cells.
  const n = Math.sin(x * 0.004 + z * 0.003) * 0.6 + Math.sin(x * 0.0013 - z * 0.0017) * 0.4;
  const t = (n + 1) / 2;
  const a = hexRgb(c[0]);
  const b = hexRgb(c[2]);
  const mix = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function drawSky(ctx, w, h, plane, time) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1f5fa8');
  g.addColorStop(0.42, '#6fb2dd');
  g.addColorStop(0.55, R.skyHorizon);
  g.addColorStop(0.56, '#9dc6dd');
  g.addColorStop(1, '#1d5f92');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun, upper left, with a soft glow.
  const sx = w * 0.2;
  const sy = h * 0.13;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 130);
  glow.addColorStop(0, 'rgba(255, 244, 200, 0.95)');
  glow.addColorStop(0.25, 'rgba(255, 236, 170, 0.55)');
  glow.addColorStop(1, 'rgba(255, 236, 170, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 140, sy - 140, 280, 280);
  ctx.fillStyle = '#fff6cf';
  ctx.beginPath();
  ctx.arc(sx, sy, 26, 0, TAU);
  ctx.fill();
}

function drawClouds(ctx, project, w, h, time) {
  // A handful of soft billboards drifting slowly over the island.
  const clouds = [
    { x: -1400, z: -400, y: 620, r: 260 },
    { x: 900, z: -1600, y: 700, r: 320 },
    { x: 1800, z: 600, y: 560, r: 220 },
    { x: -600, z: 1800, y: 640, r: 280 },
    { x: 300, z: -2400, y: 760, r: 360 },
  ];
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const c of clouds) {
    const drift = Math.sin(time * 0.01 + c.x) * 30;
    const p = project(c.x + drift, c.y, c.z);
    if (!p || p.z > 4200) continue;
    const rw = c.r * p.s * 0.9;
    const rh = rw * 0.32;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rw, rh, 0, 0, TAU);
    ctx.ellipse(p.x - rw * 0.5, p.y + rh * 0.25, rw * 0.55, rh * 0.7, 0, 0, TAU);
    ctx.ellipse(p.x + rw * 0.5, p.y + rh * 0.2, rw * 0.6, rh * 0.75, 0, 0, TAU);
    ctx.fill();
  }
}

function drawTerrain(ctx, project, plane) {
  const fx = Math.sin(plane.heading);
  const fz = -Math.cos(plane.heading);
  const rx = Math.cos(plane.heading);
  const rz = Math.sin(plane.heading);
  const cell = R.terrainCell;
  const rows = Math.ceil(R.terrainRange / cell);
  const cols = Math.ceil((R.terrainSide * 2) / cell);
  // Rows far to near so near ground overpaints far ground; start a little
  // behind the plane so the ground right under the camera is painted too.
  for (let row = rows; row >= -1; row--) {
    const along = row * cell + 40;
    for (let col = -cols / 2; col <= cols / 2; col++) {
      const across = col * cell;
      const cx = plane.x + fx * along + rx * across;
      const cz = plane.z + fz * along + rz * across;
      const x2 = plane.x + fx * (along + cell) + rx * across;
      const z2 = plane.z + fz * (along + cell) + rz * across;
      const x3 = plane.x + fx * (along + cell) + rx * (across + cell);
      const z3 = plane.z + fz * (along + cell) + rz * (across + cell);
      const x4 = plane.x + fx * along + rx * (across + cell);
      const z4 = plane.z + fz * along + rz * (across + cell);
      const p1 = project(cx, terrainHeight(cx, cz), cz);
      const p2 = project(x2, terrainHeight(x2, z2), z2);
      const p3 = project(x3, terrainHeight(x3, z3), z3);
      const p4 = project(x4, terrainHeight(x4, z4), z4);
      if (!p1 && !p2 && !p3 && !p4) continue;
      const pts = [p1, p2, p3, p4].filter(Boolean);
      if (pts.length < 3) continue;
      const type = terrainType(cx + (cell * fx) / 2, cz + (cell * fz) / 2);
      ctx.fillStyle = shadeFor(type, cx, cz, terrainHeight(cx, cz));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawRunway(ctx, project) {
  const ends = runwayEnds();
  const half = CONFIG.world.runway.length / 2;
  const wHalf = CONFIG.world.runway.width / 2;
  const el = ends.elevation + 0.4;
  // Draw the strip in short segments so a segment whose near end sits
  // behind the camera is skipped instead of losing the whole runway.
  for (let d = -half; d < half; d += 50) {
    const a = project(CONFIG.world.runway.x + d, el, CONFIG.world.runway.z - wHalf);
    const b = project(CONFIG.world.runway.x + d, el, CONFIG.world.runway.z + wHalf);
    const c = project(CONFIG.world.runway.x + d + 50, el, CONFIG.world.runway.z + wHalf);
    const e = project(CONFIG.world.runway.x + d + 50, el, CONFIG.world.runway.z - wHalf);
    if (!a || !b || !c || !e) continue;
    ctx.fillStyle = R.runway;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(e.x, e.y);
    ctx.closePath();
    ctx.fill();
  }
  // Centreline dashes and threshold bars.
  ctx.fillStyle = R.runwayMark;
  for (let d = -half + 40; d < half - 20; d += 80) {
    const a = project(CONFIG.world.runway.x + d, el + 0.1, CONFIG.world.runway.z - 2);
    const b = project(CONFIG.world.runway.x + d + 34, el + 0.1, CONFIG.world.runway.z + 2);
    if (!a || !b) continue;
    ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + 1, Math.abs(b.y - a.y) + 1.5);
  }
  // Edge lights, glowing amber.
  ctx.fillStyle = '#ffcf5e';
  for (let d = -half; d <= half; d += 70) {
    for (const side of [-wHalf - 3, wHalf + 3]) {
      const p = project(CONFIG.world.runway.x + d, el + 1, CONFIG.world.runway.z + side);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, 3 * p.s * 0.4), 0, TAU);
      ctx.fill();
    }
  }
}

function drawRing(ctx, project, ring, isNext, time) {
  const c = project(ring.x, ring.y, ring.z);
  if (!c) return;
  const up = project(ring.x, ring.y + ring.r, ring.z);
  const side = project(ring.x + ring.r, ring.y, ring.z);
  if (!up || !side) return;
  const ry = Math.abs(up.y - c.y);
  const rx = Math.abs(side.x - c.x);
  if (rx < 2 || ry < 2) return;
  const pulse = isNext ? 1 + Math.sin(time * 5) * 0.08 : 1;
  ctx.lineWidth = Math.max(3, 7 * c.s * 0.5) * pulse;
  ctx.strokeStyle = isNext ? '#ffb347' : 'rgba(255,255,255,0.85)';
  ctx.shadowColor = isNext ? '#ff9d00' : 'rgba(255,255,255,0.6)';
  ctx.shadowBlur = isNext ? 18 : 6;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1.5, 2.5 * c.s * 0.5);
  ctx.strokeStyle = isNext ? '#fff3d6' : 'rgba(20,40,60,0.7)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, TAU);
  ctx.stroke();
  if (isNext) {
    ctx.fillStyle = '#fff3d6';
    ctx.font = `bold ${Math.min(24, Math.max(13, 15 * c.s))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const labelX = clamp(c.x, 110, 1170);
    ctx.fillText('NEXT RING', labelX, c.y - ry - 10);
  }
}

function drawWaypointMarker(ctx, project, mark, time) {
  const ground = terrainHeight(mark.x, mark.z);
  const top = project(mark.x, mark.y ?? ground + 120, mark.z);
  const base = project(mark.x, ground + 2, mark.z);
  if (!top) return;
  if (base) {
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(top.x, top.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const bob = Math.sin(time * 2) * 4;
  const s = Math.max(8, 14 * top.s);
  ctx.fillStyle = '#7df9ff';
  ctx.shadowColor = '#19b8d6';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - s + bob);
  ctx.lineTo(top.x + s * 0.7, top.y + bob);
  ctx.lineTo(top.x, top.y + s + bob);
  ctx.lineTo(top.x - s * 0.7, top.y + bob);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#062a33';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(mark.name ?? 'WAYPOINT', top.x, top.y + s + 18 + bob);
}

/** The aircraft itself, drawn in screen space as a built machine, not a symbol. */
function drawAircraft(ctx, w, h, plane, time) {
  const cx = w / 2;
  const cy = h * 0.56 - plane.pitch * 130;
  const scale = 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.55);
  ctx.scale(scale, scale);
  const blink = Math.sin(time * 6) > 0;

  // Shadow on the ground when low, so height reads.
  // (Drawn in world space by the caller; here only the machine.)

  // Tailplane (far, smaller) then fuselage, then wings, then fin.
  ctx.fillStyle = '#8c2f26'; // deep Merapi red
  ctx.beginPath(); // horizontal stabiliser
  ctx.moveTo(-58, -6);
  ctx.lineTo(-44, -14);
  ctx.lineTo(44, -14);
  ctx.lineTo(58, -6);
  ctx.lineTo(44, 2);
  ctx.lineTo(-44, 2);
  ctx.closePath();
  ctx.fill();

  // Wings with dihedral, cream tops, red tips.
  ctx.fillStyle = '#f3ead2';
  ctx.beginPath();
  ctx.moveTo(-14, -4);
  ctx.lineTo(-118, 14);
  ctx.lineTo(-112, 30);
  ctx.lineTo(-10, 16);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -4);
  ctx.lineTo(118, 14);
  ctx.lineTo(112, 30);
  ctx.lineTo(10, 16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8c2f26';
  ctx.beginPath();
  ctx.moveTo(-118, 14);
  ctx.lineTo(-104, 17);
  ctx.lineTo(-99, 28);
  ctx.lineTo(-112, 30);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(118, 14);
  ctx.lineTo(104, 17);
  ctx.lineTo(99, 28);
  ctx.lineTo(112, 30);
  ctx.closePath();
  ctx.fill();

  // Fuselage: tapering body with a lit canopy.
  const fus = ctx.createLinearGradient(0, -16, 0, 34);
  fus.addColorStop(0, '#b03a2a');
  fus.addColorStop(0.55, '#8c2f26');
  fus.addColorStop(1, '#5e1f18');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.quadraticCurveTo(13, -18, 15, 4);
  ctx.quadraticCurveTo(16, 22, 9, 34);
  ctx.quadraticCurveTo(0, 40, -9, 34);
  ctx.quadraticCurveTo(-16, 22, -15, 4);
  ctx.quadraticCurveTo(-13, -18, 0, -34);
  ctx.closePath();
  ctx.fill();
  // Canopy glass, lit from inside.
  ctx.fillStyle = '#bfe9ff';
  ctx.shadowColor = '#7df9ff';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(0, -12, 8.5, 13, 0, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-2.5, -16, 3, 6, -0.3, 0, TAU);
  ctx.fill();

  // Vertical fin with the ridge-runner mark.
  ctx.fillStyle = '#8c2f26';
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(0, -62);
  ctx.lineTo(12, -44);
  ctx.lineTo(8, -30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f3ead2';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('M', 3, -42);

  // Nav lights: red port, green starboard, white tail strobe.
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(-116, 22, 3.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#2fd45c';
  ctx.beginPath();
  ctx.arc(116, 22, 3.5, 0, TAU);
  ctx.fill();
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 38, 3, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawGroundShadow(ctx, project, plane) {
  if (plane.y > 400) return;
  const ground = terrainHeight(plane.x, plane.z);
  const p = project(plane.x, ground + 1, plane.z);
  if (!p) return;
  // A 5-metre shadow, fading with height — never a giant blob.
  const size = 5 * p.s;
  ctx.fillStyle = `rgba(0,0,0,${clamp(0.22 - plane.y / 1200, 0.04, 0.22)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size, size * 0.3, 0, 0, TAU);
  ctx.fill();
}

// ---------------- HUD: instruments that look flown, not drawn ----------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(6, 18, 28, 0.62)';
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
}

function litText(ctx, text, x, y, font, color = '#7df9ff', align = 'left') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
}

function drawCompass(ctx, w, plane) {
  const hdg = headingDeg(plane);
  const cx = w / 2;
  const y = 26;
  panel(ctx, cx - 190, 8, 380, 44);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 186, 10, 372, 40);
  ctx.clip();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -90; d <= 90; d += 5) {
    const deg = (Math.round(hdg) + d + 360) % 360;
    const x = cx + d * 2;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#7df9ff' : 'rgba(125,249,255,0.45)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 14);
    ctx.lineTo(x, y + (major ? 2 : 8));
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg);
      ctx.fillStyle = '#d9fbff';
      ctx.fillText(label, x, y + 30);
    }
  }
  ctx.restore();
  // Centre lubber line + digital heading.
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(cx - 7, 10);
  ctx.lineTo(cx + 7, 10);
  ctx.lineTo(cx, 20);
  ctx.closePath();
  ctx.fill();
  litText(ctx, `${String(Math.round(hdg)).padStart(3, '0')}° ${compassPoint(hdg)}`, cx, 74, 'bold 15px system-ui, sans-serif', '#ffb347', 'center');
}

function tape(ctx, x, y, w, h, value, step, unit, label) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 2, y + 2, w - 4, h - 4);
  ctx.clip();
  const centre = y + h / 2;
  const pxPerUnit = (h - 40) / (step * 6);
  const base = Math.floor(value / step) * step;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (let v = base - step * 3; v <= base + step * 3; v += step) {
    const yy = centre - (v - value) * pxPerUnit;
    if (yy < y + 42 || yy > y + h - 8) continue; // keep clear of the digital window
    const major = v % (step * 2) === 0;
    ctx.strokeStyle = major ? '#7df9ff' : 'rgba(125,249,255,0.4)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, yy);
    ctx.lineTo(x + w - 4, yy);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = '#cfeeff';
      ctx.fillText(String(v), x + 8, yy + 4);
    }
  }
  ctx.restore();
  // Centre marker + digital readout inside the panel top.
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.moveTo(x + w - 4, centre - 7);
  ctx.lineTo(x + w - 4, centre + 7);
  ctx.lineTo(x + w - 16, centre);
  ctx.closePath();
  ctx.fill();
  // Digital readout in its own instrument window at the panel top.
  ctx.fillStyle = 'rgba(6, 18, 28, 0.85)';
  ctx.fillRect(x + 8, y + 6, w - 16, 28);
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.5)';
  ctx.strokeRect(x + 8, y + 6, w - 16, 28);
  litText(ctx, `${Math.round(value)}`, x + w / 2, y + 27, 'bold 20px system-ui, sans-serif', '#7df9ff', 'center');
  // Unit label under the tape, on its own dark pill so it reads over any ground.
  ctx.fillStyle = 'rgba(6, 18, 28, 0.62)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h + 4, w - 8, 20, 5);
  ctx.fill();
  ctx.fillStyle = '#9fd8e8';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${label} ${unit}`, x + w / 2, y + h + 18);
}

function drawHud(ctx, w, h, plane, mission, time) {
  // Left: altitude tape + vertical speed (below the mission panel).
  tape(ctx, 18, 120, 92, 260, plane.y, 50, 'm', 'ALT');
  const vs = plane.verticalSpeed;
  litText(ctx, `V/S ${vs >= 0 ? '+' : ''}${vs.toFixed(1)} m/s`, 64, 418, 'bold 13px system-ui, sans-serif', vs < -6 ? '#ff6b5e' : '#7df9ff', 'center');

  // Right: airspeed tape.
  tape(ctx, w - 110, 120, 92, 260, plane.speed * 3.6, 20, 'km/h', 'AIRSPEED');

  // Compass on top.
  drawCompass(ctx, w, plane);

  // Bottom left: throttle + fuel.
  panel(ctx, 18, h - 96, 210, 78);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('THROTTLE', 30, h - 76);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(30, h - 66, 186, 12);
  ctx.fillStyle = plane.throttle > 0.85 ? '#ffb347' : '#7df9ff';
  ctx.fillRect(30, h - 66, 186 * plane.throttle, 12);
  litText(ctx, `${Math.round(plane.throttle * 100)}%`, 216, h - 55, 'bold 13px system-ui, sans-serif', '#7df9ff', 'right');
  ctx.fillStyle = '#9fd8e8';
  ctx.textAlign = 'left'; // litText above left the alignment at 'right'
  ctx.fillText('FUEL', 30, h - 38);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(30, h - 30, 186, 12);
  const fuelFrac = plane.fuel / CONFIG.flight.fuelCapacity;
  ctx.fillStyle = fuelFrac > 0.5 ? '#2fd45c' : fuelFrac > 0.25 ? '#ffb347' : '#ff6b5e';
  ctx.fillRect(30, h - 30, 186 * fuelFrac, 12);
  litText(ctx, `${Math.round(plane.fuel)}`, 216, h - 19, 'bold 13px system-ui, sans-serif', fuelFrac < 0.25 && Math.sin(time * 8) > 0 ? '#ff6b5e' : '#7df9ff', 'right');

  // Top left: mission + score + timer.
  panel(ctx, 18, 8, 300, 66);
  ctx.fillStyle = '#ffb347';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(mission.def.name.toUpperCase(), 30, 30);
  ctx.fillStyle = '#d9fbff';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(missionObjectiveText(mission), 30, 50);
  litText(ctx, `SCORE ${mission.score}`, 30, 68, 'bold 13px system-ui, sans-serif', '#7df9ff');
  const mm = String(Math.floor(mission.elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(mission.elapsed % 60)).padStart(2, '0');
  litText(ctx, `${mm}:${ss}`, 306, 30, 'bold 16px system-ui, sans-serif', '#d9fbff', 'right');

  // Centre reticle + pitch ladder.
  const cx = w / 2;
  const cy = h * 0.46;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 22, cy);
  ctx.lineTo(cx - 12, cy);
  ctx.moveTo(cx + 12, cy);
  ctx.lineTo(cx + 22, cy);
  ctx.stroke();

  // Warnings, centre-top under the compass.
  const warnings = [];
  if (plane.speed < CONFIG.flight.stallSpeed && !plane.onGround) warnings.push(['STALL — NOSE DOWN, POWER UP', '#ff6b5e']);
  if (plane.fuel <= 0) warnings.push(['FUEL EMPTY — GLIDING', '#ff6b5e']);
  else if (plane.fuel < 25) warnings.push(['LOW FUEL', '#ffb347']);
  if (plane.y - terrainHeight(plane.x, plane.z) < 60 && plane.verticalSpeed < -4) warnings.push(['PULL UP', '#ff6b5e']);
  if (warnings.length && Math.sin(time * 7) > -0.2) {
    litText(ctx, warnings[0][0], cx, 108, 'bold 22px system-ui, sans-serif', warnings[0][1], 'center');
  }

  // Mission announcement banner.
  if (mission.message && time < mission.messageUntil) {
    litText(ctx, mission.message, cx, h - 130, 'bold 20px system-ui, sans-serif', '#ffffff', 'center');
  }
}

function drawTargetArrow(ctx, w, h, plane, mission) {
  const t = currentTarget(mission);
  if (!t) return;
  const dx = t.x - plane.x;
  const dz = t.z - plane.z;
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const rel = ((bearing - headingDeg(plane) + 540) % 360) - 180;
  // Arrow at the top edge pointing toward the objective when it is off-screen.
  if (Math.abs(rel) > 35) {
    const cx = w / 2 + clamp(rel, -60, 60) * 6;
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(rel < 0 ? '◀ ' : ' ▶', cx, 100);
    ctx.fillText(`${t.name ?? 'TARGET'} ${Math.round(Math.sqrt(dx * dx + dz * dz))} m`, cx, 118);
  }
}

/** Full world + HUD frame. `mode` is 'menu' | 'flying' | 'paused' | 'complete' | 'crashed'. */
export function renderScene(ctx, w, h, plane, mission, time, mode) {
  drawSky(ctx, w, h, plane, time);
  const cam = cameraFor(plane);
  const project = makeProjector(cam, w, h);
  drawClouds(ctx, project, w, h, time);
  drawTerrain(ctx, project, plane);
  drawRunway(ctx, project);
  // Rings for the ring mission; waypoint beacons for the tour.
  if (mission.def.id === 'rings') {
    for (let i = 0; i < CONFIG.rings.length; i++) {
      if (i < mission.nextRing) continue;
      // In the menu the rings are scenery; the NEXT RING tag stays for play.
      drawRing(ctx, project, CONFIG.rings[i], i === mission.nextRing && mode !== 'menu', time);
    }
  }
  if (mission.def.id === 'tour') {
    CONFIG.world.landmarks.forEach((m, i) => {
      if (!mission.visited.has(i)) drawWaypointMarker(ctx, project, m, time);
    });
  }
  if (mission.def.id === 'landing') {
    const ends = runwayEnds();
    drawWaypointMarker(ctx, project, { x: -1150, y: ends.elevation + 70, z: ends.start.z, name: 'RUNWAY 09' }, time);
  }
  drawGroundShadow(ctx, project, plane);
  if (mode !== 'menu') drawAircraft(ctx, w, h, plane, time);
  if (mode === 'flying' || mode === 'paused') {
    drawHud(ctx, w, h, plane, mission, time);
    drawTargetArrow(ctx, w, h, plane, mission);
  }
  // Damage vignette.
  if (plane.damage > 0 && mode === 'flying') {
    const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.75);
    g.addColorStop(0, 'rgba(255,0,0,0)');
    g.addColorStop(1, `rgba(255,0,0,${0.25 + plane.damage / 400})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  // Crash flash.
  if (mode === 'crashed') {
    ctx.fillStyle = 'rgba(40, 4, 4, 0.45)';
    ctx.fillRect(0, 0, w, h);
  }
}

export { drawAircraft, drawHud };
