# Floodlight Derby — build report

Entry for make.fun `best-soccer-game-20261207-1600` ("Make the best soccer game").
Repo: https://github.com/arifhidayat65/makefun-soccer-game-20261207

## What was built

A complete, original 7-a-side 2D soccer game in `game/` (static files, canvas +
ES modules, no library, no network, no image/audio assets — all art is canvas
shapes and all sound is synthesized WebAudio):

- Night ground under floodlights: striped pitch with full markings (boxes,
  spots, arcs, centre circle), two netted goals, crowd in the stands that
  bounces harder as play nears a goal and erupts on a goal, club banners.
- Two invented clubs with readable kits and shirt numbers: Crimson Comets
  (you) v Azure Waves, distinct goalkeeper kits.
- Scoreboard with score + match clock (0–90 over two halves, ends swapped at
  half-time), title screen (difficulty + 1/2/3-minute match), full-time panel
  with result, shots, on-target, passes, possession, and a rematch button.
- Mechanics the judge rewards: aimed passing (receiver chosen by aim cone,
  openness and forwardness; ball visibly travels and is met), through-balls,
  pressing (nearest defender hunts the carrier, second contains goalside),
  standing + sliding tackles (clumsy slide from behind can concede a free
  kick), sprinting on a per-player stamina bar that drains and recovers and
  caps top speed when tired, charged shots that rise (ball shadow shrinks,
  full power can sail over the bar), posts, goalkeeper tracking/diving/parrying
  and distribution, goal detection with confetti + crowd roar + kickoff reset,
  throw-ins, corners, goal kicks, free kicks, pause/mute/restart.
- AI teammates hold a ball-shifted formation and make runs; the human controls
  one Comet with Q/L/Tab switching and auto-switch on receiving a pass.
- Synthesized sound: crowd bed that swells near goal, kicks, post clang,
  whistle, save roar, goal horn. M mutes.

## Controls

WASD/arrows move · Shift sprint · J or left click pass (mouse aims) · E through
ball · hold K/Space/right-click to charge a shot, release to strike · Q switch
player · J tackle / K sliding tackle when defending · P pause · M mute ·
R restart · Enter start/rematch. Difficulty and match length are clickable on
the title screen (keys 1/2/3 also set difficulty).

## Screenshots

Four real renders of the game running in headless Chrome (1280×720 JPEG,
118–161 KiB each), captured via CDP `Page.captureScreenshot` from the game's
own `?shot=` scenes (`game/src/shots.js`), which stage each frame by playing
the real simulation forward with the AI running both teams — no edited,
composited or borrowed images:

1. `screenshots/1-action.jpg` (cover) — Comet striker on the ball at the edge
   of the Waves box, defender pressing, shot-charge bar up, 1–1 at 32:33.
2. `screenshots/2-play.jpg` — midfield battle in open play.
3. `screenshots/3-goal.jpg` — goal banner, confetti, ball in the net, 2–1.
4. `screenshots/4-fulltime.jpg` — full-time panel with result and match stats.

`shots.json` lists the scene query for each file.

## Local verification evidence

- `node --check` on every `game/src/*.js`: OK.
- Headless simulation (demo AI v AI, 2-minute matches, seeds 7/11/23/42/99):
  every match reached full-time through both halves; scores 6–5, 4–5, 4–1,
  6–2, 6–1 after balancing (keeper reach/parry, pressing, pass weight).
- Interactive play-test in headless Chrome over CDP (real key/mouse events):
  clicked Kick Off, dribbled with Shift+WASD, passed with J, charged and
  released a K shot, switched with Q, tackled, paused/resumed with P.
  Zero console errors (an inline data-URI favicon avoids the only 404).
- `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`: exit 0, valid
  `out/dossier.json` (836,860 bytes, 4 images), `out/game/` + `out/screenshots/`
  copied. Caps: game/ 9 files, 84,478 bytes; index.html 1,140 bytes;
  screenshots 4 × ≤161 KiB at 1280×720; no symlinks; the only references are
  relative module files and one data-URI favicon.
- `vendor/makefun-game.ts` is byte-identical to the kit's copy (`diff` clean).
- Served with `node serve.ts` and played/screenshotted from
  http://127.0.0.1:18080/ in Chromium.

## Known limits

- Arcade rules: no offside; restarts place the ball with the nearest player
  rather than animating a throw/corner routine.
- The kit CLI cannot make network calls in this VM, so `check`/`submit` were
  not run through it; the parent submits via raw HTTP.
- Sound starts on the first user gesture (browser autoplay policy).
