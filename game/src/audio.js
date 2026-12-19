// Merapi Ridge Run — audio.js
// One job: every sound the game makes, synthesised live with WebAudio.
// No audio files, no network: an engine drone, wind, a ring chime, a
// landing thump and a crash. Created lazily on the first user gesture.

import { CONFIG } from './config.js';

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    wind: null,
    windGain: null,
    muted: false,
    started: false,
  };
}

export function ensureAudio(a) {
  if (a.started) {
    if (a.ctx && a.ctx.state === 'suspended') a.ctx.resume();
    return;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    a.ctx = new Ctx();
    a.master = a.ctx.createGain();
    a.master.gain.value = a.muted ? 0 : CONFIG.audio.masterGain;
    a.master.connect(a.ctx.destination);

    // Engine: two detuned sawtooths through a low-pass, pitch follows throttle.
    a.engineGain = a.ctx.createGain();
    a.engineGain.gain.value = 0;
    const filter = a.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    a.engineOsc = a.ctx.createOscillator();
    a.engineOsc.type = 'sawtooth';
    a.engineOsc.frequency.value = CONFIG.audio.engineBaseHz;
    a.engineOsc2 = a.ctx.createOscillator();
    a.engineOsc2.type = 'sawtooth';
    a.engineOsc2.frequency.value = CONFIG.audio.engineBaseHz * 1.01;
    a.engineOsc.connect(filter);
    a.engineOsc2.connect(filter);
    filter.connect(a.engineGain);
    a.engineGain.connect(a.master);
    a.engineOsc.start();
    a.engineOsc2.start();

    // Wind: looped filtered noise, louder with speed.
    const noiseLen = a.ctx.sampleRate * 2;
    const noiseBuf = a.ctx.createBuffer(1, noiseLen, a.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    a.wind = a.ctx.createBufferSource();
    a.wind.buffer = noiseBuf;
    a.wind.loop = true;
    const windFilter = a.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.6;
    a.windGain = a.ctx.createGain();
    a.windGain.gain.value = 0;
    a.wind.connect(windFilter);
    windFilter.connect(a.windGain);
    a.windGain.connect(a.master);
    a.wind.start();

    a.started = true;
  } catch {
    a.started = false;
  }
}

/** Call every frame: engine pitch follows throttle, wind follows speed. */
export function updateAudio(a, plane) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime;
  const hz = CONFIG.audio.engineBaseHz + plane.throttle * (CONFIG.audio.engineMaxHz - CONFIG.audio.engineBaseHz);
  a.engineOsc.frequency.setTargetAtTime(hz, t, 0.08);
  a.engineOsc2.frequency.setTargetAtTime(hz * 1.008, t, 0.08);
  a.engineGain.gain.setTargetAtTime(plane.onGround ? 0.05 + plane.throttle * 0.12 : 0.08 + plane.throttle * 0.16, t, 0.1);
  a.windGain.gain.setTargetAtTime(Math.min(0.22, (plane.speed / 130) * 0.22), t, 0.15);
}

function blip(a, freq, dur, type, gain, when = 0) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime + when;
  const osc = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g);
  g.connect(a.master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export function playRingChime(a) {
  blip(a, 880, 0.35, 'sine', 0.5);
  blip(a, 1318, 0.5, 'sine', 0.4, 0.07);
}

export function playWaypointChime(a) {
  blip(a, 659, 0.3, 'triangle', 0.45);
  blip(a, 988, 0.45, 'triangle', 0.4, 0.08);
}

export function playLandingThump(a) {
  blip(a, 110, 0.3, 'sine', 0.7);
  blip(a, 55, 0.4, 'sine', 0.5, 0.05);
}

export function playCrash(a) {
  if (!a.started || !a.ctx) return;
  const t = a.ctx.currentTime;
  const noiseLen = a.ctx.sampleRate * 0.7;
  const buf = a.ctx.createBuffer(1, noiseLen, a.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / noiseLen);
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  const g = a.ctx.createGain();
  g.gain.value = 0.8;
  src.connect(g);
  g.connect(a.master);
  src.start(t);
  blip(a, 70, 0.6, 'sawtooth', 0.5);
}

export function playClick(a) {
  blip(a, 1200, 0.08, 'square', 0.15);
}

export function toggleMute(a) {
  a.muted = !a.muted;
  if (a.master) a.master.gain.value = a.muted ? 0 : CONFIG.audio.masterGain;
  return a.muted;
}
