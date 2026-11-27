// Tiny synthesized sound effects (Web Audio). No audio files needed.
const Sfx = (() => {
  let ctx = null;
  let muted = localStorage.getItem('themeShift.muted') === '1';

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
    return ctx;
  }

  // One enveloped tone; freq may sweep from f0 to f1.
  function tone(f0, f1, dur, type = 'square', vol = 0.08, delay = 0) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // ---- Background music: a soft arpeggio that changes key with the theme ----
  // Light theme = C major, dark theme = A minor (same notes, darker root).
  const LIGHT_SEQ = [60, 64, 67, 72, 67, 64, 62, 67];
  const DARK_SEQ  = [57, 60, 64, 69, 64, 60, 59, 64];
  const BPM = 100, STEP = 60 / BPM / 2;
  let musicOn = false, darkMusic = false, nextTime = 0, stepIdx = 0, timer = null;
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  function note(freq, t, dur, type, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function scheduler() {
    if (!ctx || !musicOn) return;
    while (nextTime < ctx.currentTime + 0.2) {
      if (!muted) {
        const seq = darkMusic ? DARK_SEQ : LIGHT_SEQ;
        note(midi(seq[stepIdx % 8]), nextTime, STEP * 0.9, 'triangle', 0.022);
        if (stepIdx % 4 === 0) note(midi(seq[0] - 24), nextTime, STEP * 3.6, 'sine', 0.045);
      }
      nextTime += STEP; stepIdx++;
    }
  }

  return {
    unlock: ensure,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('themeShift.muted', muted ? '1' : '0');
      return muted;
    },
    startMusic() {
      if (musicOn) return;
      const c = ensure();
      if (!c) return;
      musicOn = true; nextTime = c.currentTime + 0.1; stepIdx = 0;
      timer = setInterval(scheduler, 50);
    },
    setDark(d) { darkMusic = !!d; },
    // Freeze all sound (music clock included) while the game is in the background.
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume()  { if (ctx && ctx.state === 'suspended') ctx.resume(); },
    orb()     { tone(520, 1040, 0.18, 'sine', 0.09); tone(780, 1560, 0.18, 'triangle', 0.04, 0.05); },
    jump()    { tone(320, 620, 0.12, 'square', 0.05); },
    land()    { tone(140, 90, 0.06, 'triangle', 0.06); },
    shift(toDark) {
      if (toDark) { tone(660, 220, 0.22, 'sawtooth', 0.05); tone(330, 110, 0.22, 'sine', 0.08); }
      else        { tone(220, 660, 0.22, 'sawtooth', 0.05); tone(110, 330, 0.22, 'sine', 0.08); }
    },
    blocked() { tone(140, 120, 0.14, 'square', 0.07); tone(150, 130, 0.14, 'square', 0.05, 0.08); },
    gem()     { tone(880, 880, 0.08, 'triangle', 0.08); tone(1320, 1320, 0.12, 'triangle', 0.08, 0.07); },
    death()   { tone(400, 60, 0.4, 'sawtooth', 0.07); },
    win()     { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.09, i * 0.09)); },
    click()   { tone(600, 600, 0.04, 'triangle', 0.04); },
  };
})();
