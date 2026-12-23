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
    gate.innerHTML = '<form><div class="mk"><svg viewBox="0 0 220 220" width="48" height="48" aria-hidden="true"><rect width="220" height="220" rx="44" fill="#541224"/><rect x="122" y="22" width="74" height="13" rx="4" fill="#ffffff"/><rect x="24" y="65" width="172" height="13" rx="4" fill="#ffffff"/><rect x="24" y="108" width="118" height="13" rx="4" fill="#ffffff"/><rect x="24" y="46" width="30" height="13" rx="4" fill="#ffd84a"/><rect x="112" y="46" width="30" height="13" rx="4" fill="#ffd84a"/><rect x="68" y="89" width="30" height="13" rx="4" fill="#ffd84a"/><path d="M8.0 138H45.6V212H42.0Q8.0 212 8.0 178Z" fill="#ffffff"/><path d="M49.6 138H87.2V212H49.6Z" fill="#ffffff"/><path d="M91.2 138H128.8V212H91.2Z" fill="#ffffff"/><path d="M132.8 138H170.4V212H132.8Z" fill="#ffffff"/><path d="M174.4 138H212.0V178Q212.0 212 178.0 212H174.4Z" fill="#ffffff"/><path d="M34.6 134h26v44q0 5 -5 5h-16q-5 0 -5 -5z" fill="#541224"/><path d="M76.2 134h26v44q0 5 -5 5h-16q-5 0 -5 -5z" fill="#541224"/><path d="M159.4 134h26v44q0 5 -5 5h-16q-5 0 -5 -5z" fill="#541224"/></svg></div><h2 id="gth">Chord Chart Builder</h2><p id="gtp">' + (again ? 'The passcode has changed. Enter the new one.' : 'Enter the passcode to open your charts.') + '</p><input type="text" name="username" autocomplete="username" value="charts" hidden><label for="gtc">Passcode</label><input id="gtc" type="password" autocomplete="current-password" required><p id="gte" role="alert"></p><button class="pri">Open</button></form>';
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
