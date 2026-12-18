// admin.html 独立入口：两个页签 —— 剧照库（教父短片用的图）· 曲库（配乐）
import { createStore } from './store.js';
import { AdminPanel } from './AdminPanel.js';
import { StillsPanel } from '../film/StillsPanel.js';

createStore().then((store) => {
  const root = document.getElementById('admin');
  const tabs = document.createElement('nav'); tabs.className = 'adm-tabs'; tabs.setAttribute('role', 'tablist');
  const boxes = { stills: document.createElement('div'), music: document.createElement('div') };
  const panels = { stills: new StillsPanel(boxes.stills, store), music: new AdminPanel(boxes.music, store, { standalone: true }) };
  const labels = { stills: '剧照库', music: '曲库' };
  const btns = {};
  for (const k of Object.keys(boxes)) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = labels[k]; b.setAttribute('role', 'tab');
    b.onclick = () => { location.hash = k === 'music' ? '#music' : '#stills'; };
    btns[k] = b; tabs.appendChild(b);
    boxes[k].hidden = true;
  }
  root.append(tabs, boxes.stills, boxes.music);
  const show = () => {
    const k = location.hash === '#music' ? 'music' : 'stills';
    for (const [n, box] of Object.entries(boxes)) { box.hidden = n !== k; btns[n].classList.toggle('on', n === k); btns[n].setAttribute('aria-selected', String(n === k)); }
    panels[k].open();
    document.title = `${labels[k]} · 后台`;
  };
  addEventListener('hashchange', show);
  show();
});
