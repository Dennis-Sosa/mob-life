// “我的曲库”后台：上传 / 替换 / 外链 / 清除音频，给每首歌打情绪标签 + 速度，排序、试听、导入导出。
// 打了标签、有音频的歌会和 incompetech 曲库一起参与配乐匹配（自有曲目略优先）。
// 既能在主页面里当浮层，也能单独打开 admin.html。所有用户数据都用 textContent / value 写入，不拼 HTML。
import { cleanPlaylist, newId } from './schema.js';
import { MOODS } from '../direct/schema.js';
import './admin.css';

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

export class AdminPanel {
  // player：src/music/Player.js 的 MusicPlayer（可选），用于“立即播放”和高亮正在播的曲目；director 是旧名字，同义
  constructor(container, store, { player = null, director = null, onClose = null, standalone = false } = {}) {
    this.c = container; this.store = store; this.player = player || director; this.onClose = onClose; this.standalone = standalone;
    this.draft = null; this.saved = null; this.dirty = false; this.filter = '';
    this.preview = h('audio', { class: 'adm-audio', controls: true, preload: 'none' });
    store.onChange((pl) => {
      this.saved = pl;
      if (!this.dirty) { this.draft = structuredClone(pl); this.render(); }
      else this.status('后台有新版本（其他页面保存了）。保存会覆盖它，或点“撤销”载入最新版。', 'warn');
    });
  }

  async open() {
    this.c.hidden = false;
    if (!this.draft) {
      this.saved = await this.store.load();
      this.draft = structuredClone(this.saved);
    }
    this.render();
    if (this.store.mode === 'server' && this.store.auth === 'token' && !this.store.token) this.status('服务器开启了令牌保护：先在右上角填写 ADMIN_TOKEN 才能保存 / 上传。', 'warn');
  }
  close() {
    if (this.dirty && !this._confirmClose) { this._confirmClose = true; this.status('还有未保存的修改。再点一次“关闭”放弃修改。', 'warn'); return; }
    this._confirmClose = false;
    this.preview.pause();
    if (this.dirty) { this.draft = structuredClone(this.saved); this.dirty = false; }
    this.c.hidden = true; this.onClose?.();
  }

  setDirty(v = true) { this.dirty = v; this._confirmClose = false; this.c.querySelector('.adm-save')?.classList.toggle('hot', v); const s = this.c.querySelector('.adm-dirty'); if (s) s.textContent = v ? '● 未保存' : '已保存'; }
  status(msg, kind = 'info') { const s = this.c.querySelector('.adm-status'); if (s) { s.textContent = msg; s.dataset.kind = kind; } }

  async save() {
    try {
      this.saved = await this.store.save(cleanPlaylist(this.draft));
      this.draft = structuredClone(this.saved);
      this.setDirty(false);
      this.render();
      this.status(this.store.mode === 'server' ? '已保存到服务器，所有打开的页面已实时更新。' : '已保存到本浏览器。', 'ok');
    } catch (e) { this.status('保存失败：' + e.message, 'err'); }
  }

  // ------------------------------------------------------------ 渲染 ----
  render() {
    const pl = this.draft; if (!pl) return;
    const st = this.store;
    const withAudio = pl.tracks.filter(t => t.src).length, tagged = pl.tracks.filter(t => t.src && t.moods?.length).length;
    const modeText = st.mode === 'server' ? `服务器模式 · 所有访客同步${st.auth === 'token' ? ' · 令牌保护' : ' · 仅本机可写'}` : '本地模式 · 只保存在这个浏览器（IndexedDB）';
    this.c.replaceChildren(h('div', { class: 'adm' + (this.standalone ? ' standalone' : '') },
      h('header', { class: 'adm-head' },
        h('div', { class: 'adm-title' }, h('b', {}, '入局 · 我的曲库'), h('span', {}, 'MY MUSIC · ' + pl.name)),
        h('span', { class: 'adm-mode', 'data-mode': st.mode }, modeText),
        st.mode === 'server' && st.auth === 'token' ? h('input', { class: 'adm-token', type: 'password', placeholder: 'ADMIN_TOKEN', value: st.token || '', onchange: async (e) => {
          st.setToken(e.target.value);
          try { await st.checkAuth(); this.status('令牌有效，可以保存和上传。', 'ok'); } catch (err) { this.status('令牌无效：' + err.message, 'err'); }
        } }) : null,
        h('span', { class: 'adm-dirty' }, this.dirty ? '● 未保存' : '已保存'),
        h('button', { class: 'adm-btn adm-save' + (this.dirty ? ' hot' : ''), onclick: () => this.save() }, '保存'),
        h('button', { class: 'adm-btn', title: '放弃未保存的修改', onclick: async () => { this.saved = await st.load(); this.draft = structuredClone(this.saved); this.setDirty(false); this.render(); this.status('已载入最新版本。'); } }, '撤销'),
        h('button', { class: 'adm-btn', onclick: () => this.toggleJson() }, '导入 / 导出'),
        this.onClose ? h('button', { class: 'adm-btn adm-close', onclick: () => this.close() }, '关闭 ✕') : null,
      ),
      h('div', { class: 'adm-bar' },
        h('input', { class: 'adm-search', type: 'search', placeholder: '搜索歌名 / 歌手 / 出处', value: this.filter, oninput: (e) => { this.filter = e.target.value; this.renderList(); } }),
        h('span', { class: 'adm-stats' }, `${pl.tracks.length} 首 · 已有音频 ${withAudio} · 参与配乐匹配 ${tagged}`),
        h('button', { class: 'adm-btn', onclick: () => {
          this.draft.tracks.push({ id: newId(), title: '新曲目', artist: '', source: '', note: '', moods: [], bpm: 0, src: '', start: 0, volume: 1 });
          this.setDirty(); this.render(); this.c.querySelector('.adm-list li:last-child input')?.focus();
        } }, '+ 新增曲目'),
      ),
      h('div', { class: 'adm-json', hidden: true },
        h('p', {}, '复制下面的 JSON 备份歌单；或粘贴一份 JSON 后点“导入”（导入后记得保存）。'),
        h('textarea', { class: 'adm-json-text', spellcheck: false }),
        h('div', {}, h('button', { class: 'adm-btn', onclick: () => this.copyJson() }, '复制'), h('button', { class: 'adm-btn', onclick: () => this.importJson() }, '导入')),
      ),
      h('ol', { class: 'adm-list' }),
      h('footer', { class: 'adm-foot' },
        h('div', { class: 'adm-status', 'data-kind': 'info' }, pl.tracks.length
          ? '给每首歌点选情绪标签（第一个点的最重要）：生成场景时，有音频、有标签的歌会优先参与配乐匹配。'
          : '曲库是空的：配乐默认来自 incompetech 曲库（Kevin MacLeod，CC BY 4.0）。点“+ 新增曲目”加入你自己的歌。'),
        this.preview,
        h('div', { class: 'adm-api' }, st.mode === 'server'
          ? 'API · GET/PUT /api/playlist · POST/DELETE /api/tracks/:id/audio · SSE /api/events'
          : '提示：运行 npm run server 可切到服务器模式（多端同步、令牌鉴权）'),
      ),
    ));
    this.renderList();
  }

  renderList() {
    const list = this.c.querySelector('.adm-list'); if (!list) return;
    const q = this.filter.trim().toLowerCase();
    const playing = this.player?.now?.kind === 'library' ? this.player.now.id : null;
    list.replaceChildren(...this.draft.tracks.map((t, i) => {
      if (q && !(`${t.title} ${t.artist} ${t.source}`.toLowerCase().includes(q))) return null;
      return this.row(t, i, playing === t.id);
    }).filter(Boolean));
  }

  row(t, i, playing) {
    const set = (k) => (e) => { t[k] = e.target.type === 'number' ? Number(e.target.value) : e.target.value; this.setDirty(); };
    const kind = !t.src ? 'none' : t.src.startsWith('http') ? 'link' : 'ok';
    const badge = { none: '无音频', link: '外链', ok: t.src.startsWith('idb:') ? '本地文件' : '已上传' }[kind];
    const li = h('li', { class: 'adm-row' + (playing ? ' playing' : ''), draggable: true, 'data-id': t.id },
      h('span', { class: 'grip', title: '拖动排序' }, '⋮⋮'),
      h('span', { class: 'no' }, String(i + 1).padStart(2, '0')),
      h('div', { class: 'meta' },
        h('input', { class: 'title', value: t.title, placeholder: '歌名', 'aria-label': '歌名', oninput: set('title') }),
        h('input', { class: 'artist', value: t.artist, placeholder: '歌手', 'aria-label': '歌手', oninput: set('artist') }),
        h('input', { class: 'source', value: t.source, placeholder: '出处（影视 / 专辑）', 'aria-label': '出处', oninput: set('source') }),
      ),
      h('label', { class: 'cue', title: '速度（BPM），不知道就留 0' }, h('span', {}, '速度 BPM'),
        h('input', { type: 'number', min: 0, max: 260, step: 1, value: t.bpm || 0, oninput: set('bpm') })),
      h('div', { class: 'audio' },
        h('span', { class: 'badge ' + kind, title: t.src || '还没有音频，不参与配乐匹配' }, badge),
        h('label', { class: 'adm-btn small' }, t.src ? '替换' : '上传',
          h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.ogg,.wav,.flac', hidden: true, onchange: (e) => this.upload(t, e.target.files[0], e.target) })),
        h('button', { class: 'adm-btn small', title: '填一个音频链接（https://…）', onclick: () => this.editLink(t, li) }, '链接'),
        t.src ? h('button', { class: 'adm-btn small', onclick: () => this.clearAudio(t) }, '清除') : null,
        h('label', { class: 'start', title: '从第几秒开始播（跳过前奏）' }, h('input', { type: 'number', min: 0, max: 600, step: 1, value: t.start, oninput: set('start') }), '秒起'),
      ),
      h('div', { class: 'ops' },
        h('button', { class: 'adm-btn small', title: '在后台试听', disabled: !t.src, onclick: () => this.listen(t) }, '试听'),
        this.player ? h('button', { class: 'adm-btn small', title: '立即作为当前场景的配乐播放', disabled: !t.src, onclick: () => { this.player.playLibrary(t.id); setTimeout(() => this.renderList(), 50); } }, '播放') : null,
        h('button', { class: 'adm-btn small icon', title: '上移', 'aria-label': '上移', onclick: () => this.move(i, -1) }, '↑'),
        h('button', { class: 'adm-btn small icon', title: '下移', 'aria-label': '下移', onclick: () => this.move(i, 1) }, '↓'),
        h('button', { class: 'adm-btn small danger', title: '删除曲目', onclick: () => {
          if (li.dataset.confirm) { this.draft.tracks.splice(i, 1); this.setDirty(); this.render(); this.status(`已删除《${t.title}》（保存后生效，服务器上的音频文件会一起清理）。`); }
          else { li.dataset.confirm = '1'; this.status(`再点一次“删除”确认删除《${t.title}》。`, 'warn'); }
        } }, '删除'),
      ),
      this.moodChips(t),
    );
    // 拖拽排序
    li.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', t.id); li.classList.add('dragging'); });
    li.addEventListener('dragend', () => li.classList.remove('dragging'));
    li.addEventListener('dragover', (e) => { e.preventDefault(); li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', (e) => {
      e.preventDefault(); li.classList.remove('over');
      const from = this.draft.tracks.findIndex(x => x.id === e.dataTransfer.getData('text/plain'));
      const to = this.draft.tracks.findIndex(x => x.id === t.id);
      if (from < 0 || to < 0 || from === to) return;
      const [m] = this.draft.tracks.splice(from, 1); this.draft.tracks.splice(to, 0, m);
      this.setDirty(); this.renderList();
    });
    return li;
  }

  // 情绪标签：点选切换，按点选顺序排重要性（第一个最重要），最多 5 个
  moodChips(t) {
    const cur = t.moods || (t.moods = []);
    return h('div', { class: 'moods', role: 'group', 'aria-label': '情绪标签' },
      ...MOODS.map(([id, label]) => {
        const i = cur.indexOf(id);
        return h('button', {
          class: 'mood' + (i >= 0 ? ' on' : ''), type: 'button', 'aria-pressed': String(i >= 0),
          title: i >= 0 ? `第 ${i + 1} 重要 · 点击取消` : id,
          onclick: () => {
            const k = cur.indexOf(id);
            if (k >= 0) cur.splice(k, 1);
            else if (cur.length >= 5) { this.status('每首最多 5 个情绪标签。', 'warn'); return; }
            else cur.push(id);
            this.setDirty(); this.renderList();
          },
        }, i >= 0 ? `${i + 1}·${label}` : label);
      }));
  }

  move(i, d) {
    const a = this.draft.tracks, j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; this.setDirty(); this.renderList();
  }

  async upload(t, file, input) {
    if (!file) return;
    // 服务器模式下新曲目要先保存，服务器才认识这个 id
    if (this.store.mode === 'server' && !this.saved.tracks.some(x => x.id === t.id)) { this.status('这是新曲目：先点“保存”，再上传音频。', 'warn'); input.value = ''; return; }
    if (this.store.mode === 'local' && this.dirty) await this.save();
    this.status(`上传《${t.title}》：${file.name} …`);
    try {
      const pl = await this.store.uploadAudio(t.id, file, (p) => this.status(`上传《${t.title}》… ${Math.round(p * 100)}%`));
      const srv = pl.tracks.find(x => x.id === t.id);
      t.src = srv?.src || t.src;
      this.saved = pl;
      this.renderList();
      this.status(`《${t.title}》音频已${this.store.mode === 'server' ? '上传到服务器' : '保存到本浏览器'}，下次生成场景时参与匹配。`, 'ok');
    } catch (e) { this.status('上传失败：' + e.message, 'err'); }
    input.value = '';
  }

  async clearAudio(t) {
    try {
      if (t.src.startsWith('http')) { t.src = ''; this.setDirty(); }
      else { const pl = await this.store.removeAudio(t.id); this.saved = pl; t.src = ''; }
      this.renderList(); this.status(`已清除《${t.title}》的音频，它不再参与配乐匹配。`);
    } catch (e) { this.status('清除失败：' + e.message, 'err'); }
  }

  editLink(t, li) {
    const box = h('div', { class: 'adm-link' },
      h('input', { type: 'url', placeholder: 'https://你的存储/xxx.mp3', value: t.src.startsWith('http') ? t.src : '' }),
      h('button', { class: 'adm-btn small', onclick: () => {
        const v = box.querySelector('input').value.trim();
        if (v && !/^https?:\/\/\S+$/i.test(v)) { this.status('链接要以 http:// 或 https:// 开头。', 'err'); return; }
        t.src = v; this.setDirty(); this.renderList(); this.status(v ? '已设置外链（保存后生效）。' : '已清空外链。');
      } }, '确定'));
    li.querySelector('.adm-link')?.remove();
    li.append(box); box.querySelector('input').focus();
  }

  async listen(t) {
    const url = await this.store.resolve(t);
    if (!url) return;
    this.preview.src = url;
    this.preview.currentTime = t.start || 0;
    this.preview.play().catch(() => {});
    this.status(`试听：${t.title} — ${t.artist}`);
  }

  toggleJson() {
    const box = this.c.querySelector('.adm-json');
    box.hidden = !box.hidden;
    if (!box.hidden) box.querySelector('textarea').value = JSON.stringify(cleanPlaylist(this.draft), null, 1);
  }
  async copyJson() {
    const ta = this.c.querySelector('.adm-json-text');
    try { await navigator.clipboard.writeText(ta.value); this.status('JSON 已复制。', 'ok'); }
    catch (_) { ta.select(); this.status('浏览器不允许直接复制，已选中，请按 Ctrl/⌘+C。', 'warn'); }
  }
  importJson() {
    try {
      const pl = cleanPlaylist(JSON.parse(this.c.querySelector('.adm-json-text').value));
      this.draft = pl; this.setDirty(); this.render(); this.status(`已导入 ${pl.tracks.length} 首（未保存）。`, 'ok');
    } catch (e) { this.status('JSON 无法导入：' + e.message, 'err'); }
  }
}
