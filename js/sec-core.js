/* =====================================================================
   sec-core.js — Núcleo comum dos módulos novos da Secretaria (V27)
   · Regista sub-abas na Secretaria sem alterar o código da V26 (usa V21.secTabs/renderMais)
   · DOM seguro (sem innerHTML com dados do utilizador), validação, sanitização
   · Código de barras Code 128, impressão (PVC / A4) e gerador de .docx
   Dados em DB.secretaria.ext (já incluído nas cópias de segurança e importações).
   ===================================================================== */
(() => {
  'use strict';
  if (window.MMSec) return;

  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const pad = (n) => String(n).padStart(2, '0');

  /* ---------- 1) DOM seguro: tudo o que vem do utilizador entra como texto ---------- */
  const flat = (kids) => kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false);
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'on') Object.entries(v).forEach(([ev, fn]) => el.addEventListener(ev, fn));
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (['value', 'checked', 'disabled', 'selected', 'hidden', 'required', 'readOnly', 'multiple'].includes(k)) el[k] = k === 'value' ? String(v) : !!v;
      else if (/^on/i.test(k) || k === 'srcdoc') continue; // nunca atributos de eventos em texto
      else if ((k === 'href' || k === 'src') && /^\s*(javascript|data:text)/i.test(String(v))) continue;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const k of flat(kids)) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return el;
  };

  /* ---------- 2) Sanitização ---------- */
  const clean = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const cleanText = (s, max = 4000) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const color = (v, fb) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : fb);
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const uid = (p = 'x') => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const dataImage = (v) => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(String(v || '')) ? String(v) : '');

  /* ---------- 3) Datas ---------- */
  const isoOk = (v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
    const [y, m, d] = v.split('-').map(Number); const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parts = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return { y, m, d }; };
  const fmtLong = (iso) => { if (!isoOk(iso)) return ''; const p = parts(iso); return `${p.d} de ${MONTHS[p.m - 1]} de ${p.y}`; };
  const fmtShort = (iso) => { if (!isoOk(iso)) return ''; const p = parts(iso); return `${pad(p.d)}/${pad(p.m)}/${p.y}`; };
  const addYears = (iso, n) => { const p = parts(iso); return `${p.y + n}-${pad(p.m)}-${pad(Math.min(p.d, 28))}`; };
  const timeOk = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));

  /* ---------- 4) Números por extenso (actas) ---------- */
  const U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove'];
  const T = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const below1000 = (n) => {
    if (n === 100) return 'cem';
    const c = Math.floor(n / 100), r = n % 100; const out = [];
    if (c) out.push(C[c]);
    if (r) out.push(r < 20 ? U[r] : T[Math.floor(r / 10)] + (r % 10 ? ` e ${U[r % 10]}` : ''));
    return out.join(' e ');
  };
  const extenso = (n) => {
    n = Math.floor(Number(n)); if (!Number.isFinite(n) || n < 0 || n > 9999) return String(n);
    if (n === 0) return 'zero'; if (n < 1000) return below1000(n);
    const k = Math.floor(n / 1000), r = n % 1000; const mil = k === 1 ? 'mil' : `${below1000(k)} mil`;
    if (!r) return mil;
    return `${mil}${r < 100 || r % 100 === 0 ? ' e ' : ' '}${below1000(r)}`;
  };
  const ORD = ['', 'primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono', 'décimo', 'décimo primeiro', 'décimo segundo', 'décimo terceiro', 'décimo quarto', 'décimo quinto', 'décimo sexto', 'décimo sétimo', 'décimo oitavo', 'décimo nono', 'vigésimo', 'vigésimo primeiro', 'vigésimo segundo', 'vigésimo terceiro', 'vigésimo quarto', 'vigésimo quinto', 'vigésimo sexto', 'vigésimo sétimo', 'vigésimo oitavo', 'vigésimo nono', 'trigésimo', 'trigésimo primeiro'];
  const ordinalDia = (d) => ORD[d] || String(d);

  /* ---------- 5) Telefones (Angola por omissão) ---------- */
  const phone = (raw, ddi = '244') => {
    for (const c of String(raw ?? '').split(/[\/;,|]|\s{2,}|\sou\s/i)) {
      let d = c.replace(/[^\d+]/g, '');
      if (d.startsWith('+')) d = d.slice(1); else if (d.startsWith('00')) d = d.slice(2); else if (/^\d{9}$/.test(d)) d = ddi + d;
      if (/^\d{10,15}$/.test(d)) return d;
    }
    return '';
  };

  /* ---------- 6) Estado, permissões e persistência ---------- */
  const factories = {};
  const defaults = (key, factory) => { factories[key] = factory; };
  const ext = () => {
    // V20.D() cria a base da Secretaria na primeira utilização (é a mesma função usada pela V26)
    const S = typeof V20 !== 'undefined' && typeof V20.D === 'function' ? V20.D() : (typeof DB !== 'undefined' ? DB.secretaria : null);
    if (!S || typeof S !== 'object') throw new Error('A base da Secretaria ainda não está disponível.');
    if (!S.ext || typeof S.ext !== 'object') S.ext = { v: 1 };
    return S.ext;
  };
  const data = (key) => { const e = ext(); if (!e[key] || typeof e[key] !== 'object') e[key] = factories[key] ? factories[key]() : {}; return e[key]; };
  const canEdit = () => { try { return MMUI.canEditTab('secretaria'); } catch (_) { return false; } };
  const isAdmin = () => { try { return MMUI.isAdmin(); } catch (_) { return false; } };
  const toast = (msg, kind = '') => { try { MMUI.toast(msg, kind); } catch (_) { console.info(msg); } };
  const save = (what) => { try { MMUI.save(what); return true; } catch (e) { console.error(e); toast(`Não foi possível guardar: ${e.message}`, 'err'); return false; } };
  const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e.message || 'Ocorreu um erro.', 'err'); return undefined; } };
  const confirm = (msg, ok) => MMUI.confirm(msg, ok);
  const logo = () => { try { return MMBrand.logo(); } catch (_) { return ''; } };
  const cab = () => { const c = (typeof V20 !== 'undefined' && V20.D().cab) || {}; return [c.l1 || 'ASSEMBLEIA DE DEUS PENTECOSTAL', c.l2 || 'MINISTÉRIO BETEL-LUANDA', c.l3 || 'CENTRO MONTE MORIÁ']; };
  const rerender = () => { try { V20.render(); } catch (e) { console.error(e); } };

  /* ---------- 7) Membros ---------- */
  const members = () => (typeof DB !== 'undefined' && DB && Array.isArray(DB.members) ? DB.members : []);
  const memberById = (id) => members().find((m) => String(m.id) === String(id)) || null;
  const INACTIVE = ['falecido(a)', 'falecido', 'falecida', 'transferido', 'transferida'];
  const isActive = (m) => !INACTIVE.includes(norm(m.situacao));
  const codeOk = (c) => /^[A-Za-z0-9*][A-Za-z0-9*\-./]{0,19}$/.test(c) && !/^(pendente|n\/a|na|s\/n)$/i.test(c);
  const codeIndex = () => { const mp = new Map(); members().forEach((m) => { const c = clean(m.nCartao, 20).toLowerCase(); if (c) mp.set(c, (mp.get(c) || 0) + 1); }); return mp; };
  /** Código do cartão: o nº de cartão do cadastro, se for válido e único; senão um código derivado do identificador. */
  const memberCode = (m, idx = codeIndex()) => {
    const c = clean(m.nCartao, 20);
    if (c && codeOk(c) && idx.get(c.toLowerCase()) === 1) return c;
    return `MM${String(m.id).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}`;
  };
  const findByCode = (raw) => {
    const q = clean(raw, 40).toLowerCase(); if (!q) return [];
    const by = (fn) => members().filter(fn);
    return [by((m) => clean(m.nCartao, 20).toLowerCase() === q), by((m) => `mm${String(m.id)}`.toLowerCase() === q), by((m) => clean(m.nBi, 30).toLowerCase() === q)].find((r) => r.length) || [];
  };
  const search = (q, limit = 40, onlyActive = false) => {
    const toks = norm(q).split(/\s+/).filter(Boolean); if (!toks.length) return [];
    const out = [];
    for (const m of members()) {
      if (onlyActive && !isActive(m)) continue;
      const hay = norm([m.nome, m.nCartao, m.nBi, m.tel].join(' '));
      if (toks.every((t) => hay.includes(t))) { out.push(m); if (out.length >= 400) break; }
    }
    return out.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt')).slice(0, limit);
  };
  const photo = (m) => dataImage(m && m.foto);
  const firstName = (m) => clean(m && m.nome, 80).split(' ')[0] || '';
  const age = (m, ref = today()) => { if (!isoOk(m && m.dataNascimento)) return null; const b = parts(m.dataNascimento), r = parts(ref); return r.y - b.y - ((r.m < b.m || (r.m === b.m && r.d < b.d)) ? 1 : 0); };

  /* ---------- 8) Formulários com validação rigorosa ---------- */
  /** specs: [{key,label,kind:'text|textarea|select|date|time|number|color|checkbox',required,max,min,pattern,patternMsg,options,help,value,rows,validate,full}] */
  const createForm = (specs) => {
    const els = {};
    const wrap = h('div', { class: 'mm-grid sx-form-grid' });
    specs.forEach((s) => {
      const id = uid('sxf_'); const err = h('span', { class: 'sx-error', id: `${id}_e`, role: 'alert' });
      const help = s.help ? h('small', { class: 'sx-help', id: `${id}_h` }, s.help) : null;
      let input;
      const common = { id, name: s.key, 'aria-describedby': [help && `${id}_h`, `${id}_e`].filter(Boolean).join(' ') };
      if (s.kind === 'textarea') input = h('textarea', { ...common, rows: s.rows || 3, maxlength: s.max || 2000, value: s.value ?? '' });
      else if (s.kind === 'select') input = h('select', common, (s.options || []).map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: String(v) === String(s.value ?? '') }, l); }));
      else if (s.kind === 'checkbox') input = h('input', { ...common, type: 'checkbox', checked: !!s.value });
      else input = h('input', { ...common, type: s.kind === 'number' ? 'number' : (s.kind || 'text'), maxlength: s.kind === 'text' || !s.kind ? s.max || 200 : null, min: s.min, max: s.kind === 'number' ? s.maxn : null, step: s.step, value: s.value ?? '', autocomplete: 'off', placeholder: s.placeholder });
      if (s.required) { input.setAttribute('aria-required', 'true'); }
      const label = h('label', { for: id }, s.label, s.required ? h('span', { class: 'sx-req', 'aria-hidden': 'true' }, ' *') : null);
      const box = h('div', { class: `field sx-field${s.full ? ' sx-full' : ''}${s.kind === 'checkbox' ? ' sx-check' : ''}` }, s.kind === 'checkbox' ? [input, label] : [label, input], help, err);
      wrap.append(box); els[s.key] = { s, input, err, box };
    });
    const setError = (k, msg) => { const e = els[k]; e.err.textContent = msg || ''; if (msg) e.input.setAttribute('aria-invalid', 'true'); else e.input.removeAttribute('aria-invalid'); };
    const read = () => {
      const values = {}; let first = null;
      for (const s of specs) {
        const { input } = els[s.key]; let v; let msg = '';
        if (s.kind === 'checkbox') v = input.checked;
        else if (s.kind === 'textarea') v = cleanText(input.value, s.max || 2000);
        else if (s.kind === 'number') v = input.value === '' ? null : Number(input.value);
        else v = clean(input.value, s.max || 200);
        if (s.kind === 'select') { const ok = (s.options || []).some((o) => String(Array.isArray(o) ? o[0] : o) === String(v)); if (!ok && (v !== '' || s.required)) msg = 'Escolha uma opção válida.'; }
        const empty = v === '' || v === null || v === undefined;
        if (!msg && s.required && empty && s.kind !== 'checkbox') msg = 'Campo obrigatório.';
        if (!msg && !empty) {
          if (s.kind === 'date' && !isoOk(v)) msg = 'Data inválida.';
          else if (s.kind === 'date' && s.minDate && v < s.minDate) msg = `A data não pode ser anterior a ${fmtShort(s.minDate)}.`;
          else if (s.kind === 'date' && s.maxDate && v > s.maxDate) msg = `A data não pode ser posterior a ${fmtShort(s.maxDate)}.`;
          else if (s.kind === 'time' && !timeOk(v)) msg = 'Hora inválida (HH:MM).';
          else if (s.kind === 'color' && !color(v, '')) msg = 'Cor inválida.';
          else if (s.kind === 'number' && (!Number.isFinite(v) || (s.min !== undefined && v < s.min) || (s.maxn !== undefined && v > s.maxn))) msg = `Indique um número entre ${s.min ?? '…'} e ${s.maxn ?? '…'}.`;
          else if (s.min !== undefined && typeof v === 'string' && s.kind !== 'date' && v.length < s.min) msg = `Mínimo de ${s.min} caracteres.`;
          else if (s.pattern && !s.pattern.test(v)) msg = s.patternMsg || 'Formato inválido.';
        }
        if (!msg && s.validate) { try { msg = s.validate(v, values) || ''; } catch (e) { msg = e.message; } }
        setError(s.key, msg); if (msg && !first) first = input;
        values[s.key] = v;
      }
      if (first) { first.focus(); }
      return { ok: !first, values };
    };
    const set = (k, v) => { const { input, s } = els[k]; if (s.kind === 'checkbox') input.checked = !!v; else input.value = v ?? ''; };
    return { el: wrap, read, set, setError, input: (k) => els[k].input };
  };

  /* ---------- 9) Code 128 (subconjunto B) ---------- */
  const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
  /** Devolve as larguras alternadas barra/espaço (em módulos), começando por uma barra. */
  const code128 = (text) => {
    const t = String(text ?? '');
    if (!t.length || t.length > 40 || /[^\x20-\x7e]/.test(t)) throw new Error('Código inválido para código de barras (use letras, números e sinais simples).');
    const vals = [104, ...[...t].map((c) => c.charCodeAt(0) - 32)];
    const sum = vals.reduce((a, v, i) => a + v * (i === 0 ? 1 : i), 0) % 103;
    const seq = [...vals, sum, 106];
    return seq.flatMap((v) => [...C128[v]].map(Number));
  };
  /** Desenha o código de barras num canvas; devolve a largura de módulo usada. */
  const drawCode128 = (ctx, text, x, y, w, hgt, ink = '#000') => {
    const bars = code128(text); const total = bars.reduce((a, b) => a + b, 0); const quiet = 10;
    const mod = Math.max(1, Math.floor(w / (total + quiet * 2)));
    let cx = x + Math.floor((w - total * mod) / 2); ctx.fillStyle = ink;
    bars.forEach((wd, i) => { if (i % 2 === 0) ctx.fillRect(cx, y, wd * mod, hgt); cx += wd * mod; });
    return mod;
  };

  /* ---------- 10) Impressão (cartão PVC / A4) ---------- */
  const printNodes = (nodes, page = 'a4') => new Promise((resolve) => {
    const root = h('div', { class: `sx-print-root sx-pg-${page}` }, nodes);
    document.body.append(root); document.body.classList.add('sx-printing');
    let done = false;
    const end = () => { if (done) return; done = true; document.body.classList.remove('sx-printing'); root.remove(); window.removeEventListener('afterprint', end); resolve(); };
    window.addEventListener('afterprint', end);
    const imgs = [...root.querySelectorAll('img')].map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()));
    Promise.all(imgs).then(() => setTimeout(() => { try { window.print(); } catch (e) { toast('Não foi possível abrir a impressão.', 'err'); end(); } }, 60));
    setTimeout(end, 180000);
  });

  /* ---------- 11) Documentos: blocos → DOM / .docx ---------- */
  /** Texto com **negrito** → lista de {t,b}. */
  const runs = (s) => String(s ?? '').split('**').map((t, i) => ({ t, b: i % 2 === 1 })).filter((r) => r.t !== '');
  const blockDom = (b) => {
    const rr = (list) => (list || []).map((r) => (r.b || r.i ? h(r.b ? 'strong' : 'em', null, r.t) : r.t));
    switch (b.k) {
      case 'logo': { const src = logo(); return src ? h('div', { class: 'sx-doc-logo' }, h('img', { src, alt: 'Logótipo' })) : null; }
      case 'center': return h('p', { class: `sx-doc-center${b.size === 'lg' ? ' sx-doc-lg' : ''}` }, rr(b.runs));
      case 'rule': return h('hr', { class: `sx-doc-rule sx-doc-rule-${b.tone || 'gray'}` });
      case 'sp': return h('div', { class: 'sx-doc-sp' });
      case 'p': return h('p', { class: `sx-doc-p sx-al-${b.align || 'both'}${b.indent ? ' sx-doc-ind' : ''}${b.keep ? ' sx-keep' : ''}` }, rr(b.runs));
      case 'sigs': return h('div', { class: 'sx-doc-sigs' }, b.cols.map((c) => h('div', { class: 'sx-doc-sig' }, c.map((l, i) => h('p', { class: i === 1 ? 'sx-sigline' : '' }, l)))));
      default: return null;
    }
  };
  const docDom = (blocks) => h('article', { class: 'sx-paper' }, blocks.map(blockDom));

  const enc = new TextEncoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const zipStore = (files) => {
    const u16 = (n) => [n & 255, (n >> 8) & 255]; const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
    const chunks = []; const central = []; let off = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name); const crc = crc32(f.data); const sz = f.data.length;
      const head = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(name.length), ...u16(0)]);
      chunks.push(head, name, f.data);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += head.length + name.length + sz;
    });
    const cdSize = central.reduce((a, c) => a + c.length, 0);
    const end = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(off), ...u16(0)]);
    return new Blob([...chunks, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  };
  const logoPng = async () => {
    const src = logo(); if (!src) return null;
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
  };
  const X = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const wRun = (r, sz) => `<w:r><w:rPr>${r.b ? '<w:b/>' : ''}${r.i ? '<w:i/>' : ''}<w:sz w:val="${sz}"/></w:rPr>${String(r.t).split('\n').map((ln, i) => `${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${X(ln)}</w:t>`).join('')}</w:r>`;
  const wPara = (rs, { jc = 'both', before = 0, after = 120, sz = 24, left = 0, border = '', keep = false } = {}) => `<w:p><w:pPr>${keep ? '<w:keepNext/>' : ''}${border}<w:spacing w:before="${before}" w:after="${after}" w:line="276" w:lineRule="auto"/>${left ? `<w:ind w:left="${left}"/>` : ''}<w:jc w:val="${jc}"/></w:pPr>${rs.map((r) => wRun(r, sz)).join('')}</w:p>`;
  /** Constrói um .docx (A4, Times New Roman 12) a partir dos blocos e devolve um Blob. */
  const buildDocx = async (blocks) => {
    const lg = blocks.some((b) => b.k === 'logo') ? await logoPng().catch(() => null) : null; const cm = 360000;
    const body = blocks.map((b) => {
      switch (b.k) {
        case 'logo': { if (!lg) return ''; const hh = Math.round(2.6 * cm), ww = Math.round(hh * lg.w / lg.h);
          return `<w:p><w:pPr><w:spacing w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${ww}" cy="${hh}"/><wp:docPr id="1" name="Logotipo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${ww}" cy="${hh}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`; }
        case 'center': return wPara((b.runs || []).map((r) => ({ ...r, b: true })), { jc: 'center', after: 40, sz: b.size === 'lg' ? 28 : 24 });
        case 'rule': return `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="${b.tone === 'green' ? 24 : 8}" w:space="1" w:color="${b.tone === 'green' ? '92D050' : '999999'}"/></w:pBdr><w:spacing w:before="120" w:after="200"/></w:pPr></w:p>`;
        case 'sp': return '<w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p>';
        case 'p': return wPara(b.runs || [], { jc: b.align === 'center' ? 'center' : b.align === 'left' ? 'left' : 'both', left: b.indent ? 360 : 0, keep: !!b.keep });
        case 'sigs': return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${b.cols.map(() => `<w:gridCol w:w="${Math.floor(9638 / b.cols.length)}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${b.cols.map((c) => `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9638 / b.cols.length)}" w:type="dxa"/></w:tcPr>${c.map((l, i) => wPara([{ t: l }], { jc: 'center', after: 0, before: i === 1 ? 360 : 0 })).join('')}</w:tc>`).join('')}</w:tr></w:tbl>`;
        default: return '';
      }
    }).join('');
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const files = [
      { name: '[Content_Types].xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`) },
      { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
      { name: 'word/_rels/document.xml.rels', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${lg ? '<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/>' : ''}</Relationships>`) },
      { name: 'word/styles.xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:lang w:val="pt-PT"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>') },
      { name: 'word/document.xml', data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`) },
    ];
    if (lg) files.push({ name: 'word/media/logo.png', data: lg.bytes });
    return zipStore(files);
  };
  const download = (name, blob) => { try { MMUI.download(name, blob); } catch (_) { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); } };
  const fileName = (s) => norm(s).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'documento';

  /* ---------- 12) Registo de sub-abas na Secretaria (sem tocar no código da V26) ---------- */
  const tabs = [];
  const registerTab = (t) => { if (!tabs.some((x) => x.key === t.key)) tabs.push(t); install(); };
  const extraButtons = () => tabs.map((t) => `<button type="button" role="tab" aria-selected="${V21.secSub() === t.key}" class="${V21.secSub() === t.key ? 'active' : ''}" data-v21tab="${esc(t.key)}">${esc(t.label)}</button>`).join('');
  const decorate = (box) => {
    const bar = box && box.querySelector('.v21-sectabs'); if (!bar) return;
    tabs.forEach((t) => { if (!bar.querySelector(`[data-v21tab="${t.key}"]`)) { const tpl = document.createElement('template'); tpl.innerHTML = extraButtons(); bar.append(...[...tpl.content.children].filter((b) => b.dataset.v21tab === t.key)); } });
  };
  let installed = false; let origTabs; let origMais;
  const install = () => {
    if (installed || typeof V21 === 'undefined' || typeof V20 === 'undefined') return; installed = true;
    origTabs = V21.secTabs; origMais = V21.renderMais;
    V21.secTabs = () => { const s = origTabs(); const i = s.lastIndexOf('</div>'); return i < 0 ? s : s.slice(0, i) + extraButtons() + s.slice(i); };
    V21.renderMais = () => {
      const box = document.getElementById('v20-sec'); if (!box) return;
      const t = tabs.find((x) => x.key === V21.secSub());
      if (!t) { origMais(); decorate(box); return; }
      try {
        const tpl = document.createElement('template'); tpl.innerHTML = V21.secTabs();
        const root = h('div', { class: 'sx-root', dataset: { tab: t.key } });
        box.replaceChildren(...tpl.content.childNodes, root); t.render(root);
      } catch (e) { console.error(e); box.replaceChildren(h('div', { class: 'card empty', role: 'alert' }, `Erro no módulo «${t.label}»: ${e.message}`)); }
    };
  };

  /* ---------- 13) Pequenos blocos de interface reutilizáveis ---------- */
  const btn = (label, cls, on, extra = {}) => h('button', { type: 'button', class: `btn ${cls || 'ghost'} sm`, on: { click: on }, ...extra }, label);
  const card = (title, ...kids) => h('section', { class: 'card sx-card' }, title ? h('h3', { class: 'sx-h' }, title) : null, kids);
  const notice = (msg, kind = 'info') => h('p', { class: `sx-note sx-note-${kind}`, role: kind === 'err' ? 'alert' : 'status' }, msg);
  /** Caixa de pesquisa de membros com lista acessível; chama onPick(membro). */
  const memberPicker = ({ label = 'Procurar membro (nome, nº de cartão, BI ou telefone)', onPick, onlyActive = false }) => {
    const id = uid('sxp_'); const list = h('select', { class: 'sx-picklist', size: 6, 'aria-label': 'Resultados da pesquisa', hidden: true });
    const input = h('input', { type: 'search', id, maxlength: 60, autocomplete: 'off', 'aria-controls': `${id}_l` }); list.id = `${id}_l`;
    const info = h('small', { class: 'sx-help', 'aria-live': 'polite' });
    const refresh = () => {
      const q = clean(input.value, 60); list.replaceChildren(); if (q.length < 2) { list.hidden = true; info.textContent = q ? 'Escreva pelo menos 2 letras.' : ''; return; }
      const res = search(q, 40, onlyActive); info.textContent = res.length ? `${res.length} resultado(s). Escolha na lista.` : 'Nenhum membro encontrado.';
      res.forEach((m) => list.append(h('option', { value: String(m.id) }, `${m.nome}${m.nCartao ? ` · ${m.nCartao}` : ''}${m.igreja ? ` · ${m.igreja}` : ''}`)));
      list.hidden = !res.length;
    };
    const pick = () => { const m = memberById(list.value); if (m) { onPick(m); input.value = ''; list.hidden = true; list.replaceChildren(); info.textContent = ''; } };
    input.addEventListener('input', refresh);
    input.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !list.hidden) { e.preventDefault(); list.focus(); list.selectedIndex = Math.max(0, list.selectedIndex); } if (e.key === 'Enter') { e.preventDefault(); if (!list.hidden && list.options.length === 1) { list.selectedIndex = 0; pick(); } else if (!list.hidden) { list.focus(); list.selectedIndex = 0; } } });
    list.addEventListener('change', pick); list.addEventListener('dblclick', pick);
    list.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pick(); } });
    return h('div', { class: 'field sx-field sx-picker' }, h('label', { for: id }, label), input, list, info);
  };

  window.MMSec = { tabsList: () => tabs.slice(), h, clean, cleanText, esc, color, norm, uid, dataImage, isoOk, today, parts, fmtLong, fmtShort, addYears, timeOk, MONTHS, extenso, ordinalDia, phone, defaults, ext, data, canEdit, isAdmin, toast, save, guard, confirm, logo, cab, rerender, members, memberById, isActive, memberCode, codeIndex, findByCode, search, photo, firstName, age, createForm, code128, drawCode128, printNodes, runs, blockDom, docDom, buildDocx, download, fileName, registerTab, btn, card, notice, memberPicker, pad };
})();
