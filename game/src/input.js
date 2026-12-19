// Merapi Ridge Run — input.js
// One job: turn keyboard and mouse into stick values. Arrow keys / WASD fly
// the plane, the mouse is a virtual stick (pointer offset from centre),
// Shift/Ctrl work the throttle, and the same object answers the self-test
// harness and the shot autopilot without a real keyboard.

export function createInput() {
  return {
    keys: new Set(),
    mouse: { x: 0, y: 0, active: false, down: false },
    // Synthetic stick, set by tests/autopilot; real input overrides it.
    synthetic: { pitch: 0, roll: 0, throttleDelta: 0, rudder: 0 },
    syntheticOn: false,
    onKey: null, // (code) => void, set by main.js for menu keys
    onMouseClick: null,
  };
}

export function attachInput(input, canvas) {
  const down = (e) => {
    input.keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (input.onKey) input.onKey(e.code);
  };
  const up = (e) => input.keys.delete(e.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    input.mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    input.mouse.active = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    input.mouse.down = true;
    if (input.onMouseClick) input.onMouseClick(e);
  });
  window.addEventListener('mouseup', () => {
    input.mouse.down = false;
  });
  canvas.addEventListener('mouseleave', () => {
    input.mouse.active = false;
  });
}

/** Read the current stick: keyboard first, mouse stick second, synthetic last. */
export function readStick(input) {
  const k = input.keys;
  let pitch = 0;
  let roll = 0;
  let throttleDelta = 0;
  let rudder = 0;

  if (k.has('ArrowUp') || k.has('KeyW')) pitch += 1;
  if (k.has('ArrowDown') || k.has('KeyS')) pitch -= 1;
  if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
  if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
  if (k.has('ShiftLeft') || k.has('ShiftRight')) throttleDelta += 1.4;
  if (k.has('ControlLeft') || k.has('ControlRight')) throttleDelta -= 1.4;
  if (k.has('KeyQ')) rudder -= 1;
  if (k.has('KeyE')) rudder += 1;

  // Mouse as a stick: hold the pointer off-centre and the plane follows it.
  // Keyboard always wins while a key is held, so the two never fight.
  if (input.mouse.active && pitch === 0 && roll === 0 && input.mouse.down) {
    roll = clamp(input.mouse.x * 1.6, -1, 1);
    pitch = clamp(-input.mouse.y * 1.2, -1, 1);
  }

  if (input.syntheticOn) {
    pitch = input.synthetic.pitch;
    roll = input.synthetic.roll;
    throttleDelta = input.synthetic.throttleDelta;
    rudder = input.synthetic.rudder;
  }

  return { pitch, roll, throttleDelta, rudder };
}

/** Let a script drive the stick (self-test, autopilot, shots). */
export function setSynthetic(input, stick) {
  input.synthetic = { pitch: 0, roll: 0, throttleDelta: 0, rudder: 0, ...stick };
  input.syntheticOn = true;
}

export function clearSynthetic(input) {
  input.syntheticOn = false;
}

export function keyPressed(input, ...codes) {
  return codes.some((c) => input.keys.has(c));
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
