"use strict";
// Port of "Desktop Games" ((c) Ing. Miroslav Nemecek, www.gemtree.com, freeware, 2000) and of its
// Christmas version, "Desktop Games Christmassy". The two differ in their pictures (assets/ and
// assets/christmas/) and in the few rules marked CHRISTMAS below; the sounds are the same.
//
// The logic, numbers and random ranges follow the original program. Its conventions are kept:
//   * positions are in cells of 32 px, x to the right and y UP from the bottom of the screen;
//   * sprites and pictures are placed by their bottom-left corner;
//   * the program runs in steps of 55 ms.
// Only the drawing differs: tools and flying things are redrawn every display frame, between steps.
(() => {
  const CELL = 32, STEP = 55, MAX_BULLETS = 200, DARKEN = 44;
  const { name: appName, christmas: CHRISTMAS, art, sheet: sheetURL, sounds: soundData } = window.ASSETS;
  // The Mac or the Windows app around this page, if there is one. Both take postMessage("ready" or "quit").
  const windowsApp = window.chrome && window.chrome.webview;
  const native = windowsApp || (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.app);
  const $ = id => document.getElementById(id);
  const desk = $("desk"), fx = $("fx");
  const deskCtx = desk.getContext("2d", { alpha: false, willReadFrequently: true });
  const fxCtx = fx.getContext("2d");
  const rnd = (n = 1) => Math.random() * n;
  const pick = n => Math.floor(Math.random() * n);
  const sleep = ms => new Promise(done => setTimeout(done, ms));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // ------------------------------------------------------------------ sprite, picture, sound numbers
  const SP = { menuCursor: 2, hammer: 5, hammerHit: 6, shard: 7, saw: 12, sawing: 13, splinter: 14,
    gun: 19, gunFiring: 20, gunHit: 21, shell: 22, thrower: 23, flame: 24, fire: 25, painter: 26,
    paint: 27, phaser: 35, phaserFiring: 36, stamp: 37, stampDown: 38, hand: 39, handDown: 40,
    termite: 41, washer: 42, washing: 43 };
  const BG = { intro: 1, menu: 5, crack: 6, bullet: 14, burn: 18, blot: 22, phaser: 27, yearStamp: 48, deadTermite: 49 };
  const STAMPS = [37, 38, 40, 42, 43, 44, 45, 46, 47, 48];     // English versions of 39 and 41
  const SND = { smash: 0, sawIdle: 8, sawCut: 9, gun: 10, gunEcho: 11, shell: 12, fire: 21,
    flameStart: 22, flame: 23, flameEnd: 24, paintShot: 25, paintHit: 26, phaser: 27, stamp: 28,
    termite: 29, squish: 30, wash: 31 };
  const HIT = 1, SHELL = 2, DEBRIS = 3, FLAME = 4, FIRE = 5, PAINT = 6, TERMITE = 7;

  // ------------------------------------------------------------------ desktop (a plain pixel buffer)
  let W = 0, H = 0, scale = 1;            // size in CSS px, and device px per CSS px
  let pixels, original, pw = 0, ph = 0;   // damaged and untouched desktop, size in device px
  let source = null, sourceIsSample = false;
  let dirty = null;
  let sheet, sheetPx, blotMasks;

  const mapW = () => W / CELL, mapH = () => H / CELL;

  function layout() {
    W = window.innerWidth; H = window.innerHeight; scale = window.devicePixelRatio || 1;
    pw = Math.round(W * scale); ph = Math.round(H * scale);
    for (const c of [desk, fx]) { c.width = pw; c.height = ph; }
  }

  function loadDesktop() {
    if (sourceIsSample || !source) { source = sampleDesktop(); sourceIsSample = true; }
    deskCtx.imageSmoothingQuality = "high";
    deskCtx.drawImage(source, 0, 0, pw, ph);
    pixels = deskCtx.getImageData(0, 0, pw, ph);
    original = new Uint8ClampedArray(pixels.data);
    dirty = null;
  }

  // The window changed size (browser leaving full screen): keep the damage done so far.
  function relayout() {
    if (state === "start" || (window.innerWidth === W && window.innerHeight === H && window.devicePixelRatio === scale)) return;
    flushDesktop();
    const before = document.createElement("canvas");
    before.width = pw; before.height = ph;
    before.getContext("2d").drawImage(desk, 0, 0);
    layout(); loadDesktop();
    deskCtx.drawImage(before, 0, 0, pw, ph);
    pixels = deskCtx.getImageData(0, 0, pw, ph);
  }

  function touch(x0, y0, x1, y1) {
    if (x1 <= x0 || y1 <= y0) return;
    if (!dirty) dirty = [x0, y0, x1, y1];
    else dirty = [Math.min(dirty[0], x0), Math.min(dirty[1], y0), Math.max(dirty[2], x1), Math.max(dirty[3], y1)];
  }

  function flushDesktop() {
    if (!dirty) return;
    const [x0, y0, x1, y1] = dirty;
    deskCtx.putImageData(pixels, 0, 0, x0, y0, x1 - x0, y1 - y0);
    dirty = null;
  }

  // Draw picture `bg` into the desktop. Translucent pixels darken what is below by one shade.
  function stampPicture(bg, x, y, paintColor) {
    const [sx, sy, w, h] = art.rects[art.backgrounds[bg]];
    const left = Math.round(x * CELL * scale), top = Math.round((H - y * CELL - h) * scale);
    const dw = Math.round(w * scale), dh = Math.round(h * scale), SW = sheet.width;
    const x0 = Math.max(0, left), x1 = Math.min(pw, left + dw);
    const y0 = Math.max(0, top), y1 = Math.min(ph, top + dh);
    const d = pixels.data, mask = paintColor && blotMasks[bg];
    for (let py = y0; py < y1; py++) {
      const v = Math.min(h - 1, (py - top) / scale | 0);
      for (let px = x0; px < x1; px++) {
        const u = Math.min(w - 1, (px - left) / scale | 0);
        const s = ((sy + v) * SW + sx + u) * 4, a = sheetPx[s + 3];
        if (!a) continue;
        const t = (py * pw + px) * 4;
        if (a < 255) {
          const m = Math.max(d[t], d[t + 1], d[t + 2]), f = m > DARKEN ? (m - DARKEN) / m : 0;
          d[t] *= f; d[t + 1] *= f; d[t + 2] *= f;
        } else if (mask && mask[v * w + u]) {
          d[t] = paintColor[0]; d[t + 1] = paintColor[1]; d[t + 2] = paintColor[2];
        } else {
          d[t] = sheetPx[s]; d[t + 1] = sheetPx[s + 1]; d[t + 2] = sheetPx[s + 2];
        }
      }
    }
    touch(x0, y0, x1, y1);
  }

  // Black line with round ends; a zero-length line is a dot.
  function blackLine(xa, ya, xb, yb, width) {
    const ax = xa * CELL * scale, ay = (H - ya * CELL) * scale, bx = xb * CELL * scale, by = (H - yb * CELL) * scale;
    const r = Math.max(.75, width * scale / 2), dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const x0 = clamp(Math.floor(Math.min(ax, bx) - r), 0, pw), x1 = clamp(Math.ceil(Math.max(ax, bx) + r), 0, pw);
    const y0 = clamp(Math.floor(Math.min(ay, by) - r), 0, ph), y1 = clamp(Math.ceil(Math.max(ay, by) + r), 0, ph);
    const d = pixels.data;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const qx = x + .5 - ax, qy = y + .5 - ay, k = len2 ? clamp((qx * dx + qy * dy) / len2, 0, 1) : 0;
      if ((qx - k * dx) ** 2 + (qy - k * dy) ** 2 > r * r) continue;
      const t = (y * pw + x) * 4;
      d[t] = d[t + 1] = d[t + 2] = 0;
    }
    touch(x0, y0, x1, y1);
  }

  function brightness(x, y) {
    const px = clamp(Math.floor(x * CELL * scale), 0, pw - 1), py = clamp(Math.floor((H - y * CELL) * scale), 0, ph - 1);
    const t = (py * pw + px) * 4, d = pixels.data;
    return (d[t] + d[t + 1] + d[t + 2]) / 256 / 3;
  }

  // Put back one rectangle of the untouched desktop, centred on the mouse.
  function restore(w, h) {
    w += rnd(.4) - .2; h += rnd(.4) - .2;
    const cx = mouse.x * CELL * scale, cy = (H - mouse.y * CELL) * scale, rw = w * CELL * scale / 2, rh = h * CELL * scale / 2;
    const x0 = clamp(Math.round(cx - rw), 0, pw), x1 = clamp(Math.round(cx + rw), 0, pw);
    const y0 = clamp(Math.round(cy - rh), 0, ph), y1 = clamp(Math.round(cy + rh), 0, ph);
    for (let y = y0; y < y1; y++) {
      const a = (y * pw + x0) * 4, b = (y * pw + x1) * 4;
      pixels.data.set(original.subarray(a, b), a);
    }
    touch(x0, y0, x1, y1);
  }

  // ------------------------------------------------------------------ sound
  let audio = null;
  const buffers = {}, playing = {};

  function startAudio() {
    if (audio) { audio.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = new AC();
    for (const id in soundData) {
      const bytes = Uint8Array.from(atob(soundData[id]), c => c.charCodeAt(0));
      audio.decodeAudioData(bytes.buffer, b => { buffers[id] = b; }, () => {});
    }
  }

  // keep: leave the sound alone if it is already playing, instead of restarting it
  function play(id, { volume = 1, pan = 0, loop = false, keep = false } = {}) {
    if (!audio || !buffers[id]) return;
    if (playing[id]) {
      if (keep) { playing[id].loop = loop; return; }
      stop(id);
    }
    const node = audio.createBufferSource(), gain = audio.createGain();
    node.buffer = buffers[id]; node.loop = loop; gain.gain.value = volume;
    let out = gain;
    if (audio.createStereoPanner) {
      const p = audio.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1); gain.connect(p); out = p;
    }
    node.connect(gain); out.connect(audio.destination);
    node.onended = () => { if (playing[id] === node) delete playing[id]; };
    node.start(); playing[id] = node;
  }
  function stop(id) { const n = playing[id]; if (n) { delete playing[id]; n.stop(); } }
  function stopAll() { for (const id in playing) stop(id); }

  // ------------------------------------------------------------------ input
  const mouse = { x: 0, y: 0, down: false, pressed: false, left: false, right: false };
  // `left`/`right` are click events, used up when read. `pressed` keeps a click that is shorter
  // than one 55 ms step (a trackpad tap) from being missed.
  const held = () => mouse.down || mouse.pressed;
  const take = name => { const v = mouse[name]; mouse[name] = false; return v; };
  // A new press, even if the button came up and went down again within one step.
  const freshPress = () => take("left") || !wasHeld;
  const pan = () => (mouse.x / mapW() - .5) * 1.4;

  function moveMouse(e) { mouse.x = e.clientX / CELL; mouse.y = (H - e.clientY) / CELL; }

  // ------------------------------------------------------------------ moving sprites
  // ox/oy: position one step ago, for smooth drawing. tx/ty: where the sprite is walking to.
  const makeSprite = () => ({ vis: false, sp: 0, type: 0, x: 0, y: 0, ox: 0, oy: 0, tx: 0, ty: 0, vx: 0, vy: 0, phase: 0, wait: 0, dir: 0 });
  const bullets = Array.from({ length: MAX_BULLETS }, makeSprite);
  const tool = makeSprite();
  let nextBullet = 0;

  const moving = b => b.x !== b.tx || b.y !== b.ty;

  // A visible sprite with a speed walks to its new place; any other one jumps there.
  function moveTo(b, x, y) {
    b.tx = x; b.ty = y;
    if (!b.vis || !art.sprites[b.sp].steps) { b.x = x; b.y = y; }
  }

  function animate(b) {
    const s = art.sprites[b.sp];
    if (++b.wait < s.ticks) return;
    b.wait = 0;
    const walk = moving(b);
    if (walk) {
      const dx = b.tx - b.x, dy = b.ty - b.y, dist = Math.hypot(dx, dy), step = 1 / s.steps;
      b.dir = Math.atan2(dy, dx);
      if (dist <= step) { b.x = b.tx; b.y = b.ty; }
      else { b.x += dx / dist * step; b.y += dy / dist * step; }
    }
    // Frames 0..still-1 are for standing, the rest (if any) for walking.
    const walking = walk && s.phases > s.still, lo = walking ? s.still : 0, hi = walking ? s.phases : s.still;
    b.phase = b.phase < lo || b.phase + 1 >= hi ? lo : b.phase + 1;
  }

  function newBullet(type, sp) {
    let i = nextBullet;
    for (let n = 0; n < MAX_BULLETS && bullets[i].vis; n++) i = (i + 1) % MAX_BULLETS;
    nextBullet = (i + 1) % MAX_BULLETS;
    return Object.assign(bullets[i], { vis: false, type, sp, vx: 0, vy: 0, phase: 1, wait: 0 });
  }
  function show(b, x, y) { b.x = b.tx = b.ox = x; b.y = b.ty = b.oy = y; b.vis = true; }

  function killTermites(x, y) {
    for (const b of bullets) {
      if (b.vis && b.type === TERMITE && Math.abs(x - b.x - .5) < 1.5 && Math.abs(y - b.y - .5) < 1.5) {
        stampPicture(BG.deadTermite, b.x, b.y);
        b.vis = false;
        play(SND.squish, { volume: 2 });
      }
    }
  }

  function flyBullets() {
    let burning = false, termites = false;
    for (const b of bullets) {
      if (!b.vis) continue;
      switch (b.type) {
        case HIT:
          if (b.phase === 0) b.vis = false;
          break;
        case SHELL:
        case DEBRIS:
          moveTo(b, b.x + b.vx, b.y + b.vy);
          b.vy -= .2;
          if (b.y < 0) {
            b.vis = false;
            if (b.type === SHELL) play(SND.shell + pick(9), { volume: .5, pan: (b.x / mapW() - .7) * 4 });
          }
          break;
        case FLAME:
          if (b.phase === 0) {
            b.sp = SP.fire; b.type = FIRE;
            moveTo(b, b.x + rnd(8) - 4, b.y + rnd(8) - 4);
          }
          break;
        case FIRE:
          stampPicture(BG.burn + pick(4), b.x + rnd() - .5, b.y + rnd() - .5);
          killTermites(b.x - .75, b.y - .75);
          if (moving(b)) burning = true; else b.vis = false;
          break;
        case PAINT:
          if (b.phase === 0) {
            play(SND.paintHit, { pan: (b.x / mapW() - .5) * 4 });
            stampPicture(BG.blot + pick(5), b.x - 1, b.y - 1, art.paint[b.sp - SP.paint]);
            killTermites(b.x + 1, b.y + 1);
            b.vis = false;
          }
          break;
        case TERMITE:
          termites = true;
          if (!CHRISTMAS) blackLine(b.x + .5, b.y + .5, b.x + .5, b.y + .5, 5);
          else if (moving(b)) {                                // goblins only leave footprints
            const x = b.x + .4 + rnd(.1), y = b.y + .25 + rnd(.2);
            blackLine(x, y, x, y, 2);
          }
          if (rnd() < .05) moveTo(b, clamp(b.x - .5 + rnd(), 0, mapW() - 1), clamp(b.y - .5 + rnd(), 0, mapH() - 1));
          break;
      }
    }
    if (burning) play(SND.fire, { loop: true, keep: true }); else stop(SND.fire);
    if (termites) play(SND.termite, { volume: .2, loop: true, keep: true }); else stop(SND.termite);
  }

  function throwDebris(sp, x, y) {
    const b = newBullet(DEBRIS, sp + pick(5));
    b.vx = rnd(2) - 1; b.vy = rnd(2) - 1;
    show(b, x + rnd() - .5, y + rnd() - .5);
  }

  // ------------------------------------------------------------------ the nine tools
  // at: where the tool sprite sits relative to the mouse. step: one 55 ms step.
  let wasHeld = false, counter = 0, sawX = 0, sawY = 0;

  const TOOLS = [
    { // 1: hammer
      sprite: SP.hammer, at: [0, -4.66],
      step() {
        if (!held()) { tool.sp = SP.hammer; wasHeld = false; return; }
        tool.sp = SP.hammerHit;
        if (freshPress()) {
          killTermites(mouse.x, mouse.y);
          let light = 0;                     // brighter places break louder and into more pieces
          for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) light += brightness(mouse.x - .5 + i / 10, mouse.y - .5 + j / 10);
          stopAll();
          play(SND.smash + Math.min(7, Math.floor(light / 121 * 8)), { volume: 2, pan: pan() });
          stampPicture(BG.crack + pick(8), mouse.x - 1 - (rnd() - .5) * .2, mouse.y - 1 - (rnd() - .5) * .2);
          for (let n = Math.floor(light / 5); n > 0; n--) throwDebris(SP.shard, mouse.x, mouse.y);
        }
        wasHeld = true;
      }
    },
    { // 2: chain-saw
      sprite: SP.saw, at: [-3, -3],
      step() {
        if (!held()) {
          tool.sp = SP.saw;
          if (wasHeld) stopAll();
          play(SND.sawIdle, { pan: pan(), loop: true, keep: true });
          wasHeld = false;
          return;
        }
        tool.sp = SP.sawing;
        killTermites(mouse.x, mouse.y);
        if (!wasHeld) { stopAll(); sawX = mouse.x; sawY = mouse.y; }
        wasHeld = true;
        blackLine(sawX, sawY, mouse.x, mouse.y, 2);
        const dist = Math.hypot(mouse.x - sawX, mouse.y - sawY);
        if (dist > .05) tool.dir = Math.atan2(mouse.y - sawY, mouse.x - sawX);
        for (let n = Math.floor(dist * 7); n > 0; n--) throwDebris(SP.splinter, mouse.x, mouse.y);
        sawX = mouse.x; sawY = mouse.y;
        play(SND.sawCut, { volume: 2, pan: pan(), loop: true, keep: true });
      }
    },
    { // 3: machine gun
      sprite: SP.gun, at: [0, -6],
      step() {
        if (!held()) {
          tool.sp = SP.gun;
          if (wasHeld) { stopAll(); play(SND.gunEcho); }
          wasHeld = false;
          return;
        }
        tool.sp = SP.gunFiring;
        if (!wasHeld) stopAll();
        wasHeld = true;
        play(SND.gun, { pan: pan(), loop: true, keep: true });
        killTermites(mouse.x, mouse.y);
        const x = mouse.x + rnd(.5) - .5, y = mouse.y + rnd(.5) - .5;
        stampPicture(BG.bullet + pick(4), x, y);
        show(newBullet(HIT, SP.gunHit), x, y);
        const shell = newBullet(SHELL, SP.shell);
        shell.vx = rnd(); shell.vy = rnd();
        show(shell, mouse.x + 3 + rnd(), mouse.y - 3 - rnd());
      }
    },
    { // 4: flame-thrower
      sprite: SP.thrower, at: [0, -8],
      step() {
        if (held()) {
          if (!wasHeld) { stopAll(); play(SND.flameStart, { pan: pan() }); }
          play(SND.flame, { pan: pan(), loop: true, keep: true });
          const b = newBullet(FLAME, SP.flame);
          show(b, mouse.x + 3 + rnd(.2), mouse.y - 3.4 - rnd(.2));
          moveTo(b, b.x - 3 - rnd(), b.y + 2 + rnd());
        } else if (wasHeld) {
          play(SND.flame, { pan: pan(), keep: true });         // lets the current loop run out
          play(SND.flameEnd, { pan: pan() });
        }
        wasHeld = held();
      }
    },
    { // 5: color-thrower
      sprite: SP.painter, at: [0, -8],
      step() {
        counter--;
        if (!held() || counter > 0) return;
        stopAll();
        play(SND.paintShot, { pan: pan() });
        counter = 9;
        const b = newBullet(PAINT, SP.paint + pick(8));
        show(b, mouse.x + 3 + rnd(.2), mouse.y - 3.4 - rnd(.2));
        moveTo(b, b.x - 4 - rnd(), b.y + 2.4 + rnd());
      }
    },
    { // 6: phaser (CHRISTMAS: snow gun, fires a little longer)
      sprite: SP.phaser, at: [-2, -8],
      step() {
        if (take("left") && counter <= 0) {
          counter = CHRISTMAS ? 8 : 6;
          stopAll();
          play(SND.phaser, { pan: pan() });
        }
        if (counter > 0) {
          counter--;
          tool.sp = SP.phaserFiring;
          killTermites(mouse.x, mouse.y);
          stampPicture(BG.phaser + pick(10), mouse.x - 2 + .2 - rnd(.1), mouse.y - 2 + rnd(.1));
        } else tool.sp = SP.phaser;
      }
    },
    { // 7: stamp
      sprite: SP.stamp, at: [-1.5, -1.5],
      step() {
        if (!held()) { tool.sp = SP.stamp; return; }
        tool.sp = SP.stampDown;
        if (!take("left")) return;
        stopAll();
        play(SND.stamp, { pan: pan() });
        stampPicture(STAMPS[pick(10)], mouse.x - 1.5, mouse.y - 1.5);
        killTermites(mouse.x, mouse.y);
      }
    },
    { // 8: termites
      sprite: SP.hand, at: [-1, -1],
      step() {
        tool.sp = held() ? SP.handDown : SP.hand;
        if (held() && freshPress()) show(newBullet(TERMITE, SP.termite), mouse.x - .5, mouse.y - .5);
        wasHeld = held();
      }
    },
    { // 9: washing
      sprite: SP.washer, at: [-2, -8],
      step() {
        tool.sp = held() ? SP.washing : SP.washer;
        if (held() !== wasHeld) stopAll();
        if (held()) {
          play(SND.wash, { pan: pan(), loop: true, keep: true });
          for (const [w, h] of [[1, 2.5], [1.5, 2.25], [2, 2], [2.25, 1.5], [2.5, 1]]) restore(w, h);
        }
        wasHeld = held();
      }
    }
  ];

  // ------------------------------------------------------------------ states: start, tool, menu
  let state = "start", current = 0, chosen = null, ready = false;
  const MENU_W = 12, MENU_H = 10;
  const menuX = () => (mapW() - MENU_W) / 2, menuY = () => (mapH() - MENU_H) / 2;

  function startTool(n) {
    current = n; chosen = null; counter = 0; wasHeld = false; state = "tool";
    Object.assign(tool, { sp: TOOLS[n].sprite, vis: true, phase: 0, wait: 0, dir: 0 });
    take("left"); take("right");
    fx.style.cursor = "none";
    stopAll();
  }

  function openMenu() {
    state = "menu"; chosen = null; tool.vis = false;
    take("left"); take("right"); mouse.pressed = false;
    stopAll();
    for (const b of bullets) if (b.type !== TERMITE) b.vis = false;
    fx.style.cursor = "default";
  }

  // Menu cell under the mouse, or null.
  function menuCell() {
    const col = Math.floor((mouse.x - menuX()) / 4), row = Math.floor((mouse.y - menuY() - 1) / 3);
    return col >= 0 && col < 3 && row >= 0 && row < 3 ? { col, row } : null;
  }

  function stepMenu() {
    if (chosen !== null) {                       // wait for the button to be released
      if (!mouse.down) startTool(chosen);
      return;
    }
    const click = take("left"), cell = menuCell();
    if (click && cell) chosen = cell.col + (2 - cell.row) * 3;
    else if (take("right")) chosen = current;
  }

  function quit() {
    stopAll();
    if (native) { native.postMessage("quit"); return; }
    state = "start"; ready = false;
    for (const b of bullets) b.vis = false;
    if (document.fullscreenElement) document.exitFullscreen();
    fx.style.cursor = "default";
    $("start").hidden = false; $("choices").hidden = false; $("note").textContent = "";
    $("start").style.background = "";
  }

  function step() {
    if (state === "tool") {
      if (take("right")) openMenu();
      else { flyBullets(); TOOLS[current].step(); }
    } else if (state === "menu") stepMenu();
    mouse.pressed = false;
    for (const b of bullets) if (b.vis) animate(b);
    if (tool.vis) animate(tool);
  }

  // ------------------------------------------------------------------ drawing
  function drawFrame(frame, x, y) {
    const [sx, sy, w, h] = art.rects[frame];
    fxCtx.drawImage(sheet, sx, sy, w, h, Math.round(x * CELL * scale), Math.round((H - y * CELL - h) * scale),
      Math.round(w * scale), Math.round(h * scale));
  }
  function drawSprite(b, x, y) {
    const s = art.sprites[b.sp];
    const d = ((Math.round(b.dir / (2 * Math.PI) * s.dirs) % s.dirs) + s.dirs) % s.dirs;
    drawFrame(s.first + d * s.phases + b.phase % s.phases, x, y);
  }

  function draw(t) {
    flushDesktop();
    fxCtx.clearRect(0, 0, pw, ph);
    fxCtx.imageSmoothingEnabled = false;
    const list = bullets.filter(b => b.vis);
    if (tool.vis) list.push(tool);
    list.sort((a, b) => art.sprites[a.sp].level - art.sprites[b.sp].level);
    for (const b of list) {
      if (b === tool) drawSprite(b, mouse.x + TOOLS[current].at[0], mouse.y + TOOLS[current].at[1]);
      else drawSprite(b, b.ox + (b.x - b.ox) * t, b.oy + (b.y - b.oy) * t);
    }
    if (state === "menu") {
      drawFrame(art.backgrounds[BG.menu], menuX(), menuY());
      const c = menuCell();
      if (c) drawFrame(art.sprites[SP.menuCursor].first, menuX() + c.col * 4, menuY() + 1 + c.row * 3);
    }
  }

  let last = 0, behind = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (state === "start") { last = now; return; }
    behind = Math.min(behind + now - last, STEP * 4); last = now;
    while (behind >= STEP) {
      behind -= STEP;
      for (const b of bullets) { b.ox = b.x; b.oy = b.y; }
      step();
    }
    draw(behind / STEP);
  }

  // ------------------------------------------------------------------ start screen
  function sampleDesktop() {
    const c = document.createElement("canvas"); c.width = pw; c.height = ph;
    const g = c.getContext("2d"); g.scale(scale, scale);
    const text = (s, x, y, font, color) => { g.font = font + " -apple-system, Helvetica, Arial, sans-serif"; g.fillStyle = color; g.fillText(s, x, y); };
    const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    const sky = g.createLinearGradient(0, 0, W, H);
    sky.addColorStop(0, "#3f7fb8"); sky.addColorStop(.55, "#7fb3c8"); sky.addColorStop(1, "#e2c08a");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.85)"; g.fillRect(0, 0, W, 26);
    ["File", "Edit", "View", "Window", "Help"].forEach((s, i) => text(s, 20 + i * 58, 18, "13px", "#222"));
    const win = (x, y, w, h, title, body) => {
      g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x + 6, y + 8, w, h);
      g.fillStyle = "#fff"; g.fillRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      body(x, y + 28, w, h - 28);
      g.fillStyle = "#dcdfe3"; g.fillRect(x, y, w, 28);
      ["#e8695f", "#e9b94a", "#62b558"].forEach((color, i) => dot(x + 16 + i * 18, y + 14, 5.5, color));
      text(title, x + 76, y + 19, "600 13px", "#333");
      g.restore();
    };
    win(W * .07, H * .12, W * .46, H * .56, "Inbox (4,812 unread)", (x, y, w, h) => {
      const subjects = ["Re: Re: Re: Fwd: quick question", "Meeting moved to 7:30 AM", "Your password expires today", "Per my last email",
        "Action required: timesheet", "Can you hop on a call?", "FINAL_v7_really_final.docx", "Printer on 3rd floor is down again", "Reminder: reminder about the reminder"];
      for (let i = 0; i * 40 < h; i++) {
        if (i % 2) { g.fillStyle = "#f2f4f7"; g.fillRect(x, y + i * 40, w, 40); }
        dot(x + 18, y + i * 40 + 20, 4, "#3f7fb8");
        text(subjects[i % subjects.length], x + 34, y + i * 40 + 25, "14px", "#222");
      }
    });
    win(W * .46, H * .3, W * .44, H * .52, "Quarterly numbers", (x, y, w, h) => {
      g.fillStyle = "#d5d9de";
      for (let i = 1; i < 6; i++) g.fillRect(x + 20, y + h * i / 6, w - 40, 1);
      [.82, .74, .69, .6, .48, .41, .3, .18].forEach((v, i, all) => {
        const bar = (w - 60) / all.length;
        g.fillStyle = i < 5 ? "#4d8fc4" : "#d9604f";
        g.fillRect(x + 30 + i * bar, y + h - 20 - v * (h - 50), bar * .7, v * (h - 50));
      });
    });
    return c;
  }

  function offerStart(message) {
    ready = true;
    $("choices").hidden = true;
    $("note").textContent = message;
    if (source) { layout(); deskCtx.drawImage(source, 0, 0, pw, ph); $("start").style.background = "none"; }
  }

  async function captureScreen() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      $("note").textContent = "This browser can't capture the screen. Use the sample desktop, or drop a screenshot onto this page.";
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ audio: false,
        video: { width: { ideal: screen.width * devicePixelRatio }, height: { ideal: screen.height * devicePixelRatio } } });
    } catch (e) {
      $("note").textContent = "The screen wasn't shared. If you did allow it, check that this browser is turned on in System Settings > Privacy & Security > Screen Recording.";
      return;
    }
    const video = document.createElement("video");
    video.srcObject = stream; video.muted = true;
    await video.play();
    await sleep(400);              // let the sharing prompt disappear
    const c = document.createElement("canvas");
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext("2d").drawImage(video, 0, 0);
    stream.getTracks().forEach(t => t.stop());
    source = c; sourceIsSample = false;
    offerStart("Got it. Press any key or click to start.");
  }

  async function useImageFile(file) {
    if (state !== "start" || !file || !file.type.startsWith("image/")) return;
    source = await createImageBitmap(file); sourceIsSample = false;
    offerStart("Screenshot loaded. Press any key or click to start.");
  }

  async function goFullScreen() {
    await document.documentElement.requestFullscreen();
    if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(["Escape"]).catch(() => {});   // Esc opens the menu
    await sleep(300);
  }

  async function launch() {
    if (!ready) return;
    ready = false;
    startAudio();
    // If full screen is refused or never answers, play inside the window; relayout() handles a late change.
    if (!native) await Promise.race([goFullScreen().catch(() => {}), sleep(1200)]);
    layout(); loadDesktop();
    $("start").hidden = true;
    for (const b of bullets) b.vis = false;
    mouse.down = mouse.pressed = false;
    startTool(0);
  }

  // ------------------------------------------------------------------ events
  function onKey(e) {
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    if (state === "start") {
      if (e.key === "Escape") { if (native) quit(); }
      else if (ready && !["Shift", "CapsLock", "Tab", "Fn"].includes(e.key)) { e.preventDefault(); launch(); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); if (state === "menu") quit(); else openMenu(); return; }
    const m = /^(?:Digit|Numpad|F)([1-9])$/.exec(e.code);
    if (m) { e.preventDefault(); startTool(m[1] - 1); }
  }

  function bindEvents() {
    addEventListener("keydown", onKey);
    // On a slow frame, act on a finished click where it was made before the mouse goes elsewhere.
    const finishClick = () => { if (mouse.pressed && !mouse.down && state !== "start") step(); };
    addEventListener("mousemove", e => { finishClick(); moveMouse(e); });
    addEventListener("mousedown", e => {
      finishClick();
      moveMouse(e);
      if (state === "start") return;
      e.preventDefault();
      // Ctrl-click is the Mac's right click; it arrives as a contextmenu event.
      if (e.button === 0 && !e.ctrlKey) mouse.down = mouse.pressed = mouse.left = true;
    });
    addEventListener("mouseup", e => { if (e.button === 0) mouse.down = false; });
    addEventListener("blur", () => { mouse.down = false; });
    addEventListener("contextmenu", e => { e.preventDefault(); if (state !== "start") mouse.right = true; });
    addEventListener("click", () => { if (state === "start") launch(); });
    $("capture").addEventListener("click", e => { e.stopPropagation(); captureScreen(); });
    $("sample").addEventListener("click", e => { e.stopPropagation(); source = null; ready = true; launch(); });
    // Without keyboard lock, Esc leaves full screen and sends no key: treat that as Esc.
    document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && state === "tool") openMenu(); });
    addEventListener("resize", relayout);
    addEventListener("dragover", e => e.preventDefault());
    addEventListener("drop", e => { e.preventDefault(); useImageFile(e.dataTransfer.files[0]); });
    addEventListener("paste", e => useImageFile(e.clipboardData.files[0]));
  }

  // ------------------------------------------------------------------ loading
  const loadImage = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });

  // Paint fills the red area connected to the middle of a blot, as the original's flood fill did.
  function blotMask(bg) {
    const [sx, sy, w, h] = art.rects[art.backgrounds[bg]], mask = new Uint8Array(w * h), todo = [(h >> 1) * w + (w >> 1)];
    while (todo.length) {
      const i = todo.pop(), x = i % w, y = i / w | 0, s = ((sy + y) * sheet.width + sx + x) * 4;
      if (mask[i] || sheetPx[s + 3] < 255 || sheetPx[s] !== 255 || sheetPx[s + 1] || sheetPx[s + 2]) continue;
      mask[i] = 1;
      if (x > 0) todo.push(i - 1);
      if (x < w - 1) todo.push(i + 1);
      if (y > 0) todo.push(i - w);
      if (y < h - 1) todo.push(i + w);
    }
    return mask;
  }

  // CHRISTMAS: one stamp is empty in the original's art, and is written when the game starts:
  // "P.F." (pour feliciter, a Czech New Year's greeting) and the coming year.
  function drawYearStamp(g) {
    const [x, y, w, h] = art.rects[art.backgrounds[BG.yearStamp]], now = new Date();
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const t = c.getContext("2d", { willReadFrequently: true });
    t.font = "bold 35px Arial, Helvetica, sans-serif"; t.textAlign = "center"; t.fillStyle = "#f00";
    t.fillText("P.F.", w / 2, h - 55);
    t.fillText(now.getFullYear() + (now.getMonth() + 1 > 3 ? 1 : 0), w / 2, h - 15);
    const px = t.getImageData(0, 0, w, h);
    for (let i = 3; i < px.data.length; i += 4) px.data[i] = px.data[i] > 127 ? 255 : 0;   // hard edges, as in the other art
    g.putImageData(px, x, y);
  }

  async function init() {
    const img = await loadImage(sheetURL);
    sheet = document.createElement("canvas"); sheet.width = img.width; sheet.height = img.height;
    const g = sheet.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    if (CHRISTMAS) drawYearStamp(g);
    sheetPx = g.getImageData(0, 0, img.width, img.height).data;
    blotMasks = {};
    for (let i = 0; i < 5; i++) blotMasks[BG.blot + i] = blotMask(BG.blot + i);
    const [x, y, w, h] = art.rects[art.backgrounds[BG.intro]];
    $("intro").getContext("2d").drawImage(sheet, x, y, w, h, 0, 0, w, h);
    bindEvents();
    if (native) {
      try { source = await loadImage("desktop.png"); offerStart(""); }
      catch (e) {
        offerStart(windowsApp ? "Playing on a sample desktop." : "Playing on a sample desktop. To smash your own, turn on " + appName + " in System Settings > Privacy & Security > Screen Recording, then open the app again.");
      }
      native.postMessage("ready");
    }
    requestAnimationFrame(frame);
  }

  // For tests and the console.
  window.StressRelief = { bullets, tool, mouse, playing, buffers, blotMasks: () => blotMasks, state: () => state, current: () => current, pixels: () => pixels.data, original: () => original };
  init();
})();
