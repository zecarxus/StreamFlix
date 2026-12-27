let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx) {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockSoundAudio(): void {
  getAudioContext();
}

export function playSpinTick(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + Math.random() * 140, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.035);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
  } catch {
    // Audio optional
  }
}

export function playWinChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {
    // Audio optional
  }
}

export function playCountdownBeep(isGo = false): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, ctx.currentTime);
    if (isGo) {
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.14);
    }
    gain.gain.setValueAtTime(isGo ? 0.12 : 0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (isGo ? 0.35 : 0.16));
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (isGo ? 0.38 : 0.18));
  } catch {
    // Audio optional
  }
}

export function playGoalHypeChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [392.0, 523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, start);
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.075, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  } catch {
    // Audio optional
  }
}

export function playBlasterCharge(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(340, ctx.currentTime + 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, ctx.currentTime);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.27);
  } catch {
    // Audio optional
  }
}

export function playBlasterAndGlassShatter(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // 1. Punchy comic plasma pew / bang
    const bang = ctx.createOscillator();
    const bangGain = ctx.createGain();
    bang.type = 'sawtooth';
    bang.frequency.setValueAtTime(760, now);
    bang.frequency.exponentialRampToValueAtTime(55, now + 0.22);
    bangGain.gain.setValueAtTime(0.24, now);
    bangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    bang.connect(bangGain).connect(ctx.destination);
    bang.start(now);
    bang.stop(now + 0.26);

    // 2. Crisp glass crack noise burst
    const crackDur = 0.42;
    const bufferSize = Math.floor(ctx.sampleRate * crackDur);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, now + 0.06);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now + 0.06);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06 + crackDur);
    noise.connect(hp).connect(nGain).connect(ctx.destination);
    noise.start(now + 0.06);
    noise.stop(now + 0.06 + crackDur);

    // 3. Tinkling falling shards
    [3200, 4100, 2750, 4900, 3650].forEach((freq, idx) => {
      const start = now + 0.1 + idx * 0.055;
      const shard = ctx.createOscillator();
      const sGain = ctx.createGain();
      shard.type = 'sine';
      shard.frequency.setValueAtTime(freq, start);
      shard.frequency.exponentialRampToValueAtTime(freq * 0.62, start + 0.12);
      sGain.gain.setValueAtTime(0.05, start);
      sGain.gain.exponentialRampToValueAtTime(0.001, start + 0.13);
      shard.connect(sGain).connect(ctx.destination);
      shard.start(start);
      shard.stop(start + 0.14);
    });
  } catch {
    // Audio optional
  }
}
