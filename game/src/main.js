// Floodlight Derby — entry point. Wires input to the world simulation, runs the
// fixed-step loop, plays the sound cues the world emits, and handles the title /
// full-time menus. With ?shot=cover|play|goal|end|title it stages a screenshot
// scene instead and holds that frame.

import { VIEW, BUTTONS, DIFFICULTIES, MATCH_LENGTHS } from './config.js';
import { createWorld, stepWorld, startMatch, PHASE } from './world.js';
import { createInput } from './input.js';
import { draw } from './render.js';
import { sound } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') ?? 7) || 7;

const world = createWorld({ seed, difficulty: 1, matchSeconds: 120 });
const input = createInput(canvas, VIEW);
const ui = { now: 0, paused: false, input: input.state };

if (shot) {
  stageShot(shot, world);
  ui.now = 12.5;
  draw(ctx, world, ui);
  status.textContent = `Floodlight Derby screenshot scene: ${shot}`;
} else {
  let last = performance.now();
  let accumulator = 0;
  const STEP = 1 / 60;

  function frame(nowMs) {
    requestAnimationFrame(frame);
    const dt = Math.min((nowMs - last) / 1000, 0.1);
    last = nowMs;
    ui.now += dt;

    const state = input.poll();
    handleMenus(state);

    if (!ui.paused) {
      accumulator += dt;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        const stepInput = {
          moveX: state.moveX,
          moveY: state.moveY,
          sprint: state.sprint,
          mouseX: state.mouseX,
          mouseY: state.mouseY,
          mouseSeen: state.mouseSeen,
          passPressed: input.tapped('KeyJ', 'MousePass'),
          throughPressed: input.tapped('KeyE'),
          shootPressed: input.tapped('KeyK', 'Space', 'MouseShoot'),
          shootHeld: state.shootHeld,
          switchPressed: input.tapped('KeyQ', 'KeyL', 'Tab'),
        };
        stepWorld(world, STEP, stepInput);
        playEvents();
      }
    } else {
      input.clearTaps();
    }
    sound.setCrowd(world.excitement, world.phase === PHASE.PLAY || world.phase === PHASE.GOAL);
    draw(ctx, world, ui);
  }
  requestAnimationFrame(frame);
}

function playEvents() {
  for (const event of world.events) {
    if (event.type === 'kick') sound.kick(event.power);
    else if (event.type === 'bounce') sound.bounce();
    else if (event.type === 'post') sound.post();
    else if (event.type === 'tackle') sound.tackle();
    else if (event.type === 'whistle') sound.whistle(event.times);
    else if (event.type === 'goal') sound.goal(event.forUs);
    else if (event.type === 'save') sound.save();
  }
  world.events.length = 0;
}

function inRect(click, rect) {
  return click && click.x >= rect.x && click.x <= rect.x + rect.w && click.y >= rect.y && click.y <= rect.y + rect.h;
}

function handleMenus(state) {
  if (input.tapped('KeyM')) {
    sound.unlock();
    status.textContent = sound.toggleMute() ? 'Sound off' : 'Sound on';
  }
  if (input.tapped('KeyP', 'Escape') && world.phase === PHASE.PLAY) {
    ui.paused = !ui.paused;
  }
  if (input.tapped('KeyR') && world.phase !== PHASE.TITLE) {
    sound.unlock();
    ui.paused = false;
    startMatch(world);
    status.textContent = 'Match restarted. Crimson Comets kick off.';
    return;
  }

  const click = input.takeClick();
  if (click) sound.unlock();

  if (world.phase === PHASE.TITLE) {
    DIFFICULTIES.forEach((d, i) => {
      if (inRect(click, BUTTONS.difficulty[i])) { world.difficulty = i; sound.click(); }
    });
    MATCH_LENGTHS.forEach((s, i) => {
      if (inRect(click, BUTTONS.length[i])) { world.matchSeconds = s; sound.click(); }
    });
    if (input.tapped('Digit1')) world.difficulty = 0;
    if (input.tapped('Digit2')) world.difficulty = 1;
    if (input.tapped('Digit3')) world.difficulty = 2;
    if (inRect(click, BUTTONS.kickOff) || input.tapped('Enter')) {
      sound.unlock();
      input.clearTaps();
      startMatch(world);
      status.textContent = 'Kick off. You are the Crimson Comets, attacking right.';
    }
  } else if (world.phase === PHASE.FULLTIME) {
    if (inRect(click, BUTTONS.rematch) || input.tapped('Enter')) {
      sound.unlock();
      input.clearTaps();
      startMatch(world);
      status.textContent = 'Rematch. Crimson Comets kick off.';
    }
  } else if (click) {
    // A click during play is a pass; put it back for the step loop.
    input.state.mouseDownAt = null;
    // (The MousePass tap queued by the mousedown handler carries the action.)
  }
  void state;
}

// First gesture anywhere unlocks audio.
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });
window.addEventListener('keydown', () => sound.unlock(), { once: true });
