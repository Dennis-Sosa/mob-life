// admin.html 独立后台入口
import { createStore } from './store.js';
import { AdminPanel } from './AdminPanel.js';

createStore().then((store) => {
  const panel = new AdminPanel(document.getElementById('admin'), store, { standalone: true });
  panel.open();
});
