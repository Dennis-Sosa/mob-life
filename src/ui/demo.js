// 示例画面：没有图片时用代码画一张（湖畔黄昏 / 霓虹雨夜），层次分明，方便看 3D 效果
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export const DEMOS = [
  { id: 'lake', idea: '黄昏的湖边，远山一层一层淡下去，风很轻，像一段快要想不起来的回忆', draw: drawLake },
  { id: 'neon', idea: '雨夜的霓虹街头，一个人撑着伞慢慢走回家', draw: drawNeon },
];

export function demoCanvas(i = 0) {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 1000;
  DEMOS[i % DEMOS.length].draw(c.getContext('2d'), c.width, c.height);
  return c;
}

function ridge(g, w, base, amp, seed, color, rough = 1) {
  const r = rnd(seed); const ph = [r() * 9, r() * 9, r() * 9];
  g.fillStyle = color; g.beginPath(); g.moveTo(0, 1e4);
  for (let x = 0; x <= w; x += 4) {
    const t = x / w;
    const y = base - amp * (0.55 * Math.sin(t * 3.1 + ph[0]) + 0.3 * Math.sin(t * 7.3 + ph[1]) * rough + 0.15 * Math.sin(t * 17 + ph[2]) * rough + 0.08 * (r() - 0.5) * rough);
    g.lineTo(x, y);
  }
  g.lineTo(w, 1e4); g.closePath(); g.fill();
}

function drawLake(g, w, h) {
  const horizon = 640;
  let gr = g.createLinearGradient(0, 0, 0, horizon);
  gr.addColorStop(0, '#141a3e'); gr.addColorStop(0.45, '#6b3d6b'); gr.addColorStop(0.78, '#e0796a'); gr.addColorStop(1, '#f7c27e');
  g.fillStyle = gr; g.fillRect(0, 0, w, horizon);
  const r = rnd(7);
  for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.5})`; g.fillRect(r() * w, r() * 260, 1.4, 1.4); }
  // 太阳与光晕
  const sx = 1040, sy = 560;
  gr = g.createRadialGradient(sx, sy, 10, sx, sy, 420);
  gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.08, 'rgba(255,214,150,0.9)'); gr.addColorStop(0.3, 'rgba(255,160,110,0.25)'); gr.addColorStop(1, 'rgba(255,140,100,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, horizon);
  // 云
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `rgba(255,${170 + r() * 50},${150 + r() * 40},${0.08 + r() * 0.1})`;
    g.beginPath(); g.ellipse(r() * w, 150 + r() * 260, 160 + r() * 260, 14 + r() * 22, 0, 0, Math.PI * 2); g.fill();
  }
  // 山：越远越淡（空气透视）
  ridge(g, w, 560, 120, 3, '#b0647a', 0.6);
  ridge(g, w, 600, 110, 11, '#7d4566', 0.8);
  ridge(g, w, 640, 90, 19, '#4c2c4e', 1);
  ridge(g, w, 668, 70, 29, '#2a1a33', 1.2);
  // 湖面：天空的倒影 + 波纹
  gr = g.createLinearGradient(0, horizon, 0, h);
  gr.addColorStop(0, '#d98a72'); gr.addColorStop(0.25, '#6b3d5c'); gr.addColorStop(1, '#120f22');
  g.fillStyle = gr; g.fillRect(0, 660, w, h - 660);
  for (let i = 0; i < 260; i++) {
    const y = 670 + Math.pow(r(), 1.6) * 300, len = 20 + r() * 120 * (y - 640) / 300;
    const x = sx + (r() - 0.5) * (80 + (y - 640) * 1.4);
    g.fillStyle = `rgba(255,${200 + r() * 40},150,${0.25 * (1 - (y - 660) / 340)})`; g.fillRect(x - len / 2, y, len, 1.5);
  }
  // 近处岸边与松树剪影
  g.fillStyle = '#0b0912';
  g.beginPath(); g.moveTo(0, 880); g.quadraticCurveTo(300, 830, 620, 900); g.lineTo(620, h); g.lineTo(0, h); g.fill();
  g.beginPath(); g.moveTo(w, 860); g.quadraticCurveTo(1350, 840, 1180, 920); g.lineTo(1180, h); g.lineTo(w, h); g.fill();
  const pine = (x, y, s) => {
    g.fillRect(x - 3 * s, y - 40 * s, 6 * s, 40 * s);
    for (let k = 0; k < 7; k++) {
      const yy = y - 40 * s - k * 34 * s, ww = (70 - k * 9) * s;
      g.beginPath(); g.moveTo(x, yy - 52 * s); g.lineTo(x - ww, yy); g.lineTo(x + ww, yy); g.fill();
    }
  };
  pine(120, 900, 1.5); pine(260, 880, 1.1); pine(420, 905, 0.8); pine(1460, 880, 1.6); pine(1320, 890, 1.0);
}

function drawNeon(g, w, h) {
  const vx = w * 0.52, vy = h * 0.47;
  let gr = g.createLinearGradient(0, 0, 0, vy);
  gr.addColorStop(0, '#05060d'); gr.addColorStop(1, '#2a1838');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // 远处的城市光
  gr = g.createRadialGradient(vx, vy, 5, vx, vy, 380);
  gr.addColorStop(0, 'rgba(255,120,200,0.55)'); gr.addColorStop(1, 'rgba(255,120,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = rnd(5);
  // 两侧楼面（一点透视）
  const side = (dir) => {
    const x0 = dir < 0 ? 0 : w, xe = vx + dir * 60;
    g.fillStyle = '#0d0b16';
    g.beginPath(); g.moveTo(x0, -50); g.lineTo(xe, vy - 120); g.lineTo(xe, vy + 40); g.lineTo(x0, h * 0.82); g.fill();
    for (let i = 0; i < 26; i++) {               // 窗户：沿透视方向排列
      const t = Math.pow(i / 26, 0.8), x = x0 + (xe - x0) * t, sc = 1 - t * 0.93;
      const top = -50 + (vy - 120 + 50) * t, bot = h * 0.82 + (vy + 40 - h * 0.82) * t;
      for (let k = 0; k < 9; k++) {
        if (r() < 0.45) continue;
        const y = top + (bot - top) * (k + 0.3) / 9.5;
        g.fillStyle = r() < 0.7 ? `rgba(255,${190 + r() * 50},${120 + r() * 60},${0.5 + r() * 0.4})` : `rgba(120,200,255,${0.4 + r() * 0.4})`;
        g.fillRect(x, y, Math.max(1, 26 * sc) * -dir * -1, Math.max(1, 30 * sc));
      }
    }
    // 竖排霓虹招牌
    const signs = dir < 0 ? [[0.12, '#ff2a8a'], [0.32, '#29e3ff'], [0.55, '#ffb547']] : [[0.15, '#7cff6b'], [0.38, '#ff4fd8'], [0.6, '#29e3ff']];
    for (const [t, col] of signs) {
      const x = x0 + (xe - x0) * t, sc = 1 - t * 0.9, y = (-50 + (vy - 120 + 50) * t) + 140 * sc;
      g.shadowColor = col; g.shadowBlur = 40 * sc; g.fillStyle = col;
      g.fillRect(x - 14 * sc, y, 28 * sc, 260 * sc);
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.85)';
      g.fillRect(x - 5 * sc, y + 16 * sc, 10 * sc, 228 * sc);
    }
  };
  side(-1); side(1);
  // 湿漉漉的路面：倒影
  gr = g.createLinearGradient(0, vy + 40, 0, h);
  gr.addColorStop(0, '#1a1226'); gr.addColorStop(1, '#07060b');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(vx - 60, vy + 40); g.lineTo(vx + 60, vy + 40); g.lineTo(w, h * 0.82); g.lineTo(w, h); g.lineTo(0, h); g.lineTo(0, h * 0.82); g.fill();
  for (let i = 0; i < 140; i++) {
    const col = ['255,42,138', '41,227,255', '255,181,71', '255,79,216'][i % 4];
    const x = r() * w, y = vy + 60 + r() * (h - vy - 60);
    g.fillStyle = `rgba(${col},${0.08 + r() * 0.16})`; g.fillRect(x, y, 3 + r() * 5, 30 + r() * 120);
  }
  // 撑伞的人（中景）
  const px = vx - 40, py = h * 0.7;
  g.fillStyle = '#050409';
  g.beginPath(); g.ellipse(px, py - 150, 92, 38, 0, Math.PI, 0); g.fill();
  g.fillRect(px - 2, py - 150, 4, 70);
  g.beginPath(); g.ellipse(px, py - 95, 20, 22, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(px - 30, py - 75); g.lineTo(px + 30, py - 75); g.lineTo(px + 24, py + 40); g.lineTo(px - 24, py + 40); g.fill();
  g.fillRect(px - 20, py + 40, 14, 70); g.fillRect(px + 6, py + 40, 14, 70);
  g.fillStyle = 'rgba(255,90,170,0.18)'; g.fillRect(px - 30, py + 112, 60, 90);
  // 雨丝
  g.strokeStyle = 'rgba(200,220,255,0.18)'; g.lineWidth = 1.2;
  for (let i = 0; i < 700; i++) { const x = r() * w, y = r() * h, l = 18 + r() * 30; g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * 0.12, y + l); g.stroke(); }
}
