// Drawing Floodlight Derby: a night ground under floodlights — striped pitch with
// full markings, netted goals, a crowd in the stands that bounces when a goal goes
// in, readable kits with shirt numbers, a scoreboard with the match clock, and
// title / full-time panels. Everything is canvas shapes; there are no image files.

import { VIEW, PITCH, TEAMS, BUTTONS, DIFFICULTIES, MATCH_LENGTHS, PLAYER_R, BALL_R, clamp } from './config.js';
import { PHASE, clockText, resultText, attackDir } from './world.js';

// Pre-scattered crowd and grass speckle, fixed so the ground does not shimmer.
const crowd = [];
{
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let row = 0; row < 7; row += 1) {
    for (let x = 14; x < VIEW.width - 10; x += 13) {
      const leftSide = x < VIEW.width / 2;
      const palette = TEAMS[leftSide ? 0 : 1].crowd;
      crowd.push({
        x: x + rnd() * 6,
        yTop: 16 + row * 13 + rnd() * 5,
        yBottom: VIEW.height - 16 - row * 11 - rnd() * 4,
        colour: palette[Math.floor(rnd() * palette.length)],
        phase: rnd() * Math.PI * 2,
        r: 3.4 + rnd() * 1.6,
      });
    }
  }
}
const speckle = [];
{
  let seed = 987654;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 900; i += 1) {
    speckle.push({
      x: PITCH.left + rnd() * PITCH.width,
      y: PITCH.top + rnd() * PITCH.height,
      a: 0.04 + rnd() * 0.07,
    });
  }
}

export function draw(ctx, world, ui) {
  const t = ui.now;
  drawStands(ctx, world, t);
  drawPitch(ctx);
  drawGoals(ctx);
  drawAimGuide(ctx, world, ui);
  // Players sorted by y so lower ones overlap higher ones naturally.
  const sorted = [...world.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, world, p, t);
  drawBall(ctx, world);
  drawConfetti(ctx, world);
  drawScoreboard(ctx, world);
  drawHud(ctx, world, ui);
  if (world.banner && world.phase !== PHASE.TITLE) drawBanner(ctx, world);
  if (world.phase === PHASE.TITLE) drawTitle(ctx, world, ui);
  if (world.phase === PHASE.FULLTIME) drawFullTime(ctx, world, ui);
  if (ui.paused) drawPaused(ctx);
}

function drawStands(ctx, world, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#101c33');
  grad.addColorStop(0.16, '#16263f');
  grad.addColorStop(0.84, '#16263f');
  grad.addColorStop(1, '#0c1626');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Floodlight glow from the four corners.
  for (const [x, y] of [[60, 30], [VIEW.width - 60, 30], [60, VIEW.height - 30], [VIEW.width - 60, VIEW.height - 30]]) {
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 340);
    glow.addColorStop(0, 'rgba(255,244,200,0.20)');
    glow.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 340, y - 340, 680, 680);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // The crowd bounces with excitement, and erupts on a goal.
  const celebrating = world.phase === PHASE.GOAL;
  const bounce = celebrating ? 5.5 : 0.8 + world.excitement * 2.6;
  for (const fan of crowd) {
    const hop = Math.abs(Math.sin(t * (celebrating ? 7 : 2.6) + fan.phase)) * bounce;
    ctx.fillStyle = fan.colour;
    ctx.beginPath();
    ctx.arc(fan.x, fan.yTop - hop, fan.r, 0, Math.PI * 2);
    ctx.arc(fan.x, fan.yBottom + hop * 0.7, fan.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Club banners in the stands.
  ctx.textAlign = 'center';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(215,38,61,0.92)';
  roundRect(ctx, 120, 78, 300, 30, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText('CRIMSON COMETS', 270, 100);
  ctx.fillStyle = 'rgba(29,111,209,0.92)';
  roundRect(ctx, VIEW.width - 420, 78, 300, 30, 6); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillText('AZURE WAVES', VIEW.width - 270, 100);
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 12;
  const stripeW = PITCH.width / stripes;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#2e8b47' : '#27913f';
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 1, PITCH.height);
  }
  ctx.fillStyle = '#1f6e35';
  for (const s of speckle) {
    ctx.globalAlpha = s.a;
    ctx.fillRect(s.x, s.y, 3, 2);
  }
  ctx.globalAlpha = 1;

  // Apron shadow around the pitch.
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 10;
  ctx.strokeRect(PITCH.left - 5, PITCH.top - 5, PITCH.width + 10, PITCH.height + 10);

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);
  // Halfway line and centre circle.
  line(ctx, PITCH.cx, PITCH.top, PITCH.cx, PITCH.bottom);
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, PITCH.circleR, 0, Math.PI * 2);
  ctx.stroke();
  spot(ctx, PITCH.cx, PITCH.cy);

  for (const side of [-1, 1]) {
    const goalLineX = side < 0 ? PITCH.left : PITCH.right;
    // Penalty box and six-yard box.
    ctx.strokeRect(
      side < 0 ? goalLineX : goalLineX - PITCH.boxDepth,
      PITCH.cy - PITCH.boxHalf,
      PITCH.boxDepth,
      PITCH.boxHalf * 2,
    );
    ctx.strokeRect(
      side < 0 ? goalLineX : goalLineX - PITCH.sixDepth,
      PITCH.cy - PITCH.sixHalf,
      PITCH.sixDepth,
      PITCH.sixHalf * 2,
    );
    const spotX = goalLineX - side * PITCH.spotDist;
    spot(ctx, spotX, PITCH.cy);
    // Penalty arc.
    ctx.beginPath();
    const arcR = 74;
    const start = side < 0 ? -0.93 : Math.PI - 0.93;
    const end = side < 0 ? 0.93 : Math.PI + 0.93;
    ctx.arc(spotX, PITCH.cy, arcR, start, end, side > 0);
    ctx.stroke();
    // Corner arcs (quarter circles inside the pitch).
    for (const cy of [PITCH.top, PITCH.bottom]) {
      const a0 = side < 0 ? (cy === PITCH.top ? 0 : -Math.PI / 2) : (cy === PITCH.top ? Math.PI / 2 : Math.PI);
      ctx.beginPath();
      ctx.arc(goalLineX, cy, 14, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  for (const side of [-1, 1]) {
    const lineX = side < 0 ? PITCH.left : PITCH.right;
    const backX = lineX + side * PITCH.goalDepth;
    const top = PITCH.cy - PITCH.goalHalf;
    const bottom = PITCH.cy + PITCH.goalHalf;
    // Net.
    ctx.fillStyle = 'rgba(240,248,255,0.16)';
    ctx.fillRect(Math.min(lineX, backX), top, PITCH.goalDepth, PITCH.goalHalf * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      const x = lineX + (side * PITCH.goalDepth * i) / 5;
      line(ctx, x, top, x, bottom);
    }
    for (let i = 1; i < 8; i += 1) {
      const y = top + (PITCH.goalHalf * 2 * i) / 8;
      line(ctx, lineX, y, backX, y);
    }
    // Frame and posts.
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 4;
    ctx.strokeRect(Math.min(lineX, backX), top, PITCH.goalDepth, PITCH.goalHalf * 2);
    ctx.fillStyle = '#ffffff';
    for (const py of [top, bottom]) {
      ctx.beginPath();
      ctx.arc(lineX, py, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

function drawAimGuide(ctx, world, ui) {
  // A dotted guide from the carrier toward the mouse, so aiming reads clearly.
  const p = world.controlled;
  if (world.demo || !p || world.ball.owner !== p || world.phase !== PHASE.PLAY) return;
  if (!ui.input.mouseSeen) return;
  const d = Math.hypot(ui.input.mouseX - p.x, ui.input.mouseY - p.y);
  if (d < 40) return;
  const angle = Math.atan2(ui.input.mouseY - p.y, ui.input.mouseX - p.x);
  const len = Math.min(d, world.charging ? 130 + world.charge * 190 : 120);
  ctx.fillStyle = world.charging ? 'rgba(255,209,102,0.95)' : 'rgba(255,255,255,0.55)';
  for (let s = 30; s < len; s += 18) {
    ctx.beginPath();
    ctx.arc(p.x + Math.cos(angle) * s, p.y + Math.sin(angle) * s, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pass target ring.
  if (world.passTarget) {
    ctx.strokeStyle = 'rgba(255,209,102,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(world.passTarget.x, world.passTarget.y, PLAYER_R + 7, 0, Math.PI * 2);
    ctx.stroke();
  }
}

const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];

function drawPlayer(ctx, world, p, t) {
  const team = TEAMS[p.team];
  const kit = p.role === 'GK' ? team.gkKit : team.kit;
  const speed = Math.hypot(p.vx, p.vy);
  const bob = speed > 20 ? Math.sin(t * 13 + p.id * 1.7) * 1.6 : 0;
  const sliding = p.slideT > 0;
  const diving = p.diveT > 0;

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + PLAYER_R * 0.82, PLAYER_R * 0.95, PLAYER_R * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Controlled marker: a pulsing ring and chevron.
  if (!world.demo && world.controlled === p && world.phase === PHASE.PLAY) {
    const pulse = 1 + Math.sin(t * 6) * 0.08;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 2, (PLAYER_R + 6) * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(p.x - 7, p.y - PLAYER_R - 16 + Math.sin(t * 6) * 2);
    ctx.lineTo(p.x + 7, p.y - PLAYER_R - 16 + Math.sin(t * 6) * 2);
    ctx.lineTo(p.x, p.y - PLAYER_R - 7 + Math.sin(t * 6) * 2);
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.translate(p.x, p.y + bob * 0.4);
  if (sliding) ctx.rotate(p.facing + Math.PI / 2);
  if (diving) ctx.rotate(p.diveDir * 1.15);

  // Legs in socks, kicking as he runs.
  const stride = speed > 20 ? Math.sin(t * 13 + p.id * 1.7) * 6 : 0;
  ctx.strokeStyle = team.socks;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  line(ctx, -5, 8, -5 + stride * 0.5, 16);
  line(ctx, 5, 8, 5 - stride * 0.5, 16);
  // Boots.
  ctx.fillStyle = '#151515';
  ctx.beginPath();
  ctx.arc(-5 + stride * 0.5, 17, 3.4, 0, Math.PI * 2);
  ctx.arc(5 - stride * 0.5, 17, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Shorts.
  ctx.fillStyle = team.shorts;
  roundRect(ctx, -10, 2, 20, 10, 4);
  ctx.fill();

  // Shirt with a chest stripe.
  ctx.fillStyle = kit;
  ctx.beginPath();
  ctx.arc(0, -3, PLAYER_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, -3, PLAYER_R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = p.role === 'GK' ? 'rgba(0,0,0,0.22)' : team.stripe;
  ctx.fillRect(-PLAYER_R, -8, PLAYER_R * 2, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(-PLAYER_R, 4, PLAYER_R * 2, PLAYER_R);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, -3, PLAYER_R, 0, Math.PI * 2);
  ctx.stroke();

  // Arms.
  ctx.strokeStyle = kit;
  ctx.lineWidth = 5;
  const armSwing = speed > 20 ? Math.cos(t * 13 + p.id * 1.7) * 4 : 0;
  line(ctx, -PLAYER_R + 2, -5, -PLAYER_R - 3, 3 + armSwing);
  line(ctx, PLAYER_R - 2, -5, PLAYER_R + 3, 3 - armSwing);

  // Head, leaning the way he faces.
  const hx = Math.cos(p.facing) * 3;
  const hy = -13 + Math.sin(p.facing) * 1.5;
  ctx.fillStyle = SKIN[p.id % SKIN.length];
  ctx.beginPath();
  ctx.arc(hx, hy, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.id % 3 === 0 ? '#3b2a1a' : '#161616';
  ctx.beginPath();
  ctx.arc(hx, hy - 1.6, 6.2, Math.PI, Math.PI * 2);
  ctx.fill();

  // Shirt number.
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), 0, -1);
  ctx.restore();

  // Stamina arc for the controlled player, and a sprint trail.
  if (!world.demo && world.controlled === p && world.phase === PHASE.PLAY) {
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(p.x, p.y + 2, PLAYER_R + 11, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = p.stamina > 0.3 ? '#7bf1a8' : '#ff8fa3';
    ctx.beginPath();
    ctx.arc(p.x, p.y + 2, PLAYER_R + 11, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * p.stamina);
    ctx.stroke();
  }
  if (p.aiSprint && speed > 230) {
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.arc(p.x - p.vx * 0.03 * i, p.y - p.vy * 0.03 * i, PLAYER_R - i * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, world) {
  const ball = world.ball;
  const lift = ball.z;
  // Ground shadow shrinks and fades as the ball rises.
  ctx.fillStyle = `rgba(0,0,0,${clamp(0.34 - lift * 0.003, 0.08, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x + lift * 0.22, ball.y + BALL_R * 0.8, BALL_R * clamp(1 - lift * 0.004, 0.5, 1), BALL_R * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  const r = BALL_R * (1 + lift * 0.006);
  const y = ball.y - lift * 0.55;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Pentagons, rotating with the roll.
  ctx.fillStyle = '#1c2430';
  for (let i = 0; i < 5; i += 1) {
    const a = ball.spin + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(ball.x, y, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti(ctx, world) {
  for (const c of world.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = clamp(1 - c.t / c.ttl, 0, 1);
    ctx.fillStyle = c.colour;
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, world) {
  const w = 430;
  const x = VIEW.width / 2 - w / 2;
  const y = 14;
  ctx.fillStyle = 'rgba(8,15,28,0.88)';
  roundRect(ctx, x, y, w, 54, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ff8fa3';
  ctx.fillText(TEAMS[0].short, x + 118, y + 28);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8ecbff';
  ctx.fillText(TEAMS[1].short, x + w - 118, y + 28);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText(`${world.score[0]} – ${world.score[1]}`, VIEW.width / 2, y + 28);

  // Clock chip under the score.
  ctx.fillStyle = 'rgba(8,15,28,0.85)';
  roundRect(ctx, VIEW.width / 2 - 74, y + 58, 148, 30, 9);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 19px ui-monospace, monospace';
  const halfLabel = world.phase === PHASE.FULLTIME ? 'FT' : world.half === 1 ? '1ST' : '2ND';
  ctx.fillText(`${clockText(world)}  ${halfLabel}`, VIEW.width / 2, y + 74);
  ctx.textBaseline = 'alphabetic';
}

function drawHud(ctx, world, ui) {
  if (world.phase === PHASE.TITLE || world.phase === PHASE.FULLTIME) return;
  // Controls reminder, bottom-left over the stand, on a dark pill for legibility.
  ctx.textAlign = 'left';
  ctx.font = '600 14.5px system-ui, sans-serif';
  const dirNote = attackDir(world, 0) > 0 ? 'You attack →' : '← You attack';
  const hint = `${dirNote}   WASD move · Shift sprint · J/click pass · hold K shoot · E through · Q switch · J tackle`;
  ctx.fillStyle = 'rgba(8,15,28,0.88)';
  roundRect(ctx, 12, VIEW.height - 38, ctx.measureText(hint).width + 24, 28, 9);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(hint, 24, VIEW.height - 19);

  // Shot charge bar.
  if (world.charging) {
    const w = 230;
    const x = VIEW.width / 2 - w / 2;
    const y = VIEW.height - 58;
    ctx.fillStyle = 'rgba(8,15,28,0.8)';
    roundRect(ctx, x - 8, y - 24, w + 16, 46, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(ctx, x, y, w, 13, 6);
    ctx.fill();
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#7bf1a8');
    grad.addColorStop(0.65, '#ffd166');
    grad.addColorStop(1, '#ff5964');
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w * world.charge, 13, 6);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(world.charge > 0.85 ? 'FULL POWER — might fly over!' : 'SHOT POWER', VIEW.width / 2, y - 8);
  }

  // Mini radar, bottom-right.
  const rw = 168;
  const rh = 84;
  const rx = VIEW.width - rw - 20;
  const ry = VIEW.height - rh - 34;
  ctx.fillStyle = 'rgba(18,64,34,0.92)';
  roundRect(ctx, rx, ry, rw, rh, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  line(ctx, rx + rw / 2, ry, rx + rw / 2, ry + rh);
  for (const p of world.players) {
    const px = rx + ((p.x - PITCH.left) / PITCH.width) * rw;
    const py = ry + ((p.y - PITCH.top) / PITCH.height) * rh;
    ctx.fillStyle = p === world.controlled && !world.demo ? '#ffd166' : TEAMS[p.team].kit;
    ctx.beginPath();
    ctx.arc(px, py, p === world.controlled && !world.demo ? 4.6 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(rx + ((world.ball.x - PITCH.left) / PITCH.width) * rw, ry + ((world.ball.y - PITCH.top) / PITCH.height) * rh, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#111';
  ctx.stroke();
}

function drawBanner(ctx, world) {
  const b = world.banner;
  const fadeIn = clamp(b.t / 0.22, 0, 1);
  const fadeOut = clamp((b.ttl - b.t) / 0.4, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);
  const scale = 0.86 + fadeIn * 0.14;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(VIEW.width / 2, 218);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(8,15,28,0.82)';
  roundRect(ctx, -330, -52, 660, 104, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(b.title, 0, 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(b.sub, 0, 34);
  ctx.restore();
}

function drawTitle(ctx, world, ui) {
  ctx.fillStyle = 'rgba(5,10,20,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const panel = { x: 290, y: 88, w: 700, h: 572 };
  ctx.fillStyle = 'rgba(10,18,34,0.94)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText('FLOODLIGHT DERBY', VIEW.width / 2, panel.y + 74);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText('A 7-a-side soccer game under the lights', VIEW.width / 2, panel.y + 110);
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillStyle = '#ff8fa3';
  ctx.fillText('Crimson Comets', VIEW.width / 2 - 168, panel.y + 158);
  ctx.fillStyle = '#fff';
  ctx.fillText('v', VIEW.width / 2, panel.y + 158);
  ctx.fillStyle = '#8ecbff';
  ctx.fillText('Azure Waves', VIEW.width / 2 + 168, panel.y + 158);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('You are the Comets. Pass, press, sprint on a stamina bar,', VIEW.width / 2, panel.y + 196);
  ctx.fillText('and hold your shot to lift it over the keeper.', VIEW.width / 2, panel.y + 220);

  ctx.font = '600 16.5px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const rows = [
    'WASD / arrows — move        Shift — sprint (stamina)',
    'J / left click — pass        E — through ball',
    'Hold K / Space / right-click — charge shot, release to strike',
    'Q — switch player            J tackle · K sliding tackle',
    'Mouse aims passes and shots · P pause · M mute · R restart',
  ];
  rows.forEach((row, i) => ctx.fillText(row, VIEW.width / 2, panel.y + 244 + i * 23));

  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('DIFFICULTY', 352, BUTTONS.difficulty[0].y + 26);
  ctx.fillText('MATCH', 352, BUTTONS.length[0].y + 26);
  DIFFICULTIES.forEach((d, i) => drawButton(ctx, BUTTONS.difficulty[i], d.label, world.difficulty === i));
  MATCH_LENGTHS.forEach((s, i) => drawButton(ctx, BUTTONS.length[i], `${s / 60} min`, world.matchSeconds === s));
  drawButton(ctx, BUTTONS.kickOff, '▶  KICK OFF', true, true);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('or press Enter', VIEW.width / 2, BUTTONS.kickOff.y + BUTTONS.kickOff.h + 24);
}

function drawFullTime(ctx, world, ui) {
  ctx.fillStyle = 'rgba(5,10,20,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const panel = { x: 340, y: 118, w: 600, h: 522 };
  ctx.fillStyle = 'rgba(10,18,34,0.94)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillText('FULL-TIME', VIEW.width / 2, panel.y + 66);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px system-ui, sans-serif';
  ctx.fillText(`${TEAMS[0].short}  ${world.score[0]} – ${world.score[1]}  ${TEAMS[1].short}`, VIEW.width / 2, panel.y + 142);
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillStyle = world.score[0] >= world.score[1] ? '#7bf1a8' : '#ff8fa3';
  ctx.fillText(resultText(world), VIEW.width / 2, panel.y + 186);

  const possTotal = Math.max(world.stats[0].possession + world.stats[1].possession, 0.001);
  const poss = Math.round((world.stats[0].possession / possTotal) * 100);
  const rows = [
    ['Shots', world.stats[0].shots, world.stats[1].shots],
    ['On target', world.stats[0].onTarget, world.stats[1].onTarget],
    ['Passes', world.stats[0].passes, world.stats[1].passes],
    ['Possession', `${poss}%`, `${100 - poss}%`],
  ];
  ctx.font = '700 20px system-ui, sans-serif';
  rows.forEach(([label, a, b], i) => {
    const y = panel.y + 240 + i * 38;
    ctx.fillStyle = '#ff8fa3';
    ctx.textAlign = 'right';
    ctx.fillText(String(a), VIEW.width / 2 - 130, y);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.textAlign = 'center';
    ctx.fillText(label, VIEW.width / 2, y);
    ctx.fillStyle = '#8ecbff';
    ctx.textAlign = 'left';
    ctx.fillText(String(b), VIEW.width / 2 + 130, y);
  });
  drawButton(ctx, BUTTONS.rematch, '↻  REMATCH', true, true);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.textAlign = 'center';
  ctx.fillText('or press Enter', VIEW.width / 2, BUTTONS.rematch.y + BUTTONS.rematch.h + 24);
}

function drawButton(ctx, rect, label, active, big = false) {
  ctx.fillStyle = active ? '#ffd166' : 'rgba(255,255,255,0.12)';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  if (active) {
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = active ? '#231a04' : '#ffffff';
  ctx.font = `800 ${big ? 24 : 18}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(5,10,20,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 8);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('Press P to play on', VIEW.width / 2, VIEW.height / 2 + 32);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}
function spot(ctx, x, y) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
}
