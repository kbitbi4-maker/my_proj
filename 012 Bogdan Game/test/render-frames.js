/*
 * Растеризует кадры игры в PNG без браузера (свой мини-рендерер canvas).
 * Текст не рисуется (шрифтов нет), всё остальное — спрайты, фон, HUD-полосы — как в игре.
 * Запуск: node test/render-frames.js  ->  test/frames/*.png
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const W = 800, H = 450;
const outDir = path.join(__dirname, 'frames');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

/* ---------- PNG ---------- */
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function pngEncode(width, height, rgb) {
  const bpp = 3, rowLen = width * bpp + 1;
  const raw = Buffer.alloc(rowLen * height);
  for (let y = 0; y < height; y++) {
    raw[y * rowLen] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * bpp, width * bpp).copy(raw, y * rowLen + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------- растеризатор ---------- */
function parseColor(s) {
  if (typeof s !== 'string') return [255, 0, 255, 1];
  if (s.charAt(0) === '#') {
    if (s.length === 4) return [parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16), parseInt(s[3] + s[3], 16), 1];
    return [parseInt(s.substr(1, 2), 16), parseInt(s.substr(3, 2), 16), parseInt(s.substr(5, 2), 16), 1];
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(',').map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  return [255, 0, 255, 1];
}

const buf = new Uint8Array(W * H * 3);
const raster = {
  fillStyle: '#000000', globalAlpha: 1,
  _stack: [], _tx: 0, _ty: 0, _sx: 1, _sy: 1, _clip: null, _path: null,
  save() { this._stack.push({ tx: this._tx, ty: this._ty, sx: this._sx, sy: this._sy, a: this.globalAlpha, clip: this._clip }); },
  restore() {
    const s = this._stack.pop();
    if (s) { this._tx = s.tx; this._ty = s.ty; this._sx = s.sx; this._sy = s.sy; this.globalAlpha = s.a; this._clip = s.clip; }
  },
  translate(x, y) { this._tx += x * this._sx; this._ty += y * this._sy; },
  scale(x, y) { this._sx *= x; this._sy *= (y === undefined ? x : y); },   // отдалённая камера: мир сжимается в кадр
  // прямоугольная область отсечения (нужна рельефу: земля яруса рисуется в своей ячейке)
  beginPath() { this._path = null; },
  rect(x, y, w, h) { this._path = { x: x * this._sx + this._tx, y: y * this._sy + this._ty, w: w * this._sx, h: h * this._sy }; },
  clip() {
    const r = this._path, c = this._clip;
    if (!r) return;
    const x0 = Math.max(r.x, c ? c.x : r.x), y0 = Math.max(r.y, c ? c.y : r.y);
    const x1 = Math.min(r.x + r.w, c ? c.x + c.w : r.x + r.w), y1 = Math.min(r.y + r.h, c ? c.y + c.h : r.y + r.h);
    this._clip = { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  },
  fillRect(x, y, w, h) {
    const col = parseColor(this.fillStyle);
    const a = Math.max(0, Math.min(1, col[3] * this.globalAlpha));
    let x0 = Math.round(x * this._sx + this._tx), y0 = Math.round(y * this._sy + this._ty);
    let x1 = x0 + Math.round(w * this._sx), y1 = y0 + Math.round(h * this._sy);
    const c = this._clip;
    if (c) {
      x0 = Math.max(x0, Math.round(c.x)); y0 = Math.max(y0, Math.round(c.y));
      x1 = Math.min(x1, Math.round(c.x + c.w)); y1 = Math.min(y1, Math.round(c.y + c.h));
    }
    for (let py = Math.max(0, y0); py < Math.min(H, y1); py++) {
      for (let px = Math.max(0, x0); px < Math.min(W, x1); px++) {
        const i = (py * W + px) * 3;
        buf[i] = Math.round(buf[i] * (1 - a) + col[0] * a);
        buf[i + 1] = Math.round(buf[i + 1] * (1 - a) + col[1] * a);
        buf[i + 2] = Math.round(buf[i + 2] * (1 - a) + col[2] * a);
      }
    }
  },
  drawImage(img, dx, dy) {
    if (!img || !img.rects) return;
    const ga = this.globalAlpha;
    for (const r of img.rects) {
      this.fillStyle = r.c;
      this.fillRect(dx + r.x, dy + r.y, r.w, r.h);
      this.globalAlpha = ga;
    }
  },
  fillText() { /* шрифтов нет */ },
  measureText(s) { return { width: String(s).length * 8 }; },
  createLinearGradient() { return { addColorStop() {} }; },
  imageSmoothingEnabled: false
};

/* ---------- заглушки DOM ---------- */
function makeSpriteCanvas() {
  const c = {
    width: 0, height: 0, rects: [], _fill: '#000',
    getContext() {
      const self = c;
      return {
        set fillStyle(v) { self._fill = v; },
        get fillStyle() { return self._fill; },
        fillRect(x, y, w, h) { self.rects.push({ x: x, y: y, w: w, h: h, c: self._fill }); }
      };
    },
    addEventListener() {}
  };
  return c;
}
const mainCanvas = {
  width: W, height: H,
  getContext: () => raster,
  addEventListener() {},
  getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H })
};
const sandbox = {
  console: console,
  window: { addEventListener() {}, requestAnimationFrame: () => 1 },
  document: {
    getElementById: (id) => (id === 'game' ? mainCanvas : makeSpriteCanvas()),
    createElement: () => makeSpriteCanvas()
  },
  performance: { now: () => 0 },
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array, String: String,
  Number: Number, Boolean: Boolean, Error: Error, TypeError: TypeError,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1], sandbox, { filename: 'game.js' });

const D = sandbox.window.DINO_DEBUG;
const { game, player } = D;
const DT = 1 / 60;
function ticks(n) { for (let i = 0; i < n; i++) D.step(DT); }
function shot(name) {
  buf.fill(0);
  D.render();
  fs.writeFileSync(path.join(outDir, name + '.png'), pngEncode(W, H, buf));
  console.log('  ' + name + '.png');
}
function place(type, dx, dy) {
  D.spawnEnemy(type);
  const e = game.enemies[game.enemies.length - 1];
  e.x = player.x + dx;
  if (dy !== undefined) e.y = dy;
  return e;
}
// честный путь до следующего уровня: убить босса и взять перк
function beatBossAndAdvance() {
  game.kills = 10;
  game.bossSpawned = true;
  D.spawnBoss();
  D.damageEnemy(game.boss, 9999);
  ticks(100);
  game.perkSel = 0;
  D.takePerk();
  ticks(4);
}

ticks(120);
shot('01-title');

D.start();
ticks(30);
place('slime', 240);
place('hedgehog', 400);
place('mushroom', 520, 280);
player.iframes = 0;
ticks(24);
shot('02-jungle');

D.start();
beatBossAndAdvance();      // -> уровень 2
place('scorpion', 260);
place('skeleton', 420);
place('vulture', 520, 190);
ticks(20);
shot('03-desert');

beatBossAndAdvance();      // -> уровень 3
place('wolf', 250);
place('golem', 420);
place('wasp', 540, 190);
ticks(20);
shot('04-ice');

// бой с боссом 3-го уровня + снаряд
game.kills = 10;
game.bossSpawned = true;
D.spawnBoss();
game.boss.x = player.x + 420;
game.projectiles.push({
  type: 'shard', spr: D.SPR.shard, x: player.x + 250, y: 352 - 24 - 4,
  w: 32, h: 24, vx: -310, dmg: 5, dead: false, t: 0
});
ticks(30);
shot('05-boss-wyrm');

// экран выбора перка
D.damageEnemy(game.boss, 9999);
ticks(100);
shot('06-perk');

// экран смерти
D.start();
player.hp = 0;
game.state = 'dead';
game.endT = 1;
ticks(2);
shot('07-dead');

// экранные тач-кнопки (вид на телефоне): ▶ и «зубы» зажаты
D.start();
ticks(20);
place('slime', 230);
if (D.touchButtons) {
  const tb = D.touchButtons();
  const rb = tb.find((b) => b.id === 'right'), bb = tb.find((b) => b.id === 'bite');
  const ev = (b, id) => ({ pointerType: 'touch', pointerId: id, clientX: b.x + 20, clientY: b.y + 20, preventDefault() {} });
  D.pointerDown(ev(rb, 11));
  D.pointerDown(ev(bb, 12));
  ticks(6);
  shot('08-touch');
  D.pointerUp(ev(rb, 11));
  D.pointerUp(ev(bb, 12));
}

console.log('Готово: ' + outDir);
