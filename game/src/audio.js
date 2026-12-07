// All sound is synthesised with WebAudio — no audio files, no network.
// A soft crowd bed runs under the match and swells when the ball nears a goal;
// kicks, the whistle and the goal roar are short shaped bursts.

let ctx = null;
let master = null;
let crowdGain = null;
let muted = false;

function ensure() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);
  startCrowdBed();
  return true;
}

function noiseBuffer(seconds) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i += 1) {
    // Pinkish noise: white noise through a one-pole low-pass sounds like a crowd.
    const white = Math.random() * 2 - 1;
    last = last * 0.96 + white * 0.04;
    data[i] = last * 3.2;
  }
  return buffer;
}

function startCrowdBed() {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(4);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900;
  filter.Q.value = 0.45;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0.0;
  source.connect(filter).connect(crowdGain).connect(master);
  source.start();
}

function burst({ seconds, type = 'bandpass', freq = 800, q = 0.8, gain = 0.4, sweepTo = null }) {
  if (!ensure()) return;
  const t = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(seconds + 0.05);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + seconds);
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.08, seconds * 0.25));
  g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  source.connect(filter).connect(g).connect(master);
  source.start(t);
  source.stop(t + seconds + 0.05);
}

function tone({ freq, seconds, type = 'sine', gain = 0.2, sweepTo = null, delay = 0 }) {
  if (!ensure()) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (sweepTo) osc.frequency.exponentialRampToValueAtTime(sweepTo, t + seconds);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + seconds + 0.05);
}

export const sound = {
  // Browsers only let audio start from a user gesture; main calls this on first input.
  unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume();
  },
  toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  },
  get muted() { return muted; },
  // excitement 0..1 — how close the play is to a goal mouth.
  setCrowd(excitement, playing) {
    if (!ctx || !crowdGain) return;
    const target = playing ? 0.05 + excitement * 0.16 : 0.025;
    crowdGain.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
  },
  kick(power = 0.5) {
    burst({ seconds: 0.09, type: 'lowpass', freq: 500 + power * 500, gain: 0.25 + power * 0.35 });
    tone({ freq: 110 - power * 30, seconds: 0.1, gain: 0.18 + power * 0.2, sweepTo: 55 });
  },
  bounce() {
    burst({ seconds: 0.06, type: 'lowpass', freq: 420, gain: 0.12 });
  },
  post() {
    tone({ freq: 1240, seconds: 0.5, type: 'triangle', gain: 0.16 });
    tone({ freq: 1860, seconds: 0.32, type: 'triangle', gain: 0.08 });
  },
  tackle() {
    burst({ seconds: 0.14, type: 'lowpass', freq: 700, gain: 0.3, sweepTo: 200 });
  },
  whistle(times = 1) {
    for (let i = 0; i < times; i += 1) {
      tone({ freq: 2350, seconds: i === times - 1 && times > 1 ? 0.55 : 0.22, type: 'square', gain: 0.045, delay: i * 0.3 });
    }
  },
  goal(forUs) {
    burst({ seconds: 2.6, freq: forUs ? 1100 : 650, q: 0.5, gain: forUs ? 0.85 : 0.5, sweepTo: forUs ? 700 : 420 });
    if (forUs) {
      // A little three-note horn riff, invented for the Comets.
      [392, 523, 659].forEach((f, i) => tone({ freq: f, seconds: 0.5, type: 'sawtooth', gain: 0.07, delay: i * 0.16 }));
    }
  },
  save() {
    burst({ seconds: 0.3, freq: 900, q: 0.6, gain: 0.4, sweepTo: 600 });
  },
  click() {
    tone({ freq: 660, seconds: 0.06, type: 'triangle', gain: 0.1 });
  },
};
