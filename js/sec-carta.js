/* =====================================================================
   sec-carta.js — Sub-aba «Carta de recomendação» da Secretaria
   · Dois modelos padrão (casamento e apresentação como membro), editáveis pelo administrador
   · Os dados vêm da base de membros (pesquisa) ou são escritos à mão
   · Saída: pré-visualização A4, impressão/PDF e Word (.docx); registo das cartas emitidas
   Formato do modelo: ver CARTA_DE_RECOMENDAÇÃO_V1.pdf
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; if (!S) { console.error('sec-core.js não carregado'); return; }
  const { h, clean, cleanText, uid, btn, card, notice } = S;

  const IGREJA0 = 'Assembleia de Deus Pentecostal — Ministério Betel-Luanda, Centro Monte Moriá';
  const MODELOS0 = {
    casamento: {
      titulo: 'CARTA DE RECOMENDAÇÃO',
      paragrafos: [
        'A {igreja}, vem por este meio recomendar os seus membros, **{noivo} e {noiva}**, que irão contrair matrimónio no dia {data_casamento}.',
        'A cerimónia matrimonial terá lugar no {local_cerimonia}.',
        'Declaramos que ambos fazem parte do {centro} e, por meio desta carta, apresentamo-los à igreja e às entidades responsáveis pelo acolhimento e realização da cerimónia, rogando a Deus que os acompanhe nesta nova etapa das suas vidas.',
        'Que o Senhor abençoe esta união, concedendo ao casal amor, sabedoria, compreensão e fidelidade, para que construam o seu lar segundo os princípios da Palavra de Deus.',
      ],
      versiculo: '“Assim não são mais dois, mas uma só carne. Portanto, o que Deus ajuntou não o separe o homem.” (Mateus 19:6)',
      fecho: 'Sem outro assunto de momento, subscrevemo-nos com elevada consideração cristã.',
    },
    membro: {
      titulo: 'CARTA DE RECOMENDAÇÃO',
      paragrafos: [
        'A {igreja}, vem por este meio recomendar {tratamento} **{nome}**, membro do {centro}{desde}, a fim de ser {apresentado} {destino}.',
        'Declaramos que {tratamento} faz parte do {centro} e, por meio desta carta, {apresentamo_lo} à igreja e às entidades responsáveis pelo seu acolhimento, rogando a Deus que {o_a} acompanhe e abençoe.',
        '{motivo}',
        'Que o Senhor abençoe a sua vida, concedendo-lhe sabedoria, graça e perseverança nos caminhos da Palavra de Deus.',
      ],
      versiculo: '“O Senhor te abençoe e te guarde; o Senhor faça resplandecer o seu rosto sobre ti e tenha misericórdia de ti.” (Números 6:24-25)',
      fecho: 'Sem outro assunto de momento, subscrevemo-nos com elevada consideração cristã.',
    },
  };
  const MARC = {
    casamento: { igreja: 'Identificação da igreja', centro: 'Nome do centro', noivo: 'Nome do noivo', noiva: 'Nome da noiva', data_casamento: 'Data do casamento', local_cerimonia: 'Local da cerimónia', data_carta: 'Data da carta', local_carta: 'Local da carta' },
    membro: { igreja: 'Identificação da igreja', centro: 'Nome do centro', nome: 'Nome do membro', tratamento: 'o irmão / a irmã', apresentado: 'apresentado / apresentada', apresentamo_lo: 'apresentamo-lo / -la', o_a: 'o / a', desde: 'baptizado(a) em …', destino: 'Destino (com preposição)', motivo: 'Motivo (opcional)', cargo: 'Cargo', departamento: 'Departamento', data_carta: 'Data da carta', local_carta: 'Local da carta' },
  };
  S.defaults('cartas', () => ({ modelos: JSON.parse(JSON.stringify(MODELOS0)), emitidas: [], config: { igreja: IGREJA0, centro: 'Centro Monte Moriá', local: 'Luanda', lider: { cargo: 'O Líder Central', nome: 'Pr. Filipe Cambundo' } } }));
  const C = () => { const c = S.data('cartas'); c.modelos = c.modelos || {}; Object.keys(MODELOS0).forEach((k) => { const m = c.modelos[k]; if (!m || !Array.isArray(m.paragrafos)) c.modelos[k] = JSON.parse(JSON.stringify(MODELOS0[k])); }); if (!Array.isArray(c.emitidas)) c.emitidas = []; c.config = { igreja: IGREJA0, centro: 'Centro Monte Moriá', local: 'Luanda', ...(c.config || {}) }; c.config.lider = { cargo: 'O Líder Central', nome: 'Pr. Filipe Cambundo', ...(c.config.lider || {}) }; return c; };

  /* ---------- composição ---------- */
  const validateModel = (tipo, m) => {
    const ok = Object.keys(MARC[tipo]); const all = [m.titulo, ...m.paragrafos, m.versiculo, m.fecho].join('\n');
    if (!clean(m.titulo, 80)) return 'O título não pode estar vazio.'; if (!m.paragrafos.some((p) => p.trim())) return 'Escreva pelo menos um parágrafo.'; if (m.paragrafos.length > 10) return 'Máximo de 10 parágrafos.';
    const bad = [...new Set([...all.matchAll(/\{([^{}]*)\}/g)].map((x) => x[1]).filter((k) => !ok.includes(k)))]; if (bad.length) return `Marcador(es) não permitido(s) neste modelo: ${bad.map((b) => `{${b}}`).join(', ')}.`;
    if (/[{}]/.test(all.replace(/\{[a-z_]+\}/g, ''))) return 'Há chavetas { } mal fechadas.'; if ((all.match(/\*\*/g) || []).length % 2) return 'Há um «**» de negrito sem par.'; return '';
  };
  const fill = (tpl, vars) => String(tpl).replace(/\{([a-z_]+)\}/g, (_, k) => (k in vars ? vars[k] : '')).replace(/ {2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
  /** Variáveis de preenchimento a partir do formulário e (se existir) do membro da base. */
  const varsFrom = (tipo, v, m) => {
    const c = C().config; const base = { igreja: c.igreja, centro: c.centro, data_carta: S.fmtLong(v.dataCarta), local_carta: v.localCarta };
    if (tipo === 'casamento') return { ...base, noivo: v.noivo, noiva: v.noiva, data_casamento: S.fmtLong(v.dataCasamento), local_cerimonia: v.localCerimonia };
    const f = m && S.norm(m.genero).startsWith('f'); const bap = m && S.isoOk(m.dataBaptismo) ? `, ${f ? 'baptizada' : 'baptizado'} em ${S.fmtLong(m.dataBaptismo)}` : '';
    return { ...base, nome: v.nome, tratamento: f ? 'a irmã' : 'o irmão', apresentado: f ? 'apresentada' : 'apresentado', apresentamo_lo: f ? 'apresentamo-la' : 'apresentamo-lo', o_a: f ? 'a' : 'o', desde: bap, destino: v.destino, motivo: v.motivo || '', cargo: m ? clean(m.cargo, 60) : '', departamento: m ? clean(m.departamento, 60) : '' };
  };
  const blocksFor = (tipo, vars) => {
    const c = C(); const mo = c.modelos[tipo]; const [l1, l2, l3] = S.cab(); const b = [{ k: 'logo' }, { k: 'center', runs: [{ t: l1 }] }, { k: 'center', runs: [{ t: l2 }] }, { k: 'center', runs: [{ t: l3 }] }, { k: 'rule', tone: 'green' }, { k: 'center', size: 'lg', runs: [{ t: clean(mo.titulo, 80) }] }, { k: 'sp' }];
    mo.paragrafos.map((p) => fill(p, vars)).filter((p) => p.replace(/\*\*/g, '').trim()).forEach((p) => b.push({ k: 'p', runs: S.runs(p), align: 'both' }));
    if (mo.versiculo.trim()) b.push({ k: 'p', runs: S.runs(fill(mo.versiculo, vars)), align: 'both' });
    b.push({ k: 'sp' }); if (mo.fecho.trim()) b.push({ k: 'p', runs: S.runs(fill(mo.fecho, vars)), align: 'both' });
    b.push({ k: 'sp' }, { k: 'rule', tone: 'gray' }, { k: 'p', runs: [{ t: `${vars.local_carta}, ${vars.data_carta}` }], align: 'center' }, { k: 'sp' }, { k: 'p', runs: [{ t: c.config.lider.cargo }], align: 'center' }, { k: 'p', runs: [{ t: '______________________' }], align: 'center' }, { k: 'p', runs: [{ t: c.config.lider.nome }], align: 'center' });
    return b;
  };

  /* ---------- editor do modelo (administrador) ---------- */
  const modeloModal = (tipo, done) => {
    const c = C(); const m = c.modelos[tipo]; const nome = tipo === 'casamento' ? 'casamento' : 'apresentação como membro';
    const f = S.createForm([
      { key: 'titulo', label: 'Título da carta', required: true, max: 80, value: m.titulo },
      { key: 'paragrafos', label: 'Parágrafos (separe com uma linha em branco)', kind: 'textarea', rows: 12, max: 4000, required: true, full: true, value: m.paragrafos.join('\n\n'), validate: (v, all) => validateModel(tipo, { titulo: all.titulo || 'x', paragrafos: v.split(/\n{2,}/), versiculo: all.versiculo || '', fecho: all.fecho || '' }) },
      { key: 'versiculo', label: 'Versículo (opcional)', kind: 'textarea', rows: 2, max: 400, full: true, value: m.versiculo }, { key: 'fecho', label: 'Fecho', kind: 'textarea', rows: 2, max: 300, full: true, value: m.fecho },
    ]);
    const chips = h('div', { class: 'sx-help' }, 'Marcadores disponíveis: ', Object.entries(MARC[tipo]).map(([k, l]) => h('code', { title: l, class: 'sx-badge' }, `{${k}}`)));
    const mo = MMUI.modal({ title: `Modelo da carta — ${nome}`, body: '', foot: '<button type="button" class="btn ghost" data-reset>Repor padrão</button><button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar modelo</button>', size: 'wide' }); mo.body.append(chips, f.el, notice('Use **texto** para negrito. Parágrafos que ficarem vazios (ex.: motivo não preenchido) são omitidos na carta.'));
    mo.el.querySelector('[data-reset]').addEventListener('click', S.guard(async () => { if (await S.confirm('Repor o modelo padrão desta carta? As suas alterações serão perdidas.', 'Repor')) { c.modelos[tipo] = JSON.parse(JSON.stringify(MODELOS0[tipo])); if (S.save(`Carta: modelo «${nome}» reposto`)) { mo.close(); done(); } } }));
    mo.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => { const r = f.read(); if (!r.ok) return; c.modelos[tipo] = { titulo: r.values.titulo, paragrafos: r.values.paragrafos.split(/\n{2,}/).map((p) => cleanText(p, 1500)).filter(Boolean), versiculo: r.values.versiculo, fecho: r.values.fecho }; if (S.save(`Carta: modelo «${nome}» alterado`)) { mo.close(); done(); } }));
  };
  const configModal = (done) => {
    const c = C().config; const f = S.createForm([
      { key: 'igreja', label: 'Identificação da igreja (marcador {igreja})', required: true, max: 160, full: true, value: c.igreja }, { key: 'centro', label: 'Nome do centro ({centro})', required: true, max: 60, value: c.centro }, { key: 'local', label: 'Local da carta predefinido', required: true, max: 40, value: c.local },
      { key: 'cargo', label: 'Assinatura — cargo', required: true, max: 40, value: c.lider.cargo }, { key: 'nome', label: 'Assinatura — nome', required: true, max: 80, value: c.lider.nome }]);
    const m = MMUI.modal({ title: 'Dados fixos das cartas', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar</button>', size: 'narrow' }); m.body.append(f.el);
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => { const r = f.read(); if (!r.ok) return; Object.assign(c, { igreja: r.values.igreja, centro: r.values.centro, local: r.values.local, lider: { cargo: r.values.cargo, nome: r.values.nome } }); if (S.save('Carta: dados fixos alterados')) { m.close(); done(); } }));
  };

  /* ---------- vista ---------- */
  let tipo = 'casamento'; let preset = null;
  const render = (root) => {
    const c = C(); const ed = S.canEdit(); const ad = S.isAdmin(); const p = preset || {}; preset = null; const picks = {}; let last = null;
    const tabs = h('div', { class: 'sx-tabs', role: 'tablist', 'aria-label': 'Tipo de carta' }, [['casamento', 'Para casamento'], ['membro', 'Apresentação como membro']].map(([k, l]) => h('button', { type: 'button', role: 'tab', class: 'sx-tab', 'aria-selected': String(k === tipo), on: { click: () => { tipo = k; S.rerender(); } } }, l)));
    const head = card('Carta de recomendação', h('p', { class: 'sx-sub' }, 'Escolha o tipo, indique os membros (pesquisa na base de dados ou escrita manual) e gere a carta. O texto vem do modelo padrão, que o administrador pode editar.'), tabs,
      ad ? h('div', { class: 'sx-row' }, btn('Editar modelo desta carta…', 'ghost', () => modeloModal(tipo, () => { if (last) generate(); })), btn('Dados fixos (igreja, assinatura)…', 'ghost', () => configModal(() => { if (last) generate(); }))) : null);
    const pick = (key, label) => S.memberPicker({ label, onPick: (m) => { picks[key] = String(m.id); f.set(key, m.nome); S.toast(`Seleccionado: ${m.nome}`); } });
    const specs = tipo === 'casamento' ? [
      { key: 'noivo', label: 'Noivo (nome completo)', required: true, max: 100, min: 3, value: p.noivo }, { key: 'noiva', label: 'Noiva (nome completo)', required: true, max: 100, min: 3, value: p.noiva, validate: (v, all) => (S.norm(v) === S.norm(all.noivo) ? 'O noivo e a noiva não podem ser a mesma pessoa.' : '') },
      { key: 'dataCasamento', label: 'Data do casamento', kind: 'date', required: true, minDate: p.dataCasamento && p.dataCasamento < S.today() ? p.dataCasamento : S.today(), value: p.dataCasamento }, { key: 'localCerimonia', label: 'Local da cerimónia', required: true, max: 220, full: true, value: p.localCerimonia, help: 'Ex.: Ministério Betel Cauíla, Centro Cristo Rei, Município de Porto Amboim, Província do Cuanza Sul' },
    ] : [
      { key: 'nome', label: 'Membro (nome completo)', required: true, max: 100, min: 3, value: p.nome }, { key: 'destino', label: 'Apresentado(a) a (com preposição)', required: true, max: 200, full: true, value: p.destino, help: 'Ex.: à igreja do Ministério Betel Cauíla, Centro Cristo Rei' },
      { key: 'motivo', label: 'Motivo / observação (opcional, frase completa)', kind: 'textarea', rows: 2, max: 400, full: true, value: p.motivo },
    ];
    specs.push({ key: 'dataCarta', label: 'Data da carta', kind: 'date', required: true, maxDate: S.today(), value: p.dataCarta || S.today() }, { key: 'localCarta', label: 'Local', required: true, max: 40, value: p.localCarta || c.config.local });
    const f = S.createForm(specs); const prev = h('div', { class: 'sx-paperwrap', 'aria-live': 'polite' }, h('p', { class: 'sx-empty' }, 'Preencha os dados e carregue em «Gerar carta».'));
    const pickers = tipo === 'casamento' ? h('div', { class: 'sx-form-grid' }, pick('noivo', 'Procurar o noivo na base de dados'), pick('noiva', 'Procurar a noiva na base de dados')) : h('div', { class: 'sx-form-grid' }, pick('nome', 'Procurar o membro na base de dados'));
    if (p.picks) Object.assign(picks, p.picks);
    const generate = () => { const r = f.read(); if (!r.ok) return null; const v = r.values; if (tipo === 'casamento' && picks.noivo && picks.noivo === picks.noiva) { f.setError('noiva', 'Escolheu o mesmo membro para noivo e noiva.'); return null; }
      const m = tipo === 'membro' && picks.nome ? S.memberById(picks.nome) : null; if (m && S.norm(m.nome) !== S.norm(v.nome)) { /* nome alterado à mão: não usar os dados da ficha */ }
      const mm = m && S.norm(m.nome) === S.norm(v.nome) ? m : null; const mdl = C().modelos[tipo]; const e = validateModel(tipo, mdl); if (e) { S.toast(`O modelo da carta tem um erro: ${e}`, 'err'); return null; }
      const vars = varsFrom(tipo, v, mm); const blocks = blocksFor(tipo, vars); prev.replaceChildren(S.docDom(blocks)); last = { tipo, v, blocks, picks: { ...picks } }; return last; };
    const log = (g) => { if (!ed) return; const nomes = tipo === 'casamento' ? `${g.v.noivo} e ${g.v.noiva}` : g.v.nome; const key = `${tipo}|${S.norm(nomes)}|${g.v.dataCarta}|${S.norm(g.v.destino || g.v.localCerimonia)}`; if (c.emitidas.some((x) => x.key === key)) return;
      c.emitidas.unshift({ id: uid('c'), key, tipo, nomes, dataCarta: g.v.dataCarta, v: g.v, picks: g.picks, criado: S.today() }); c.emitidas = c.emitidas.slice(0, 300); S.save(`Carta de recomendação emitida: ${nomes}`); };
    const gen = btn('Gerar carta', 'gold', S.guard(() => { generate(); }));
    const prt = btn('Imprimir / PDF', 'ghost', S.guard(async () => { const g = generate(); if (!g) return; log(g); await S.printNodes([S.docDom(g.blocks)], 'a4'); }));
    const wrd = btn('Descarregar Word (.docx)', 'ghost', S.guard(async () => { const g = generate(); if (!g) return; log(g); const nm = tipo === 'casamento' ? `${g.v.noivo}_${g.v.noiva}` : g.v.nome; S.download(`Carta_recomendacao_${S.fileName(nm)}.docx`, await S.buildDocx(g.blocks)); }));
    root.append(head, card(tipo === 'casamento' ? 'Dados do casamento' : 'Dados do membro', pickers, f.el, h('div', { class: 'sx-row' }, gen, prt, wrd)), card('Pré-visualização (A4)', prev));

    const rows = c.emitidas.slice(0, 40).map((x) => h('tr', null, h('td', null, S.fmtShort(x.dataCarta)), h('td', null, x.tipo === 'casamento' ? 'Casamento' : 'Membro'), h('td', null, x.nomes), h('td', null, h('div', { class: 'sx-actions' }, btn('Reabrir', 'ghost', () => { tipo = x.tipo; preset = { ...x.v, picks: x.picks }; S.rerender(); }), ad ? btn('Eliminar', 'ghost', S.guard(async () => { if (await S.confirm(`Eliminar do registo a carta de ${x.nomes}?`, 'Eliminar')) { c.emitidas = c.emitidas.filter((y) => y !== x); if (S.save('Carta: registo eliminado')) S.rerender(); } })) : null))));
    root.append(card('Cartas emitidas (últimas 40)', rows.length ? h('div', { class: 'sx-table-wrap' }, h('table', { class: 'sx-table' }, h('caption', { class: 'sr-only' }, 'Cartas emitidas'), h('thead', null, h('tr', null, ['Data', 'Tipo', 'Membro(s)', ''].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', null, rows))) : h('p', { class: 'sx-empty' }, 'Ainda não foi emitida nenhuma carta.')));
    if (p.nome || p.noivo) generate();
  };

  S.registerTab({ key: 'carta', label: 'Carta de recomendação', render });
  S.carta = { blocksFor, varsFrom, validateModel, fill, C };
})();
