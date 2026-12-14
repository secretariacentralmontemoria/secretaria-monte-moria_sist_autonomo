/* =====================================================================
   sec-cartao.js — Sub-aba «Cartão» da Secretaria: cartão de membro em formato PVC (CR80, 85,6 × 54 mm)
   · Desenhado em canvas a 300 dpi (PNG pronto para impressoras de cartões ou impressão normal)
   · Campos da ficha configuráveis pelo administrador (adicionar, editar, remover, ordenar)
   · Código de barras Code 128 no verso (lido pelo módulo de Presenças)
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; if (!S) { console.error('sec-core.js não carregado'); return; }
  const { h, clean, cleanText, color, uid, btn, card, notice } = S;

  const W = 1011, H = 638; // 85,6 × 54 mm a 300 dpi
  const SOURCES = [['codigo', 'Código do cartão (nº do cadastro)'], ['nCartao', 'Nº do cartão (como no cadastro)'], ['igreja', 'Igreja / Centro'], ['cargo', 'Cargo'], ['funcao', 'Função'], ['departamento', 'Departamento'], ['situacao', 'Situação'], ['dataBaptismo', 'Data de baptismo'], ['dataConversao', 'Data de conversão'], ['dataNascimento', 'Data de nascimento'], ['genero', 'Género'], ['estadoCivil', 'Estado civil'], ['nBi', 'Nº do BI'], ['tel', 'Telefone'], ['email', 'Email'], ['morada', 'Morada'], ['nomePai', 'Nome do pai'], ['nomeMae', 'Nome da mãe'], ['nomeConjuge', 'Cônjuge'], ['provincia', 'Província'], ['municipio', 'Município'], ['validade', 'Validade do cartão'], ['emissao', 'Data de emissão'], ['fixo', 'Texto fixo (escrito por si)']];
  const DATE_KEYS = ['dataBaptismo', 'dataConversao', 'dataNascimento'];
  const BLANK = /^(s\/d|n\/d|n\/a|na|pendente|-|—|\*+)$/i;

  S.defaults('cartao', () => ({
    fields: [
      { id: 'f1', label: 'Nº', source: 'codigo', lado: 'frente', rotulo: true },
      { id: 'f2', label: 'Igreja', source: 'igreja', lado: 'frente', rotulo: true },
      { id: 'f3', label: 'Cargo', source: 'cargo', lado: 'frente', rotulo: true },
      { id: 'f4', label: 'Departamento', source: 'departamento', lado: 'frente', rotulo: true },
      { id: 'f5', label: 'Baptismo', source: 'dataBaptismo', lado: 'frente', rotulo: true },
      { id: 'f6', label: 'Nascimento', source: 'dataNascimento', lado: 'verso', rotulo: true },
      { id: 'f7', label: 'Nº do BI', source: 'nBi', lado: 'verso', rotulo: true },
      { id: 'f8', label: 'Contacto', source: 'tel', lado: 'verso', rotulo: true },
    ],
    tema: { primaria: '#12213a', acento: '#b8892b', fundo: '#ffffff', texto: '#1b1b18' },
    validadeAnos: 2, titulo: 'CARTÃO DE MEMBRO',
    versoTexto: 'Este cartão é pessoal e intransmissível. Em caso de achado, entregar na Secretaria do Centro Monte Moriá.',
    assinatura: { nome: 'Pr. Filipe Cambundo', cargo: 'Líder Central' },
    emitidos: [],
  }));
  const cfg = () => {
    const c = S.data('cartao'); // tolerância a dados antigos/incompletos
    if (!Array.isArray(c.fields)) c.fields = []; c.tema = { primaria: '#12213a', acento: '#b8892b', fundo: '#ffffff', texto: '#1b1b18', ...(c.tema || {}) };
    c.assinatura = c.assinatura || { nome: '', cargo: '' }; if (!Array.isArray(c.emitidos)) c.emitidos = []; return c;
  };

  const SAMPLE = { id: 'exemplo', nome: 'NOME COMPLETO DO MEMBRO', nCartao: '0000', igreja: 'CENTRO M.MORIÁ', cargo: 'MEMBRO', departamento: 'JUVENTUDE', dataBaptismo: '2015-12-06', dataNascimento: '1990-05-01', nBi: '000000000LA000', tel: '9XX XXX XXX' };

  /* ---------- valores dos campos ---------- */
  const ctxFor = () => { const c = cfg(); const emissao = S.today(); const v = S.addYears(emissao, Math.max(1, Math.min(10, Number(c.validadeAnos) || 2))); return { emissao, validade: `${S.pad(S.parts(v).m)}/${S.parts(v).y}` }; };
  const valueOf = (m, f, ctx, idx) => {
    let v;
    if (f.source === 'fixo') v = f.texto; else if (f.source === 'codigo') v = m.id === 'exemplo' ? '0000' : S.memberCode(m, idx);
    else if (f.source === 'validade') v = ctx.validade; else if (f.source === 'emissao') v = S.fmtShort(ctx.emissao);
    else { v = m[f.source]; if (DATE_KEYS.includes(f.source) && S.isoOk(v)) v = S.fmtShort(v); }
    v = clean(v, 80); return BLANK.test(v) ? '' : v;
  };

  /* ---------- desenho em canvas ---------- */
  const loadImg = (src) => new Promise((res) => { if (!src) { res(null); return; } const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  const rr = (c, x, y, w, hh, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const fit = (c, text, maxW) => { let t = String(text); if (c.measureText(t).width <= maxW) return t; while (t.length > 1 && c.measureText(`${t}…`).width > maxW) t = t.slice(0, -1); return `${t}…`; };
  const wrapLines = (c, text, maxW) => { const words = String(text).split(/\s+/); const lines = []; let cur = ''; words.forEach((w) => { const t = cur ? `${cur} ${w}` : w; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }); if (cur) lines.push(cur); return lines; };
  const SERIF = 'Georgia, "Times New Roman", serif'; const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

  const silhouette = (c, x, y, w, hh, tone) => { c.fillStyle = tone; c.beginPath(); c.arc(x + w / 2, y + hh * 0.36, w * 0.2, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(x + w / 2, y + hh * 0.95, w * 0.42, hh * 0.36, 0, Math.PI, 0); c.fill(); };

  /** Desenha uma das faces; devolve a lista de campos que não couberam. */
  const draw = async (canvas, m, side) => {
    const c = cfg(); const t = c.tema; const g = canvas.getContext('2d'); canvas.width = W; canvas.height = H;
    const ctx = ctxFor(); const idx = S.codeIndex(); const over = [];
    g.fillStyle = t.fundo; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
    const fields = c.fields.filter((f) => (side === 'frente' ? f.lado !== 'verso' : f.lado === 'verso'));
    const rows = (x, y0, maxY, maxW, gap = 44) => {
      let y = y0;
      fields.forEach((f) => { const v = valueOf(m, f, ctx, idx); if (!v) return; if (y > maxY) { over.push(f.label); return; }
        let cx = x; if (f.rotulo !== false) { g.font = `700 22px ${SANS}`; g.fillStyle = t.acento; const lab = `${clean(f.label, 30)}:`; g.fillText(lab, x, y); cx = x + g.measureText(lab).width + 12; }
        g.font = `600 27px ${SANS}`; g.fillStyle = t.texto; g.fillText(fit(g, v, maxW - (cx - x)), cx, y); y += gap; });
    };
    if (side === 'frente') {
      g.fillStyle = t.primaria; g.fillRect(0, 0, W, 152); g.fillStyle = t.acento; g.fillRect(0, 152, W, 8);
      const logo = await loadImg(S.logo());
      g.fillStyle = '#fff'; g.beginPath(); g.arc(88, 78, 62, 0, Math.PI * 2); g.fill();
      if (logo) { const r = Math.min(88 / logo.width, 88 / logo.height); g.drawImage(logo, 88 - (logo.width * r) / 2, 78 - (logo.height * r) / 2, logo.width * r, logo.height * r); }
      const [l1, l2, l3] = S.cab(); g.fillStyle = '#fff'; g.font = `700 33px ${SERIF}`; g.fillText(fit(g, l1, 790), 172, 62);
      g.fillStyle = t.acento === t.primaria ? '#fff' : '#f0d9a0'; g.font = `600 23px ${SANS}`; g.fillText(fit(g, l2, 790), 172, 98); g.fillStyle = '#fff'; g.fillText(fit(g, l3, 790), 172, 132);
      // fotografia
      const px = 44, py = 200, pw = 236, ph = 314; g.save(); rr(g, px, py, pw, ph, 12); g.clip(); g.fillStyle = '#e4e6eb'; g.fillRect(px, py, pw, ph);
      const pic = await loadImg(S.photo(m));
      if (pic) { const r = Math.max(pw / pic.width, ph / pic.height); g.drawImage(pic, px + (pw - pic.width * r) / 2, py + (ph - pic.height * r) / 2, pic.width * r, pic.height * r); } else silhouette(g, px, py, pw, ph, '#b9bdc7');
      g.restore(); g.lineWidth = 6; g.strokeStyle = t.acento; rr(g, px, py, pw, ph, 12); g.stroke();
      // nome
      g.fillStyle = t.texto; let fs = 46; g.font = `700 ${fs}px ${SERIF}`; let lines = wrapLines(g, clean(m.nome, 80).toUpperCase(), 650);
      while (lines.length > 2 && fs > 30) { fs -= 3; g.font = `700 ${fs}px ${SERIF}`; lines = wrapLines(g, clean(m.nome, 80).toUpperCase(), 650); }
      lines = lines.slice(0, 2); lines.forEach((ln, i) => g.fillText(ln, 312, 236 + i * (fs + 6)));
      const after = 236 + lines.length * (fs + 6) + 22; g.fillStyle = t.acento; g.fillRect(312, after - 26, 120, 5);
      rows(312, after + 22, 570, 660, 42);
      // rodapé
      g.fillStyle = t.primaria; g.fillRect(0, 590, W, 48); g.fillStyle = t.acento === t.primaria ? '#fff' : '#f0d9a0'; g.font = `700 21px ${SANS}`; g.fillText(clean(c.titulo, 30).toUpperCase().split('').join(' '), 44, 622);
      g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = `600 22px ${SANS}`; g.fillText(`Válido até ${ctx.validade}`, W - 44, 622); g.textAlign = 'left';
    } else {
      g.fillStyle = t.primaria; g.fillRect(0, 0, W, 44); g.fillStyle = t.acento; g.fillRect(0, 44, W, 6);
      g.fillStyle = t.texto; g.font = `500 23px ${SANS}`; const tx = wrapLines(g, clean(c.versoTexto, 240), 920).slice(0, 3); tx.forEach((ln, i) => g.fillText(ln, 44, 100 + i * 32));
      rows(44, 218, 380, 500, 42);
      // assinatura
      g.strokeStyle = t.texto; g.lineWidth = 2; g.beginPath(); g.moveTo(580, 350); g.lineTo(967, 350); g.stroke();
      g.textAlign = 'center'; g.fillStyle = t.texto; g.font = `700 23px ${SERIF}`; g.fillText(fit(g, clean(c.assinatura.nome, 50), 380), 773, 382); g.font = `500 20px ${SANS}`; g.fillText(fit(g, clean(c.assinatura.cargo, 40), 380), 773, 408); g.textAlign = 'left';
      // código de barras
      const code = m.id === 'exemplo' ? '0000' : S.memberCode(m, idx); g.fillStyle = '#fff'; g.fillRect(34, 428, 943, 150); S.drawCode128(g, code, 44, 440, 923, 96, '#000');
      g.textAlign = 'center'; g.fillStyle = '#000'; g.font = `600 27px "Courier New", monospace`; g.fillText(code, W / 2, 568); g.textAlign = 'left';
      g.fillStyle = t.primaria; g.fillRect(0, 618, W, 20);
    }
    return over;
  };
  const make = async (m, side) => { const cv = document.createElement('canvas'); const over = await draw(cv, m, side); return { cv, over }; };
  const toPng = (cv) => new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Não foi possível gerar a imagem.'))), 'image/png'));

  /* ---------- contraste (legibilidade) ---------- */
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  /* ---------- vista ---------- */
  let selId = null; let busy = false;
  const memberNow = () => (selId ? S.memberById(selId) : null) || null;
  const cardName = (m) => `cartao_${S.fileName(m.nome)}_${S.memberCode(m)}`;

  const fieldModal = (field, done) => {
    const f = field || { label: '', source: 'igreja', texto: '', lado: 'frente', rotulo: true };
    const form = S.createForm([
      { key: 'label', label: 'Título do campo (no cartão)', required: true, max: 30, value: f.label },
      { key: 'source', label: 'Informação da ficha', kind: 'select', options: SOURCES, value: f.source, required: true },
      { key: 'texto', label: 'Texto fixo (só se escolheu «Texto fixo»)', max: 60, value: f.texto || '', validate: (v, all) => (all.source === 'fixo' && !v ? 'Escreva o texto fixo.' : '') },
      { key: 'lado', label: 'Face do cartão', kind: 'select', options: [['frente', 'Frente'], ['verso', 'Verso']], value: f.lado, required: true },
      { key: 'rotulo', label: 'Mostrar o título antes do valor', kind: 'checkbox', value: f.rotulo !== false },
    ]);
    const m = MMUI.modal({ title: field ? 'Editar campo do cartão' : 'Novo campo do cartão', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar</button>', size: 'narrow' });
    m.body.append(form.el);
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => {
      const r = form.read(); if (!r.ok) return;
      const total = cfg().fields.filter((x) => x !== field).length; if (total >= 16) { form.setError('label', 'Máximo de 16 campos no cartão.'); return; }
      m.close(); done({ id: field ? field.id : uid('f'), label: r.values.label, source: r.values.source, texto: r.values.source === 'fixo' ? r.values.texto : '', lado: r.values.lado, rotulo: !!r.values.rotulo });
    }));
  };

  const appearanceModal = (done) => {
    const c = cfg(); const t = c.tema;
    const form = S.createForm([
      { key: 'titulo', label: 'Título do cartão (rodapé)', required: true, max: 30, value: c.titulo },
      { key: 'validadeAnos', label: 'Validade (anos)', kind: 'number', required: true, min: 1, maxn: 10, value: c.validadeAnos },
      { key: 'primaria', label: 'Cor principal', kind: 'color', value: t.primaria }, { key: 'acento', label: 'Cor de destaque', kind: 'color', value: t.acento },
      { key: 'fundo', label: 'Cor de fundo', kind: 'color', value: t.fundo }, { key: 'texto', label: 'Cor do texto', kind: 'color', value: t.texto, validate: (v, all) => (contrast(v, all.fundo || t.fundo) < 4.5 ? 'Contraste fraco: o texto precisa de contrastar com o fundo.' : '') },
      { key: 'versoTexto', label: 'Texto do verso', kind: 'textarea', max: 240, rows: 3, full: true, value: c.versoTexto, required: true },
      { key: 'assNome', label: 'Assinatura — nome', max: 50, value: c.assinatura.nome, required: true }, { key: 'assCargo', label: 'Assinatura — cargo', max: 40, value: c.assinatura.cargo },
    ]);
    const m = MMUI.modal({ title: 'Aparência e textos do cartão', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar</button>', size: 'wide' });
    m.body.append(form.el);
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => {
      const r = form.read(); if (!r.ok) return; const v = r.values;
      Object.assign(c, { titulo: v.titulo, validadeAnos: v.validadeAnos, versoTexto: v.versoTexto, tema: { primaria: color(v.primaria, t.primaria), acento: color(v.acento, t.acento), fundo: color(v.fundo, t.fundo), texto: color(v.texto, t.texto) }, assinatura: { nome: v.assNome, cargo: v.assCargo } });
      if (S.save('Cartão: aparência alterada')) { m.close(); done(); }
    }));
  };

  const batchModal = () => {
    const ids = new Set(); const only = h('input', { type: 'checkbox', id: 'sxb1' }); const q = h('input', { type: 'search', maxlength: 60, 'aria-label': 'Filtrar membros' });
    const list = h('div', { class: 'sx-checklist', role: 'group', 'aria-label': 'Membros' }); const info = h('p', { class: 'sx-help', 'aria-live': 'polite' });
    const issued = new Set(cfg().emitidos.map((e) => String(e.mid)));
    const render = () => {
      list.replaceChildren(); const toks = S.norm(q.value).split(/\s+/).filter(Boolean);
      const rows = S.members().filter((m) => S.isActive(m) && (!only.checked || !issued.has(String(m.id))) && toks.every((t) => S.norm(`${m.nome} ${m.nCartao}`).includes(t))).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt')).slice(0, 300);
      rows.forEach((m) => { const cb = h('input', { type: 'checkbox', checked: ids.has(String(m.id)), on: { change: () => { cb.checked ? ids.add(String(m.id)) : ids.delete(String(m.id)); info.textContent = `${ids.size} seleccionado(s).`; } } }); list.append(h('label', null, cb, m.nome, issued.has(String(m.id)) ? h('span', { class: 'sx-badge sx-badge-ok' }, 'já emitido') : null)); });
      list.dataset.rows = rows.length; if (!rows.length) list.append(h('p', { class: 'sx-empty' }, 'Nenhum membro corresponde ao filtro.'));
      info.textContent = `${ids.size} seleccionado(s). A lista mostra até 300 membros activos.`;
    };
    q.addEventListener('input', render); only.addEventListener('change', render);
    const m = MMUI.modal({ title: 'Imprimir cartões em lote (folha A4, 10 por página)', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Imprimir lote</button>', size: 'wide' });
    m.body.append(h('div', { class: 'sx-row' }, h('div', { class: 'sx-grow' }, q), h('label', { class: 'sx-row' }, only, 'Só quem ainda não tem cartão emitido'), btn('Seleccionar visíveis', 'ghost', () => { list.querySelectorAll('input').forEach((cb) => { if (!cb.checked) cb.click(); }); })), list, info,
      notice('Cada folha tem 10 frentes; a folha seguinte traz os versos já espelhados para impressão frente-e-verso (viragem pelo lado maior).'));
    render();
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(async () => {
      if (!ids.size) { S.toast('Seleccione pelo menos um membro.', 'err'); return; } if (ids.size > 200) { S.toast('Máximo de 200 cartões por lote.', 'err'); return; }
      const chosen = [...ids].map((i) => S.memberById(i)).filter(Boolean); S.toast(`A preparar ${chosen.length} cartões…`);
      const mk = async (mem, sd) => { const { cv } = await make(mem, sd); const im = new Image(); im.src = cv.toDataURL('image/png'); im.alt = `${sd} de ${mem.nome}`; return im; };
      const pages = [];
      for (let i = 0; i < chosen.length; i += 10) {
        const grp = chosen.slice(i, i + 10); const fr = []; const ve = [];
        for (const mem of grp) { fr.push(await mk(mem, 'frente')); ve.push(await mk(mem, 'verso')); }
        const mir = []; for (let k = 0; k < ve.length; k += 2) { if (ve[k + 1]) mir.push(ve[k + 1], ve[k]); else mir.push(ve[k]); }
        pages.push(h('div', { class: 'sx-sheet' }, fr), h('div', { class: 'sx-sheet' }, mir));
      }
      m.close(); await S.printNodes(pages, 'sheet');
    }));
  };

  const render = (root) => {
    const c = cfg(); const ed = S.canEdit(); const ad = S.isAdmin();
    const pv = h('div', { class: 'sx-cardpair' }); const warn = h('div'); const info = h('p', { class: 'sx-sub' });
    let cur = { front: null, back: null };
    const paint = async () => {
      if (busy) return; busy = true;
      try {
        const m = memberNow() || SAMPLE; const [a, b] = await Promise.all([make(m, 'frente'), make(m, 'verso')]);
        cur = { front: a.cv, back: b.cv }; [a.cv, b.cv].forEach((cv, i) => { cv.className = 'sx-cardprev'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `${i ? 'Verso' : 'Frente'} do cartão de ${m.nome}`); });
        pv.replaceChildren(h('figure', { class: 'sx-fig' }, a.cv, h('figcaption', { class: 'sx-cardcap' }, 'Frente')), h('figure', { class: 'sx-fig' }, b.cv, h('figcaption', { class: 'sx-cardcap' }, 'Verso (código de barras)')));
        const over = [...a.over, ...b.over]; warn.replaceChildren(over.length ? notice(`Não cabem no cartão (retire campos ou encurte): ${over.join(', ')}.`, 'warn') : '');
        const real = memberNow(); info.textContent = real ? `${real.nome} — código ${S.memberCode(real)}${S.photo(real) ? '' : ' · sem fotografia na ficha (será usado um espaço em branco)'}` : 'Pré-visualização com dados de exemplo. Escolha um membro para gerar o cartão real.';
      } catch (e) { console.error(e); S.toast(`Erro ao desenhar o cartão: ${e.message}`, 'err'); } finally { busy = false; }
    };
    const need = () => { const m = memberNow(); if (!m) { S.toast('Escolha primeiro um membro.', 'err'); return null; } return m; };
    const dl = (side) => S.guard(async () => { const m = need(); if (!m) return; const cv = side === 'frente' ? cur.front : cur.back; S.download(`${cardName(m)}_${side}.png`, await toPng(cv)); });
    const printOne = S.guard(async () => { const m = need(); if (!m) return; const mk = (cv, alt) => { const i = new Image(); i.src = cv.toDataURL('image/png'); i.alt = alt; return i; }; await S.printNodes([mk(cur.front, 'Frente'), mk(cur.back, 'Verso')], 'pvc'); });
    const emit = S.guard(() => { const m = need(); if (!m) return; if (!ed) { S.toast('Sem permissão para editar a Secretaria.', 'err'); return; } const x = ctxFor(); c.emitidos.unshift({ id: uid('e'), mid: String(m.id), nome: clean(m.nome, 80), codigo: S.memberCode(m), data: S.today(), validade: x.validade }); c.emitidos = c.emitidos.slice(0, 500); if (S.save(`Cartão emitido: ${m.nome}`)) { S.toast('Emissão registada.'); S.rerender(); } });

    const picker = S.memberPicker({ onPick: (m) => { selId = String(m.id); paint(); } });
    const tools = h('div', { class: 'sx-row' }, btn('Descarregar frente (PNG)', 'ghost', dl('frente')), btn('Descarregar verso (PNG)', 'ghost', dl('verso')), btn('Imprimir cartão (PVC)', 'gold', printOne), ed ? btn('Registar emissão', 'ghost', emit) : null, ed ? btn('Imprimir lote…', 'ghost', () => batchModal()) : null);
    const top = card('Cartão de membro (formato PVC, 85,6 × 54 mm)', h('p', { class: 'sx-sub' }, 'Gera o cartão a partir da ficha do membro. O código de barras do verso é lido pelo registo de presenças. Para imprimir num cartão PVC, escolha no diálogo de impressão o tamanho do papel do cartão (CR80) e margens «nenhuma».'), picker, info, tools);
    const prev = card('Pré-visualização', warn, pv);

    /* configuração (administrador) */
    const cfgBox = h('div');
    const fieldsUI = () => {
      const ul = h('ul', { class: 'sx-list' });
      c.fields.forEach((f, i) => {
        const src = (SOURCES.find((s) => s[0] === f.source) || [, f.source])[1];
        ul.append(h('li', { class: 'sx-item' }, h('span', { class: 'sx-grow' }, h('strong', null, f.label), ` — ${src}${f.source === 'fixo' ? `: «${f.texto}»` : ''}`), h('span', { class: 'sx-badge' }, f.lado === 'verso' ? 'Verso' : 'Frente'),
          h('span', { class: 'sx-actions' }, btn('▲', 'ghost', () => move(i, -1), { 'aria-label': `Subir ${f.label}`, disabled: i === 0 }), btn('▼', 'ghost', () => move(i, 1), { 'aria-label': `Descer ${f.label}`, disabled: i === c.fields.length - 1 }),
            btn('Editar', 'ghost', () => fieldModal(f, (nf) => { c.fields[i] = nf; commit('Cartão: campo editado'); })), btn('Remover', 'ghost', S.guard(async () => { if (await S.confirm(`Remover o campo «${f.label}» do cartão?`, 'Remover')) { c.fields.splice(i, 1); commit('Cartão: campo removido'); } })))));
      });
      if (!c.fields.length) ul.append(h('li', { class: 'sx-empty' }, 'Sem campos. Adicione informação da ficha ao cartão.'));
      return ul;
    };
    const commit = (msg) => { if (S.save(msg)) { cfgBox.replaceChildren(...cfgChildren()); paint(); } };
    const move = (i, d) => { const j = i + d; if (j < 0 || j >= c.fields.length) return; [c.fields[i], c.fields[j]] = [c.fields[j], c.fields[i]]; commit('Cartão: campos reordenados'); };
    const cfgChildren = () => [h('div', { class: 'sx-row' }, btn('+ Adicionar campo', 'gold', () => fieldModal(null, (nf) => { c.fields.push(nf); commit('Cartão: campo adicionado'); })), btn('Aparência e textos…', 'ghost', () => appearanceModal(() => { cfgBox.replaceChildren(...cfgChildren()); paint(); })),
      btn('Repor campos padrão', 'ghost', S.guard(async () => { if (await S.confirm('Repor os campos e a aparência padrão do cartão?', 'Repor')) { const d = S.ext(); delete d.cartao; const keep = c.emitidos; Object.assign(S.data('cartao'), { emitidos: keep }); commit('Cartão: padrão reposto'); S.rerender(); } }))), fieldsUI()];
    cfgBox.replaceChildren(...cfgChildren());
    const conf = ad ? card('Campos do cartão (administrador)', h('p', { class: 'sx-sub' }, 'Escolha que informações da ficha aparecem no cartão, em que face, e pela ordem que preferir.'), cfgBox) : notice('A configuração dos campos do cartão está reservada ao administrador.');

    /* histórico */
    const rows = c.emitidos.slice(0, 50).map((e) => h('tr', null, h('td', null, S.fmtShort(e.data)), h('td', null, e.nome), h('td', null, e.codigo), h('td', null, e.validade), h('td', null, btn('Reimprimir', 'ghost', () => { selId = String(e.mid); if (S.memberById(selId)) { paint().then(() => printOne()); } else S.toast('Este membro já não existe na base.', 'err'); }))));
    const hist = card('Cartões emitidos (últimos 50)', rows.length ? h('div', { class: 'sx-table-wrap' }, h('table', { class: 'sx-table' }, h('caption', { class: 'sr-only' }, 'Cartões emitidos'), h('thead', null, h('tr', null, ['Data', 'Membro', 'Código', 'Validade', ''].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, rows))) : h('p', { class: 'sx-empty' }, 'Ainda não foi registada nenhuma emissão.'));

    root.append(top, prev, conf, hist); paint();
  };

  S.registerTab({ key: 'cartao', label: 'Cartão', render });
  S.cartao = { draw, make, SOURCES }; // exposto para testes
})();
