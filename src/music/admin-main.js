// admin.html 独立入口：我的曲库
import { createStore } from './store.js';
import { AdminPanel } from './AdminPanel.js';

createStore().then((store) => {
  const panel = new AdminPanel(document.getElementById('admin'), store, { standalone: true });
  panel.open();
});
