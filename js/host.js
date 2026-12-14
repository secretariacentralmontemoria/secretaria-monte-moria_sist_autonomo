/* =====================================================================
   host.js — «anfitrião» da versão autónoma da Secretaria
   Dá aos módulos (sec-*.js) o mesmo ambiente que têm na V26:
   DB (dados), MMUI (modais, avisos, guardar), MMBrand (logótipo), V20/V21 (barra de separadores).
   Armazenamento: IndexedDB (com alternativa em localStorage). Acesso: PIN opcional (consulta × administrador).
   ===================================================================== */
'use strict';

/* ---------- estado global ---------- */
const APP = { loaded: false, stale: false, lastSaved: null, unlocked: false };
let DB = null;
const DB_VERSION = 1;
const newDB = () => ({ v: DB_VERSION, members: [], secretaria: { cab: { l1: 'ASSEMBLEIA DE DEUS PENTECOSTAL', l2: 'MINISTÉRIO BETEL-LUANDA', l3: 'CENTRO MONTE MORIÁ' }, ext: { v: 1 } }, settings: { logo: '', pin: null, auditoria: [] } });

/* ---------- armazenamento ---------- */
const Store = (() => {
  const NAME = 'mm-secretaria-autonoma'; const OS = 'kv'; const KEY = 'db'; const LS = 'mm-secretaria-autonoma-db';
  const hasIDB = () => { try { return !!window.indexedDB; } catch (_) { return false; } };
  const open = () => new Promise((res, rej) => { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore(OS); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('Base de dados bloqueada por outro separador.')); });
  const tx = async (mode, fn) => { const db = await open(); try { return await new Promise((res, rej) => { const t = db.transaction(OS, mode); const out = fn(t.objectStore(OS)); t.oncomplete = () => res(out && 'result' in out ? out.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('Gravação cancelada.')); }); } finally { db.close(); } };
  return {
    engine: () => (hasIDB() ? 'IndexedDB' : 'localStorage'),
    get: async () => { if (hasIDB()) return tx('readonly', (s) => s.get(KEY)); const t = localStorage.getItem(LS); return t ? JSON.parse(t) : undefined; },
    put: async (v) => { if (hasIDB()) return tx('readwrite', (s) => { s.put(v, KEY); }); localStorage.setItem(LS, JSON.stringify(v)); return undefined; },
    clear: async () => { if (hasIDB()) return tx('readwrite', (s) => { s.delete(KEY); }); localStorage.removeItem(LS); return undefined; },
  };
})();
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('mm-secretaria-autonoma') : null;
let saveTimer = null; let saving = Promise.resolve();
const persist = () => { saving = saving.then(async () => { try { await Store.put(DB); APP.lastSaved = new Date(); channel && channel.postMessage('saved'); const f = document.getElementById('save-status'); if (f) f.textContent = `Guardado às ${String(APP.lastSaved.getHours()).padStart(2, '0')}:${String(APP.lastSaved.getMinutes()).padStart(2, '0')}`; } catch (e) { console.error(e); MMUI.toast(`Não foi possível guardar os dados: ${e.message}`, 'err'); } }); return saving; };
const queueSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persist, 350); };
const flushSave = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; return persist(); } return saving; };
window.addEventListener('pagehide', () => { flushSave(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
if (channel) channel.onmessage = () => { if (!APP.stale) { APP.stale = true; MMUI.toast('Outro separador alterou os dados. Recarregue esta página para os ver e evitar perder alterações.', 'warn'); } };

/* ---------- acesso (PIN opcional) ---------- */
const Auth = (() => {
  const SKEY = 'mm-sa-admin'; let fails = 0; let until = 0;
  const hasPin = () => !!(DB && DB.settings && DB.settings.pin);
  const can = () => !!(window.crypto && crypto.subtle);
  const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
  const unhex = (s) => Uint8Array.from(s.match(/../g) || [], (b) => parseInt(b, 16));
  const kdf = async (pin, salt, iter) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256)); };
  const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i += 1) d |= a[i] ^ b[i]; return d === 0; };
  return {
    hasPin, available: can,
    isAdmin: () => !hasPin() || sessionStorage.getItem(SKEY) === '1',
    set: async (pin) => { if (!can()) throw new Error('Este navegador não suporta a protecção por PIN (exige HTTPS ou localhost).'); const salt = crypto.getRandomValues(new Uint8Array(16)); const iter = 150000; DB.settings.pin = { salt: hex(salt), iter, hash: hex(await kdf(pin, salt, iter)) }; sessionStorage.setItem(SKEY, '1'); },
    remove: () => { DB.settings.pin = null; sessionStorage.removeItem(SKEY); },
    verify: async (pin) => { if (Date.now() < until) throw new Error(`Demasiadas tentativas. Aguarde ${Math.ceil((until - Date.now()) / 1000)} s.`); const p = DB.settings.pin; if (!p) return true; const ok = same(await kdf(pin, unhex(p.salt), p.iter), unhex(p.hash)); if (ok) { fails = 0; sessionStorage.setItem(SKEY, '1'); return true; } fails += 1; if (fails >= 5) { until = Date.now() + 30000; fails = 0; } return false; },
    logout: () => sessionStorage.removeItem(SKEY),
  };
})();

/* ---------- MMUI: o que os módulos esperam ---------- */
const MMUI = (() => {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const toast = (msg, kind = '') => { const box = document.getElementById('toasts'); if (!box) return; const t = mk('div', `toast ${kind}`, String(msg)); t.setAttribute('role', kind === 'err' ? 'alert' : 'status'); box.append(t); setTimeout(() => t.remove(), kind === 'err' || kind === 'warn' ? 8000 : 4500); };
  /** Janela modal com <dialog>: foco preso, Esc fecha. body/foot são HTML estático interno; title é texto. */
  const modal = ({ title = '', body = '', foot = '', size = '' } = {}) => {
    const dlg = mk('dialog', `mm-modal ${size}`); dlg.setAttribute('aria-labelledby', 'mm-modal-t');
    const head = mk('header', 'mm-modal-head'); const h2 = mk('h2', '', title); h2.id = 'mm-modal-t'; const x = mk('button', 'btn ghost sm', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Fechar'); x.dataset.close = ''; head.append(h2, x);
    const bodyEl = mk('div', 'mm-modal-body'); if (body) bodyEl.innerHTML = body; const footEl = mk('footer', 'mm-modal-foot'); if (foot) footEl.innerHTML = foot;
    dlg.append(head, bodyEl, footEl); document.body.append(dlg);
    const opener = document.activeElement; const close = () => { if (dlg.open) dlg.close(); dlg.remove(); if (opener && opener.isConnected) opener.focus(); };
    dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); else if (e.target === dlg) close(); });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); dlg.showModal();
    const first = dlg.querySelector('input:not([type=hidden]),select,textarea') || dlg.querySelector('[data-ok]'); if (first) setTimeout(() => first.focus(), 30);
    return { el: dlg, body: bodyEl, close };
  };
  const confirm = (msg, okLabel = 'Confirmar') => new Promise((resolve) => {
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const m = modal({ title: 'Confirmar', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok></button>', size: 'narrow' });
    m.body.append(mk('p', '', msg)); const ok = m.el.querySelector('[data-ok]'); ok.textContent = okLabel; ok.addEventListener('click', () => { fin(true); m.close(); });
    m.el.addEventListener('close', () => fin(false)); m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) fin(false); });
  });
  const download = (name, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); };
  const audit = (what) => { const a = DB.settings.auditoria = DB.settings.auditoria || []; a.push({ ts: Date.now(), quem: Auth.hasPin() ? 'administrador' : 'sem PIN', o: String(what).slice(0, 160) }); if (a.length > 300) a.splice(0, a.length - 300); };
  /** Guarda (com atraso) e, se houver descrição, regista no histórico de alterações. */
  const save = (what) => { if (what) audit(what); queueSave(); };
  const resizeImage = (file, maxW, maxH, type = 'image/jpeg', q = 0.85) => new Promise((res, rej) => {
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type)) { rej(new Error('Use uma imagem PNG, JPEG ou WebP.')); return; } if (file.size > 8 * 1024 * 1024) { rej(new Error('Imagem demasiado grande (máximo 8 MB).')); return; }
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); const r = Math.min(1, maxW / img.width, maxH / img.height); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r)); const g = c.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL(type, q)); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Não foi possível ler a imagem.')); }; img.src = url;
  });
  return { toast, modal, confirm, download, save, resizeImage, isAdmin: () => Auth.isAdmin(), canEditTab: () => Auth.isAdmin() };
})();

/* ---------- identidade visual ---------- */
const MMBrand = { logo: () => (DB && DB.settings && /^data:image\/(png|jpeg|webp);base64,/.test(DB.settings.logo || '') ? DB.settings.logo : (typeof MM_LOGO_DEFAULT !== 'undefined' ? MM_LOGO_DEFAULT : '')) };

/* ---------- V20 / V21: mínimos para o núcleo dos módulos ---------- */
const V21 = (() => {
  let sub = 'membros';
  return { secSub: () => sub, setSub: (k) => { sub = k; }, secTabs: () => '<div class="tabs-inline v21-sectabs" role="tablist" aria-label="Secções da Secretaria"></div>', renderMais: () => { /* separador desconhecido: nada a mostrar */ } };
})();
const V20 = {
  D: () => { if (!DB.secretaria) DB.secretaria = newDB().secretaria; if (!DB.secretaria.cab) DB.secretaria.cab = newDB().secretaria.cab; return DB.secretaria; },
  render: () => { paintHeader(); V21.renderMais(); },
};

/* ---------- cabeçalho, tema e arranque ---------- */
const THEME_KEY = 'mm-sa-tema';
const applyTheme = (t) => { const root = document.documentElement; if (t === 'claro') root.setAttribute('data-mm-theme', 'light'); else if (t === 'escuro') root.setAttribute('data-mm-theme', 'dark'); else root.removeAttribute('data-mm-theme'); };
const getTheme = () => localStorage.getItem(THEME_KEY) || 'auto';
const setTheme = (t) => { localStorage.setItem(THEME_KEY, t); applyTheme(t); };
function paintHeader() {
  const st = document.getElementById('role-status'); const lock = document.getElementById('btn-lock'); const admin = Auth.isAdmin();
  if (st) { st.textContent = !Auth.hasPin() ? 'Sem PIN (acesso total)' : admin ? 'Administrador' : 'Modo consulta'; st.className = `badge ${admin ? (Auth.hasPin() ? 'ok' : 'warn') : ''}`; }
  if (lock) { lock.hidden = !Auth.hasPin(); lock.textContent = admin ? 'Bloquear' : 'Entrar com PIN'; }
  const logo = document.getElementById('brand-logo'); if (logo) logo.src = MMBrand.logo();
}
const pinModal = () => new Promise((resolve) => {
  const m = MMUI.modal({ title: 'Entrar como administrador', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Entrar</button>', size: 'narrow' });
  const f = MMSec.createForm([{ key: 'pin', label: 'PIN (4 a 8 dígitos)', kind: 'password', required: true, pattern: /^\d{4,8}$/, patternMsg: 'O PIN tem 4 a 8 dígitos.' }]); m.body.append(f.el); f.input('pin').setAttribute('autocomplete', 'current-password'); f.input('pin').setAttribute('inputmode', 'numeric');
  const go = MMSec.guard(async () => { const r = f.read(); if (!r.ok) return; if (await Auth.verify(r.values.pin)) { m.close(); resolve(true); V20.render(); MMUI.toast('Sessão de administrador iniciada.'); } else f.setError('pin', 'PIN incorrecto.'); });
  m.el.querySelector('[data-ok]').addEventListener('click', go); f.input('pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); m.el.addEventListener('close', () => resolve(false));
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-v21tab]'); if (t) { V21.setSub(t.dataset.v21tab); V20.render(); const a = document.querySelector('[data-v21tab].active'); if (a) a.focus(); return; }
  if (e.target.closest('#btn-lock')) { if (Auth.isAdmin()) { Auth.logout(); V20.render(); MMUI.toast('Modo de consulta activado.'); } else pinModal(); }
  if (e.target.closest('#btn-theme')) { const order = ['auto', 'claro', 'escuro']; const n = order[(order.indexOf(getTheme()) + 1) % 3]; setTheme(n); MMUI.toast(`Tema: ${n === 'auto' ? 'automático' : n}`); }
});
const loadDB = async () => {
  let d; try { d = await Store.get(); } catch (e) { console.error(e); MMUI.toast(`Não foi possível ler os dados guardados: ${e.message}`, 'err'); }
  if (d && typeof d === 'object' && Array.isArray(d.members)) { const base = newDB(); DB = { ...base, ...d, secretaria: { ...base.secretaria, ...(d.secretaria || {}) }, settings: { ...base.settings, ...(d.settings || {}) } }; DB.secretaria.ext = DB.secretaria.ext || { v: 1 }; } else DB = newDB();
};
const boot = async () => {
  applyTheme(getTheme()); await loadDB(); APP.loaded = true; paintHeader();
  const info = document.getElementById('engine'); if (info) info.textContent = Store.engine();
  V20.render();
};
