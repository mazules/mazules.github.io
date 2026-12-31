import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getDatabase, ref, set, update, push, onValue, onDisconnect, get } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const firebaseConfig = {
  databaseURL: 'https://dosbanderas-7032c-default-rtdb.firebaseio.com'
};

export class NetClient {
  constructor(playerId) {
    this.playerId = playerId;
    this.online = false;
    this.db = null;
    try {
      const app = initializeApp(firebaseConfig);
      this.db = getDatabase(app);
      this.online = true;
    } catch (e) {
      console.warn('Modo local (sin Firebase):', e);
    }
  }

  listen(path, cb) {
    if (!this.online) return () => {};
    return onValue(ref(this.db, path), snap => cb(snap.val() || {}), () => {});
  }

  syncPlayer(data) {
    if (!this.online) return;
    const r = ref(this.db, `players/${this.playerId}`);
    set(r, { ...data, t: Date.now() }).catch(() => {});
    try { onDisconnect(r).remove(); } catch {}
  }

  patchWar(data) {
    if (!this.online) return;
    update(ref(this.db, 'world/war'), { ...data, t: Date.now() }).catch(() => {});
  }

  postLot(lot) {
    if (!this.online) return;
    update(ref(this.db, `world/lots/${lot.id}`), {
      state: lot.state, level: lot.level, progress: lot.progress,
      owner: lot.owner || null, burning: !!lot.burning
    }).catch(() => {});
  }

  postChat(name, faction, text) {
    if (!this.online) return;
    push(ref(this.db, 'chat/global'), { name, faction, text, t: Date.now() }).catch(() => {});
  }

  async transferMoney(toName, amount) {
    if (!this.online) return true;
    push(ref(this.db, 'economy/transfers'), { from: this.playerId, to: toName, amount, t: Date.now() }).catch(() => {});
    return true;
  }
}
