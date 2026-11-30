// Demonstração animada ("attract mode") gerada para qualquer ROM, desenhada num canvas de 240×135 em pixel art.
// Ciclo de 12 s: ecrã de título com o nome do jogo (3 s) e depois uma cena de jogo no estilo do género adivinhado.
// Tudo é calculado a partir do ID, do nome e do sistema da ROM: a mesma ROM dá sempre a mesma demonstração.
import { SYS_HUE, SHORT, hashStr, genreOf } from './romArt';

export const W = 240;
export const H = 135;
const CYCLE = 12;
const TITLE = 3;
const grass = (h, l) => `hsl(${95 + (((h % 30) + 30) % 30)} 50% ${l}%)`;
const hsl = (h, s, l) => `hsl(${((h % 360) + 360) % 360} ${s}% ${l}%)`;
function rngOf(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const mod = (a, n) => ((a % n) + n) % n;

function text(ctx, s, x, y, color, size = 8, align = 'left', shadow = true) {
  ctx.font = `bold ${size}px "Courier New", monospace`; ctx.textAlign = align;
  if (shadow) { ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillText(s, x + 1, y + 1); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function wrap(s, max) {
  const lines = []; let cur = '';
  for (const w of String(s).split(/\s+/).filter(Boolean)) {
    if (cur && (`${cur} ${w}`).length > max) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3).map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l));
}
function ridge(ctx, hs, step, off, base, color) {
  const n = hs.length; const o = mod(off, n * step); const first = Math.floor(o / step);
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, base);
  for (let k = -1; k <= Math.ceil(W / step) + 1; k++) ctx.lineTo(k * step - (o % step), base - hs[mod(k + first, n)]);
  ctx.lineTo(W, base); ctx.closePath(); ctx.fill();
}
function fighterSprite(ctx, x, y, dir, color, punch, bob) {
  const b = bob ? 1 : 0;
  ctx.fillStyle = '#f2c79b'; ctx.fillRect(x - 3, y + b, 7, 7);
  ctx.fillStyle = color; ctx.fillRect(x - 5, y + 7 + b, 11, 12);
  ctx.fillStyle = '#222'; ctx.fillRect(x - 5, y + 19, 4, 8); ctx.fillRect(x + 2, y + 19, 4, 8);
  ctx.fillStyle = '#f2c79b';
  if (punch) ctx.fillRect(dir > 0 ? x + 6 : x - 19, y + 9 + b, 14, 3); else ctx.fillRect(dir > 0 ? x + 5 : x - 8, y + 9 + b, 4, 6);
  ctx.fillStyle = '#c33'; ctx.fillRect(x - 3, y + 1 + b, 7, 2);
}

// ---------- cenas (init: dados fixos da ROM; draw: um quadro no tempo g, em segundos) ----------
const SCENES = {
  platform: {
    init: (R) => ({ m1: Array.from({ length: 12 }, () => 18 + R() * 30), m2: Array.from({ length: 16 }, () => 8 + R() * 22) }),
    draw(ctx, g, d, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, hsl(h + 200, 60, 52)); sky.addColorStop(1, hsl(h + 180, 50, 80));
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 4; i++) { const x = mod(i * 70 - g * 6, W + 40) - 20; const y = 18 + (i % 2) * 12; ctx.fillRect(x, y, 22, 6); ctx.fillRect(x + 4, y - 4, 12, 4); }
      ridge(ctx, d.m1, 40, g * 6, 108, hsl(h + 150, 30, 45));
      ridge(ctx, d.m2, 26, g * 14, 108, hsl(h + 120, 40, 33));
      const off = (g * 40) % 10;
      for (let x = -off; x < W; x += 10) {
        ctx.fillStyle = hsl(h + 30, 45, 33); ctx.fillRect(x, 108, 10, 27);
        ctx.fillStyle = grass(h, 40); ctx.fillRect(x, 108, 10, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x + 9, 112, 1, 23);
      }
      for (let i = 0; i < 4; i++) { const x = mod(i * 80 + 40 - g * 40, W + 80) - 40; ctx.fillStyle = '#e8a33a'; ctx.fillRect(x, 66, 10, 10); ctx.fillStyle = '#6b3f0e'; ctx.fillRect(x + 4, 68, 2, 4); ctx.fillRect(x + 4, 73, 2, 2); }
      for (let i = 0; i < 2; i++) {
        const x = W - mod(g * 55 + i * 130, W + 30); const st = Math.floor(g * 6) % 2;
        ctx.fillStyle = hsl(h + 10, 70, 38); ctx.fillRect(x, 99, 10, 8);
        ctx.fillStyle = '#fff'; ctx.fillRect(x + 2, 101, 2, 2); ctx.fillRect(x + 6, 101, 2, 2);
        ctx.fillStyle = '#000'; ctx.fillRect(x + st * 6, 107, 4, 1);
      }
      const ph = (g * 1.1) % 1; const jy = ph < 0.4 ? -Math.sin((ph / 0.4) * Math.PI) * 30 : 0; const x = 60; const y = Math.round(96 + jy); const run = Math.floor(g * 10) % 2;
      ctx.fillStyle = hsl(h + 180, 75, 48); ctx.fillRect(x, y - 2, 8, 3);
      ctx.fillStyle = '#f2c79b'; ctx.fillRect(x + 1, y + 1, 6, 4);
      ctx.fillStyle = hsl(h + 180, 75, 48); ctx.fillRect(x, y + 5, 8, 5);
      ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x + (run ? 0 : 1), y + 10, 3, 2); ctx.fillRect(x + (run ? 5 : 4), y + 10, 3, 2);
      if (ph < 0.4) { ctx.fillStyle = '#ffe066'; ctx.fillRect(x + 2, y - 10 - ph * 20, 4, 6); }
    },
  },
  shooter: {
    init: (R) => ({ stars: Array.from({ length: 70 }, () => [R() * W, R() * H, 1 + Math.floor(R() * 3)]) }),
    draw(ctx, g, d, h) {
      ctx.fillStyle = hsl(h + 220, 60, 6); ctx.fillRect(0, 0, W, H);
      d.stars.forEach(([x, y, l]) => { ctx.fillStyle = l === 3 ? '#fff' : l === 2 ? '#aab' : '#556'; ctx.fillRect(x, (y + g * l * 18) % H, l > 2 ? 2 : 1, l > 2 ? 2 : 1); });
      ctx.fillStyle = hsl(h + 40, 50, 30); ctx.beginPath(); ctx.arc(200, mod(40 + g * 3, H + 60) - 30, 18, 0, 7); ctx.fill();
      const fx = 50 + Math.sin(g * 0.9) * 30; const dead = Math.floor(g / 0.7) % 18; const boom = (g % 0.7) / 0.7;
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 6; c++) {
          const i = r * 6 + c; if (i < dead) continue;
          const x = fx + c * 24; const y = 22 + r * 14 + Math.sin(g * 3 + c) * 2;
          if (i === dead) { const s = 3 + boom * 10; ctx.fillStyle = `rgba(255,${Math.round(200 - boom * 150)},60,${1 - boom})`; ctx.fillRect(x + 5 - s / 2, y + 3 - s / 2, s, s); continue; }
          const wing = Math.floor(g * 4) % 2; ctx.fillStyle = hsl(h + 120 + r * 40, 70, 55);
          ctx.fillRect(x + 2, y, 8, 6); ctx.fillRect(x + (wing ? 0 : 1), y + 2, 2, 4); ctx.fillRect(x + (wing ? 10 : 9), y + 2, 2, 4);
          ctx.fillStyle = '#fff'; ctx.fillRect(x + 4, y + 2, 1, 1); ctx.fillRect(x + 7, y + 2, 1, 1);
        }
      }
      const shipX = (tt) => W / 2 + Math.sin(tt * 1.4) * 70; const sx = shipX(g);
      ctx.fillStyle = '#ffe066';
      for (let k = 0; k < 6; k++) { const age = ((g * 170 + k * 22) % 110) / 170; const by = 108 - age * 170; ctx.fillRect(shipX(g - age), by, 1, 4); }
      ctx.fillStyle = '#dfe7ff'; ctx.fillRect(sx - 1, 110, 3, 4); ctx.fillRect(sx - 5, 114, 11, 5);
      ctx.fillStyle = hsl(h, 80, 55); ctx.fillRect(sx - 7, 117, 3, 4); ctx.fillRect(sx + 5, 117, 3, 4);
      ctx.fillStyle = Math.floor(g * 12) % 2 ? '#ffb000' : '#ff5a00'; ctx.fillRect(sx - 1, 120, 3, 3);
    },
  },
  racing: {
    init: () => ({}),
    draw(ctx, g, d, h) {
      const hz = 58;
      const sky = ctx.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, hsl(h + 210, 70, 42)); sky.addColorStop(1, hsl(h + 20, 80, 70));
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, hz);
      ctx.fillStyle = hsl(h + 30, 90, 60); ctx.beginPath(); ctx.arc(170, hz - 6, 14, Math.PI, 0); ctx.fill();
      ctx.fillStyle = hsl(h + 250, 30, 32);
      for (let i = -1; i < 11; i++) { const bh = 8 + ((i + 20) * 37) % 9; ctx.fillRect(i * 26 - ((g * 4) % 26), hz - bh, 26, bh); }
      const curve = Math.sin(g * 0.45) * 70;
      for (let y = hz; y < H; y++) {
        const z = (y - hz) / (H - hz); const w = 8 + z * 230; const cx = W / 2 + curve * (1 - z) * (1 - z);
        const band = Math.floor((1 / (z + 0.06)) * 3 + g * 22) % 2;
        ctx.fillStyle = band ? grass(h, 28) : grass(h, 35); ctx.fillRect(0, y, W, 1);
        ctx.fillStyle = band ? '#e33' : '#fff'; ctx.fillRect(cx - w / 2 - w * 0.08, y, w * 1.16, 1);
        ctx.fillStyle = band ? '#555' : '#5e5e5e'; ctx.fillRect(cx - w / 2, y, w, 1);
        if (band) { ctx.fillStyle = '#eee'; ctx.fillRect(cx - w * 0.01, y, Math.max(1, w * 0.02), 1); }
      }
      const rz = (g * 0.25) % 1; const ry = hz + 6 + rz * 40; const rw = 6 + rz * 16; const rcx = W / 2 + curve * ((1 - (ry - hz) / (H - hz)) ** 2) + 12 * (1 - rz);
      ctx.fillStyle = hsl(h + 200, 70, 45); ctx.fillRect(rcx - rw / 2, ry, rw, rw * 0.5);
      const px = W / 2 + Math.sin(g * 0.45 + 0.6) * 12;
      ctx.fillStyle = '#111'; ctx.fillRect(px - 16, 122, 6, 6); ctx.fillRect(px + 10, 122, 6, 6);
      ctx.fillStyle = hsl(h, 80, 50); ctx.fillRect(px - 14, 112, 28, 12);
      ctx.fillStyle = hsl(h, 80, 35); ctx.fillRect(px - 9, 106, 18, 7);
      ctx.fillStyle = '#9cf'; ctx.fillRect(px - 7, 107, 14, 4);
      ctx.fillStyle = '#ff4'; ctx.fillRect(px - 13, 120, 4, 2); ctx.fillRect(px + 9, 120, 4, 2);
      text(ctx, `${180 + Math.round(Math.sin(g * 2) * 40)} KM/H`, 4, H - 11, '#fff', 7);
    },
  },
  sports: {
    init: (R) => ({ a: Array.from({ length: 4 }, () => [30 + R() * 80, 34 + R() * 80, R() * 6]), b: Array.from({ length: 4 }, () => [130 + R() * 80, 34 + R() * 80, R() * 6]) }),
    draw(ctx, g, d, h) {
      for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#2f8a3a' : '#35963f'; ctx.fillRect(i * 20, 14, 20, H - 14); }
      ctx.fillStyle = '#112233'; ctx.fillRect(0, 0, W, 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
      ctx.strokeRect(6.5, 20.5, W - 13, H - 27);
      ctx.beginPath(); ctx.moveTo(W / 2 + 0.5, 20); ctx.lineTo(W / 2 + 0.5, H - 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(W / 2, 77, 14, 0, 7); ctx.stroke();
      ctx.strokeRect(6.5, 55.5, 22, 44); ctx.strokeRect(W - 28.5, 55.5, 22, 44);
      const pos = (p, k) => [p[0] + Math.sin(g * 0.9 + p[2] + k) * 14, p[1] + Math.cos(g * 0.7 + p[2]) * 10];
      const A = d.a.map(pos); const B = d.b.map(pos);
      A.forEach(([x, y]) => { ctx.fillStyle = hsl(h, 75, 50); ctx.fillRect(x - 2, y - 5, 5, 6); ctx.fillStyle = '#f2c79b'; ctx.fillRect(x - 1, y - 8, 3, 3); });
      B.forEach(([x, y]) => { ctx.fillStyle = hsl(h + 180, 75, 55); ctx.fillRect(x - 2, y - 5, 5, 6); ctx.fillStyle = '#c99a6b'; ctx.fillRect(x - 1, y - 8, 3, 3); });
      const seq = Math.floor(g / 1.1); const p = (g % 1.1) / 1.1;
      const from = seq % 2 ? B[seq % 4] : A[seq % 4]; const to = seq % 2 ? A[(seq + 1) % 4] : B[(seq + 1) % 4];
      const bx = from[0] + (to[0] - from[0]) * p; const by = from[1] + (to[1] - from[1]) * p; const lift = Math.sin(p * Math.PI) * 10;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(bx - 1, by, 3, 1);
      ctx.fillStyle = '#fff'; ctx.fillRect(bx - 1, by - 2 - lift, 3, 3);
      text(ctx, `${Math.floor(seq / 5) % 4} - ${Math.floor(seq / 7) % 3}`, W / 2, 3, '#fff', 7, 'center');
    },
  },
  fighter: {
    init: (R) => ({ city: Array.from({ length: 14 }, () => 20 + R() * 45) }),
    draw(ctx, g, d, h) {
      const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, hsl(h + 280, 60, 18)); sky.addColorStop(1, hsl(h + 330, 70, 45));
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      d.city.forEach((bh, i) => {
        ctx.fillStyle = hsl(h + 260, 30, 13); ctx.fillRect(i * 18, 100 - bh, 16, bh);
        ctx.fillStyle = 'rgba(255,220,120,0.5)'; for (let wy = Math.ceil(104 - bh); wy < 96; wy += 7) if ((i + wy) % 3) ctx.fillRect(i * 18 + 4, wy, 2, 3);
      });
      ctx.fillStyle = hsl(h + 20, 30, 27); ctx.fillRect(0, 100, W, H - 100);
      ctx.fillStyle = hsl(h + 20, 30, 21); for (let x = 0; x < W; x += 16) ctx.fillRect(x, 100, 1, 35);
      const k = (g / 9) % 1; const lifeA = 1 - k * 0.7; const lifeB = 1 - k * 0.85;
      ctx.fillStyle = '#300'; ctx.fillRect(10, 14, 90, 6); ctx.fillRect(140, 14, 90, 6);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(10 + 90 * (1 - lifeA), 14, 90 * lifeA, 6); ctx.fillRect(140, 14, 90 * lifeB, 6);
      const turn = Math.floor(g / 0.55) % 2; const hit = (g % 0.55) / 0.55 < 0.35;
      fighterSprite(ctx, 92 + (turn === 0 && hit ? 4 : 0), 74, 1, hsl(h, 70, 50), turn === 0 && hit, Math.floor(g * 4) % 2);
      fighterSprite(ctx, 148 - (turn === 1 && hit ? 4 : 0), 74, -1, hsl(h + 180, 70, 50), turn === 1 && hit, Math.floor(g * 4 + 1) % 2);
      if (hit) { const sx = turn === 0 ? 133 : 107; ctx.fillStyle = '#fff6a0'; ctx.fillRect(sx - 4, 84, 9, 1); ctx.fillRect(sx, 80, 1, 9); ctx.fillRect(sx - 2, 82, 5, 5); }
      if (g < 1.2) text(ctx, g < 0.6 ? 'ROUND 1' : 'FIGHT!', W / 2, 44, '#ffe066', 14, 'center');
    },
  },
  puzzle: {
    init(R) {
      const cols = 8; const rows = 11; const cells = [];
      for (let c = 0; c < cols; c++) { const hh = 1 + Math.floor(R() * 5); for (let r = 0; r < hh; r++) cells.push([c, rows - 1 - r, Math.floor(R() * 5)]); }
      const top = Array.from({ length: cols }, (_, c) => Math.min(rows, ...cells.filter((x) => x[0] === c).map((x) => x[1])));
      return { cols, rows, cells, top, path: R() };
    },
    draw(ctx, g, d, h) {
      ctx.fillStyle = hsl(h + 230, 40, 10); ctx.fillRect(0, 0, W, H);
      for (let y = 14; y < H; y += 12) for (let x = ((y / 12) % 2) * 12; x < W; x += 24) { ctx.fillStyle = hsl(h + 230, 40, 14); ctx.fillRect(x, y, 12, 12); }
      const cs = 10; const ox = 80; const oy = 14;
      ctx.fillStyle = '#000'; ctx.fillRect(ox - 2, oy - 1, d.cols * cs + 4, d.rows * cs + 3);
      ctx.strokeStyle = hsl(h, 60, 60); ctx.lineWidth = 1; ctx.strokeRect(ox - 2.5, oy - 1.5, d.cols * cs + 5, d.rows * cs + 4);
      const block = (c, r, k) => {
        const x = ox + c * cs; const y = oy + r * cs;
        ctx.fillStyle = hsl(h + k * 60, 75, 52); ctx.fillRect(x, y, cs - 1, cs - 1);
        ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(x, y, cs - 1, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x, y + cs - 3, cs - 1, 2);
      };
      d.cells.forEach(([c, r, k]) => block(c, r, k));
      const fall = (d.rows - 2) / 1.6; const kind = Math.floor(g / fall) % 5;
      const pc = Math.max(0, Math.min(d.cols - 3, Math.floor(2 + Math.sin(g * 0.8 + d.path * 6) * 2.5 + 1.5)));
      const maxR = Math.min(d.top[pc] - 1, d.top[pc + 1] - 2, d.top[pc + 2] - 1);
      const pr = Math.min(Math.floor((g * 1.6) % (d.rows - 2)) - 1, maxR);
      [[0, 0], [1, 0], [2, 0], [1, 1]].forEach(([dc, dr]) => { if (pr + dr >= 0) block(pc + dc, pr + dr, kind); });
      if ((g % 3) < 0.4) { ctx.fillStyle = `rgba(255,255,255,${0.6 - (g % 3)})`; ctx.fillRect(ox, oy + (d.rows - 1) * cs, d.cols * cs, cs - 1); }
      text(ctx, 'NEXT', 176, 20, '#fff', 7);
      [[0, 0], [1, 0], [1, 1], [2, 1]].forEach(([dc, dr]) => { ctx.fillStyle = hsl(h + ((kind + 1) % 5) * 60, 75, 52); ctx.fillRect(178 + dc * 7, 32 + dr * 7, 6, 6); });
      text(ctx, 'LINES', 176, 60, '#fff', 7); text(ctx, String(Math.floor(g / 3)).padStart(3, '0'), 176, 70, '#ffe066', 7);
      text(ctx, 'LEVEL', 12, 20, '#fff', 7); text(ctx, String(1 + Math.floor(g / 6)).padStart(2, '0'), 12, 30, '#ffe066', 7);
    },
  },
  rpg: {
    init(R) {
      const cols = 20; const rows = 6; const map = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const v = R(); map.push(r === 3 ? 'p' : v < 0.12 ? 'w' : v < 0.3 ? 't' : v < 0.36 ? 'f' : 'g'); }
      return { cols, rows, map };
    },
    draw(ctx, g, d, h, name) {
      const ts = 16; const scroll = g * 14; const first = Math.floor(scroll / ts);
      ctx.fillStyle = grass(h, 38); ctx.fillRect(0, 0, W, H);
      for (let r = 0; r < d.rows; r++) {
        for (let k = -1; k <= W / ts + 1; k++) {
          const c = mod(k + first, d.cols); const x = Math.round(k * ts - (scroll % ts)); const y = 2 + r * ts; const tile = d.map[r * d.cols + c];
          ctx.fillStyle = tile === 'w' ? '#2a5fb0' : tile === 'p' ? '#c9a86a' : grass(h, 38); ctx.fillRect(x, y, ts, ts);
          if (tile === 'w' && Math.floor(g * 3 + c) % 2) { ctx.fillStyle = '#6fa0e8'; ctx.fillRect(x + 3, y + 5, 5, 1); }
          if (tile === 't') { ctx.fillStyle = '#5a3a1a'; ctx.fillRect(x + 7, y + 10, 3, 5); ctx.fillStyle = grass(h, 20); ctx.fillRect(x + 3, y + 2, 11, 9); }
          if (tile === 'f') { ctx.fillStyle = '#ff7ab0'; ctx.fillRect(x + 6, y + 6, 2, 2); ctx.fillStyle = '#ffe066'; ctx.fillRect(x + 10, y + 9, 2, 2); }
          if (tile === 'g' && (c + r) % 3 === 0) { ctx.fillStyle = grass(h, 30); ctx.fillRect(x + 4, y + 9, 1, 3); ctx.fillRect(x + 6, y + 8, 1, 4); }
        }
      }
      const hx = W / 2 - 4; const hy = 2 + 3 * ts + 1; const st = Math.floor(g * 6) % 2;
      ctx.fillStyle = hsl(h + 200, 70, 45); ctx.fillRect(hx, hy + 5, 9, 7);
      ctx.fillStyle = '#f2c79b'; ctx.fillRect(hx + 1, hy, 7, 6);
      ctx.fillStyle = '#5a2a10'; ctx.fillRect(hx + 1, hy - 1, 7, 2);
      ctx.fillStyle = '#222'; ctx.fillRect(hx + (st ? 1 : 2), hy + 12, 2, 2); ctx.fillRect(hx + (st ? 6 : 5), hy + 12, 2, 2);
      ctx.fillStyle = '#0b0b2a'; ctx.fillRect(6, 99, W - 12, 31);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(7.5, 100.5, W - 15, 28);
      const msg = `${name}…`; const n = Math.min(msg.length, Math.floor(g * 14));
      wrap(msg.slice(0, n), 34).slice(0, 2).forEach((l, i) => text(ctx, l, 13, 105 + i * 10, '#fff', 8, 'left', false));
      if (n >= msg.length && Math.floor(g * 2) % 2) text(ctx, '>', W - 18, 117, '#fff', 8, 'left', false);
    },
  },
};

function drawTitle(ctx, tt, h, name, sys, theme) {
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, hsl(h, 60, 9)); bg.addColorStop(1, hsl(h + 40, 70, 22));
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = hsl(h + 40, 80, 50); ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) { const y = Math.round(92 + ((i * 8 + tt * 16) % 44)) + 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  for (let i = -8; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 6, 92); ctx.lineTo(W / 2 + i * 40, H); ctx.stroke(); }
  ctx.globalAlpha = 1;
  const lines = wrap(name, 16); const size = lines.length > 2 ? 12 : 14; const drop = Math.min(1, tt / 0.6);
  const y0 = 44 - (lines.length * (size + 3)) / 2;
  lines.forEach((l, i) => text(ctx, l, W / 2, y0 + i * (size + 3) - (1 - drop) * 50, '#ffe066', size, 'center'));
  text(ctx, sys, W / 2, y0 + lines.length * (size + 3) + 4, hsl(h, 70, 78), 8, 'center');
  if (tt > 0.8 && Math.floor(tt * 2.5) % 2 === 0) text(ctx, 'PRESS START', W / 2, 106, theme, 8, 'center');
}
function hud(ctx, g, hi, seed, theme) {
  text(ctx, `1UP ${String(Math.floor(g * 173 + (seed % 97)) * 10).padStart(6, '0')}`, 4, 3, '#ffffff', 7);
  text(ctx, `HI ${String(hi).padStart(6, '0')}`, W - 4, 3, '#ffe066', 7, 'right');
  if (Math.floor(g * 2) % 2 === 0) text(ctx, 'DEMO', W - 4, H - 11, theme, 7, 'right');
}

/** Cria a demonstração de uma ROM. theme = cor do tema da app (texto PRESS START / DEMO). */
export function makeRomDemo(rom, theme = '#f5b82e') {
  const seed = hashStr(String(rom.id || rom.name || '?')); const R = rngOf(seed);
  const h = (SYS_HUE[rom.system] ?? 40) + (seed % 40) - 20;
  const genre = genreOf(rom.name, seed);
  const name = String(rom.name || '?').toUpperCase();
  const sys = SHORT[rom.system] || String(rom.system || '').toUpperCase();
  const hi = (10 + Math.floor(R() * 90)) * 1000;
  const scene = SCENES[genre]; const data = scene.init(R);
  return {
    genre,
    draw(ctx, time) {
      const tt = time % CYCLE;
      ctx.save(); ctx.textBaseline = 'top'; ctx.imageSmoothingEnabled = false;
      if (tt < TITLE) drawTitle(ctx, tt, h, name, sys, theme);
      else { const g = tt - TITLE; scene.draw(ctx, g, data, h, name); hud(ctx, g, hi, seed, theme); }
      ctx.restore();
    },
  };
}
