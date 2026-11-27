// Theme Shift — a light/dark puzzle-platformer for Game Off 2026 (theme: SHIFT).
(() => {
  'use strict';

  // ---------- Constants ----------
  const W = 1280, H = 720, TILE = 40, COLS = 32, ROWS = 18;
  const COLORS = {
    // Blueprint palette: light theme = whiteprint (blue on paper), dark theme = blueprint (white on blue)
    light: '#f4f7fb', ink: '#1a4579',
    primary: '#422ad5', secondary: '#f43098', accent: '#00d3bb',
  };
  const PHYS = {
    gravity: 2400, maxFall: 950,
    runSpeed: 300, groundAccel: 3200, airAccel: 2200, friction: 3600,
    jumpVel: 790, jumpCut: 0.45,
    coyote: 0.1, buffer: 0.12,
  };
  const PW = 28, PH = 36;           // player hitbox
  const SHIFT_ANIM = 0.35;          // seconds for the circular wipe
  const STEP = 1 / 120;             // fixed physics step
  const SAVE_KEY = 'themeShift.v1';

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const canvas = $('game');
  let ctx = canvas.getContext('2d');   // swappable so tools/art.js can render into other canvases
  const screens = {
    title: $('screen-title'), levels: $('screen-levels'), help: $('screen-help'),
    pause: $('screen-pause'), results: $('screen-results'),
  };
  const hud = {
    root: $('hud'), level: $('hud-level'), bar: $('hud-bar'), barFill: $('hud-bar-fill'),
    shifts: $('hud-shifts'), gems: $('hud-gems'), phase: $('hud-phase'), time: $('hud-time'),
    hint: $('hud-hint'), toast: $('toast'),
  };

  // ---------- Save data ----------
  function loadSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || { best: {} }; }
    catch { return { best: {} }; }
  }
  const save = loadSave();
  function writeSave() { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  function isUnlocked(i) { return i === 0 || !!save.best[i - 1] || !!save.best[i]; }

  // ---------- Game state ----------
  const state = {
    mode: 'title',      // title | levels | help | playing | paused | results
    levelIndex: 0,
    level: null,
    grid: null,
    dark: false,
    shifts: 0,
    gems: [],           // {x, y, taken}
    orbs: [],           // {x, y, taken} — each gives +1 shift
    bonus: 0,           // shifts gained from orbs this attempt
    introT: 0,          // level-name intro countdown
    time: 0,
    deaths: 0,
    player: null,
    shiftFx: null,      // {t, prevDark, cx, cy}
    shake: 0,
    particles: [],
    dying: 0,           // countdown while death animation plays
    won: false,
    demoT: 0,
  };

  const input = { left: false, right: false, jumpHeld: false, jumpPressed: 0 };

  // ---------- Level setup ----------
  function buildGrid(level) {
    const grid = Array.from({ length: ROWS }, () => Array(COLS).fill('.'));
    for (const [c, r, w, h, t] of level.blocks) {
      for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) {
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS) grid[y][x] = t;
      }
    }
    return grid;
  }

  let hintTimer = 0;
  function startLevel(i) {
    state.levelIndex = i;
    state.level = LEVELS[i];
    state.grid = buildGrid(state.level);
    state.time = 0;
    state.deaths = 0;
    state.introT = 1.8;
    resetAttempt();
    hud.level.textContent = `Level ${i + 1} · ${state.level.name}`;
    hud.hint.textContent = state.level.hint || '';
    hud.hint.classList.remove('faded');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hud.hint.classList.add('faded'), 9000);
    showScreen('playing');
  }

  function resetAttempt() {
    const L = state.level;
    state.dark = !!L.startDark;
    state.shifts = 0;
    state.gems = L.gems.map(([c, r]) => ({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2, taken: false }));
    state.orbs = (L.orbs || []).map(([c, r]) => ({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2, taken: false }));
    state.bonus = 0;
    Sfx.setDark(state.dark);
    const [sc, sr] = L.start;
    state.player = {
      x: sc * TILE + (TILE - PW) / 2, y: (sr + 1) * TILE - PH,
      vx: 0, vy: 0, onGround: false, coyote: 0, face: 1, squash: 0, cutDone: false,
    };
    state.shiftFx = null;
    state.dying = 0;
    state.won = false;
    input.jumpPressed = 0;
    updateHud();
  }

  // ---------- Collision helpers ----------
  function tileAt(c, r) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return '.';
    return state.grid[r][c];
  }
  function solidIn(c, r, dark) {
    if (c < 0 || c >= COLS) return true;            // side walls
    if (r < 0 || r >= ROWS) return false;           // open top, deadly bottom
    const t = state.grid[r][c];
    return t === '#' || (t === 'L' && !dark) || (t === 'D' && dark);
  }
  function rectHitsSolid(x, y, w, h, dark) {
    const c0 = Math.floor(x / TILE), c1 = Math.floor((x + w - 0.001) / TILE);
    const r0 = Math.floor(y / TILE), r1 = Math.floor((y + h - 0.001) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (solidIn(c, r, dark)) return true;
    }
    return false;
  }
  // '^' always deadly, 'a' only in the light theme, 'b' only in the dark theme
  function spikeActive(t, dark) {
    return t === '^' || (t === 'a' && !dark) || (t === 'b' && dark);
  }
  function shiftLimit() { return state.level.maxShifts + state.bonus; }
  function touchesSpikes(p) {
    const c0 = Math.floor(p.x / TILE), c1 = Math.floor((p.x + PW - 0.001) / TILE);
    const r0 = Math.floor(p.y / TILE), r1 = Math.floor((p.y + PH - 0.001) / TILE);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (!spikeActive(tileAt(c, r), state.dark)) continue;
      // spike hitbox: lower 55% of the tile, inset 6px
      const sx = c * TILE + 6, sy = r * TILE + TILE * 0.45, sw = TILE - 12, sh = TILE * 0.55;
      if (p.x < sx + sw && p.x + PW > sx && p.y < sy + sh && p.y + PH > sy) return true;
    }
    return false;
  }

  // ---------- Shift ----------
  function tryShift() {
    if (state.mode !== 'playing' || state.dying || state.won) return;
    const L = state.level, p = state.player;
    if (state.shifts >= shiftLimit()) {
      Sfx.blocked(); toast('No shifts left. Press R to restart.'); state.shake = 0.2; return;
    }
    const next = !state.dark;
    if (rectHitsSolid(p.x, p.y, PW, PH, next)) {
      Sfx.blocked(); toast('Blocked: you are inside a block of the other theme.'); state.shake = 0.2; return;
    }
    state.shiftFx = { t: 0, prevDark: state.dark, cx: p.x + PW / 2, cy: p.y + PH / 2 };
    state.dark = next;
    state.shifts++;
    Sfx.shift(next);
    Sfx.setDark(next);
    burst(p.x + PW / 2, p.y + PH / 2, 14, next ? COLORS.light : COLORS.ink, 220);
    updateHud();
  }

  // ---------- Update ----------
  function step(dt) {
    if (state.shiftFx) {
      state.shiftFx.t += dt;
      if (state.shiftFx.t >= SHIFT_ANIM) state.shiftFx = null;
    }
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
    if (state.introT > 0 && state.mode === 'playing') state.introT = Math.max(0, state.introT - dt);
    updateParticles(dt);

    if (state.mode !== 'playing') return;

    if (state.dying > 0) {
      state.dying -= dt;
      if (state.dying <= 0) resetAttempt();
      return;
    }
    if (state.won) return;

    state.time += dt;
    const p = state.player;

    // Horizontal
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) {
      p.face = dir;
      const accel = p.onGround ? PHYS.groundAccel : PHYS.airAccel;
      p.vx = approach(p.vx, dir * PHYS.runSpeed, accel * dt);
    } else {
      p.vx = approach(p.vx, 0, (p.onGround ? PHYS.friction : PHYS.airAccel * 0.5) * dt);
    }

    // Jump (buffer + coyote time + variable height)
    if (input.jumpPressed > 0) input.jumpPressed -= dt;
    p.coyote = p.onGround ? PHYS.coyote : Math.max(0, p.coyote - dt);
    if (input.jumpPressed > 0 && p.coyote > 0) {
      p.vy = -PHYS.jumpVel;
      p.onGround = false; p.coyote = 0; input.jumpPressed = 0; p.cutDone = false;
      p.squash = -0.25;
      Sfx.jump();
    }
    if (!input.jumpHeld && p.vy < 0 && !p.cutDone) { p.vy *= PHYS.jumpCut; p.cutDone = true; }

    p.vy = Math.min(PHYS.maxFall, p.vy + PHYS.gravity * dt);

    // Move X
    p.x += p.vx * dt;
    if (rectHitsSolid(p.x, p.y, PW, PH, state.dark)) {
      if (p.vx > 0) p.x = Math.floor((p.x + PW) / TILE) * TILE - PW - 0.01;
      else if (p.vx < 0) p.x = (Math.floor(p.x / TILE) + 1) * TILE + 0.01;
      p.vx = 0;
    }

    // Move Y
    const wasGround = p.onGround;
    p.y += p.vy * dt;
    p.onGround = false;
    if (rectHitsSolid(p.x, p.y, PW, PH, state.dark)) {
      if (p.vy > 0) {
        p.y = Math.floor((p.y + PH) / TILE) * TILE - PH - 0.01;
        p.onGround = true;
        if (!wasGround && p.vy > 300) {
          Sfx.land(); p.squash = 0.25;
          dust(p.x + PW / 2, p.y + PH);
        }
      } else if (p.vy < 0) {
        p.y = (Math.floor(p.y / TILE) + 1) * TILE + 0.01;
      }
      p.vy = 0;
    }
    p.squash *= Math.pow(0.0001, dt);
    p.runPhase = (p.runPhase || 0) + Math.abs(p.vx) * dt * 0.06;

    // Gems
    for (const g of state.gems) {
      if (g.taken) continue;
      if (Math.abs(p.x + PW / 2 - g.x) < 22 && Math.abs(p.y + PH / 2 - g.y) < 26) {
        g.taken = true; Sfx.gem(); burst(g.x, g.y, 16, COLORS.secondary, 200); updateHud();
      }
    }
    // Shift orbs (slightly larger pickup radius: they sit in jump arcs)
    for (const o of state.orbs) {
      if (o.taken) continue;
      if (Math.abs(p.x + PW / 2 - o.x) < 26 && Math.abs(p.y + PH / 2 - o.y) < 32) {
        o.taken = true; state.bonus++; Sfx.orb(); burst(o.x, o.y, 16, COLORS.accent, 220);
        toast('+1 shift'); hud.toast.classList.add('good'); updateHud();
      }
    }

    // Death: fall out or spikes
    if (p.y > H + 40 || touchesSpikes(p)) { die(); return; }

    // Exit
    const [ec, er] = state.level.exit;
    const ex = ec * TILE, ey = er * TILE - TILE * 0.5;
    if (p.x < ex + TILE && p.x + PW > ex && p.y < ey + TILE * 1.5 && p.y + PH > ey) win();
  }

  function approach(v, target, amount) {
    return v < target ? Math.min(target, v + amount) : Math.max(target, v - amount);
  }

  function die() {
    const p = state.player;
    state.deaths++;
    state.dying = 0.6;
    state.shake = 0.3;
    Sfx.death();
    burst(p.x + PW / 2, p.y + PH / 2, 28, COLORS.primary, 360);
  }

  function win() {
    state.won = true;
    Sfx.win();
    const L = state.level;
    const gemsTaken = state.gems.filter((g) => g.taken).length;
    const allGems = gemsTaken === state.gems.length;
    const underPar = state.shifts <= L.par;
    const stars = 1 + (allGems ? 1 : 0) + (underPar ? 1 : 0);

    const prev = save.best[state.levelIndex];
    if (!prev || stars > prev.stars || (stars === prev.stars && state.time < prev.time)) {
      save.best[state.levelIndex] = { stars, time: state.time, shifts: state.shifts };
      writeSave();
    }

    const p = state.player;
    burst(p.x + PW / 2, p.y + PH / 2, 30, COLORS.accent, 300);
    setTimeout(() => showResults({ stars, gemsTaken, allGems, underPar }), 650);
  }

  // ---------- Particles ----------
  function burst(x, y, n, color, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.3, color, size: 3 + Math.random() * 4 });
    }
  }
  function dust(x, y) {
    const color = state.dark ? COLORS.light : COLORS.ink;
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      state.particles.push({ x: x + side * 8, y: y - 2, vx: side * (60 + Math.random() * 90), vy: -40 - Math.random() * 60, life: 0.25 + Math.random() * 0.15, color, size: 3 + Math.random() * 2 });
    }
  }
  function updateParticles(dt) {
    for (const q of state.particles) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 900 * dt; }
    state.particles = state.particles.filter((q) => q.life > 0);
  }

  // ---------- Rendering ----------
  function drawBackground(dark, t) {
    ctx.fillStyle = dark ? COLORS.ink : COLORS.light;
    ctx.fillRect(0, 0, W, H);
    const rgb = dark ? '255,255,255' : '26,69,121';

    // drafting grid: fine 20px, tile 40px, major 200px
    for (let x = 0; x <= W; x += 20) {
      ctx.fillStyle = `rgba(${rgb},${x % 200 === 0 ? 0.2 : x % 40 === 0 ? 0.1 : 0.05})`;
      ctx.fillRect(x, 0, 1, H);
    }
    for (let y = 0; y <= H; y += 20) {
      ctx.fillStyle = `rgba(${rgb},${y % 200 === 0 ? 0.2 : y % 40 === 0 ? 0.1 : 0.05})`;
      ctx.fillRect(0, y, W, 1);
    }

    // construction drawing of the sun (light) or moon (dark), top right
    ctx.save();
    ctx.translate(1080, 180);
    ctx.strokeStyle = `rgba(${rgb},0.28)`; ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(-120, 0); ctx.lineTo(120, 0); ctx.moveTo(0, -120); ctx.lineTo(0, 120); ctx.stroke();
    if (dark) {
      ctx.restore();
      drawMoon(1080, 180, 62, `rgba(${rgb},0.14)`);
    } else {
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.stroke();
      ctx.rotate(t * 0.1);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath(); ctx.moveTo(66, 0); ctx.lineTo(84, 0); ctx.stroke();
      }
      ctx.restore();
    }

    // sheet frame
    ctx.strokeStyle = `rgba(${rgb},0.35)`; ctx.lineWidth = 1.5; ctx.setLineDash([]);
    ctx.strokeRect(8.5, 8.5, W - 17, H - 17);
  }

  // Technical hatching: single diagonal for theme blocks, cross-hatch for blocks solid in both themes
  function hatch(x, y, w, h, color, cross) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.5; ctx.setLineDash([]);
    ctx.beginPath();
    for (let k = -h; k < w; k += 10) {
      ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + h, y);
      if (cross) { ctx.moveTo(x + k, y); ctx.lineTo(x + k + h, y + h); }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Theme markers: sun = light-theme block, moon = dark-theme block
  function drawSun(cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color; ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, r * 0.18); ctx.lineCap = 'round'; ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawMoon(cx, cy, r, color) {
    ctx.save();
    // clip away an offset disc to leave a crescent
    ctx.beginPath();
    ctx.rect(cx - r * 2, cy - r * 2, r * 4, r * 4);
    ctx.arc(cx + r * 0.45, cy - r * 0.3, r * 0.82, 0, Math.PI * 2, true);
    ctx.clip('evenodd');
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function markerSpots(c, r, w, h) {
    const spots = [];
    if (w >= h) {
      const n = Math.max(1, Math.round(w / 3));
      for (let i = 0; i < n; i++) spots.push([(c + (i + 0.5) * w / n) * TILE, (r + h / 2) * TILE]);
    } else {
      const n = Math.max(1, Math.round(h / 3));
      for (let i = 0; i < n; i++) spots.push([(c + w / 2) * TILE, (r + (i + 0.5) * h / n) * TILE]);
    }
    return spots;
  }
  function drawMarkers(c, r, w, h, type, color) {
    for (const [mx, my] of markerSpots(c, r, w, h)) {
      if (type === 'L') drawSun(mx, my, 9, color); else drawMoon(mx, my, 8, color);
    }
  }

  function drawScene(dark, t) {
    const L = state.level;
    const solid = dark ? COLORS.light : COLORS.ink;
    const ground = dark ? COLORS.ink : COLORS.light;
    drawBackground(dark, t);

    for (const [c, r, w, h, type] of L.blocks) {
      const x = c * TILE, y = r * TILE, bw = w * TILE, bh = h * TILE;
      if (type === '^' || type === 'a' || type === 'b') { drawSpikes(x, y, w, spikeActive(type, dark), solid, type); continue; }
      const active = type === '#' || (type === 'L' && !dark) || (type === 'D' && dark);
      if (active) {
        // solid: tinted fill, hatching, heavy outline
        ctx.save();
        ctx.globalAlpha = 0.18; ctx.fillStyle = solid;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        ctx.restore();
        hatch(x + 1, y + 1, bw - 2, bh - 2, solid, type === '#');
        ctx.strokeStyle = solid; ctx.lineWidth = 2.5; ctx.setLineDash([]);
        ctx.strokeRect(x + 1.25, y + 1.25, bw - 2.5, bh - 2.5);
        if (type !== '#') {
          // sun / moon marker on a cleared disc so it reads over the hatching
          for (const [mx, my] of markerSpots(c, r, w, h)) {
            ctx.fillStyle = ground;
            ctx.beginPath(); ctx.arc(mx, my, 12, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = solid; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(mx, my, 12, 0, Math.PI * 2); ctx.stroke();
          }
          drawMarkers(c, r, w, h, type, solid);
        }
      } else {
        // ghost: thin dashed outline only
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = solid; ctx.lineWidth = 1.5; ctx.setLineDash([7, 6]);
        ctx.strokeRect(x + 2, y + 2, bw - 4, bh - 4);
        ctx.globalAlpha = 0.35;
        drawMarkers(c, r, w, h, type, solid);
        ctx.restore();
      }
    }

    // exit door
    const [ec, er] = L.exit;
    const dx = ec * TILE + 4, dy = er * TILE - TILE * 0.6, dw = TILE - 8, dh = TILE * 1.6;
    ctx.save();
    const allGems = state.gems.every((g) => g.taken);
    if (allGems) {
      // door glows once every gem is collected
      ctx.shadowColor = COLORS.accent;
      ctx.shadowBlur = 14 + Math.sin(t * 4) * 8;
    }
    const archPath = (ix, iy, iw, ih) => {
      ctx.beginPath();
      ctx.moveTo(ix, iy + ih); ctx.lineTo(ix, iy + iw / 2);
      ctx.arc(ix + iw / 2, iy + iw / 2, iw / 2, Math.PI, 0);
      ctx.lineTo(ix + iw, iy + ih); ctx.closePath();
    };
    // inner light: brighter once every gem is collected
    ctx.fillStyle = allGems ? 'rgba(0,211,187,0.45)' : (dark ? 'rgba(0,211,187,0.14)' : 'rgba(0,211,187,0.2)');
    archPath(dx, dy, dw, dh); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 4; ctx.setLineDash([]);
    archPath(dx, dy, dw, dh); ctx.stroke();
    ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
    archPath(dx + 7, dy + 8, dw - 14, dh - 8); ctx.stroke();
    ctx.globalAlpha = 1;
    // threshold step
    ctx.fillStyle = COLORS.accent;
    roundRect(dx - 5, dy + dh - 3, dw + 10, 5, 2); ctx.fill();
    if (allGems) {
      // sparkles rising inside the door
      for (let i = 0; i < 4; i++) {
        const k = (t * 0.6 + i / 4) % 1;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(dx + 6 + ((i * 7) % (dw - 12)), dy + dh - 8 - k * (dh - 16), 3, 3);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // gems: faceted diamond with a sparkle
    for (const g of state.gems) {
      if (g.taken) continue;
      const bob = Math.sin(t * 3 + g.x * 0.05) * 4;
      ctx.save();
      ctx.translate(g.x, g.y + bob);
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(11, -3); ctx.lineTo(0, 13); ctx.lineTo(-11, -3); ctx.closePath();
      ctx.fillStyle = COLORS.secondary; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(11, -3); ctx.lineTo(-11, -3); ctx.closePath();
      ctx.fillStyle = '#ff7cc0'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(11, -3); ctx.lineTo(0, 13); ctx.lineTo(0, -3); ctx.closePath();
      ctx.fillStyle = '#c81e78'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-4, -3); ctx.lineTo(0, -12); ctx.lineTo(4, -3); ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fill();
      const sp = Math.sin(t * 2.4 + g.x * 0.13);
      if (sp > 0.8) {
        const k = (sp - 0.8) * 30;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(-6 - k, -8); ctx.lineTo(-6 + k, -8); ctx.moveTo(-6, -8 - k); ctx.lineTo(-6, -8 + k); ctx.stroke();
      }
      ctx.restore();
    }

    // shift orbs: soft core, spinning dashed ring, plus sign
    for (const o of state.orbs) {
      if (o.taken) continue;
      const pulse = 1 + Math.sin(t * 5 + o.x) * 0.06;
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = dark ? 'rgba(0,211,187,0.2)' : 'rgba(0,211,187,0.24)';
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]); ctx.lineDashOffset = -t * 18;
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'round'; ctx.strokeStyle = dark ? COLORS.accent : '#00a693';
      ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke();
      ctx.restore();
    }
  }

  function drawSpikes(x, y, w, active, solid, type) {
    ctx.save();
    for (let i = 0; i < w * 2; i++) {
      const sx = x + i * (TILE / 2);
      const l = sx + 2, m = sx + TILE / 4, rr = sx + TILE / 2 - 2, top = y + TILE * 0.4, base = y + TILE;
      if (active) {
        ctx.fillStyle = COLORS.secondary;
        ctx.beginPath(); ctx.moveTo(l, base); ctx.lineTo(m, top); ctx.lineTo(rr, base); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c81e78';   // shaded right face
        ctx.beginPath(); ctx.moveTo(m, top); ctx.lineTo(rr, base); ctx.lineTo(m, base); ctx.closePath(); ctx.fill();
      } else {
        ctx.globalAlpha = 0.38; ctx.strokeStyle = solid; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(l, base); ctx.lineTo(m, top); ctx.lineTo(rr, base); ctx.closePath(); ctx.stroke();
      }
    }
    // theme spikes carry a small sun/moon on their base strip
    if (type === 'a' || type === 'b') {
      ctx.globalAlpha = active ? 0.9 : 0.35; ctx.setLineDash([]);
      const color = active ? COLORS.secondary : solid;
      for (let i = 0; i < w; i += 3) {
        const mx = x + (i + Math.min(3, w - i) / 2) * TILE, my = y + TILE * 0.18;
        if (type === 'a') drawSun(mx, my, 6, color); else drawMoon(mx, my, 6, color);
      }
    }
    ctx.restore();
  }

  function drawIntro() {
    if (state.introT <= 0 || !state.level) return;
    const a = Math.min(1, state.introT / 0.5);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = state.dark ? COLORS.light : COLORS.ink;
    ctx.textAlign = 'center';
    ctx.font = '700 18px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`LEVEL ${String(state.levelIndex + 1).padStart(2, '0')}`, W / 2, 250);
    ctx.font = '800 64px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(state.level.name, W / 2, 320);
    ctx.restore();
  }

  function drawPlayer(t) {
    const p = state.player;
    if (state.dying > 0) return;
    const s = p.squash;
    const w = PW * (1 + s), h = PH * (1 - s);
    const x = p.x + PW / 2 - w / 2, y = p.y + PH - h;
    const outline = state.dark ? COLORS.light : COLORS.ink;
    const bodyH = h - 5;

    // feet: alternate while running
    const running = p.onGround && Math.abs(p.vx) > 20;
    const ph = Math.sin(p.runPhase || 0);
    const f1 = running ? ph * 3 : 0, f2 = running ? -ph * 3 : 0;
    const lift1 = running ? Math.max(0, ph) * 2 : 0, lift2 = running ? Math.max(0, -ph) * 2 : 0;
    ctx.fillStyle = outline;
    roundRect(x + 3 + f1, y + h - 7 - lift1, 9, 7, 3); ctx.fill();
    roundRect(x + w - 12 + f2, y + h - 7 - lift2, 9, 7, 3); ctx.fill();

    // antenna: bulb is teal while shifts remain, grey when none are left
    const lean = Math.max(-5, Math.min(5, -p.vx * 0.015));
    const ax = x + w / 2, ay = y + 1;
    ctx.strokeStyle = outline; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(ax, ay - 6, ax + lean, ay - 10); ctx.stroke();
    const hasShifts = state.level && state.shifts < shiftLimit();
    ctx.fillStyle = hasShifts ? COLORS.accent : '#a1a1aa';
    ctx.beginPath(); ctx.arc(ax + lean, ay - 12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.stroke();

    // body with outline + highlight
    ctx.fillStyle = COLORS.primary;
    roundRect(x, y, w, bodyH, 9); ctx.fill();
    ctx.strokeStyle = outline; ctx.lineWidth = 2;
    roundRect(x, y, w, bodyH, 9); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(x + 5, y + 4, w * 0.38, 4, 2); ctx.fill();

    // eyes: look toward movement, blink every few seconds
    const blink = (t % 3.4) < 0.12;
    const lookX = Math.max(-1.6, Math.min(1.6, p.vx / 140)) + p.face * 0.8;
    const lookY = Math.max(-1.5, Math.min(1.5, p.vy / 450));
    const eyeH = blink ? 2 : 10, eyeY = y + bodyH * 0.3 + (blink ? 4 : 0);
    for (const ex of [x + w * 0.22, x + w * 0.56]) {
      ctx.fillStyle = '#ffffff';
      roundRect(ex + lookX, eyeY, 7, eyeH, 3); ctx.fill();
      if (!blink) {
        ctx.fillStyle = COLORS.ink;
        roundRect(ex + 2 + lookX * 1.4, eyeY + 3 + lookY * 1.4, 3, 4, 1.5); ctx.fill();
      }
    }
  }

  function drawParticles() {
    for (const q of state.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, q.life * 2));
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render(t) {
    ctx.save();
    if (state.shake > 0) {
      const m = state.shake * 20;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    if (state.level) {
      drawScene(state.dark, t);
      const fx = state.shiftFx;
      if (fx) {
        // old theme stays visible outside a growing circle centred on the player
        const k = fx.t / SHIFT_ANIM;
        const ease = 1 - Math.pow(1 - k, 3);
        const radius = ease * Math.hypot(W, H);
        ctx.save();
        ctx.beginPath();
        ctx.rect(-40, -40, W + 80, H + 80);
        ctx.arc(fx.cx, fx.cy, radius, 0, Math.PI * 2, true);
        ctx.clip('evenodd');
        drawScene(fx.prevDark, t);
        ctx.restore();
        ctx.setLineDash([]);
        ctx.strokeStyle = COLORS.secondary; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(fx.cx, fx.cy, radius, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(fx.cx, fx.cy, Math.max(0, radius - 9), 0, Math.PI * 2); ctx.stroke();
      }
      drawPlayer(t);
      drawParticles();
      drawIntro();
    }
    ctx.restore();
  }

  // ---------- HUD ----------
  function fmtTime(s) {
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  function updateHud() {
    if (!state.level) return;
    const limit = shiftLimit();
    hud.shifts.textContent = `${state.shifts} / ${limit}`;
    hud.bar.setAttribute('aria-valuemax', limit);
    hud.bar.setAttribute('aria-valuenow', state.shifts);
    hud.barFill.style.width = `${(state.shifts / limit) * 100}%`;
    hud.bar.classList.toggle('full', state.shifts >= limit);
    const taken = state.gems.filter((g) => g.taken).length;
    hud.gems.textContent = `${taken} / ${state.gems.length}`;
    hud.phase.textContent = state.dark ? 'Dark · blueprint' : 'Light · whiteprint';
    hud.phase.classList.toggle('dark', state.dark);
  }
  let toastTimer = 0;
  function toast(msg) {
    hud.toast.textContent = msg;
    hud.toast.classList.remove('good');
    hud.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hud.toast.classList.remove('show'), 1600);
  }

  // ---------- Screens ----------
  function showScreen(mode) {
    state.mode = mode;
    for (const [k, el] of Object.entries(screens)) el.hidden = k !== mode;
    hud.root.hidden = !(mode === 'playing' || mode === 'paused');
    $('touch').hidden = mode !== 'playing';
    if (mode === 'levels') renderLevelGrid();
    const first = screens[mode] && screens[mode].querySelector('button:not([disabled])');
    if (first) first.focus();
    else canvas.focus?.();
  }

  const STAR_PATH = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';
  function starSvg(on, size) {
    return on
      ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}" fill="#f43098"/></svg>`
      : `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}" fill="none" stroke="#a1a1aa" stroke-width="1.5"/></svg>`;
  }

  function renderLevelGrid() {
    const grid = $('level-grid');
    grid.innerHTML = '';
    const total = LEVELS.reduce((n, _, i) => n + (save.best[i] ? save.best[i].stars : 0), 0);
    $('total-stars').textContent = `${total} / ${LEVELS.length * 3} stars`;
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-card';
      const best = save.best[i];
      const stars = best ? best.stars : 0;
      const open = isUnlocked(i);
      b.disabled = !open;
      b.setAttribute('aria-label', `Level ${i + 1}, ${L.name}. ${open ? `${stars} of 3 stars` : 'locked'}`);
      b.innerHTML = `<span class="num">SHEET ${String(i + 1).padStart(2, '0')}</span><span class="name">${L.name}</span>` +
        `<span class="mini-stars">${[0, 1, 2].map((k) => starSvg(k < stars, 16)).join('')}</span>`;
      b.addEventListener('click', () => { Sfx.click(); startLevel(i); });
      grid.appendChild(b);
    });
  }

  function showResults({ stars, gemsTaken, allGems, underPar }) {
    const L = state.level;
    $('res-level').textContent = `Level ${state.levelIndex + 1} · ${L.name}`;
    $('res-stars').innerHTML = [0, 1, 2].map((k) => starSvg(k < stars, 48)).join('');
    $('res-stars').setAttribute('aria-label', `${stars} of 3 stars`);
    $('res-time').textContent = fmtTime(state.time);
    $('res-shifts').textContent = `${state.shifts} (par ${L.par})`;
    $('res-gems').textContent = `${gemsTaken} / ${state.gems.length}`;
    $('res-deaths').textContent = String(state.deaths);
    const tips = [];
    if (!allGems) tips.push('Collect every gem');
    if (!underPar) tips.push(`finish with ${L.par} shift${L.par === 1 ? '' : 's'} or fewer`);
    $('res-tip').textContent = tips.length ? `${tips.join(' and ')} for the full three stars.` : 'Perfect run!';
    const last = state.levelIndex === LEVELS.length - 1;
    const next = $('btn-next');
    next.textContent = last ? 'All levels done — Menu' : 'Next level';
    $('results-h').textContent = last ? 'You finished the game!' : 'Level complete';
    showScreen('results');
    next.focus();
  }

  // ---------- Actions (buttons with data-action) ----------
  function act(action) {
    Sfx.unlock();
    Sfx.startMusic();
    switch (action) {
      case 'play': {
        let i = LEVELS.findIndex((_, k) => !save.best[k]);
        if (i < 0) i = 0;
        Sfx.click(); startLevel(i); break;
      }
      case 'levels': Sfx.click(); showScreen('levels'); break;
      case 'help': Sfx.click(); showScreen('help'); break;
      case 'title': Sfx.click(); showScreen('title'); break;
      case 'resume': Sfx.click(); showScreen('playing'); break;
      case 'restart': Sfx.click(); startLevel(state.levelIndex); break;
      case 'next':
        Sfx.click();
        if (state.levelIndex < LEVELS.length - 1) startLevel(state.levelIndex + 1);
        else showScreen('title');
        break;
      case 'mute': {
        const m = Sfx.toggleMute();
        $('btn-mute').textContent = `Sound: ${m ? 'off' : 'on'}`;
        break;
      }
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b) act(b.dataset.action);
  });
  $('btn-mute').textContent = `Sound: ${Sfx.muted ? 'off' : 'on'}`;
  $('btn-pause').addEventListener('click', () => { if (state.mode === 'playing') showScreen('paused'); });
  $('btn-shift').addEventListener('click', (e) => { Sfx.unlock(); tryShift(); e.currentTarget.blur(); });

  // ---------- Touch controls (shown on touch screens via CSS) ----------
  function bindHold(id, on, off) {
    const el = $(id);
    const down = (e) => { e.preventDefault(); Sfx.unlock(); el.setPointerCapture?.(e.pointerId); on(); el.classList.add('pressed'); };
    const up = (e) => { e.preventDefault(); off(); el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindHold('t-left', () => { input.left = true; }, () => { input.left = false; });
  bindHold('t-right', () => { input.right = true; }, () => { input.right = false; });
  bindHold('t-jump', () => { input.jumpPressed = PHYS.buffer; input.jumpHeld = true; }, () => { input.jumpHeld = false; });
  bindHold('t-shift', () => tryShift(), () => {});

  // ---------- Keyboard ----------
  const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);
  window.addEventListener('keydown', (e) => {
    if (state.mode === 'playing') {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      switch (e.code) {
        case 'ArrowLeft': case 'KeyA': input.left = true; break;
        case 'ArrowRight': case 'KeyD': input.right = true; break;
        case 'ArrowUp': case 'KeyW': case 'Space':
          if (!e.repeat) input.jumpPressed = PHYS.buffer;
          input.jumpHeld = true; break;
        case 'ShiftLeft': case 'ShiftRight':
          if (!e.repeat) { Sfx.unlock(); Sfx.startMusic(); tryShift(); } break;
        case 'KeyR': if (!e.repeat) startLevel(state.levelIndex); break;
        case 'Escape': case 'KeyP': showScreen('paused'); break;
      }
    } else if (state.mode === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
      showScreen('playing');
    } else if (e.code === 'Escape' && (state.mode === 'levels' || state.mode === 'help')) {
      showScreen('title');
    }
  });
  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': input.left = false; break;
      case 'ArrowRight': case 'KeyD': input.right = false; break;
      case 'ArrowUp': case 'KeyW': case 'Space': input.jumpHeld = false; break;
    }
  });
  window.addEventListener('blur', () => {
    input.left = input.right = input.jumpHeld = false;
    if (state.mode === 'playing') showScreen('paused');
    Sfx.suspend();                       // no music while the window is in the background
  });
  window.addEventListener('focus', () => Sfx.resume());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) Sfx.suspend(); else if (document.hasFocus()) Sfx.resume();
  });

  // ---------- Scale stage to window ----------
  function fit() {
    // visualViewport = what is actually on screen (innerWidth can report a widened layout viewport on phones)
    const vw = window.visualViewport ? window.visualViewport.width : document.documentElement.clientWidth;
    const vh = window.visualViewport ? window.visualViewport.height : document.documentElement.clientHeight;
    // touch screens: keep 2 x 120px gutters free for the on-screen controls
    const reserve = window.matchMedia('(pointer: coarse)').matches ? 240 : 0;
    const s = Math.min(Math.max(vw - reserve, vw * 0.6) / W, vh / H);
    stage.style.transform = `scale(${s}) translate(-50%, -50%)`;
  }
  window.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  fit();

  // ---------- Main loop ----------
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    if (state.mode === 'playing' && state.level) hud.time.textContent = fmtTime(state.time);
    render(now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  showScreen('title');

  // Exposed for automated play-testing only.
  window.__themeShift = {
    state, startLevel, tryShift, input, LEVELS,
    simulate(seconds) { const n = Math.round(seconds / STEP); for (let i = 0; i < n; i++) step(STEP); },
    // drawing hooks for tools/art.js (store art generation)
    setCtx(c) { ctx = c; }, getCtx() { return ctx; }, mainCtx: canvas.getContext('2d'),
    render, drawPlayer, drawSun, drawMoon, drawSpikes, roundRect, hatch, COLORS, W, H, TILE,
  };

  // Store-art generator: only loads when the page is opened with ?art (local dev only)
  if (/[?&]art\b/.test(location.search)) {
    const s = document.createElement('script');
    s.src = 'tools/art.js';
    document.body.appendChild(s);
  }
})();
