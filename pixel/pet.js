// The moving character on the opened page.
// Retro rules: a 48 x 32 pixel screen, about 12 frames a second, whole pixels only, quarter turns only,
// squash by taking out rows, and things blink out instead of fading.
// Positions are in page units (390 x 260); P() snaps them to the pixel screen.
// Each day brings its own values (see play() in build.py): move, trick, say, cut, dup, cols, mouth, mx, tall.
const COLS = { k: '#2B2350', p: '#FFB3DA', r: '#E05FA5', a: '#8FE6E0', w: '#FFFFFF', t: '#1FA6A8', l: '#C9B6FF', v: '#7A4FD0' };
const DONUT = ['.kkkkk.', 'kppwppk', 'kpkkkak', 'kpk.kpk', 'kwkkkpk', 'kppappk', '.kkkkk.'];
const BALL = ['..kkk..', '.kwatk.', 'kwaattk', 'kaattpk', 'kattppk', '.ktppk.', '..kkk..'];
const BALLTURN = [...BALL[0]].map((_, c) => [...BALL].reverse().map(r => r[c]).join(''));
const HEART = ['.#.#.', '#####', '.###.', '..#..'], NOTE = ['..##', '..#.', '..#.', '###.', '###.'], BOLT = ['..##', '.##.', '####', '..#.', '.#..'];
const CHUTE = ['....kkkkk....', '..kkpppwakk..', '.kpppppwaaak.', 'kppplllwwaaak', 'kkkkkkkkkkkkk', '.k.........k.', '..k.......k..'];
const TRICK_TIME = { ink: 3500, bubble: 3300, roll: 2700, spin: 2700, rocket: 3200, poof: 2500, zap: 2700, clone: 3100, sing: 3000, sneeze: 2700, dig: 2700 };
const TIME = { hello: 900, hearts: 1100, dizzy: 1500, flip: 1100, dash: 1500, snack: 2500, play: 2700 };
const FRAME = 80, GROUND = 28;

class Pet {
  constructor(canvas, tell) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.tell = tell; this.said = '';
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.night = false; this.pokes = 0; this.last = 0; this.day = null; this.poses = new Map();
    const loop = now => { requestAnimationFrame(loop); const q = Math.floor(now / FRAME) * FRAME; if (q !== this.last) this.draw(q); };
    requestAnimationFrame(loop);
  }
  show(day, image) {
    Object.assign(this, { day, image, x: 0, x0: 0, act: '', parts: [], ink: [], walk: null, rest: 0, land: -999, nextZ: 0, nextAir: 0 });
    this.poses.clear();
    this.start('hello');
    this.draw(this.last || this.now());
  }
  now() { return Math.floor(performance.now() / FRAME) * FRAME; }
  start(act) {
    if (!this.day) return;
    Object.assign(this, { act, t0: this.now(), done: {}, x0: this.x, walk: null, ink: [], side: this.x > 0 ? -1 : 1 });
    if (act === 'trick') this.roll = 1 + Math.floor(Math.random() * 6);
  }
  poke() { this.start(['hearts', 'dizzy', 'flip', 'dash'][this.pokes++ % 4]); }
  sleep(on) { this.night = on; this.act = ''; this.walk = null; this.ink = []; if (!on) this.start('hello'); }

  once(k) { if (this.done[k]) return false; return this.done[k] = true; }
  P(v) { return Math.round(v / 8.125); }
  add(p) { if (this.parts.length < 160) this.parts.push({ vx: 0, vy: 0, gy: 0, age: 0, life: 0.8, s: 8, c: '#FFFFFF', k: 'sq', ...p }); }
  burst(n, x, y, cols, v, o) {
    for (let j = 0; j < n; j++) { const a = Math.random() * 6.28, r = v * (0.4 + 0.6 * Math.random()); this.add({ x, y, vx: Math.cos(a) * r, vy: Math.sin(a) * r - v * 0.4, gy: v * 2.4, c: cols[j % cols.length], ...o }); }
  }
  dust(x) { for (let j = 0; j < 6; j++) this.add({ x: x + (j - 2.5) * 16, y: 218, vx: (j - 2.5) * 45, vy: -40 - Math.random() * 30, gy: 160, life: 0.35, c: '#E6DFFF' }); }
  shape(rows, x, y, c) { const X = this.P(x), Y = this.P(y); this.ctx.fillStyle = c; rows.forEach((r, j) => { for (let q = 0; q < r.length; q++) if (r[q] === '#') this.ctx.fillRect(X + q, Y + j, 1, 1); }); }
  blob(x, y, r, c) {
    const X = this.P(x), Y = this.P(y), n = r / 8.125, m = Math.ceil(n); this.ctx.fillStyle = c;
    for (let b = -m; b <= m; b++) { const w = Math.round(Math.sqrt(Math.max(0, n * n - b * b))); if (w) this.ctx.fillRect(X - w, Y + b, w * 2, 1); }
  }
  picture(rows, X, Y, keep = 99) { rows.forEach((r, j) => { for (let q = 0; q < Math.min(r.length, keep); q++) if (COLS[r[q]]) { this.ctx.fillStyle = COLS[r[q]]; this.ctx.fillRect(X + q, Y + j, 1, 1); } }); }

  // Squash and stretch the old way: take out or repeat whole rows and columns, and lean by shifting rows.
  pose(f, dh, wide, lean) {
    const key = [f, dh, wide, lean].join(); if (this.poses.has(key)) return this.poses.get(key);
    const { cut, dup, cols: side } = this.day.pet, rows = [], cols = [], pad = 3;
    for (let r = 0; r < 17; r++) { if (dh < 0 && cut.slice(0, -dh).includes(r)) continue; rows.push(r); if (dh > 0 && dup.slice(0, dh).includes(r)) rows.push(r); }
    for (let q = 0; q < 17; q++) { if (wide < 0 && side.includes(q)) continue; cols.push(q); if (wide > 0 && side.includes(q)) cols.push(q); }
    const o = document.createElement('canvas'); o.width = cols.length + pad * 2; o.height = rows.length;
    const k = o.getContext('2d');
    rows.forEach((r, j) => { const sh = Math.round(lean * (rows.length - 1 - j) / rows.length); cols.forEach((q, n) => k.drawImage(this.image, f * 17 + q, r, 1, 1, n + pad + sh, j, 1, 1)); });
    this.poses.set(key, o); return o;
  }
  stamp(x, y, sx, sy, rot, lean, f) {
    const { ctx } = this, dh = Math.max(-4, Math.min(2, Math.round((sy - 1) * 10))), wide = sx > 1.15 || dh <= -2 ? 1 : dh >= 1 ? -1 : 0;
    const o = this.pose(f, dh, wide, lean), turn = ((Math.round(rot / 90) % 4) + 4) % 4, w = o.width, h = o.height, W = turn % 2 ? h : w, H = turn % 2 ? w : h;
    const L = this.P(195 + x) - Math.floor(W / 2), top = GROUND - this.P(y) - H + (turn % 2 ? 3 : 0);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 48, y < 0 ? GROUND : 32); ctx.clip();
    ctx.transform(...[[1, 0, 0, 1, L, top], [0, 1, -1, 0, L + W, top], [-1, 0, 0, -1, L + W, top + H], [0, -1, 1, 0, L, top + H]][turn]);
    ctx.drawImage(o, 0, 0); ctx.restore();
  }

  draw(now) {
    const dt = Math.min(160, Math.max(0, now - this.last)) / 1000; this.last = now;
    if (!this.day) return;
    const { ctx, night } = this, { move, trick, say: word, mouth, mx: mouthX, tall, sea, shade } = this.day.pet;
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, 48, 32);
    const lerp = (a, b, p) => a + (b - a) * Math.max(0, Math.min(1, p)), arc = p => Math.max(0, 4 * p * (1 - p));
    const beat = ms => Math.floor(now / ms), length = this.act === 'trick' ? TRICK_TIME[trick] : TIME[this.act];
    const T = now - this.t0; if (this.act && T > length) { this.act = ''; this.rest = now + 500; this.ink = []; }
    const act = this.act;
    let x = this.x, y = 0, sx = 1, sy = 1, rot = 0, lean = 0, f = 0, say = '', over = null, hide = false, twins = [];
    const cheer = (from, ms, h) => { f = 3; y = h * arc(((T - from) % ms) / ms); };

    // air: bubbles in the sea, twinkles elsewhere
    if (!this.still && now > this.nextAir) {
      this.nextAir = now + (sea ? 420 : 600);
      if (sea) this.add({ x: 20 + Math.random() * 350, y: 225, vy: -55 - Math.random() * 40, life: 3.4, s: 6 + Math.random() * 6, c: '#E9F6FF', k: 'ring' });
      else this.add({ x: Math.random() * 390, y: 55 + Math.random() * 70, life: 0.7, s: 6, c: shade ? '#FFE6F3' : '#FFFFFF' });
    }

    const asleep = !act && (move === 'sleep' || night);
    if (this.still) {
      f = act ? 3 : asleep ? 2 : 0; x = this.x = 0;
      if (act === 'trick') say = trick === 'roll' ? 'Rolled a ' + this.roll : word;
      if (act === 'snack') say = 'nom nom';
    } else if (asleep) {
      sy = now % 1280 < 640 ? 1 : 0.9; f = move === 'sleep' ? 0 : 2;
      x = this.x = lerp(this.x, 0, dt * 3); this.walk = null;
      if (now > this.nextZ) { this.nextZ = now + 850; this.add({ x: 195 + x + 50, y: 105, vx: 26, vy: -34, life: 1.7, s: 4, c: '#FFE6F3', k: 'z' }); }
    } else if (!act) {
      const drifts = move === 'swim' || move === 'float';
      if (!this.walk && now > this.rest) {
        let to = Math.round((Math.random() * 2 - 1) * 115); if (Math.abs(to - this.x) < 50) to = this.x > 0 ? this.x - 90 : this.x + 90;
        this.walk = { from: this.x, to, t: now, len: { tumble: 620, float: 1500 }[move] ?? 900 };
      }
      const m = this.walk, p = m ? (now - m.t) / m.len : 0, way = m && m.to > m.from ? 1 : -1;
      if (move === 'swim') { // in pulses
        y = now % 960 < 480 ? 8 : 16; sy = m ? [0.8, 1, 1.2, 1][beat(80) % 4] : now % 480 < 240 ? 1 : 0.9;
        if (m) { x = lerp(m.from, m.to, p * p * (3 - 2 * p)); y += 24 * arc(p); lean = 2 * way; if (sea && Math.random() < 0.3) this.add({ x: 195 + x, y: 210 - y, vy: -50, vx: (m.from - m.to) * 0.3, life: 0.7, s: 7, c: '#E9F6FF', k: 'ring' }); }
      } else if (move === 'float') { // hovers and drifts
        y = [8, 16, 24, 16][beat(400) % 4];
        if (m) { x = lerp(m.from, m.to, p * p * (3 - 2 * p)); y += 16 * arc(p); lean = p > 0.15 && p < 0.85 ? way : 0; }
      } else if (move === 'tumble' && m) { // over and over
        x = lerp(m.from, m.to, p); rot = 360 * way * Math.min(1, p); y = 34 * arc((p * 2) % 1);
      } else if (m) { // two hops
        const q = (p * 2) % 1; x = lerp(m.from, m.to, p); y = 30 * arc(q); sy = q < 0.15 || q > 0.88 ? 0.8 : 1.1; lean = way;
      } else sy = now % 480 < 240 ? 1 : 0.9;
      if (m && p >= 1) { this.x = m.to; this.walk = null; this.rest = now + 250 + Math.random() * 900; if (!drifts) { this.land = now; this.dust(195 + this.x); } }
      if (now - this.land < 140) { sy = 0.8; sx = 1.16; }
      if (now % 2300 < 130) f = 2;
    } else if (act === 'hello' || act === 'hearts') {
      f = 3; const p = (T % 450) / 450; if (T < 900) { y = 62 * arc(p); sy = p < 0.12 || p > 0.9 ? 0.78 : 1.1; sx = 2 - sy; }
      if (act === 'hearts' && this.once('h')) for (let j = 0; j < 9; j++) this.add({ x: 195 + x + (j - 4) * 22, y: 130, vx: (j - 4) * 28, vy: -150 - Math.random() * 90, gy: 110, life: 1.1, s: 4, c: j % 2 ? '#E05FA5' : '#FFB3DA', k: 'heart' });
    } else if (act === 'dizzy') {
      f = 2; const k = 1 - T / 1500, w = Math.floor(T / 80) % 4; x = this.x + (k > 0.3 ? [-8, 0, 8, 0][w] : 0); lean = k > 0.3 ? [-3, 0, 3, 0][w] : 0; say = '(@_@)';
      over = () => { for (let j = 0; j < 4; j++) { const a = now / 150 + j * Math.PI / 2; this.shape(['.#.', '###', '.#.'], 187 + x + Math.cos(a) * 66, 74 + Math.sin(a) * 12, j % 2 ? '#FFE6F3' : '#8FE6E0'); } };
    } else if (act === 'flip') {
      f = 3;
      if (T < 180) { sy = 0.68; sx = 1.24; } else if (T < 850) { const p = (T - 180) / 670; y = 78 * arc(p); rot = 720 * p; }
      else { sy = T < 960 ? 0.72 : 1.06; sx = 2 - sy; if (this.once('d')) { this.dust(195 + x); this.burst(12, 195 + x, 110, ['#8FE6E0', '#FFB3DA', '#FFE6F3'], 170, { life: 0.6 }); } }
      if (T > 800) say = 'Ta-da!';
    } else if (act === 'dash') {
      f = 3;
      if (T < 220) { x = this.x - 26 * (T / 220); sy = 0.8; lean = -2; } else if (T < 620) { x = lerp(this.x - 26, 330, (T - 220) / 400); lean = 3; }
      else { x = lerp(-330, 0, (T - 700) / 480); lean = T < 1180 ? 3 : T < 1300 ? -2 : 0; if (T > 1180) { say = 'zoom!'; } }
      if (T > 220 && T < 1180) for (let j = 0; j < 3; j++) { ctx.fillStyle = '#FFE6F3'; ctx.fillRect(this.P(195 + x) - 16 - (j % 2) * 2, 15 + j * 4, 6, 1); }
    } else if (act === 'snack') {
      const mx = 195 + x + mouthX, my = 222 - mouth, bites = T < 800 ? 0 : Math.min(4, 1 + Math.floor((T - 800) / 260));
      if (T < 420) { f = 3; sy = 1.08; sx = 0.95; } else if (T < 800) { y = 18 * arc((T - 420) / 380); f = 3; }
      else if (T < 1840) { const p = ((T - 800) % 260) / 260; f = p < 0.5 ? 0 : 3; sy = p < 0.4 ? 0.84 : 1.06; sx = 2 - sy; say = 'nom nom'; } else { cheer(1840, 330, 30); say = ':3'; }
      if (bites && T < 1840 && this.once('b' + bites)) this.burst(9, mx, my, ['#FFB3DA', '#E05FA5', '#FFE6F3'], 170, { life: 0.5, s: 7 });
      if (T > 1840 && this.once('h')) for (let j = 0; j < 5; j++) this.add({ x: mx + (j - 2) * 34, y: 120, vx: (j - 2) * 22, vy: -130, gy: 80, life: 0.8, s: 4, c: '#E05FA5', k: 'heart' });
      if (bites < 4) over = () => {
        const dy = T < 420 ? lerp(-60, my - 34, (T / 420) ** 2) : T < 800 ? my - 34 - 55 * arc((T - 420) / 380) : my - 20;
        this.picture(DONUT, this.P(mx) - 3, this.P(dy), [7, 5, 3, 2][bites]);
      };
    } else if (act === 'play') { // three headers in a row, then the ball flies off
      const hits = [600, 1200, 1800], n = hits.filter(h => T >= h).length, a = n ? hits[n - 1] : 0, p = (T - a) / 600, top = 222 - tall * 8 - 44;
      let bx = 195 + x, by;
      if (n === 0) { bx = lerp(-40, 195 + x, p); by = top - 26 * arc(p) + 20 * (1 - p); } else if (n < 3) { by = top - 62 * arc(p); bx += (n === 1 ? 1 : -1) * 20 * arc(p); } else { bx = lerp(195 + x, 460, p * 1.1); by = top - 60 * arc(p); }
      f = 3; hits.forEach(h => { const q = (T - h + 170) / 340; if (q > 0 && q < 1) { y = 24 * arc(q); sy = q < 0.5 ? 1.12 : 0.88; sx = 2 - sy; } });
      if (n && this.once('k' + n)) this.burst(7, 195 + x, top + 40, ['#FFFFFF', '#8FE6E0'], 130, { life: 0.35, s: 6 });
      if (T > 1950) { say = '\\(^o^)/'; cheer(1950, 375, 34); }
      if (T < 2400) over = () => this.picture(Math.floor(T / 160) % 2 ? BALL : BALLTURN, this.P(bx) - 3, this.P(by - y * 0.3) - 1);
    } else if (trick === 'ink') {
      const INK = '#2B2350';
      if (T < 750) { x = lerp(this.x0, -70, T / 750) + (T > 250 && now % 160 ? 8 : 0); sy = T < 250 ? 0.8 : 1.2; sx = 1.2; f = 2; }
      else if (T < 1450) {
        const p = (T - 750) / 700; x = -70 - 42 * Math.min(1, p * 3); f = 3; sy = now % 160 ? 0.9 : 1; lean = -3;
        for (let j = 0; j < 5; j++) this.add({ x: 205 + x + mouthX, y: 216 - mouth, vx: 380 + Math.random() * 330, vy: -190 + Math.random() * 260, gy: 260, life: 0.75, s: 10 + Math.random() * 14, c: j ? INK : '#5A3FAE' });
        const want = Math.floor(p * 16); while (this.ink.length < want) { const q = this.ink.length; this.ink.push({ x: 178 + ((q * 67) % 215), y: 70 + ((q * 43) % 150), r: 26 + (q * 13) % 30, t: now + 160, d: 20 + (q * 29) % 70 }); }
      } else { x = lerp(-112, 0, (T - 2700) / 700); f = 3; y = T < 2700 ? 22 * arc(((T - 1450) % 310) / 310) : 0; }
      if (T > 1100 && T < 2800) say = word;
      over = () => this.ink.forEach(b => {
        const a = (now - b.t) / 1000; if (a < 0) return;
        const gone = Math.max(0, (T - 2450) / 750), r = b.r * Math.min(1, a / 0.16) * (1 - gone); if (r < 6) return;
        const d = Math.min(b.d, a * 45); this.blob(b.x, b.y + d * 0.3, r, INK); ctx.fillStyle = INK; ctx.fillRect(this.P(b.x), this.P(b.y), 1, this.P((r + d) * (1 - gone)));
        ctx.fillStyle = '#7A4FD0'; ctx.fillRect(this.P(b.x - r * 0.45), this.P(b.y + d * 0.3 - r * 0.5), 2, 1);
      });
    } else if (trick === 'bubble') {
      const startled = move === 'sleep';
      if (T < 550) { f = 3; y = 70 * arc(T / 550); sy = 1.15; sx = 0.9; if (this.once('b')) this.burst(10, 195 + x, 90, ['#FFE6F3', '#8FE6E0'], 200, { life: 0.5 }); say = startled ? '(O_O)' : ''; }
      else if (T < 1500) { f = T < 800 ? 3 : startled ? 0 : 2; sy = T < 660 ? 0.75 : 1; sx = 2 - sy; lean = T > 800 ? [-1, 0, 1, 0][beat(240) % 4] : 0; say = word; }
      else {
        f = startled ? 0 : 2; sy = now % 480 < 240 ? 1 : 0.9; const p = (T - 1500) / 1300, bx = 221 + x + mouthX, by = 224 - mouth;
        if (p < 1) { const r = 8 + 46 * p + (now % 320 < 160 ? 0 : 5); over = () => { this.blob(bx + r, by - r * 0.4, r + 8, '#2B2350'); this.blob(bx + r, by - r * 0.4, r, '#A9D3FF'); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(this.P(bx + r * 0.6), this.P(by - r * 0.95), 2, 1); }; }
        else { if (this.once('p')) this.burst(26, bx + 45, by - 25, ['#A9D3FF', '#FFFFFF', '#8FE6E0'], 270, { life: 0.6 }); f = T < 3050 ? 3 : 0; y = T < 3050 ? 20 * arc((T - 2800) / 250) : 0; say = 'Pop!'; }
      }
    } else if (trick === 'roll') {
      if (T < 200) { sy = 0.66; sx = 1.26; f = 2; }
      else if (T < 1100) { const p = (T - 200) / 900; y = 250 * arc(p); rot = 1440 * p; f = 2; x = lerp(this.x0, 0, p); }
      else if (T < 1480) { const p = (T - 1100) / 380; if (this.once('d1')) this.dust(195); y = 48 * arc(p); rot = 360 * p; f = 2; x = 0; }
      else {
        x = 0; f = 3; const q = (T - 1480) / 200, six = this.roll === 6; sy = q < 0.5 ? 0.74 : 1; sx = 2 - sy; say = 'Rolled a ' + this.roll; y = q > 1 ? 24 * arc(((T - 1680) % 340) / 340) : 0;
        if (this.once('d2')) { this.dust(195); this.burst(six ? 44 : 22, 195, 95, ['#FFB3DA', '#8FE6E0', '#C9B6FF', '#FFFFFF', '#E05FA5'], six ? 330 : 240, { life: 1 }); }
      }
    } else if (trick === 'spin') { // whirls on the spot, then has to find its feet
      if (T < 240) { sy = 0.7; sx = 1.2; }
      else if (T < 1680) { rot = 90 * Math.floor((T - 240) / 80); y = 8 + 16 * arc((T - 240) / 1440); f = 3; say = word; this.add({ x: 195 + x + (Math.random() * 2 - 1) * 40, y: 195, vx: (beat(80) % 2 ? 1 : -1) * 260, vy: -40 - Math.random() * 90, gy: 120, life: 0.4, c: ['#8FE6E0', '#FFB3DA', '#FFFFFF'][beat(80) % 3] }); }
      else { f = 2; lean = [-3, -1, 2, 1][beat(160) % 4]; if (this.once('d')) this.dust(195 + x); say = '(@_@)'; }
    } else if (trick === 'rocket') { // up and out, then down on a parachute
      if (T < 480) { sy = 0.74; sx = 1.2; f = 2; x += now % 160 ? 4 : -4; this.dust(195 + x); }
      else if (T < 1120) { const p = (T - 480) / 640; y = 300 * p * p; sy = 1.2; f = 3; say = word; for (let j = 0; j < 4; j++) this.add({ x: 185 + x + Math.random() * 20, y: 222 - y, vx: (Math.random() * 2 - 1) * 60, vy: 120, life: 0.35, s: j ? 8 : 16, c: ['#FFC9A3', '#FFFFFF', '#FFB3DA'][j % 3] }); }
      else if (T < 1440) { hide = true; say = word; x = 0; }
      else if (T < 2480) { const p = (T - 1440) / 1040; x = 0; y = 250 * (1 - p); f = 0; lean = [-1, 0, 1, 0][beat(240) % 4]; over = () => this.picture(CHUTE, 18, GROUND - this.P(y) - tall - 6); }
      else { x = 0; if (this.once('d')) this.dust(195); cheer(2480, 320, 22); }
    } else if (trick === 'poof') { // gone in a puff of smoke, back on the other side
      const puff = at => { for (let j = 0; j < 22; j++) { const a = j * 0.571; this.add({ x: 195 + at + Math.cos(a) * 30, y: 160 + Math.sin(a) * 34, vx: Math.cos(a) * 95, vy: Math.sin(a) * 75, life: 0.35 + Math.random() * 0.25, s: 16, c: ['#FFFFFF', '#C9B6FF', '#FFE6F3'][j % 3] }); } };
      if (T < 400) { sy = [0.8, 0.7][beat(80) % 2]; sx = 1.2; f = 2; }
      else if (T < 1280) { hide = true; if (this.once('a')) puff(this.x0); }
      else { x = 95 * this.side; if (this.once('b')) puff(x); say = word; if (T < 1440) { sy = 1.2; f = 3; } else cheer(1440, 340, 26); }
    } else if (trick === 'zap') { // charges up, then lets it go
      if (T < 1200) { f = 2; sy = [0.8, 0.9][beat(160) % 2]; x += beat(80) % 2 ? 4 : -4; over = () => { const s = beat(240) % 2; this.shape(BOLT, 195 + x - 100, 110 + s * 40, '#8FE6E0'); this.shape(BOLT, 195 + x + 70, 150 - s * 40, '#FFE6F3'); }; }
      else {
        if (this.once('z')) this.burst(30, 195 + x, 130, ['#8FE6E0', '#FFFFFF', '#FFE6F3'], 300, { life: 0.6 });
        say = word; if (T < 1440) { sy = 1.2; f = 3; y = 24; } else cheer(1440, 400, 28);
        if (T < 1840) over = () => { for (const s of [-1, 1]) { const X = this.P(195 + x) + s * 12; ctx.fillStyle = s < 0 ? '#8FE6E0' : '#FFE6F3'; [3, 2, 1, 1, 3, 2, 1, 0].forEach((o, j) => ctx.fillRect(X + o - 1, 5 + j * 3, j === 3 ? 5 : 2, 3)); } };
      }
    } else if (trick === 'clone') { // splits in three, and back again
      const out = T < 400 ? 0 : T < 2400 ? Math.min(1, (T - 400) / 320) : Math.max(0, 1 - (T - 2400) / 320); x = lerp(this.x0, 0, T / 400);
      if (T < 400) { sy = [0.7, 0.8][beat(80) % 2]; sx = 1.2; f = 2; }
      else { f = 3; const hop = n => T > 720 && T < 2400 ? 30 * arc(((T - 720 + n * 160) % 480) / 480) : 0; y = hop(1); if (out) twins = [[-122 * out, hop(0)], [122 * out, hop(2)]]; if (T < 2500) say = word; if (T > 2720 && this.once('m')) this.burst(16, 195, 130, ['#FFFFFF', '#C9B6FF', '#8FE6E0'], 200, { life: 0.5 }); }
    } else if (trick === 'sing') { // sways while the notes float up
      const b = Math.floor(T / 320); lean = [-2, 2][b % 2]; y = 12 * arc((T % 320) / 320); f = b % 4 === 3 ? 2 : 3; say = T > 320 ? word : '';
      if (T < 2560 && this.once('n' + b)) this.add({ x: 195 + x + (b % 2 ? 62 : -90), y: 150, vx: (b % 2 ? 1 : -1) * 22, vy: -62, life: 1.5, c: ['#8FE6E0', '#FFE6F3', '#FFB3DA'][b % 3], k: 'note' });
    } else if (trick === 'sneeze') {
      const home = lerp(this.x0, -20, T / 400);
      if (T < 1200) { x = home; f = 2; lean = -Math.min(3, Math.floor(T / 300)); sy = 1 + Math.min(0.2, T / 6000); say = T < 640 ? 'Ah...' : 'Ah... ah...'; }
      else {
        const p = (T - 1200) / 400; x = lerp(home, -85, p); say = word;
        if (p < 0.8) { f = 3; lean = 3; sy = 0.8; for (let j = 0; j < 5; j++) this.add({ x: 215 + x + mouthX, y: 218 - mouth, vx: 200 + Math.random() * 330, vy: -120 + Math.random() * 170, gy: 90, life: 0.7, s: j ? 8 : 16, c: ['#FFFFFF', '#A9D3FF', '#FFE6F3'][j % 3] }); }
        else { f = T < 2100 ? 2 : 3; sy = T < 1760 ? 0.8 : 1; x = lerp(-85, -20, (T - 1900) / 600); }
      }
    } else if (trick === 'dig') { // under the ground and up on the other side
      const to = 95 * this.side, dirt = at => { for (let j = 0; j < 3; j++) this.add({ x: 195 + at + (Math.random() * 2 - 1) * 45, y: 218, vx: (Math.random() * 2 - 1) * 90, vy: -110 - Math.random() * 70, gy: 420, life: 0.5, c: ['#C9B6FF', '#C795BA', '#E6DFFF'][j] }); };
      if (T < 240) { sy = 0.8; sx = 1.2; }
      else if (T < 800) { y = -145 * (T - 240) / 560; x += beat(80) % 2 ? 4 : -4; dirt(this.x0); }
      else if (T < 1440) { hide = true; const at = lerp(this.x0, to, (T - 800) / 560); dirt(at); over = () => { const X = this.P(195 + at); ctx.fillStyle = '#2B2350'; ctx.fillRect(X - 5, GROUND - 2, 10, 2); ctx.fillRect(X - 3, GROUND - 3, 6, 1); ctx.fillStyle = '#C9B6FF'; ctx.fillRect(X - 4, GROUND - 1, 8, 1); ctx.fillRect(X - 2, GROUND - 2, 4, 1); }; }
      else { x = to; f = 3; say = word; if (T < 1840) { const p = (T - 1440) / 400; y = p < 0.3 ? lerp(-145, 60, p / 0.3) : 60 * (1 - (p - 0.3) / 0.7); sy = 1.1; if (this.once('u')) { dirt(to); dirt(to); dirt(to); } } else { if (this.once('d')) this.dust(195 + x); cheer(1840, 380, 20); } }
    }
    if (act === 'dash' && T > 1180) this.x = 0;
    if (act === 'trick' && T > length - 100) this.x = x;

    // sea bubbles go behind the character, everything else in front
    this.parts = this.parts.filter(p => (p.age += dt) < p.life);
    const paint = back => this.parts.forEach(p => {
      if ((p.k === 'ring') !== back) return;
      p.vy += p.gy * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life - p.age < 0.25 && beat(80) % 2) return;
      if (p.k === 'heart') this.shape(HEART, p.x - 16, p.y, p.c);
      else if (p.k === 'note') this.shape(NOTE, p.x, p.y, p.c);
      else if (p.k === 'z') this.shape(p.age < 0.6 ? ['##', '##'] : ['####', '..#.', '.#..', '####'], p.x, p.y, p.c);
      else { const n = p.s > 14 ? 2 : 1; ctx.fillStyle = p.c; ctx.fillRect(this.P(p.x), this.P(p.y), n, n); }
    });
    paint(true);
    for (const [px, py] of [...twins.map(([dx, dy]) => [x + dx, dy]), ...(hide ? [] : [[x, y]])]) {
      const w = py > 90 ? 6 : py > 30 ? 9 : 13; // the shadow shrinks as it jumps
      if (py >= 0) { ctx.fillStyle = shade ? '#3A2C7A' : '#2B2350'; ctx.fillRect(this.P(195 + px) - Math.floor(w / 2), GROUND - 1, w, 1); }
      this.stamp(px, py, sx, sy, rot, lean, f);
    }
    if (over) over();
    paint(false);
    if (this.said !== say) this.tell(this.said = say);
  }
}
