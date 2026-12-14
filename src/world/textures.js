// 程序化贴图：全部用 Canvas 现场绘制，零外部素材依赖。
import * as THREE from 'three';

const cache = new Map();

function canvasTex(key, w, h, draw, { repeat = [1, 1], srgb = true, aniso = 8 } = {}) {
  const k = key + repeat.join(',');
  if (cache.has(k)) return cache.get(k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(k, t);
  return t;
}

// 简单可复现随机
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function noiseFill(g, w, h, alpha, r) {
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * alpha;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// 黑金大理石地砖
export function marbleTex(repeat) {
  return canvasTex('marble', 1024, 1024, (g, w, h) => {
    const r = rng(7);
    const tiles = 2;
    const ts = w / tiles;
    for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) {
      const dark = (x + y) % 2 === 0;
      g.fillStyle = dark ? '#0b0a0c' : '#17120f';
      g.fillRect(x * ts, y * ts, ts, ts);
      // 金色/白色纹理脉络
      for (let v = 0; v < 9; v++) {
        g.beginPath();
        let px = x * ts + r() * ts, py = y * ts + r() * ts;
        g.moveTo(px, py);
        for (let s = 0; s < 22; s++) {
          px += (r() - 0.5) * 60; py += (r() - 0.3) * 40;
          g.lineTo(px, py);
        }
        g.strokeStyle = r() < 0.5
          ? `rgba(212,166,74,${0.12 + r() * 0.25})`
          : `rgba(235,225,210,${0.04 + r() * 0.1})`;
        g.lineWidth = 0.6 + r() * 2.2;
        g.stroke();
      }
    }
    // 金色勾缝
    g.strokeStyle = 'rgba(212,166,74,0.85)';
    g.lineWidth = 5;
    for (let i = 0; i <= tiles; i++) {
      g.beginPath(); g.moveTo(i * ts, 0); g.lineTo(i * ts, h); g.stroke();
      g.beginPath(); g.moveTo(0, i * ts); g.lineTo(w, i * ts); g.stroke();
    }
    noiseFill(g, w, h, 10, r);
  }, { repeat });
}

// 酒红色地毯 + 金色菱形花纹
export function carpetTex(repeat) {
  return canvasTex('carpet', 512, 512, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#4a070d';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(212,166,74,0.55)';
    g.lineWidth = 3;
    const s = 128;
    for (let y = -s; y < h + s; y += s) for (let x = -s; x < w + s; x += s) {
      g.beginPath();
      g.moveTo(x + s / 2, y); g.lineTo(x + s, y + s / 2);
      g.lineTo(x + s / 2, y + s); g.lineTo(x, y + s / 2); g.closePath();
      g.stroke();
      g.fillStyle = 'rgba(212,166,74,0.35)';
      g.beginPath(); g.arc(x + s / 2, y + s / 2, 9, 0, Math.PI * 2); g.fill();
    }
    noiseFill(g, w, h, 26, r);
  }, { repeat });
}

// 暗色锦缎墙纸
export function damaskTex(repeat) {
  return canvasTex('damask', 512, 512, (g, w, h) => {
    const r = rng(11);
    g.fillStyle = '#1d0609';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,20,30,0.45)';
    const s = 128;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      const ox = (y / s) % 2 ? s / 2 : 0;
      g.save(); g.translate(x + ox + s / 2, y + s / 2);
      for (let i = 0; i < 8; i++) {
        g.rotate(Math.PI / 4);
        g.beginPath(); g.ellipse(0, 22, 8, 22, 0, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
    // 竖向金线
    g.fillStyle = 'rgba(212,166,74,0.18)';
    for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
    noiseFill(g, w, h, 14, r);
  }, { repeat });
}

// 赌桌绿绒
export function feltTex() {
  return canvasTex('felt', 256, 256, (g, w, h) => {
    const r = rng(5);
    g.fillStyle = '#0d4a2e';
    g.fillRect(0, 0, w, h);
    noiseFill(g, w, h, 22, r);
  }, { repeat: [3, 3] });
}

// 桃花心木纹
export function woodTex(repeat = [1, 1]) {
  return canvasTex('wood', 512, 512, (g, w, h) => {
    const r = rng(9);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#2a0f07'); grad.addColorStop(0.5, '#3b1609'); grad.addColorStop(1, '#250c06');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      g.strokeStyle = `rgba(${10 + r() * 30},${4 + r() * 8},2,${0.2 + r() * 0.4})`;
      g.lineWidth = 0.5 + r() * 2;
      g.beginPath();
      let x = r() * w; g.moveTo(x, 0);
      for (let y = 0; y < h; y += 16) { x += (r() - 0.5) * 6; g.lineTo(x, y); }
      g.stroke();
    }
  }, { repeat });
}

// 轮盘赌桌下注区
export function rouletteLayoutTex() {
  return canvasTex('rlayout', 1024, 512, (g, w, h) => {
    g.fillStyle = '#0d4a2e'; g.fillRect(0, 0, w, h);
    const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
    const cw = 64, ch = 80, ox = 150, oy = 80;
    g.font = 'bold 30px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeStyle = '#e8dcc0'; g.lineWidth = 3;
    // 0
    g.fillStyle = '#0a7a3a';
    g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox - 70, oy + ch * 1.5); g.lineTo(ox, oy + ch * 3); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.fillText('0', ox - 30, oy + ch * 1.5);
    for (let n = 1; n <= 36; n++) {
      const col = Math.floor((n - 1) / 3), row = 2 - ((n - 1) % 3);
      const x = ox + col * cw, y = oy + row * ch;
      g.fillStyle = '#0d4a2e'; g.fillRect(x, y, cw, ch); g.strokeRect(x, y, cw, ch);
      g.fillStyle = reds.has(n) ? '#b3121b' : '#111';
      g.beginPath(); g.ellipse(x + cw / 2, y + ch / 2, 24, 28, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#f4ead2'; g.fillText(String(n), x + cw / 2, y + ch / 2 + 1);
    }
    const labels = ['1st 12', '2nd 12', '3rd 12'];
    g.font = 'bold 28px Georgia, serif';
    labels.forEach((l, i) => {
      const x = ox + i * cw * 4, y = oy + ch * 3;
      g.strokeRect(x, y, cw * 4, 70); g.fillStyle = '#f4ead2'; g.fillText(l, x + cw * 2, y + 35);
    });
    const bottom = ['1-18', 'EVEN', '◆', '◆', 'ODD', '19-36'];
    bottom.forEach((l, i) => {
      const x = ox + i * cw * 2, y = oy + ch * 3 + 70;
      g.strokeRect(x, y, cw * 2, 70);
      g.fillStyle = l === '◆' ? (i === 2 ? '#b3121b' : '#111') : '#f4ead2';
      g.font = l === '◆' ? 'bold 54px serif' : 'bold 24px Georgia, serif';
      g.fillText(l, x + cw, y + 37);
    });
    g.strokeStyle = 'rgba(212,166,74,0.9)'; g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
  }, { repeat: [1, 1] });
}

// 21 点桌面弧形文字
export function blackjackTex() {
  return canvasTex('bj', 1024, 512, (g, w, h) => {
    g.fillStyle = '#0d4a2e'; g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, -260);
    g.strokeStyle = 'rgba(232,210,150,0.85)'; g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, 560, 0.35 * Math.PI, 0.65 * Math.PI); g.stroke();
    g.beginPath(); g.arc(0, 0, 640, 0.32 * Math.PI, 0.68 * Math.PI); g.stroke();
    g.fillStyle = 'rgba(232,210,150,0.9)';
    g.font = 'bold 34px Georgia, serif'; g.textAlign = 'center';
    const txt = 'BLACKJACK PAYS 3 TO 2  ·  DEALER STANDS ON 17';
    const total = 0.3 * Math.PI;
    for (let i = 0; i < txt.length; i++) {
      const a = 0.65 * Math.PI - (i / (txt.length - 1)) * total;
      g.save(); g.rotate(a); g.translate(600, 0); g.rotate(-Math.PI / 2);
      g.fillText(txt[i], 0, 0); g.restore();
    }
    // 下注圈
    for (let i = 0; i < 5; i++) {
      const a = 0.62 * Math.PI - (i / 4) * 0.24 * Math.PI;
      g.beginPath(); g.arc(Math.cos(a) * 720, Math.sin(a) * 720, 34, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  });
}

// 轮盘转盘顶面
export const ROULETTE_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export function rouletteWheelTex() {
  return canvasTex('rwheel', 1024, 1024, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    const reds = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
    g.fillStyle = '#2a1206'; g.fillRect(0, 0, w, h);
    const n = ROULETTE_ORDER.length, step = (Math.PI * 2) / n;
    for (let i = 0; i < n; i++) {
      const num = ROULETTE_ORDER[i];
      const a0 = i * step - step / 2 - Math.PI / 2, a1 = a0 + step;
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 500, a0, a1); g.closePath();
      g.fillStyle = num === 0 ? '#0a7a3a' : reds.has(num) ? '#a3111a' : '#0e0e10';
      g.fill();
      g.strokeStyle = '#d4a64a'; g.lineWidth = 3; g.stroke();
      g.save(); g.translate(cx, cy); g.rotate(i * step);
      g.fillStyle = '#f4ead2'; g.font = 'bold 34px Georgia, serif'; g.textAlign = 'center';
      g.fillText(String(num), 0, -440);
      g.restore();
    }
    // 内圈木质与金色
    g.beginPath(); g.arc(cx, cy, 360, 0, Math.PI * 2); g.fillStyle = '#3b1609'; g.fill();
    g.lineWidth = 10; g.strokeStyle = '#d4a64a'; g.stroke();
    for (let i = 0; i < 8; i++) {
      g.save(); g.translate(cx, cy); g.rotate(i * Math.PI / 4);
      g.fillStyle = 'rgba(212,166,74,0.8)'; g.fillRect(-6, -350, 12, 250); g.restore();
    }
    g.beginPath(); g.arc(cx, cy, 120, 0, Math.PI * 2); g.fillStyle = '#d4a64a'; g.fill();
  }, { aniso: 4 });
}

// 霓虹灯文字
export function neonTextTex(text, { color = '#ff2a6d', font = '900 150px Georgia, serif', w = 2048, h = 320, sub = null, subColor = '#ffd27a' } = {}) {
  return canvasTex('neon' + text + color + (sub || ''), w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = font;
    const y = sub ? h * 0.42 : h / 2;
    for (let i = 0; i < 4; i++) {
      g.shadowColor = color; g.shadowBlur = 40 - i * 10;
      g.strokeStyle = color; g.lineWidth = 10 - i * 2;
      g.strokeText(text, w / 2, y);
    }
    g.shadowBlur = 0;
    g.fillStyle = '#fff6f0';
    g.fillText(text, w / 2, y);
    if (sub) {
      g.font = '600 64px Georgia, serif';
      g.shadowColor = subColor; g.shadowBlur = 24;
      g.fillStyle = subColor; g.fillText(sub, w / 2, h * 0.84);
    }
  }, { aniso: 4 });
}

// 软烟雾 sprite
export function smokeTex() {
  return canvasTex('smoke', 128, 128, (g, w, h) => {
    const r = rng(21);
    for (let i = 0; i < 14; i++) {
      const x = w / 2 + (r() - 0.5) * 40, y = h / 2 + (r() - 0.5) * 40;
      const grad = g.createRadialGradient(x, y, 0, x, y, 30 + r() * 30);
      grad.addColorStop(0, 'rgba(255,255,255,0.18)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }
  }, { srgb: false });
}

// 纸钞
export function billTex() {
  return canvasTex('bill', 256, 112, (g, w, h) => {
    g.fillStyle = '#c9d8b2'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3d5a35'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#3d5a35';
    g.beginPath(); g.ellipse(w / 2, h / 2, 30, 38, 0, 0, Math.PI * 2); g.fill();
    g.font = 'bold 36px Georgia, serif'; g.fillText('100', 18, 44); g.fillText('100', w - 78, h - 18);
  });
}

// 扑克牌背面
export function cardBackTex() {
  return canvasTex('cardback', 128, 180, (g, w, h) => {
    g.fillStyle = '#f4ead2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8a0d12'; g.fillRect(8, 8, w - 16, h - 16);
    g.strokeStyle = 'rgba(212,166,74,0.9)'; g.lineWidth = 2;
    for (let i = -h; i < w + h; i += 12) {
      g.beginPath(); g.moveTo(i, 8); g.lineTo(i + h, h); g.stroke();
    }
  });
}

// 老虎机屏幕（会被动态重绘，所以不走缓存）
export function makeSlotScreen() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext('2d'), tex };
}

// 油画肖像（教父办公室）
export function portraitTex() {
  return canvasTex('portrait', 256, 320, (g, w, h) => {
    const r = rng(33);
    const bg = g.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h / 2, 220);
    bg.addColorStop(0, '#4a2a14'); bg.addColorStop(1, '#0d0603');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // 剪影人像
    g.fillStyle = '#120806';
    g.beginPath(); g.ellipse(w / 2, h * 0.38, 46, 58, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(40, h); g.quadraticCurveTo(w / 2, h * 0.5, w - 40, h); g.fill();
    g.fillStyle = '#d6b48a';
    g.beginPath(); g.ellipse(w / 2, h * 0.4, 34, 44, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#120806'; g.fillRect(w / 2 - 54, h * 0.24, 108, 14); g.fillRect(w / 2 - 36, h * 0.15, 72, 34);
    g.fillStyle = '#7a0a10'; g.fillRect(w / 2 - 6, h * 0.62, 12, 60);
    noiseFill(g, w, h, 30, r);
  });
}
