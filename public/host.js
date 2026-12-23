/* online saving, the passcode screen, and saving files to this computer or phone */
(() => {
  const read = k => { try { return localStorage.getItem(k) || '' } catch (e) { return '' } }, write = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch (e) {} };
  let code = read('chart.code'), docs = new Map(), tags = new Map(), seen = null, busy = 0, turn = 0, gate = null;
  class Bad extends Error { constructor(c) { super(c); this.code = c } }
  async function ask(body, pass = code) {
    const r = await fetch('/api/songs', { method: body ? 'POST' : 'GET', headers: { 'x-passcode': encodeURIComponent(pass), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), cache: 'no-store' });
    let j = null; try { j = await r.json() } catch (e) {}
    if (!r.ok || !j) { const c = j && j.error || 'offline'; if (c === 'passcode' && pass === code) lock(true); throw new Bad(c) }
    return j;
  }
  function lock(again) {
    if (gate) return; code = ''; write('chart.code', '');
    gate = document.createElement('dialog'); gate.id = 'gate'; gate.setAttribute('aria-labelledby', 'gth');
    gate.innerHTML = '<form><img src="icon-192.png" alt="" width="72" height="72"><h2 id="gth">Chord Chart Builder</h2><p id="gtp">' + (again ? 'The passcode has changed. Enter the new one.' : 'Enter the passcode to open your charts.') + '</p><input type="text" name="username" autocomplete="username" value="charts" hidden><label for="gtc">Passcode</label><input id="gtc" type="password" autocomplete="current-password" required><p id="gte" role="alert"></p><button class="pri">Open</button></form>';
    document.body.append(gate); gate.oncancel = e => e.preventDefault(); gate.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') e.preventDefault() });
    gate.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const v = gate.querySelector('#gtc').value.trim(), b = gate.querySelector('button'), m = gate.querySelector('#gte'); if (!v) return; b.disabled = true; m.textContent = '';
      try { await ask(null, v); code = v; write('chart.code', v); gate.close(); gate.remove(); gate = null; document.documentElement.classList.remove('locked'); pull() }
      catch (x) { m.textContent = { passcode: 'That is not the passcode. Try again.', wait: 'Too many tries. Wait 15 minutes, then try again.', setup: 'The passcode has not been set up in Netlify yet.' }[x.code] || 'Could not reach the site. Check your connection and try again.'; b.disabled = false }
    };
    document.documentElement.classList.add('locked'); gate.showModal();
  }
  const tell = () => seen && seen({ docs: [...docs].map(([id, d]) => ({ id, data: () => d })), metadata: { fromCache: false } });
  async function pull() {
    if (!code || !seen || busy) return; const my = ++turn;
    try {
      const now = new Map((await ask()).songs), need = [...now].filter(([id, t]) => tags.get(id) !== t || !docs.has(id)).map(x => x[0]), got = [];
      for (let i = 0; i < need.length; i += 40) got.push(...(await ask({ do: 'get', ids: need.slice(i, i + 40) })).songs);
      if (my !== turn || busy) return; let ch = !pull.done || need.length > 0;
      got.forEach(([id, d]) => { docs.set(id, d); tags.set(id, now.get(id)) });
      [...docs.keys()].forEach(id => { if (!now.has(id)) { docs.delete(id); tags.delete(id); ch = true } });
      pull.done = true; if (ch) tell();
    } catch (e) {}
  }
  async function change(body, after) { busy++; turn++; try { await ask(body); after() } finally { busy-- } }
  const db = {
    collection: () => ({ onSnapshot(f) { seen = f; pull(); return () => { seen = null } } }),
    doc: p => { const id = p.split('/').pop(); return {
      set: data => change({ do: 'set', id, data }, () => { docs.set(id, data); tags.delete(id) }),
      delete: () => change({ do: 'delete', id }, () => { docs.delete(id); tags.delete(id) }) } }
  };
  const downloads = { async save({ filename, data }) {
    const u = URL.createObjectURL(data), a = document.createElement('a'); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000) } };
  self.host = { use: async n => ({ db, downloads })[n] || null };
  setInterval(() => { if (!document.hidden) pull() }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull() }); addEventListener('online', pull);
  if (!code) lock();
})();
