// 剧照库后台：上传剧照（上传时在本页算好景深一起存）、给每张标用途、点图标出镜头要推近的位置（比如一张脸）、
// 写这个镜头的字幕、排序、删除。服务器模式所有访客共用；本地模式只存在这个浏览器（IndexedDB）。
// 所有用户数据都用 textContent / value 写入，不拼 HTML。
import { CONFIG } from '../config.js';
import { ROLES, cleanStills, countRoles } from './schema.js';
import { loadImage, resized, dims } from '../vision/image.js';
import { estimateDepth } from '../vision/depth.js';
import { encodeDepthPNG } from './depthCodec.js';
import '../music/admin.css';
import './stills.css';

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const ROLE_HINT = {
  scene: '办公室、赌场、街头这类大场面，用来开场',
  crew: '一群手下 / 打手站在一起，最好看向镜头',
  face: '一个人的脸部特写：点一下脸，镜头会推近到那里',
  prop: '老大视角的物件：办公桌、雪茄、戒指、威士忌',
};

export class StillsPanel {
  constructor(container, store) {
    this.c = container; this.store = store;
    this.draft = null; this.saved = null; this.dirty = false;
    this.newRole = 'scene'; this.busy = false;
    store.onStills((st) => {
      this.saved = st;
      if (!this.dirty) { this.draft = structuredClone(st); this.render(); }
      else this.status('剧照库在别处有更新。保存会以本页为准（别处新上传的剧照会被删掉），或点“撤销”载入最新版。', 'warn');
    });
  }

  async open() {
    this.c.hidden = false;
    if (!this.draft) { this.saved = await this.store.loadStills(); this.draft = structuredClone(this.saved); }
    this.render();
    if (this.store.mode === 'server' && this.store.auth === 'token' && !this.store.token) this.status('服务器开启了令牌保护：先在右上角填写 ADMIN_TOKEN 才能上传 / 保存。', 'warn');
  }

  setDirty(v = true) {
    this.dirty = v;
    this.c.querySelector('.adm-save')?.classList.toggle('hot', v);
    const s = this.c.querySelector('.adm-dirty'); if (s) s.textContent = v ? '● 未保存' : '已保存';
  }
  status(msg, kind = 'info') { const s = this.c.querySelector('.adm-status'); if (s) { s.textContent = msg; s.dataset.kind = kind; } }

  async save() {
    try {
      this.saved = await this.store.saveStills(cleanStills(this.draft));
      this.draft = structuredClone(this.saved);
      this.setDirty(false); this.render();
      this.status(this.store.mode === 'server' ? '已保存到服务器。' : '已保存到本浏览器。', 'ok');
    } catch (e) { this.status('保存失败：' + e.message, 'err'); }
  }

  // ------------------------------------------------------------ 上传 ----
  async upload(files) {
    files = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!files.length || this.busy) return;
    if (this.dirty) await this.save();
    if (this.dirty) return;                     // 保存失败（比如令牌不对）就先别传
    this.busy = true; this.render();
    const F = CONFIG.film;
    let ok = 0;
    for (const [i, f] of files.entries()) {
      const tag = `第 ${i + 1}/${files.length} 张（${f.name}）`;
      try {
        this.status(`${tag}：读取图片…`);
        const img = await loadImage(f);
        const c = resized(img, F.stillMaxSide);
        const { w, h: hh } = dims(c);
        const image = await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('图片编码失败'))), 'image/jpeg', F.stillQuality));
        this.status(`${tag}：估计景深…（第一次要下载约 25–50 MB 的模型）`);
        const depth = await estimateDepth(c, {
          hasApi: this.store.mode === 'server',
          onStatus: (s) => {
            if (s.stage === 'model') this.status(`${tag}：${s.cached ? '读取缓存的模型' : `下载深度模型 · ${s.label} ${Math.round((s.progress || 0) * 100)}%`}`);
            if (s.stage === 'infer') this.status(`${tag}：估计景深…`);
          },
        });
        const depthPng = await encodeDepthPNG(depth);
        this.status(`${tag}：上传…`);
        const { item, stills } = await this.store.addStill({
          image, depth: depthPng,
          meta: { role: this.newRole, w, h: hh, depthMethod: depth.method, focus: null },
        }, (p) => this.status(`${tag}：上传… ${Math.round(p * 100)}%`));
        this.saved = stills;
        if (!this.draft.items.some(t => t.id === item.id)) this.draft.items.push(item);
        ok++;
        this.renderGrid();
        if (depth.method !== 'model') this.status(`${tag}：深度模型没加载成功，先用构图推测的景深。`, 'warn');
      } catch (e) {
        this.status(`${tag} 上传失败：${e.message}`, 'err');
        if (e.status === 401 || e.status === 403) break;
      }
    }
    this.busy = false; this.render();
    if (ok) this.status(`已上传 ${ok} 张${ok < files.length ? `（${files.length - ok} 张失败）` : ''}。给它们标好用途；特写要点一下脸。`, ok < files.length ? 'warn' : 'ok');
  }

  // ------------------------------------------------------------ 渲染 ----
  render() {
    const st = this.store, d = this.draft; if (!d) return;
    const modeText = st.mode === 'server' ? `服务器模式 · 所有访客看到同一部片子${st.auth === 'token' ? ' · 令牌保护' : ' · 仅本机可写'}` : '本地模式 · 只保存在这个浏览器（IndexedDB）';
    const drop = h('label', { class: 'stl-drop' + (this.busy ? ' busy' : '') },
      h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true, disabled: this.busy, onchange: (e) => { this.upload(e.target.files); e.target.value = ''; } }),
      h('b', {}, this.busy ? '正在处理……' : '拖入或点击，上传剧照（可多选）'),
      h('span', {}, `JPG / PNG / WebP · 自动缩到 ${CONFIG.film.stillMaxSide}px，并在这里算好景深一起保存`),
    );
    for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); });
    for (const t of ['dragleave', 'drop']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); });
    drop.addEventListener('drop', (e) => this.upload(e.dataTransfer?.files || []));

    this.c.replaceChildren(h('div', { class: 'adm standalone stl' },
      h('header', { class: 'adm-head' },
        h('div', { class: 'adm-title' }, h('b', {}, '剧照库 · 教父短片'), h('span', {}, 'STILLS · THE FAMILY')),
        h('span', { class: 'adm-mode', 'data-mode': st.mode }, modeText),
        st.mode === 'server' && st.auth === 'token' ? h('input', { class: 'adm-token', type: 'password', placeholder: 'ADMIN_TOKEN', value: st.token || '', onchange: async (e) => {
          st.setToken(e.target.value);
          try { await st.checkAuth(); this.status('令牌有效，可以上传和保存。', 'ok'); } catch (err) { this.status('令牌无效：' + err.message, 'err'); }
        } }) : null,
        h('span', { class: 'adm-dirty' }, this.dirty ? '● 未保存' : '已保存'),
        h('button', { class: 'adm-btn adm-save' + (this.dirty ? ' hot' : ''), onclick: () => this.save() }, '保存'),
        h('button', { class: 'adm-btn', title: '放弃未保存的修改', onclick: async () => { this.saved = await st.loadStills(); this.draft = structuredClone(this.saved); this.setDirty(false); this.render(); this.status('已载入最新版本。'); } }, '撤销'),
        h('a', { class: 'adm-btn', href: './', target: '_blank', rel: 'noopener' }, '看短片 →'),
      ),
      h('div', { class: 'stl-top' },
        drop,
        h('label', { class: 'stl-role' }, h('span', {}, '新上传的剧照标为'),
          h('select', { onchange: (e) => { this.newRole = e.target.value; } },
            ...ROLES.map(([id, label]) => h('option', { value: id, selected: id === this.newRole }, label)))),
        h('div', { class: 'stl-count' }),
      ),
      h('p', { class: 'stl-legal' },
        '版权提醒：剧照的版权属于片方，里面的演员（包括群演）有肖像权。网站是公开的，上传就等于公开传播，请只用你有权使用的图片',
        '（比如自己拍的照片、已进入公有领域的老电影剧照），责任由上传者承担。'),
      h('ol', { class: 'stl-grid' }),
      h('footer', { class: 'adm-foot' },
        h('div', { class: 'adm-status', 'data-kind': 'info' }, d.items.length
          ? '点图片标出镜头要推近的位置（特写一定要点在脸上）；改完记得保存。'
          : '剧照库是空的。一部短片建议至少 4 张：场景 1–2 · 群像 1–2 · 特写 2–3 · 物件 0–1。'),
      ),
    ));
    this.renderGrid();
  }

  renderCount() {
    const el = this.c.querySelector('.stl-count'); if (!el) return;
    const c = countRoles(this.draft.items);
    el.textContent = `共 ${this.draft.items.length} 张 · ` + ROLES.map(([id, label]) => `${label} ${c[id]}`).join(' · ');
  }

  renderGrid() {
    const grid = this.c.querySelector('.stl-grid'); if (!grid) return;
    this.renderCount();
    grid.replaceChildren(...this.draft.items.map((t, i) => this.card(t, i)));
  }

  card(t, i) {
    const items = this.draft.items;
    const img = h('img', { alt: t.title || ROLES.find(r => r[0] === t.role)?.[1] || '', draggable: false });
    this.store.stillURL(t.src).then((u) => { if (u) img.src = u; });
    const dot = h('i', { class: 'stl-dot', hidden: !t.focus });
    if (t.focus) { dot.style.left = t.focus[0] * 100 + '%'; dot.style.top = t.focus[1] * 100 + '%'; }
    const pic = h('div', { class: 'stl-pic', title: '点一下：镜头推近到这里' }, img, dot);
    pic.addEventListener('click', (e) => {
      const r = img.getBoundingClientRect();
      if (!r.width) return;
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      t.focus = [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
      dot.hidden = false; dot.style.left = x * 100 + '%'; dot.style.top = y * 100 + '%';
      this.setDirty(); li.querySelector('.stl-nofocus').disabled = false;
    });
    const depthText = t.depthMethod === 'model' ? '景深 ✓' : t.depthMethod === 'heuristic' ? '景深：构图推测' : '景深：播放时现算';
    const li = h('li', { class: 'stl-card' + (t.role === 'face' && !t.focus ? ' need' : '') },
      pic,
      h('div', { class: 'stl-row' },
        h('select', { 'aria-label': '用途', title: ROLE_HINT[t.role], onchange: (e) => { t.role = e.target.value; e.target.title = ROLE_HINT[t.role]; li.classList.toggle('need', t.role === 'face' && !t.focus); this.setDirty(); this.renderCount(); } },
          ...ROLES.map(([id, label]) => h('option', { value: id, selected: id === t.role }, label))),
        h('span', { class: 'stl-badge' + (t.depthMethod === 'model' ? ' ok' : '') }, depthText),
      ),
      h('input', { value: t.title, maxLength: 60, placeholder: '这个镜头的字幕（可空，空则用默认台词）', oninput: (e) => { t.title = e.target.value; this.setDirty(); } }),
      h('input', { value: t.note, maxLength: 200, placeholder: '备注：出处 / 授权（只在后台显示）', oninput: (e) => { t.note = e.target.value; this.setDirty(); } }),
      h('div', { class: 'stl-row' },
        h('button', { class: 'adm-btn small stl-nofocus', disabled: !t.focus, title: '清除焦点，改为自动', onclick: () => { t.focus = null; this.setDirty(); this.renderGrid(); } }, '清除焦点'),
        h('button', { class: 'adm-btn small icon', title: '前移', 'aria-label': '前移', disabled: i === 0, onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; this.setDirty(); this.renderGrid(); } }, '←'),
        h('button', { class: 'adm-btn small icon', title: '后移', 'aria-label': '后移', disabled: i === items.length - 1, onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; this.setDirty(); this.renderGrid(); } }, '→'),
        h('button', { class: 'adm-btn small danger', onclick: () => {
          if (li.dataset.confirm) { items.splice(i, 1); this.setDirty(); this.renderGrid(); this.status('已删除（保存后生效，图片文件会一起清理）。'); }
          else { li.dataset.confirm = '1'; this.status('再点一次“删除”确认。', 'warn'); }
        } }, '删除'),
      ),
    );
    return li;
  }
}
