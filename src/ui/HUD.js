// HUD：字幕、对话气泡、交互提示、资金、区域标题、电影遮幅
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.el = {
      sub: $('subtitle'), subText: $('subText'), subWho: $('subWho'),
      prompt: $('prompt'), cash: $('cash'), toast: $('toasts'),
      zone: $('zone'), zoneName: $('zoneName'), zoneSub: $('zoneSub'),
      bubbles: $('bubbles'), lbTop: $('lbTop'), lbBot: $('lbBot'),
    };
    this.subTimer = 0;
    this.zoneTimer = 0;
    this.bubbleMap = new Map();
    this._cash = 0;
    this._shown = 0;
  }

  subtitle(text, who, dur = 4.5) {
    const { sub, subText, subWho } = this.el;
    if (!text) { sub.classList.remove('on'); this.subTimer = 0; return; }
    subText.textContent = text;
    subWho.textContent = who || '';
    subWho.style.display = who ? '' : 'none';
    sub.classList.add('on');
    this.subTimer = dur;
  }

  prompt(text) {
    const p = this.el.prompt;
    if (text) { if (p.textContent !== text) p.textContent = text; p.classList.add('on'); }
    else p.classList.remove('on');
  }

  setCash(v) { this._cash = v; }

  toast(text, kind = '') {
    const d = document.createElement('div');
    d.className = 'toast ' + kind;
    d.textContent = text;
    this.el.toast.appendChild(d);
    requestAnimationFrame(() => d.classList.add('on'));
    setTimeout(() => { d.classList.remove('on'); setTimeout(() => d.remove(), 600); }, 3200);
  }

  zone(name, sub) {
    this.el.zoneName.textContent = name;
    this.el.zoneSub.textContent = sub || '';
    this.el.zone.classList.remove('on');
    void this.el.zone.offsetWidth;
    this.el.zone.classList.add('on');
  }

  letterbox(on) {
    this.el.lbTop.classList.toggle('on', !!on);
    this.el.lbBot.classList.toggle('on', !!on);
  }

  // 头顶对话气泡
  bubble(npc, text, dur = 3.5) {
    let b = this.bubbleMap.get(npc);
    if (!b) {
      const d = document.createElement('div'); d.className = 'bubble';
      d.innerHTML = '<b></b><span></span>';
      this.el.bubbles.appendChild(d);
      b = { d, t: 0 };
      this.bubbleMap.set(npc, b);
    }
    b.d.querySelector('b').textContent = npc.name;
    b.d.querySelector('span').textContent = text;
    b.t = dur;
    b.d.classList.add('on');
  }

  update(dt, camera) {
    if (this.subTimer > 0) { this.subTimer -= dt; if (this.subTimer <= 0) this.el.sub.classList.remove('on'); }
    // 资金滚动计数
    if (this._shown !== this._cash) {
      const diff = this._cash - this._shown;
      this._shown += Math.abs(diff) < 10 ? diff : diff * Math.min(1, dt * 6);
      this._shown = Math.round(this._shown);
      this.el.cash.textContent = '$' + this._shown.toLocaleString('en-US');
    }
    const v = new THREE.Vector3();
    for (const [npc, b] of this.bubbleMap) {
      b.t -= dt;
      if (b.t <= 0) { b.d.classList.remove('on'); if (b.t < -1) { b.d.remove(); this.bubbleMap.delete(npc); } continue; }
      v.set(npc.pos.x, npc.pos.y + 2.15 * (npc.cfg.look?.height ?? 1) - (npc.anim?.startsWith('sit') ? 0.35 : 0), npc.pos.z).project(camera);
      const far = camera.position.distanceTo(npc.pos) > 14;
      const vis = !far && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      b.d.style.opacity = vis ? '' : '0';
      b.d.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    }
  }
}
