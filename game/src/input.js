// Keyboard + mouse input. Held keys are polled each frame; taps are queued as
// one-shot flags the game consumes, so a quick press between frames is never lost.
// The mouse is the aim: passes and shots lean toward the cursor, a left click
// passes, and holding the right button charges a shot.

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas, view) {
  const held = new Set();
  const taps = new Set();
  const state = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    mouseX: view.width * 0.72,
    mouseY: view.height / 2,
    mouseSeen: false,
    mouseDownAt: null, // {x, y} of the last left-click, for menus
    shootHeld: false,
    mouseShootHeld: false,
  };

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * view.width,
      y: ((event.clientY - rect.top) / rect.height) * view.height,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (MOVE_KEYS[event.code] || event.code === 'Space' || event.code === 'Tab') event.preventDefault();
    if (!event.repeat) {
      held.add(event.code);
      taps.add(event.code);
    }
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => { held.clear(); state.mouseShootHeld = false; });

  canvas.addEventListener('mousemove', (event) => {
    const p = toCanvas(event);
    state.mouseX = p.x;
    state.mouseY = p.y;
    state.mouseSeen = true;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toCanvas(event);
    state.mouseX = p.x;
    state.mouseY = p.y;
    state.mouseSeen = true;
    if (event.button === 0) {
      taps.add('MousePass');
      state.mouseDownAt = p;
    } else if (event.button === 2) {
      taps.add('MouseShoot');
      state.mouseShootHeld = true;
    }
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 2) {
      state.mouseShootHeld = false;
      taps.add('MouseShootRelease');
    }
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    state,
    // Called once per frame before the world steps.
    poll() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const m = MOVE_KEYS[code];
        if (m) { x += m[0]; y += m[1]; }
      }
      const len = Math.hypot(x, y);
      state.moveX = len > 0 ? x / len : 0;
      state.moveY = len > 0 ? y / len : 0;
      state.sprint = held.has('ShiftLeft') || held.has('ShiftRight');
      state.shootHeld = state.mouseShootHeld || held.has('KeyK') || held.has('Space');
      return state;
    },
    // True once per press; consuming clears it.
    tapped(...codes) {
      let hit = false;
      for (const code of codes) if (taps.delete(code)) hit = true;
      return hit;
    },
    held(code) { return held.has(code); },
    takeClick() {
      const click = state.mouseDownAt;
      state.mouseDownAt = null;
      return click;
    },
    clearTaps() { taps.clear(); state.mouseDownAt = null; },
  };
}
