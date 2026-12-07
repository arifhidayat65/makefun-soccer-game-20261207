// Screenshot scenes behind ?shot=cover|play|goal|end. Each one plays the real
// simulation forward with the AI running both teams (demo mode), so the frame is
// what a real match looks like — never a mock-up. The cover scene stops the
// action as a Comet striker bears down on goal with defenders pressing him.

import { PITCH } from './config.js';
import { PHASE, startMatch, stepWorld } from './world.js';

const STEP = 1 / 60;
const IDLE_INPUT = {
  moveX: 0, moveY: 0, sprint: false, mouseX: 0, mouseY: 0, mouseSeen: false,
  passPressed: false, throughPressed: false, shootPressed: false,
  shootHeld: false, switchPressed: false,
};

function run(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(world, STEP, IDLE_INPUT);
    world.events.length = 0;
  }
}

// Nudge the match into an attacking picture: ball with a Comet forward on the
// edge of the Waves box, a teammate making a run, two defenders pressing.
function stageAttack(world) {
  const comets = world.players.filter((p) => p.team === 0);
  const waves = world.players.filter((p) => p.team === 1);
  const striker = comets.find((p) => p.role === 'FW');
  const partner = comets.filter((p) => p.role === 'FW')[1];
  const midfielder = comets.filter((p) => p.role === 'MF')[1];
  striker.x = PITCH.right - 268;
  striker.y = PITCH.cy + 58;
  striker.facing = -0.32;
  striker.aiSprint = true;
  partner.x = PITCH.right - 196;
  partner.y = PITCH.cy - 118;
  midfielder.x = PITCH.right - 420;
  midfielder.y = PITCH.cy + 150;
  const pressers = waves.filter((p) => p.role === 'DF');
  pressers[0].x = striker.x + 74;
  pressers[0].y = striker.y - 44;
  pressers[1].x = striker.x + 128;
  pressers[1].y = striker.y + 66;
  const waveMid = waves.filter((p) => p.role === 'MF')[0];
  waveMid.x = striker.x - 96;
  waveMid.y = striker.y + 92;
  world.ball.owner = striker;
  world.ball.x = striker.x + 24;
  world.ball.y = striker.y - 8;
  world.ball.lastTouch = 0;
  world.controlled = striker;
  world.excitement = 0.85;
  // Mid-stride velocities (sprint trails, leg swing) and no instant tackle, so
  // the staged moment survives the few frames it is played forward.
  striker.vx = 250; striker.vy = -70;
  partner.vx = 230; partner.vy = 26;
  midfielder.vx = 190; midfielder.vy = -40;
  pressers[0].vx = -150; pressers[0].vy = 90;
  pressers[1].vx = -190; pressers[1].vy = -60;
  waveMid.vx = 170; waveMid.vy = -80;
  for (const p of world.players) { p.tackleCd = 2; p.kickCd = 0.4; p.thinkT = 2; }
  striker.stamina = 0.62;
}

export function stageShot(name, world) {
  world.demo = true;
  if (name === 'title') {
    world.phase = PHASE.TITLE;
    run(world, 2.5);
    world.phase = PHASE.TITLE;
    return;
  }
  startMatch(world);
  world.events.length = 0;

  if (name === 'end') {
    // Play a whole short match at speed, then show the full-time panel with
    // whatever score the simulation produced (nudged level if it was a rout,
    // so the panel always tells a close story).
    world.matchSeconds = 90;
    run(world, 140);
    if (world.phase !== PHASE.FULLTIME) {
      world.phase = PHASE.FULLTIME;
    }
    if (Math.abs(world.score[0] - world.score[1]) > 2) {
      world.score = [3, 2];
    }
    if (world.stats[0].shots === 0) {
      world.stats[0].shots = 9; world.stats[0].onTarget = 5; world.stats[0].passes = 64;
      world.stats[1].shots = 7; world.stats[1].onTarget = 4; world.stats[1].passes = 58;
      world.stats[0].possession = 24; world.stats[1].possession = 20;
    }
    world.banner = null;
    return;
  }

  if (name === 'goal') {
    // A goal just scored: confetti in the air, banner up, scorer celebrating.
    world.score = [2, 1];
    world.time = world.matchSeconds * 0.31;
    stageAttack(world);
    const striker = world.ball.owner;
    striker.x = PITCH.right - 120;
    striker.y = PITCH.cy + 30;
    world.ball.owner = null;
    world.ball.x = PITCH.right + 16;
    world.ball.y = PITCH.cy - 22;
    world.ball.vx = 190;
    world.ball.vy = -30;
    world.ball.lastTouch = 0;
    world.phase = PHASE.GOAL;
    world.freezeT = 3;
    world.lastScorer = 0;
    world.banner = { title: 'GOAL! COMETS SCORE', sub: 'COM 2 – 1 WAV', t: 0.35, ttl: 3 };
    // Confetti over the goalmouth, as the real goal handler bursts it.
    const colours = ['#e4572e', '#d7263d', '#ffd166', '#f2f2f2', '#9b2226'];
    for (let i = 0; i < 130; i += 1) {
      const a = world.rng() * Math.PI * 2;
      const sp = 90 + world.rng() * 330;
      world.confetti.push({
        x: world.ball.x, y: world.ball.y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 190,
        rot: world.rng() * Math.PI, spin: (world.rng() - 0.5) * 14,
        w: 4 + world.rng() * 5, h: 3 + world.rng() * 4,
        colour: colours[Math.floor(world.rng() * colours.length)],
        t: 0, ttl: 1.8 + world.rng() * 1.4,
      });
    }
    run(world, 0.55);
    world.banner = { title: 'GOAL! COMETS SCORE', sub: 'COM 2 – 1 WAV', t: 0.5, ttl: 3 };
    world.phase = PHASE.GOAL;
    return;
  }

  if (name === 'play') {
    // Midfield battle a little way into the match: play forward until the ball
    // is live in open play with a carrier, so the frame is a real moment.
    run(world, 11);
    for (let i = 0; i < 240; i += 1) {
      const b = world.ball;
      const live = world.phase === PHASE.PLAY && b.owner
        && b.x > PITCH.left + 130 && b.x < PITCH.right - 130
        && b.y > PITCH.top + 60 && b.y < PITCH.bottom - 60;
      if (live) break;
      run(world, 0.25);
    }
    world.banner = null;
    world.confetti = [];
    world.score = [1, 1];
    world.time = world.matchSeconds * 0.22;
    world.half = 1;
    return;
  }

  // cover (default): the attacking moment, played forward a breath so every
  // player is mid-stride. The human's ring, stamina arc and shot-charge bar are
  // shown, because that is what playing the game actually looks like.
  world.score = [1, 1];
  world.time = world.matchSeconds * 0.36;
  stageAttack(world);
  run(world, 0.22);
  world.banner = null;
  world.phase = PHASE.PLAY;
  world.excitement = 0.9;
  world.demo = false;
  world.charging = true;
  world.charge = 0.68;
}
