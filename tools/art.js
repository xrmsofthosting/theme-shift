// Store-art generator for itch.io. Loaded by game.js only when the page URL has ?art.
// Renders a 630x500 cover and four 1280x720 captioned screenshots with the game's own
// drawing code, then POSTs them to the local dev server (tools/serve.mjs), which saves
// them to ./itch/. Not part of the shipped game.
(async () => {
  const G = window.__themeShift, S = G.state, I = G.input, C = G.COLORS;
  await document.fonts.ready;
  await Promise.allSettled([
    document.fonts.load('800 80px "JetBrains Mono"'),
    document.fonts.load('700 20px "JetBrains Mono"'),
    document.fonts.load('600 20px Inter'),
  ]);

  // ---------- helpers (same scripted moves as the play-tests) ----------
  const cx = () => S.player.x + 14;
  const stop = () => { I.right = I.left = false; };
  function walkTo(px) {
    const r = px > cx(); I.right = r; I.left = !r;
    for (let i = 0; i < 900; i++) { G.simulate(1 / 120); if (S.dying || S.won) break; if (r ? cx() >= px : cx() <= px) break; }
    stop();
  }
  function hop(edgeX, landX, shiftAt = null) {
    walkTo(edgeX); const r = landX > cx(); I.right = r; I.left = !r; I.jumpPressed = 0.12; I.jumpHeld = true;
    let t = 0, shifted = shiftAt == null;
    for (let i = 0; i < 360; i++) {
      G.simulate(1 / 120); t += 1 / 120;
      if (t > 0.4) I.jumpHeld = false;
      if (!shifted && t >= shiftAt) { G.tryShift(); shifted = true; }
      if (r ? cx() >= landX : cx() <= landX) stop();
      if (t > 0.1 && (S.player.onGround || S.dying || S.won)) break;
    }
    stop(); G.simulate(0.15);
  }
  function jumpFor(seconds, dir) {
    I.right = dir > 0; I.left = dir < 0; I.jumpPressed = 0.12; I.jumpHeld = true;
    G.simulate(seconds); I.jumpHeld = false; stop();
  }
  function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // Render the current game state into a fresh 1280x720 canvas, with a caption.
  function shot(caption, t) {
    const cv = canvasOf(G.W, G.H);
    const c = cv.getContext('2d');
    G.setCtx(c);
    S.introT = 0;
    G.render(t);
    // caption pill, top-left: brand indigo reads on both themes; wordmark inside it
    // blueprint title-block caption: deep blue panel, white 2px rule, hard shadow
    c.font = '800 36px "JetBrains Mono", monospace';
    const tw = c.measureText(caption).width;
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(44, 40, tw + 60, 108);
    c.fillStyle = '#12345e'; c.fillRect(36, 32, tw + 60, 108);
    c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.strokeRect(37, 33, tw + 58, 106);
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#ffffff';
    c.fillText(caption, 66, 88);
    c.font = '700 15px "JetBrains Mono", monospace';
    c.fillStyle = 'rgba(255,255,255,0.78)';
    c.fillText('THEME SHIFT · GAME OFF 2026', 68, 118);
    G.setCtx(G.mainCtx);
    return cv;
  }

  // ---------- screenshots ----------
  const shots = [];

  // 1. Spike Pit, mid-shift: jumping off a light stone and shifting in the air,
  //    the wipe spreading out from the player
  G.startLevel(3);
  hop(300, 385);
  walkTo(420); jumpFor(0.14, 1);
  G.tryShift();
  S.shiftFx.t = 0.07;
  shots.push(['screenshot-1-flip.png', shot('One key flips the whole world', 1.0)]);
  S.shiftFx = null;

  // 2. Tower in the dark theme, mid-air on the way up
  G.startLevel(8);
  hop(100, 220); hop(305, 430, 0.15); hop(375, 260, 0.15); hop(305, 430, 0.15);
  walkTo(372); jumpFor(0.2, -1);
  shots.push(['screenshot-2-tower.png', shot('Shift in mid-air to climb', 2.0)]);

  // 3. Orb Run, light theme, jumping toward an orb
  G.startLevel(10);
  G.tryShift(); hop(140, 240); hop(265, 440, 0.12);
  S.shiftFx = null;
  walkTo(462); jumpFor(0.16, 1);
  shots.push(['screenshot-3-orbs.png', shot('Grab orbs for extra shifts', 3.0)]);

  // 4. Light Thorns in the dark theme: the light spikes are harmless dashes
  G.startLevel(6);
  G.tryShift(); S.shiftFx = null;
  walkTo(470);
  shots.push(['screenshot-4-thorns.png', shot('Some dangers only exist in one theme', 4.0)]);

  // ---------- cover (630 x 500) ----------
  function cover() {
    const CW = 630, CH = 500;
    const cv = canvasOf(CW, CH);
    const c = cv.getContext('2d');
    G.setCtx(c);
    const t = 1.3;
    // split background: light left, dark right, diagonal seam
    c.fillStyle = C.ink; c.fillRect(0, 0, CW, CH);
    c.fillStyle = C.light;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(372, 0); c.lineTo(258, CH); c.lineTo(0, CH); c.closePath(); c.fill();
    // drafting grid on each half (blue lines on paper, white lines on blueprint)
    const seam = (y) => 372 - (y / CH) * 114;
    for (const [rgb, side] of [['26,69,121', 'left'], ['255,255,255', 'right']]) {
      c.save();
      c.beginPath();
      if (side === 'left') { c.moveTo(0, 0); c.lineTo(372, 0); c.lineTo(258, CH); c.lineTo(0, CH); }
      else { c.moveTo(372, 0); c.lineTo(CW, 0); c.lineTo(CW, CH); c.lineTo(258, CH); }
      c.closePath(); c.clip();
      for (let x = 0; x <= CW; x += 20) { c.fillStyle = `rgba(${rgb},${x % 100 === 0 ? 0.18 : 0.06})`; c.fillRect(x, 0, 1, CH); }
      for (let y = 0; y <= CH; y += 20) { c.fillStyle = `rgba(${rgb},${y % 100 === 0 ? 0.18 : 0.06})`; c.fillRect(0, y, CW, 1); }
      c.restore();
    }
    void seam;
    // construction moon, top right
    c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = 1.5; c.setLineDash([5, 5]);
    c.beginPath(); c.arc(570, 66, 44, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(512, 66); c.lineTo(628, 66); c.moveTo(570, 10); c.lineTo(570, 122); c.stroke();
    G.drawMoon(570, 66, 30, 'rgba(255,255,255,0.18)');
    // sheet frame
    c.strokeStyle = 'rgba(26,69,121,0.4)'; c.strokeRect(6.5, 6.5, CW - 13, CH - 13);

    // title
    c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    c.font = '700 13px "JetBrains Mono", monospace';
    c.fillStyle = C.ink;
    c.fillText('GAME OFF 2026 · THEME: SHIFT', 30, 42);
    c.font = '800 80px "JetBrains Mono", monospace';
    c.strokeStyle = C.ink; c.lineWidth = 2.5; c.strokeText('THEME', 26, 132);
    c.textAlign = 'right'; c.fillStyle = C.light; c.fillText('SHIFT', 606, 222);
    c.textAlign = 'left';

    // light-side platforms (sun = light theme)
    // blueprint-style solid block: tint + hatching + heavy outline, marker on a cleared disc
    const solidBlock = (x, y, w, h, col, ground, marker) => {
      c.save(); c.globalAlpha = 0.18; c.fillStyle = col; c.fillRect(x, y, w, h); c.restore();
      G.hatch(x, y, w, h, col, false);
      c.strokeStyle = col; c.lineWidth = 2.5; c.setLineDash([]); c.strokeRect(x, y, w, h);
      for (const mx of [x + w * 0.25, x + w * 0.75]) {
        c.fillStyle = ground; c.beginPath(); c.arc(mx, y + h / 2, 12, 0, Math.PI * 2); c.fill();
        c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.arc(mx, y + h / 2, 12, 0, Math.PI * 2); c.stroke();
        if (marker === 'sun') G.drawSun(mx, y + h / 2, 9, col); else G.drawMoon(mx, y + h / 2, 8, col);
      }
    };
    const ghostBlock = (x, y, w, h, col, marker) => {
      c.save(); c.globalAlpha = 0.45; c.strokeStyle = col; c.lineWidth = 1.5; c.setLineDash([7, 6]);
      c.strokeRect(x, y, w, h); c.globalAlpha = 0.35;
      if (marker === 'sun') G.drawSun(x + w / 2, y + h / 2, 9, col); else G.drawMoon(x + w / 2, y + h / 2, 8, col);
      c.restore();
    };
    solidBlock(34, 392, 190, 30, C.ink, C.light, 'sun');
    ghostBlock(100, 300, 120, 28, C.ink, 'moon');

    // dark-side platforms (moon = dark theme) and the door
    solidBlock(392, 380, 206, 30, C.light, C.ink, 'moon');
    ghostBlock(418, 288, 110, 28, C.light, 'sun');
    const dx = 552, dy = 316, dw = 34, dh = 64;
    c.save();
    c.shadowColor = C.accent; c.shadowBlur = 18;
    c.fillStyle = 'rgba(0,211,187,0.4)';
    c.beginPath(); c.moveTo(dx, dy + dh); c.lineTo(dx, dy + dw / 2); c.arc(dx + dw / 2, dy + dw / 2, dw / 2, Math.PI, 0); c.lineTo(dx + dw, dy + dh); c.closePath();
    c.fill(); c.shadowBlur = 0; c.strokeStyle = C.accent; c.lineWidth = 4; c.stroke();
    c.restore();

    // spikes along the bottom
    for (let x = 0; x < CW; x += 40 * 4) G.drawSpikes(x, CH - 40, 4, true, C.ink, '^');

    // gem (light side) and orb (dark side)
    c.save(); c.translate(250, 248); c.scale(1.6, 1.6);
    c.beginPath(); c.moveTo(0, -12); c.lineTo(11, -3); c.lineTo(0, 13); c.lineTo(-11, -3); c.closePath(); c.fillStyle = C.secondary; c.fill();
    c.beginPath(); c.moveTo(0, -12); c.lineTo(11, -3); c.lineTo(-11, -3); c.closePath(); c.fillStyle = '#ff7cc0'; c.fill();
    c.beginPath(); c.moveTo(11, -3); c.lineTo(0, 13); c.lineTo(0, -3); c.closePath(); c.fillStyle = '#c81e78'; c.fill();
    c.restore();
    c.save(); c.translate(470, 252); c.scale(1.5, 1.5);
    c.fillStyle = 'rgba(0,211,187,0.22)'; c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); c.fill();
    c.strokeStyle = C.accent; c.lineWidth = 3; c.setLineDash([6, 4]); c.beginPath(); c.arc(0, 0, 14, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]); c.lineCap = 'round';
    c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); c.moveTo(0, -5); c.lineTo(0, 5); c.stroke();
    c.restore();

    // shift rings around the hero
    const hx = 330, hy = 318;
    c.setLineDash([]);
    c.strokeStyle = C.secondary; c.lineWidth = 6; c.beginPath(); c.arc(hx, hy, 92, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = C.accent; c.lineWidth = 3; c.beginPath(); c.arc(hx, hy, 80, 0, Math.PI * 2); c.stroke();

    // hero: the real player drawing at 3x, mid-jump
    const saved = { player: S.player, dark: S.dark };
    S.dark = false;
    S.player = { x: 0, y: 0, vx: 140, vy: -260, face: 1, squash: -0.08, onGround: false, runPhase: 0 };
    c.save(); c.translate(hx - 14 * 3, hy - 18 * 3 - 6); c.scale(3, 3);
    G.drawPlayer(t);
    c.restore();
    S.player = saved.player; S.dark = saved.dark;

    G.setCtx(G.mainCtx);
    return cv;
  }
  const all = [['cover.png', cover()], ...shots];

  // ---------- save + show ----------
  const results = [];
  for (const [name, cv] of all) {
    const r = await fetch('/__save?name=' + name, { method: 'POST', body: cv.toDataURL('image/png') });
    results.push(`${name}: ${r.status} ${cv.width}x${cv.height}`);
  }
  const gallery = document.createElement('div');
  gallery.id = 'art-gallery';
  gallery.style.cssText = 'position:fixed;inset:0;z-index:99;background:#0f1318;display:flex;align-items:center;justify-content:center';
  const img = document.createElement('img');
  img.style.cssText = 'max-width:100%;max-height:100%';
  gallery.appendChild(img);
  document.body.appendChild(gallery);
  window.__art = {
    results,
    names: all.map(([n]) => n),
    show(i) { img.src = all[i][1].toDataURL('image/png'); return all[i][0]; },
  };
  window.__art.show(0);
  console.log('[art] ' + results.join(' | '));
})();
