// The match simulation: ball physics, dribbling, passing, charged shots that rise,
// tackling and pressing, stamina, goalkeepers, restarts, the clock and the score.
// The human controls one Crimson Comet at a time (switching with Q); every other
// player is run by the simple AI at the bottom of this file. In demo mode the AI
// runs both teams, which is how the screenshot scenes are staged.

import { PITCH, TEAMS, FORMATION, PLAYER_R, BALL_R, clamp, lerp, dist, angleTo, angleDiff } from './config.js';

export const PHASE = {
  TITLE: 'title',
  PLAY: 'play',
  GOAL: 'goal', // celebration freeze after a goal
  RESTART: 'restart', // throw-in / corner / goal kick / free kick freeze
  HALFTIME: 'halftime',
  FULLTIME: 'fulltime',
};

const BASE_SPEED = 196; // px/s, before pace / sprint / stamina scaling
const SPRINT_MULT = 1.42;
const BALL_FRICTION = 0.55; // velocity kept per second on the grass
const GRAVITY = 620; // px/s^2 pulling a risen ball back down
const CROSSBAR_Z = 46; // a shot higher than this sails over

let nextId = 1;

function makePlayer(team, slot) {
  return {
    id: nextId++,
    team,
    role: slot.role,
    num: slot.num,
    homeU: slot.u,
    homeV: slot.v,
    pace: slot.pace,
    x: PITCH.cx,
    y: PITCH.cy,
    vx: 0,
    vy: 0,
    facing: team === 0 ? 0 : Math.PI,
    stamina: 1,
    kickCd: 0,
    tackleCd: 0,
    slideT: 0,
    diveT: 0,
    diveDir: 0,
    thinkT: Math.random() * 0.2,
    aiTarget: null,
    aiSprint: false,
    celebrateT: 0,
  };
}

export function createWorld(options = {}) {
  const world = {
    phase: PHASE.TITLE,
    demo: Boolean(options.demo),
    difficulty: options.difficulty ?? 1,
    matchSeconds: options.matchSeconds ?? 120,
    time: 0, // real seconds played in this half
    half: 1,
    score: [0, 0],
    stats: [
      { shots: 0, onTarget: 0, passes: 0, possession: 0 },
      { shots: 0, onTarget: 0, passes: 0, possession: 0 },
    ],
    players: [],
    ball: { x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0, z: 0, vz: 0, owner: null, lastTouch: 0, spin: 0 },
    controlled: null,
    passTarget: null,
    charge: 0, // shot charge 0..1 while the human holds shoot
    charging: false,
    banner: null, // {title, sub, t, ttl}
    freezeT: 0,
    pendingKickoff: 0, // team to kick off after a goal / at half-time
    restart: null, // {team, x, y, label}
    events: [], // sound / crowd cues for main to play: {type, ...}
    confetti: [],
    excitement: 0,
    lastScorer: null,
    rng: mulberry(options.seed ?? 7),
  };
  for (const team of TEAMS) {
    for (const slot of FORMATION) world.players.push(makePlayer(team.id, slot));
  }
  resetPositions(world, 0, true);
  return world;
}

// Deterministic RNG so screenshot scenes stage identically every time.
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function attackDir(world, team) {
  const base = TEAMS[team].dir;
  return world.half === 1 ? base : -base;
}
export function goalX(world, team) {
  // The goal `team` attacks.
  return attackDir(world, team) > 0 ? PITCH.right : PITCH.left;
}
export function ownGoalX(world, team) {
  return attackDir(world, team) > 0 ? PITCH.left : PITCH.right;
}

function homePos(world, player) {
  const dir = attackDir(world, player.team);
  const ownX = ownGoalX(world, player.team);
  const x = ownX + dir * player.homeU * PITCH.width;
  const y = PITCH.top + player.homeV * PITCH.height;
  return { x, y };
}

// Formation homes slide toward the ball so the team stays compact and connected.
function shiftedHome(world, player) {
  const home = homePos(world, player);
  if (player.role === 'GK') return home;
  const pullX = player.role === 'FW' ? 0.30 : player.role === 'MF' ? 0.36 : 0.28;
  const pullY = 0.22;
  return {
    x: lerp(home.x, world.ball.x, pullX * 0.55),
    y: lerp(home.y, world.ball.y, pullY),
  };
}

export function resetPositions(world, kickoffTeam, fresh = false) {
  for (const p of world.players) {
    const home = homePos(world, p);
    p.x = home.x;
    p.y = home.y;
    p.vx = 0; p.vy = 0;
    p.slideT = 0; p.diveT = 0; p.kickCd = 0; p.tackleCd = 0;
    p.facing = attackDir(world, p.team) > 0 ? 0 : Math.PI;
    if (fresh) p.stamina = 1;
  }
  // The kickoff forwards stand over the ball at the centre spot.
  const forwards = world.players.filter((p) => p.team === kickoffTeam && p.role === 'FW');
  const dir = attackDir(world, kickoffTeam);
  forwards[0].x = PITCH.cx - dir * 16;
  forwards[0].y = PITCH.cy - 8;
  forwards[1].x = PITCH.cx - dir * 44;
  forwards[1].y = PITCH.cy + 46;
  world.ball.x = PITCH.cx;
  world.ball.y = PITCH.cy;
  world.ball.vx = 0; world.ball.vy = 0; world.ball.z = 0; world.ball.vz = 0;
  world.ball.owner = forwards[0];
  world.ball.lastTouch = kickoffTeam;
  world.passTarget = null;
  world.charge = 0;
  world.charging = false;
  if (!world.demo) {
    world.controlled = kickoffTeam === 0 ? forwards[0] : nearestOfTeam(world, 0, world.ball.x, world.ball.y, true);
  }
}

export function startMatch(world) {
  world.score = [0, 0];
  world.stats = [
    { shots: 0, onTarget: 0, passes: 0, possession: 0 },
    { shots: 0, onTarget: 0, passes: 0, possession: 0 },
  ];
  world.half = 1;
  world.time = 0;
  world.confetti = [];
  resetPositions(world, 0, true);
  world.phase = PHASE.PLAY;
  showBanner(world, 'KICK OFF', 'Crimson Comets v Azure Waves', 1.6);
  world.events.push({ type: 'whistle', times: 1 });
}

function showBanner(world, title, sub, ttl = 2.2) {
  world.banner = { title, sub, t: 0, ttl };
}

function nearestOfTeam(world, team, x, y, skipGk = false) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team !== team) continue;
    if (skipGk && p.role === 'GK') continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function teammates(world, player) {
  return world.players.filter((p) => p.team === player.team && p !== player);
}
function opponents(world, player) {
  return world.players.filter((p) => p.team !== player.team);
}

// ---- kicking ---------------------------------------------------------------

function kickBall(world, player, angle, power, lift = 0) {
  const ball = world.ball;
  ball.owner = null;
  ball.x = player.x + Math.cos(angle) * (PLAYER_R + BALL_R + 2);
  ball.y = player.y + Math.sin(angle) * (PLAYER_R + BALL_R + 2);
  ball.vx = Math.cos(angle) * power;
  ball.vy = Math.sin(angle) * power;
  ball.vz = lift;
  ball.z = Math.max(ball.z, 0);
  ball.lastTouch = player.team;
  player.kickCd = 0.35;
  player.facing = angle;
  world.events.push({ type: 'kick', power: clamp(power / 900, 0.15, 1) });
}

// Pick the teammate a pass should find: mostly where the passer aims, preferring
// open players further up the pitch. Through balls aim into the space ahead.
export function choosePass(world, passer, aimAngle, through = false) {
  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates(world, passer)) {
    if (mate.role === 'GK') continue;
    const d = dist(passer.x, passer.y, mate.x, mate.y);
    if (d < 40) continue;
    const turn = Math.abs(angleDiff(aimAngle, angleTo(passer.x, passer.y, mate.x, mate.y)));
    if (turn > 1.15) continue;
    const openness = Math.min(...opponents(world, passer).map((o) => dist(mate.x, mate.y, o.x, o.y)));
    const forward = (mate.x - passer.x) * attackDir(world, passer.team);
    const score = -turn * 260 - d * 0.22 + Math.min(openness, 160) * 0.42 + forward * 0.45;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  if (!best) return null;
  const dir = attackDir(world, passer.team);
  const lead = through ? 0.55 : 0.28;
  return {
    receiver: best,
    x: best.x + best.vx * lead + (through ? dir * 90 : 0),
    y: best.y + best.vy * lead,
  };
}

export function doPass(world, passer, aimAngle, through = false) {
  const choice = choosePass(world, passer, aimAngle, through);
  if (!choice) {
    // Nobody in the aim cone: knock it into space that way instead.
    kickBall(world, passer, aimAngle, through ? 520 : 380);
    world.passTarget = null;
    return;
  }
  const d = dist(passer.x, passer.y, choice.x, choice.y);
  const angle = angleTo(passer.x, passer.y, choice.x, choice.y);
  // Power so the ball arrives still travelling: it visibly travels, then settles.
  const power = clamp(205 + d * 1.28, 280, 660);
  kickBall(world, passer, angle, power, through ? 60 : 0);
  world.passTarget = choice.receiver;
  world.stats[passer.team].passes += 1;
}

export function doShoot(world, shooter, aimAngle, charge) {
  const gx = goalX(world, shooter.team);
  // Aim inside the far or near post depending on the angle asked for; power adds
  // lift and a little spread, so a full-power blast can sail over the bar.
  const spread = (world.rng() - 0.5) * (0.03 + charge * charge * 0.11);
  const angle = aimAngle + spread;
  const power = 520 + charge * 560;
  const lift = charge * charge * 330;
  kickBall(world, shooter, angle, power, lift);
  world.passTarget = null;
  world.stats[shooter.team].shots += 1;
  const onLine = Math.abs(Math.tan(angleDiff(angle, angleTo(shooter.x, shooter.y, gx, PITCH.cy)))) < 0.5;
  if (onLine && Math.abs(shooter.x - gx) > 30) world.stats[shooter.team].onTarget += 1;
}

// Standing tackle: win the ball if close and roughly facing it. Sliding tackle:
// longer reach and a burst of speed, but a miss leaves the tackler on the grass
// and a clumsy one from behind is a foul.
export function doTackle(world, tackler, sliding = false) {
  if (tackler.tackleCd > 0 || tackler.slideT > 0) return;
  const ball = world.ball;
  const carrier = ball.owner;
  tackler.tackleCd = sliding ? 1.1 : 0.55;
  if (sliding) {
    tackler.slideT = 0.45;
    tackler.vx += Math.cos(tackler.facing) * 260;
    tackler.vy += Math.sin(tackler.facing) * 260;
  }
  world.events.push({ type: 'tackle' });
  if (!carrier || carrier.team === tackler.team) return;
  const reach = sliding ? 46 : 34;
  const d = dist(tackler.x, tackler.y, ball.x, ball.y);
  if (d > reach) return;
  const fromBehind = Math.abs(angleDiff(carrier.facing, angleTo(carrier.x, carrier.y, tackler.x, tackler.y))) > 2.2;
  if (sliding && fromBehind && world.rng() < 0.55) {
    awardFreeKick(world, carrier.team, ball.x, ball.y);
    return;
  }
  // Won it: the ball squirts loose toward the tackler, who usually collects it.
  ball.owner = null;
  const a = angleTo(carrier.x, carrier.y, tackler.x, tackler.y);
  ball.vx = Math.cos(a) * 130 + tackler.vx * 0.4;
  ball.vy = Math.sin(a) * 130 + tackler.vy * 0.4;
  ball.lastTouch = tackler.team;
  carrier.kickCd = 0.5;
  world.passTarget = null;
  if (!world.demo && tackler.team === 0) world.controlled = tackler;
}

function awardFreeKick(world, team, x, y) {
  world.phase = PHASE.RESTART;
  world.freezeT = 1.4;
  world.restart = { team, x: clamp(x, PITCH.left + 30, PITCH.right - 30), y: clamp(y, PITCH.top + 24, PITCH.bottom - 24), label: 'FREE KICK' };
  showBanner(world, 'FREE KICK', `${TEAMS[team].name} ball`, 1.4);
  world.events.push({ type: 'whistle', times: 1 });
}

// ---- the step --------------------------------------------------------------

export function stepWorld(world, dt, input) {
  if (world.banner) {
    world.banner.t += dt;
    if (world.banner.t > world.banner.ttl) world.banner = null;
  }
  updateConfetti(world, dt);
  if (world.phase === PHASE.TITLE || world.phase === PHASE.FULLTIME) {
    idlePlayers(world, dt);
    return;
  }
  if (world.phase === PHASE.GOAL || world.phase === PHASE.HALFTIME) {
    world.freezeT -= dt;
    celebrate(world, dt);
    if (world.freezeT <= 0) {
      if (world.phase === PHASE.HALFTIME) beginSecondHalf(world);
      else {
        resetPositions(world, world.pendingKickoff);
        world.phase = PHASE.PLAY;
        world.events.push({ type: 'whistle', times: 1 });
      }
    }
    return;
  }
  if (world.phase === PHASE.RESTART) {
    world.freezeT -= dt;
    driftToRestart(world, dt);
    if (world.freezeT <= 0) takeRestart(world);
    return;
  }

  // PLAY
  world.time += dt;
  const halfSeconds = world.matchSeconds / 2;
  if (world.time >= halfSeconds) {
    if (world.half === 1) {
      world.phase = PHASE.HALFTIME;
      world.freezeT = 3.2;
      showBanner(world, 'HALF-TIME', `${TEAMS[0].short} ${world.score[0]} – ${world.score[1]} ${TEAMS[1].short} · teams swap ends`, 3.2);
      world.events.push({ type: 'whistle', times: 2 });
    } else {
      world.phase = PHASE.FULLTIME;
      world.events.push({ type: 'whistle', times: 3 });
      world.events.push({ type: 'goal', forUs: world.score[0] > world.score[1] });
    }
    return;
  }

  const owner = world.ball.owner;
  if (owner) world.stats[owner.team].possession += dt;

  if (!world.demo) humanControl(world, dt, input);
  for (const p of world.players) {
    if (!world.demo && p === world.controlled) continue;
    aiControl(world, p, dt);
  }
  movePlayers(world, dt);
  moveBall(world, dt);
  updateExcitement(world);
}

function idlePlayers(world, dt) {
  // Title / full-time backdrop: everyone ambles around their home spot.
  for (const p of world.players) {
    const home = shiftedHome(world, p);
    steer(world, p, home.x + Math.sin(world.time * 0.7 + p.id) * 14, home.y, 0.35, dt);
  }
  movePlayers(world, dt, true);
  world.time += dt * 0.25;
}

function celebrate(world, dt) {
  for (const p of world.players) {
    if (world.lastScorer !== null && p.team === world.lastScorer) {
      p.celebrateT += dt;
      steer(world, p, p.x + Math.cos(p.facing) * 30, p.y - 24, 0.55, dt);
    } else {
      const home = shiftedHome(world, p);
      steer(world, p, home.x, home.y, 0.4, dt);
    }
  }
  movePlayers(world, dt, true);
  // The ball rests in the net.
  world.ball.vx *= Math.pow(0.02, dt);
  world.ball.vy *= Math.pow(0.02, dt);
  world.ball.x += world.ball.vx * dt;
  world.ball.y += world.ball.vy * dt;
}

function driftToRestart(world, dt) {
  const r = world.restart;
  for (const p of world.players) {
    const home = shiftedHome(world, p);
    steer(world, p, home.x, home.y, 0.6, dt);
  }
  const taker = nearestOfTeam(world, r.team, r.x, r.y, true);
  if (taker) steer(world, taker, r.x, r.y, 0.9, dt);
  world.ball.x = lerp(world.ball.x, r.x, Math.min(1, dt * 5));
  world.ball.y = lerp(world.ball.y, r.y, Math.min(1, dt * 5));
  world.ball.vx = 0; world.ball.vy = 0; world.ball.z = 0; world.ball.vz = 0;
  world.ball.owner = null;
  movePlayers(world, dt, true);
}

function takeRestart(world) {
  const r = world.restart;
  const taker = nearestOfTeam(world, r.team, r.x, r.y, true);
  world.ball.x = r.x;
  world.ball.y = r.y;
  world.ball.owner = taker;
  world.ball.lastTouch = r.team;
  if (taker) {
    taker.x = r.x - attackDir(world, r.team) * 4;
    taker.y = r.y;
    taker.kickCd = 0.2;
    if (!world.demo && r.team === 0) world.controlled = taker;
    if (!world.demo && r.team !== 0) {
      world.controlled = nearestOfTeam(world, 0, r.x, r.y, true);
    }
  }
  world.restart = null;
  world.phase = PHASE.PLAY;
}

function beginSecondHalf(world) {
  world.half = 2;
  world.time = 0;
  for (const p of world.players) p.stamina = Math.min(1, p.stamina + 0.35);
  resetPositions(world, 1);
  world.phase = PHASE.PLAY;
  showBanner(world, 'SECOND HALF', 'Azure Waves kick off', 1.8);
  world.events.push({ type: 'whistle', times: 1 });
}

function updateExcitement(world) {
  const dGoal = Math.min(
    dist(world.ball.x, world.ball.y, PITCH.left, PITCH.cy),
    dist(world.ball.x, world.ball.y, PITCH.right, PITCH.cy),
  );
  const near = clamp(1 - dGoal / 420, 0, 1);
  world.excitement = lerp(world.excitement, near, 0.04);
}

function updateConfetti(world, dt) {
  for (const c of world.confetti) {
    c.t += dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 260 * dt;
    c.vx *= Math.pow(0.4, dt);
    c.rot += c.spin * dt;
  }
  world.confetti = world.confetti.filter((c) => c.t < c.ttl && c.y < 760);
}

function burstConfetti(world, x, y, team) {
  const colours = TEAMS[team].crowd;
  for (let i = 0; i < 130; i += 1) {
    const a = world.rng() * Math.PI * 2;
    const sp = 90 + world.rng() * 330;
    world.confetti.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 190,
      rot: world.rng() * Math.PI,
      spin: (world.rng() - 0.5) * 14,
      w: 4 + world.rng() * 5,
      h: 3 + world.rng() * 4,
      colour: colours[Math.floor(world.rng() * colours.length)],
      t: 0,
      ttl: 1.8 + world.rng() * 1.4,
    });
  }
}

// ---- human control ---------------------------------------------------------

function aimAngle(world, player, input) {
  // The mouse aims when it has moved; otherwise the run direction (or facing) aims.
  if (input.mouseSeen && dist(player.x, player.y, input.mouseX, input.mouseY) > 26) {
    return angleTo(player.x, player.y, input.mouseX, input.mouseY);
  }
  if (input.moveX !== 0 || input.moveY !== 0) return Math.atan2(input.moveY, input.moveX);
  return player.facing;
}

function humanControl(world, dt, input) {
  const p = world.controlled;
  if (!p) return;
  const ball = world.ball;
  const haveBall = ball.owner === p;

  // Switching: jump to the Comet nearest the ball (never the keeper, unless the
  // ball is in our box and he is clearly the one who must act).
  if (input.switchPressed && !haveBall) {
    const candidates = world.players
      .filter((q) => q.team === 0 && q !== p && q.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    if (candidates[0]) world.controlled = candidates[0];
    return;
  }

  const sprinting = input.sprint && p.stamina > 0.02 && (input.moveX !== 0 || input.moveY !== 0);
  p.aiSprint = sprinting;
  const speed = playerSpeed(world, p, sprinting) * (haveBall ? 0.94 : 1);
  p.vx = lerp(p.vx, input.moveX * speed, Math.min(1, dt * 10));
  p.vy = lerp(p.vy, input.moveY * speed, Math.min(1, dt * 10));
  if (input.moveX !== 0 || input.moveY !== 0) {
    p.facing = Math.atan2(input.moveY, input.moveX);
  } else if (haveBall && input.mouseSeen) {
    p.facing = angleTo(p.x, p.y, input.mouseX, input.mouseY);
  }
  drainStamina(p, sprinting, dt);

  if (haveBall) {
    if (input.passPressed) doPass(world, p, aimAngle(world, p, input), false);
    else if (input.throughPressed) doPass(world, p, aimAngle(world, p, input), true);
    else if (input.shootHeld) {
      world.charging = true;
      world.charge = clamp(world.charge + dt / 0.85, 0, 1);
    } else if (world.charging) {
      // Released: strike it. Aim leans toward a corner of the goal mouth.
      const gx = goalX(world, 0);
      const cornerY = PITCH.cy + (input.mouseY < PITCH.cy ? -1 : 1) * (PITCH.goalHalf - 12);
      const goalAim = angleTo(p.x, p.y, gx, cornerY);
      const asked = aimAngle(world, p, input);
      const blended = Math.abs(angleDiff(asked, goalAim)) < 0.9 ? goalAim : asked;
      doShoot(world, p, blended, Math.max(world.charge, 0.22));
      world.charging = false;
      world.charge = 0;
    }
  } else {
    world.charging = false;
    world.charge = 0;
    if (input.passPressed) doTackle(world, p, false);
    else if (input.shootPressed) doTackle(world, p, true);
  }
}

function playerSpeed(world, p, sprinting) {
  let speed = BASE_SPEED * p.pace;
  if (p.team === 1) speed *= [0.92, 1.03, 1.09][world.difficulty] ?? 1.03;
  if (sprinting) speed *= SPRINT_MULT;
  // Tired legs: below a third stamina the top speed falls away noticeably.
  speed *= 0.78 + 0.22 * clamp(p.stamina / 0.35, 0, 1);
  if (p.slideT > 0) speed *= 0.25;
  return speed;
}

function drainStamina(p, sprinting, dt) {
  if (sprinting) p.stamina = clamp(p.stamina - dt * 0.16, 0, 1);
  else p.stamina = clamp(p.stamina + dt * 0.045, 0, 1);
}

// ---- movement & ball -------------------------------------------------------

function steer(world, p, tx, ty, effort, dt, sprint = false) {
  const d = dist(p.x, p.y, tx, ty);
  const speed = playerSpeed(world, p, sprint) * effort;
  if (d < 4) {
    p.vx = lerp(p.vx, 0, Math.min(1, dt * 8));
    p.vy = lerp(p.vy, 0, Math.min(1, dt * 8));
    return;
  }
  const arrive = clamp(d / 46, 0.25, 1);
  const vx = ((tx - p.x) / d) * speed * arrive;
  const vy = ((ty - p.y) / d) * speed * arrive;
  p.vx = lerp(p.vx, vx, Math.min(1, dt * 7));
  p.vy = lerp(p.vy, vy, Math.min(1, dt * 7));
  if (Math.hypot(p.vx, p.vy) > 24) p.facing = Math.atan2(p.vy, p.vx);
  drainStamina(p, sprint && d > 30, dt);
  p.aiSprint = sprint && d > 30;
}

function movePlayers(world, dt, gentle = false) {
  for (const p of world.players) {
    p.kickCd = Math.max(0, p.kickCd - dt);
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.slideT = Math.max(0, p.slideT - dt);
    p.diveT = Math.max(0, p.diveT - dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    // Keep everyone on the ground (keepers may step a little into the goal area).
    p.x = clamp(p.x, PITCH.left - 18, PITCH.right + 18);
    p.y = clamp(p.y, PITCH.top - 6, PITCH.bottom + 6);
  }
  // Soft separation so players never stack into one blob.
  const ps = world.players;
  for (let i = 0; i < ps.length; i += 1) {
    for (let j = i + 1; j < ps.length; j += 1) {
      const a = ps[i];
      const b = ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_R * 1.55;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / d) * (gentle ? 0.18 : 0.32);
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
      }
    }
  }
}

function moveBall(world, dt) {
  const ball = world.ball;
  if (ball.owner) {
    const o = ball.owner;
    // Dribbling: the ball sits a touch ahead of the carrier, further when sprinting.
    const lead = PLAYER_R + BALL_R + 3 + Math.hypot(o.vx, o.vy) * 0.045;
    const tx = o.x + Math.cos(o.facing) * lead;
    const ty = o.y + Math.sin(o.facing) * lead;
    ball.x = lerp(ball.x, tx, Math.min(1, dt * 18));
    ball.y = lerp(ball.y, ty, Math.min(1, dt * 18));
    ball.vx = o.vx;
    ball.vy = o.vy;
    ball.z = 0;
    ball.vz = 0;
    ball.spin += Math.hypot(o.vx, o.vy) * dt * 0.05;
    checkGoal(world);
    return;
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz > 0) {
    ball.z += ball.vz * dt;
    ball.vz -= GRAVITY * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 130 ? -ball.vz * 0.42 : 0;
      if (ball.vz > 0) world.events.push({ type: 'bounce' });
      ball.vx *= 0.82;
      ball.vy *= 0.82;
    }
  }
  const keep = Math.pow(BALL_FRICTION, dt);
  ball.vx *= keep;
  ball.vy *= keep;
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.05;

  if (checkGoal(world)) return;
  if (checkPosts(world)) return;
  if (checkOut(world)) return;
  collectBall(world);
}

// Returns true when a goal was scored (the phase has changed).
function checkGoal(world) {
  const ball = world.ball;
  const inMouth = Math.abs(ball.y - PITCH.cy) < PITCH.goalHalf - 2;
  if (!inMouth || ball.z > CROSSBAR_Z) return false;
  let scorer = null;
  if (ball.x < PITCH.left - BALL_R) scorer = attackDir(world, 0) < 0 ? 0 : 1;
  if (ball.x > PITCH.right + BALL_R) scorer = attackDir(world, 0) > 0 ? 0 : 1;
  if (scorer === null) return false;
  world.score[scorer] += 1;
  world.lastScorer = scorer;
  world.pendingKickoff = 1 - scorer;
  world.phase = PHASE.GOAL;
  world.freezeT = 3.0;
  world.charging = false;
  world.charge = 0;
  const ownGoal = ball.lastTouch !== scorer;
  showBanner(
    world,
    scorer === 0 ? 'GOAL! COMETS SCORE' : 'GOAL — WAVES SCORE',
    ownGoal ? 'An own goal! The crowd cannot believe it' : `${TEAMS[0].short} ${world.score[0]} – ${world.score[1]} ${TEAMS[1].short}`,
    3.0,
  );
  burstConfetti(world, ball.x, ball.y, scorer);
  world.events.push({ type: 'goal', forUs: scorer === 0 });
  world.events.push({ type: 'whistle', times: 1 });
  return true;
}

function checkPosts(world) {
  const ball = world.ball;
  if (ball.z > CROSSBAR_Z) return false;
  const posts = [
    [PITCH.left, PITCH.cy - PITCH.goalHalf], [PITCH.left, PITCH.cy + PITCH.goalHalf],
    [PITCH.right, PITCH.cy - PITCH.goalHalf], [PITCH.right, PITCH.cy + PITCH.goalHalf],
  ];
  for (const [px, py] of posts) {
    const d = dist(ball.x, ball.y, px, py);
    if (d < BALL_R + 4 && d > 0.01) {
      const nx = (ball.x - px) / d;
      const ny = (ball.y - py) / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * nx;
        ball.vy -= 2 * dot * ny;
        ball.vx *= 0.72;
        ball.vy *= 0.72;
        ball.x = px + nx * (BALL_R + 5);
        ball.y = py + ny * (BALL_R + 5);
        world.events.push({ type: 'post' });
        showBanner(world, 'OFF THE POST!', 'So close', 1.2);
        return true;
      }
    }
  }
  return false;
}

// Out of play: throw-in on the sides, corner or goal kick at the ends.
function checkOut(world) {
  const ball = world.ball;
  if (ball.y < PITCH.top - BALL_R || ball.y > PITCH.bottom + BALL_R) {
    const team = 1 - ball.lastTouch;
    const y = ball.y < PITCH.cy ? PITCH.top + 14 : PITCH.bottom - 14;
    startRestart(world, team, clamp(ball.x, PITCH.left + 40, PITCH.right - 40), y, 'THROW-IN');
    return true;
  }
  if (ball.x < PITCH.left - BALL_R * 2 || ball.x > PITCH.right + BALL_R * 2) {
    const atLeft = ball.x < PITCH.cx;
    const defendingTeam = attackDir(world, 0) > 0 ? (atLeft ? 0 : 1) : (atLeft ? 1 : 0);
    const endX = atLeft ? PITCH.left : PITCH.right;
    if (ball.lastTouch === defendingTeam) {
      // Corner for the attackers.
      const team = 1 - defendingTeam;
      const y = ball.y < PITCH.cy ? PITCH.top + 16 : PITCH.bottom - 16;
      const x = atLeft ? PITCH.left + 16 : PITCH.right - 16;
      startRestart(world, team, x, y, 'CORNER');
    } else {
      const x = endX + (atLeft ? 1 : -1) * PITCH.sixDepth;
      startRestart(world, defendingTeam, x, PITCH.cy, 'GOAL KICK');
    }
    return true;
  }
  return false;
}

function startRestart(world, team, x, y, label) {
  world.phase = PHASE.RESTART;
  world.freezeT = 1.25;
  world.restart = { team, x, y, label };
  world.passTarget = null;
  world.charging = false;
  world.charge = 0;
  showBanner(world, label, `${TEAMS[team].name} ball`, 1.25);
}

// A loose ball is collected by the first player who reaches it slowly enough to
// control it; a fast shot is parried by the keeper or blocked by a defender.
function collectBall(world) {
  const ball = world.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  // Closest player first, so a contested loose ball is won on distance, not list order.
  const byDistance = [...world.players].sort(
    (a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y),
  );
  for (const p of byDistance) {
    if (p.kickCd > 0.12) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    const reach = p.role === 'GK' ? PLAYER_R + BALL_R + 21 : PLAYER_R + BALL_R + 4;
    if (d > reach || ball.z > 30) continue;

    if (speed > (p.role === 'GK' ? 350 : 430)) {
      // Too hot to hold: keeper parries, outfielders block it loose.
      const away = angleTo(ball.x, ball.y, p.x, p.y) + (world.rng() - 0.5) * 1.4;
      const out = p.role === 'GK' ? 330 : 210;
      ball.vx = Math.cos(away) * out;
      ball.vy = Math.sin(away) * out;
      ball.vz = 90;
      ball.z = Math.max(ball.z, 4);
      ball.lastTouch = p.team;
      p.kickCd = 0.4;
      if (p.role === 'GK') {
        p.diveT = 0.55;
        p.diveDir = ball.y < p.y ? -1 : 1;
        world.events.push({ type: 'save' });
        showBanner(world, 'SAVED!', 'The keeper gets a strong hand to it', 1.1);
      }
      return;
    }
    if (speed > 360 && p.role !== 'GK' && world.passTarget !== p && world.rng() < 0.5) continue; // skips past
    ball.owner = p;
    ball.lastTouch = p.team;
    ball.z = 0;
    ball.vz = 0;
    p.facing = angleTo(p.x, p.y, goalX(world, p.team), PITCH.cy);
    if (world.passTarget === p) world.passTarget = null;
    if (!world.demo && p.team === 0 && p.role !== 'GK') world.controlled = p;
    if (!world.demo && p.team !== 0) {
      // Keep control on the Comet closest to the new carrier.
      const near = nearestOfTeam(world, 0, p.x, p.y, true);
      if (near && dist(world.controlled.x, world.controlled.y, p.x, p.y) > 260) world.controlled = near;
    }
    return;
  }
}

// ---- AI --------------------------------------------------------------------
// One brain for everyone the human is not steering. Roles:
//  - carrier: dribble at goal, veer from the nearest presser, pass under pressure,
//    shoot in range (the human's teammates only carry briefly before control swaps)
//  - pressers: the closest one or two defenders hunt the carrier (pressing)
//  - everyone else: hold the shifted formation, forwards make runs beyond the ball
//  - keeper: tracks the ball across the mouth, steps out, dives at shots,
//    and distributes to a defender when he collects it

function aiControl(world, p, dt) {
  const ball = world.ball;
  const carrier = ball.owner;
  p.thinkT -= dt;

  if (p.role === 'GK') return keeperAI(world, p, dt);

  if (carrier === p) return carrierAI(world, p, dt);

  const myTeamHasBall = carrier && carrier.team === p.team;
  const loose = !carrier;

  // Chasing a loose ball: the nearest from each team goes for it, and a pass
  // receiver runs to meet the ball.
  if (loose) {
    const nearestMine = nearestOfTeam(world, p.team, ball.x, ball.y, true);
    if (world.passTarget === p || nearestMine === p) {
      const meetX = ball.x + ball.vx * 0.22;
      const meetY = ball.y + ball.vy * 0.22;
      steer(world, p, meetX, meetY, 1, dt, dist(p.x, p.y, ball.x, ball.y) > 130);
      return;
    }
  }

  if (!myTeamHasBall && carrier) {
    // Pressing: rank defenders by distance to the carrier; the first presses
    // hard, the second contains goalside, the rest fall back to shape.
    const ranked = world.players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, b) => dist(a.x, a.y, carrier.x, carrier.y) - dist(b.x, b.y, carrier.x, carrier.y));
    const rank = ranked.indexOf(p);
    const pressBoost = p.team === 1 ? [0.75, 1, 1.25][world.difficulty] : 1;
    if (rank === 0) {
      const lead = 0.16;
      steer(world, p, carrier.x + carrier.vx * lead, carrier.y + carrier.vy * lead, 1, dt, true);
      if (dist(p.x, p.y, ball.x, ball.y) < 36 && p.tackleCd <= 0) {
        p.facing = angleTo(p.x, p.y, ball.x, ball.y);
        const slide = world.rng() < 0.16 * pressBoost;
        doTackle(world, p, slide);
      }
      return;
    }
    if (rank === 1 && dist(p.x, p.y, carrier.x, carrier.y) < 300) {
      const gx = ownGoalX(world, p.team);
      const containX = lerp(carrier.x, gx, 0.24);
      const containY = lerp(carrier.y, PITCH.cy, 0.24);
      steer(world, p, containX, containY, 0.92, dt, dist(p.x, p.y, containX, containY) > 170);
      return;
    }
  }

  // Shape: shifted home, with attacking runs when we have the ball.
  const home = shiftedHome(world, p);
  let tx = home.x;
  let ty = home.y;
  if (myTeamHasBall && p.role === 'FW') {
    const dir = attackDir(world, p.team);
    tx += dir * 120;
    ty += (p.homeV < 0.5 ? -1 : 1) * 34;
  }
  if (myTeamHasBall && p.role === 'MF') {
    tx += attackDir(world, p.team) * 54;
  }
  // Stay goalside of the ball when defending deep.
  if (!myTeamHasBall && carrier && p.role === 'DF') {
    const gx = ownGoalX(world, p.team);
    tx = lerp(tx, gx, 0.18);
  }
  const d = dist(p.x, p.y, tx, ty);
  steer(world, p, tx, ty, d > 150 ? 0.95 : 0.72, dt, d > 260);
  if (carrier && carrier.team !== p.team) p.facing = angleTo(p.x, p.y, ball.x, ball.y);
}

function carrierAI(world, p, dt) {
  const gx = goalX(world, p.team);
  const dir = attackDir(world, p.team);
  const distGoal = dist(p.x, p.y, gx, PITCH.cy);
  const pressers = opponents(world, p)
    .map((o) => ({ o, d: dist(o.x, o.y, p.x, p.y) }))
    .sort((a, b) => a.d - b.d);
  const nearest = pressers[0];
  const isWaves = p.team === 1;
  const shootRange = isWaves ? [260, 335, 375][world.difficulty] : 300;
  const error = isWaves ? [0.18, 0.09, 0.05][world.difficulty] : 0.12;

  if (p.thinkT <= 0) {
    p.thinkT = 0.22 + world.rng() * 0.18;
    const angleOk = Math.abs(p.y - PITCH.cy) < 210;
    if (distGoal < shootRange && angleOk && p.kickCd <= 0) {
      const cornerY = PITCH.cy + (p.y < PITCH.cy ? 1 : -1) * (PITCH.goalHalf - 14);
      const aim = angleTo(p.x, p.y, gx, cornerY) + (world.rng() - 0.5) * error * 2;
      const charge = clamp(0.42 + (shootRange - distGoal) / 520, 0.38, 0.8);
      doShoot(world, p, aim, charge);
      return;
    }
    const underPressure = nearest && nearest.d < 74;
    const crowded = pressers.filter((q) => q.d < 120).length >= 2;
    if ((underPressure && world.rng() < 0.6) || (crowded && world.rng() < 0.42)) {
      // Pass away from pressure, mostly forward.
      const aim = Math.atan2((world.rng() - 0.5) * 1.1, dir);
      doPass(world, p, aim, world.rng() < 0.3);
      return;
    }
    if (distGoal > 560 && world.rng() < 0.18) {
      // Build-up: switch the play to a midfielder.
      doPass(world, p, Math.atan2((p.y < PITCH.cy ? 1 : -1) * 0.7, dir * 0.6), false);
      return;
    }
  }

  // Dribble: head for goal, bending away from the closest presser and the lines.
  let tx = gx;
  let ty = PITCH.cy + clamp((p.y - PITCH.cy) * 0.55, -120, 120);
  if (nearest && nearest.d < 130) {
    const away = angleTo(nearest.o.x, nearest.o.y, p.x, p.y);
    tx = p.x + Math.cos(away) * 120 + dir * 90;
    ty = p.y + Math.sin(away) * 120;
  }
  ty = clamp(ty, PITCH.top + 36, PITCH.bottom - 36);
  const sprint = !nearest || nearest.d > 105;
  steer(world, p, tx, ty, 0.89, dt, sprint && p.stamina > 0.15);
}

function keeperAI(world, p, dt) {
  const ball = world.ball;
  const gx = ownGoalX(world, p.team);
  const dir = attackDir(world, p.team); // out from his goal toward play

  if (ball.owner === p) {
    // Distribute to the most open defender after a short hold.
    p.thinkT -= dt;
    steer(world, p, gx + dir * 46, PITCH.cy, 0.5, dt);
    if (p.thinkT <= 0) {
      p.thinkT = 0.8;
      doPass(world, p, Math.atan2((world.rng() - 0.5) * 0.9, dir), false);
      if (ball.owner === p) kickBall(world, p, Math.atan2((world.rng() - 0.5) * 0.6, dir), 620, 150);
    }
    return;
  }
  p.thinkT = 0.9;

  // Position: on the line from ball to goal centre, stepping out as it nears.
  const distBall = dist(p.x, p.y, ball.x, ball.y);
  const stepOut = clamp(46 - distBall * 0.05, 14, 46);
  const t = clamp(stepOut / Math.max(dist(ball.x, ball.y, gx, PITCH.cy), 1), 0, 0.4);
  const tx = lerp(gx, ball.x, t) + dir * 6;
  const ty = clamp(lerp(PITCH.cy, ball.y, 0.42), PITCH.cy - PITCH.goalHalf - 16, PITCH.cy + PITCH.goalHalf + 16);
  const urgent = distBall < 260;
  steer(world, p, tx, ty, urgent ? 1 : 0.8, dt, urgent && Math.abs(ty - p.y) > 60);
  p.facing = angleTo(p.x, p.y, ball.x, ball.y);

  // Dive at a fast ball heading for the mouth.
  const speed = Math.hypot(ball.vx, ball.vy);
  const towardGoal = Math.sign(ball.vx) === -dir;
  if (!ball.owner && speed > 380 && towardGoal && distBall < 120 && p.diveT <= 0) {
    p.diveT = 0.55;
    p.diveDir = ball.y < p.y ? -1 : 1;
    p.vy += p.diveDir * 300;
  }
}

// Clock text for the scoreboard: 0:00–45:00 in the first half, 45:00–90:00 after.
export function clockText(world) {
  const halfSeconds = world.matchSeconds / 2;
  const frac = clamp(world.time / halfSeconds, 0, 1);
  const minutes = (world.half - 1) * 45 + frac * 45;
  const m = Math.floor(minutes);
  const s = Math.floor((minutes - m) * 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function resultText(world) {
  const [a, b] = world.score;
  if (a > b) return 'Crimson Comets win the derby!';
  if (b > a) return 'Azure Waves take the derby';
  return 'Honours even — a draw';
}
