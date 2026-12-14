/* =====================================================================
   sec-acta.js — Sub-aba «Acta» da Secretaria
   O utilizador regista os ASSUNTOS (em qualquer ordem); o sistema classifica-os pelos pontos da agenda,
   ordena, numera e redige a acta no formato do modelo (ACTA_CMM_N_10_2026):
   cabeçalho · abertura · exortação/oração · presidência · presenças e ausências · agenda ·
   desenvolvimento por pontos (com alíneas a., b.) · encerramento · assinaturas.
   Saída: pré-visualização A4, impressão/PDF e Word (.docx).
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; if (!S) { console.error('sec-core.js não carregado'); return; }
  const { h, clean, cleanText, uid, btn, card, notice } = S;

  const PONTOS0 = [
    { id: 'p1', titulo: 'Leitura e aprovação da acta anterior', subs: [], vazio: 'Neste ponto, procedeu-se à leitura da acta anterior e, após análise pelo Conselho, à aprovação da mesma.', regra: 'acta anterior|leitura da acta|aprovação da acta|aprova[cç][aã]o da ata' },
    { id: 'p2', titulo: 'Convocados', subs: [], vazio: 'Neste ponto, não houve convocados.', regra: 'noivo|casamento|matrim[oó]nio|convocad|aconselhamento|padrinho' },
    { id: 'p3', titulo: 'Relatórios e Informações', subs: ['Centro Monte Moriá', 'Congregações'], vazio: 'Neste ponto, não foram apresentados relatórios nem informações.', regra: 'relat[oó]rio|informa[cç][oõ]es|congrega[cç]|departamento|exonera|nomea[cç]|pena disciplinar|sede' },
    { id: 'p4', titulo: 'Actividades do Mês', subs: [], vazio: 'Neste ponto, não houve actividades a registar.', regra: 'actividade|atividade|jornada|palestra|semin[aá]rio|vig[ií]lia|retiro|conferência|culto especial' },
    { id: 'p5', titulo: 'Diversos', subs: [], vazio: 'No ponto Diversos, não houve inscrição.', regra: '' },
  ];
  const PADRAO0 = { tipo: 'ADMINISTRATIVA MENSAL', local: 'Salão da Assembleia de Deus Pentecostal – Ministério Betel, Centro Monte Moriá', reuniao: 'Reunião Ordinária do Conselho Central', presidente: 'Pastor Filipe Cambundo, Líder Central', direccao: 'Evª António Carlos, Secretário Central, e Coopº Dionísio Francisco, Tesoureiro Central', localData: 'Luanda', assinaturas: [{ cargo: 'O Secretário', nome: 'Ev. António Carlos' }, { cargo: 'O Líder Central', nome: 'Pr. Filipe Cambundo' }] };
  S.defaults('actas', () => ({ docs: [], cur: null, pontos: PONTOS0.map((p) => ({ ...p, subs: [...p.subs] })), padrao: JSON.parse(JSON.stringify(PADRAO0)) }));
  const A = () => { const a = S.data('actas'); if (!Array.isArray(a.docs)) a.docs = []; if (!Array.isArray(a.pontos) || !a.pontos.length) a.pontos = PONTOS0.map((p) => ({ ...p, subs: [...p.subs] })); a.padrao = { ...PADRAO0, ...(a.padrao || {}) }; return a; };

  /* ---------- classificação e ordenação (o «sistema organiza») ---------- */
  const classify = (a, as) => {
    if (as.ponto && as.ponto !== 'auto' && a.pontos.some((p) => p.id === as.ponto)) return as.ponto;
    const txt = `${as.titulo || ''} ${as.texto || ''}`;
    for (const p of a.pontos) { if (p.regra) { try { if (new RegExp(p.regra, 'i').test(txt)) return p.id; } catch (_) { /* regra inválida: ignora */ } } }
    return a.pontos[a.pontos.length - 1].id;
  };
  /** Devolve [{ponto, num, grupos:[{sub, letra, itens:[assunto]}]}] pela ordem final do documento. */
  const organise = (doc) => {
    const a = A();
    return a.pontos.map((p, i) => {
      const itens = doc.assuntos.filter((x) => classify(a, x) === p.id);
      const ordem = (x) => { const k = p.subs.indexOf(x.sub || ''); return k < 0 ? (x.sub ? 999 : -1) : k; };
      const keys = [...new Set(itens.map((x) => x.sub || ''))].sort((m, n) => ordem({ sub: m }) - ordem({ sub: n }) || m.localeCompare(n, 'pt'));
      return { ponto: p, num: i + 1, grupos: keys.map((k, j) => ({ sub: k, letra: k ? 'abcdefghijklmnopqrstuvwxyz'[Math.max(0, keys.filter((q) => q).indexOf(k))] : '', itens: itens.filter((x) => (x.sub || '') === k) })) };
    });
  };

  /* ---------- texto da acta ---------- */
  const fem = (n) => (n === 1 ? 'uma' : n === 2 ? 'duas' : S.extenso(n));
  const hhmm = (t) => (S.timeOk(t) ? `${t.slice(0, 2)}h${t.slice(3)}` : '');
  const horasExt = (t) => { if (!S.timeOk(t)) return ''; const hh = Number(t.slice(0, 2)); const mm = Number(t.slice(3)); return `${hh} ${hh === 1 ? 'hora' : 'horas'}${mm ? ` e ${mm} ${mm === 1 ? 'minuto' : 'minutos'}` : ' em ponto'}`; };
  const pad2 = (n) => String(n).padStart(2, '0');
  const lines = (s) => cleanText(s, 4000).split('\n');
  /** Converte o texto de um assunto em blocos (parágrafos e marcadores «- »). */
  const assuntoBlocks = (as) => {
    const out = []; const bullet = as.formato === 'marcador'; const paras = cleanText(as.texto, 4000).split(/\n{2,}/).filter(Boolean); let first = true;
    if (!bullet && as.titulo) out.push({ k: 'p', runs: [{ t: `${clean(as.titulo, 100)}:`, b: true }], align: 'left', keep: true });
    paras.forEach((para) => {
      const ls = para.split('\n').map((l) => l.trim()).filter(Boolean); const buf = [];
      const flush = () => { if (buf.length) { out.push({ k: 'p', runs: S.runs(buf.join(' ')), align: 'both' }); buf.length = 0; } };
      ls.forEach((l) => { if (/^[-–•]\s+/.test(l)) { flush(); out.push({ k: 'p', runs: S.runs(`– ${l.replace(/^[-–•]\s+/, '')}`), align: 'both', indent: true }); } else buf.push(l); });
      if (buf.length) { const rs = S.runs(buf.join(' ')); if (bullet && first) { out.push({ k: 'p', runs: [{ t: '– ' }, ...(as.titulo ? [{ t: `${clean(as.titulo, 100)}: `, b: true }] : []), ...rs], align: 'both', indent: true }); } else out.push({ k: 'p', runs: rs, align: 'both', indent: bullet }); }
      else if (bullet && first && as.titulo) out.unshift({ k: 'p', runs: [{ t: `– ${clean(as.titulo, 100)}:`, b: true }], align: 'both', indent: true, keep: true });
      first = false;
    });
    return out;
  };
  const blocksFor = (doc) => {
    const a = A(); const b = []; const p = S.parts(doc.data); const [l1, l2, l3] = S.cab();
    b.push({ k: 'logo' }, { k: 'center', runs: [{ t: l1 }] }, { k: 'center', runs: [{ t: l2 }] }, { k: 'center', runs: [{ t: l3 }] }, { k: 'rule', tone: 'gray' });
    b.push({ k: 'center', size: 'lg', runs: [{ t: `ACTA ${clean(doc.tipo, 60).toUpperCase()} Nº ${doc.numero}/${doc.ano}` }] }, { k: 'sp' });
    b.push({ k: 'p', runs: S.runs(`Ao ${S.ordinalDia(p.d)} (${p.d}º) dia do mês de ${S.MONTHS[p.m - 1]} do ano de ${S.extenso(p.y)} (${p.y}), pelas ${hhmm(doc.hora)}, realizou-se, no ${doc.local}, a ${doc.reuniao}.`) });
    if (doc.pregador) b.push({ k: 'p', runs: S.runs(`A sessão teve início com a exortação da Palavra de Deus, ministrada pelo ${doc.pregador}${doc.tema ? `, que teve como tema: **${doc.tema}**` : ''}${doc.texto ? `, texto de apoio ${doc.texto}` : ''}.`) });
    if (doc.oracaoAbertura) b.push({ k: 'p', runs: S.runs(`Seguidamente, foi feita a oração de abertura, dirigida pelo ${doc.oracaoAbertura}.`) });
    b.push({ k: 'p', runs: S.runs(`A reunião foi presidida pelo ${doc.presidente}${doc.direccao ? `, ladeado pelos membros da direcção: ${doc.direccao}` : ''}.`) });
    b.push({ k: 'p', runs: [{ t: 'PRESENÇAS E AUSÊNCIAS', b: true }], align: 'left', keep: true });
    if (doc.presentes !== null && doc.presentes !== undefined) b.push({ k: 'p', runs: S.runs(`Participaram da reunião ${S.extenso(doc.presentes)} (${pad2(doc.presentes)}) ${doc.presentes === 1 ? 'membro' : 'membros'} do Conselho.`) });
    const na = doc.ausTotal !== null && doc.ausTotal !== undefined ? doc.ausTotal : doc.ausencias.length;
    if (!na) b.push({ k: 'p', runs: S.runs('Não se registaram ausências.') });
    else { b.push({ k: 'p', runs: S.runs(`${na === 1 ? 'Registou-se' : 'Registaram-se'} ${fem(na)} (${pad2(na)}) ${na === 1 ? 'ausência justificada' : 'ausências justificadas'}${doc.ausencias.length ? ', a saber:' : '.'}`) }); doc.ausencias.forEach((x) => b.push({ k: 'p', runs: S.runs(`– ${x.nome}${x.motivo ? `, ${x.motivo}` : ''}.`), indent: true })); }
    b.push({ k: 'p', runs: [{ t: '(Conforme registo na lista de presenças).', i: true }], align: 'left' });
    const org = organise(doc);
    b.push({ k: 'p', runs: [{ t: 'AGENDA DA REUNIÃO', b: true }], align: 'left', keep: true }, { k: 'p', runs: S.runs('A reunião obedeceu à seguinte ordem de trabalhos:'), keep: true });
    org.forEach((o) => b.push({ k: 'p', runs: [{ t: `${o.num}. ${o.ponto.titulo}.` }], align: 'left', indent: true }));
    b.push({ k: 'p', runs: [{ t: 'DESENVOLVIMENTO DA REUNIÃO', b: true }], align: 'left', keep: true });
    org.forEach((o) => {
      b.push({ k: 'p', runs: [{ t: `${o.num}. Ponto – ${o.ponto.titulo}`, b: true }], align: 'left', keep: true });
      if (!o.grupos.length) { b.push({ k: 'p', runs: S.runs(o.ponto.vazio) }); return; }
      o.grupos.forEach((g) => { if (g.sub) b.push({ k: 'p', runs: [{ t: `${g.letra}. ${g.sub}`, b: true }], align: 'left', keep: true, indent: true }); g.itens.forEach((as) => assuntoBlocks(as).forEach((x) => b.push(x))); });
    });
    b.push({ k: 'p', runs: [{ t: 'ENCERRAMENTO', b: true }], align: 'left', keep: true });
    b.push({ k: 'p', runs: S.runs(`Não havendo mais assuntos a tratar, a reunião foi encerrada${doc.encerHora ? ` quando eram ${horasExt(doc.encerHora)}` : ''}${doc.oracaoFinal ? `, com oração final proferida pelo ${doc.oracaoFinal}` : ''}.`) });
    b.push({ k: 'p', runs: [{ t: `${doc.localData}, ${S.fmtLong(doc.data)}` }], align: 'left' }, { k: 'sp' });
    b.push({ k: 'sigs', cols: doc.assinaturas.filter((x) => x.cargo || x.nome).map((x) => [x.cargo, '______________________', x.nome]) });
    return b;
  };

  /* ---------- vista ---------- */
  let editing = null;
  const curDoc = () => { const a = A(); return a.docs.find((d) => d.id === a.cur) || null; };
  const label = (d) => `Nº ${d.numero}/${d.ano} — ${S.fmtShort(d.data)}${d.tipo ? ` — ${d.tipo.toLowerCase()}` : ''}`;
  const newDoc = (from) => {
    const a = A(); const y = new Date().getFullYear(); const nums = a.docs.filter((d) => Number(d.ano) === y).map((d) => Number(d.numero) || 0); const pd = a.padrao;
    const d = { id: uid('a'), numero: String((nums.length ? Math.max(...nums) : 0) + 1), ano: y, tipo: pd.tipo, data: S.today(), hora: '', local: pd.local, reuniao: pd.reuniao, pregador: '', tema: '', texto: '', oracaoAbertura: '', presidente: pd.presidente, direccao: pd.direccao, presentes: null, ausencias: [], ausTotal: null, assuntos: from ? from.assuntos.filter((x) => x.pendente).map((x) => ({ ...x, id: uid('x') })) : [], encerHora: '', oracaoFinal: '', localData: pd.localData, assinaturas: pd.assinaturas.map((x) => ({ ...x })), criado: S.today() };
    a.docs.push(d); a.cur = d.id; return d;
  };

  const assuntoModal = (doc, item, done) => {
    const a = A(); const x = item || { ponto: 'auto', sub: '', titulo: '', formato: 'auto', texto: '' }; const subs = [...new Set(a.pontos.flatMap((p) => p.subs))];
    const f = S.createForm([
      { key: 'ponto', label: 'Ponto da agenda', kind: 'select', required: true, options: [['auto', 'Automático (o sistema classifica)'], ...a.pontos.map((p, i) => [p.id, `${i + 1}. ${p.titulo}`])], value: x.ponto },
      { key: 'sub', label: 'Alínea (se o ponto a tiver)', kind: 'select', options: [['', '— nenhuma —'], ...subs.map((s) => [s, s])], value: x.sub || '', validate: (v, all) => { if (!v) return ''; const pid = all.ponto === 'auto' ? classify(a, { ...x, titulo: all.titulo, texto: '' }) : all.ponto; const p = a.pontos.find((q) => q.id === pid); return p && !p.subs.includes(v) && all.ponto !== 'auto' ? `O ponto «${p.titulo}» não tem a alínea «${v}».` : ''; } },
      { key: 'titulo', label: 'Título / departamento (opcional)', max: 100, value: x.titulo, help: 'Ex.: Departamento de Homens, Casamentos, Jornada de Oração.' },
      { key: 'formato', label: 'Apresentação', kind: 'select', options: [['auto', 'Automática'], ['paragrafo', 'Parágrafos'], ['marcador', 'Item com marcador']], value: x.formato || 'auto' },
      { key: 'texto', label: 'Assunto tratado', kind: 'textarea', rows: 8, max: 4000, required: true, full: true, value: x.texto, help: 'Linhas começadas por «- » viram marcadores. Use **negrito** com dois asteriscos. Deixe linha em branco para novo parágrafo.' },
    ]);
    const m = MMUI.modal({ title: item ? 'Editar assunto' : 'Novo assunto', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar assunto</button>', size: 'wide' }); m.body.append(f.el);
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => { const r = f.read(); if (!r.ok) return; const v = r.values; const rec = { id: item ? item.id : uid('x'), ponto: v.ponto, sub: v.sub, titulo: v.titulo, formato: v.formato === 'auto' ? '' : v.formato, texto: v.texto };
      if (v.formato === 'auto') rec.formato = ['p3', 'p4'].includes(classify(a, rec)) ? 'marcador' : 'paragrafo';
      if (item) Object.assign(item, rec); else doc.assuntos.push(rec); if (S.save()) { m.close(); done(); } }));
  };

  const pontosModal = (done) => {
    const a = A(); const work = a.pontos.map((p) => ({ ...p, subs: [...p.subs] }));
    const box = h('div', { class: 'sx-list' });
    const draw = () => box.replaceChildren(...work.map((p, i) => h('div', { class: 'sx-fieldrow' },
      h('div', { class: 'sx-field' }, h('label', null, `Ponto ${i + 1}`), h('input', { type: 'text', maxlength: 80, value: p.titulo, on: { input: (e) => { p.titulo = e.target.value; } } })),
      h('div', { class: 'sx-field' }, h('label', null, 'Alíneas (separadas por ;)'), h('input', { type: 'text', maxlength: 200, value: p.subs.join('; '), on: { input: (e) => { p.subs = e.target.value.split(';').map((s) => clean(s, 60)).filter(Boolean); } } })),
      h('div', { class: 'sx-field' }, h('label', null, 'Texto se estiver vazio'), h('input', { type: 'text', maxlength: 200, value: p.vazio, on: { input: (e) => { p.vazio = e.target.value; } } })),
      h('div', { class: 'sx-field' }, h('label', null, 'Palavras para classificar (regex)'), h('input', { type: 'text', maxlength: 300, value: p.regra || '', on: { input: (e) => { p.regra = e.target.value; } } })),
      h('div', { class: 'sx-actions' }, btn('▲', 'ghost', () => { if (i) { [work[i - 1], work[i]] = [work[i], work[i - 1]]; draw(); } }, { 'aria-label': 'Subir ponto' }), btn('▼', 'ghost', () => { if (i < work.length - 1) { [work[i + 1], work[i]] = [work[i], work[i + 1]]; draw(); } }, { 'aria-label': 'Descer ponto' }), btn('Remover', 'ghost', () => { if (work.length > 1) { work.splice(i, 1); draw(); } else S.toast('É preciso manter pelo menos um ponto.', 'err'); })))));
    draw();
    const m = MMUI.modal({ title: 'Pontos da agenda (modelo da acta)', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar pontos</button>', size: 'wide' });
    m.body.append(notice('O último ponto recebe os assuntos que o sistema não consegue classificar (normalmente «Diversos»).'), box, btn('+ Novo ponto', 'ghost', () => { if (work.length >= 12) { S.toast('Máximo de 12 pontos.', 'err'); return; } work.splice(work.length - 1, 0, { id: uid('p'), titulo: 'Novo ponto', subs: [], vazio: 'Neste ponto, não houve assuntos.', regra: '' }); draw(); }));
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => {
      for (const p of work) { p.titulo = clean(p.titulo, 80); p.vazio = clean(p.vazio, 200); p.regra = clean(p.regra, 300); if (!p.titulo) { S.toast('Todos os pontos precisam de título.', 'err'); return; } if (!p.vazio) { S.toast(`Indique o texto de «${p.titulo}» quando vazio.`, 'err'); return; } if (p.regra) { try { new RegExp(p.regra, 'i'); } catch (_) { S.toast(`A expressão de «${p.titulo}» é inválida.`, 'err'); return; } } }
      if (new Set(work.map((p) => S.norm(p.titulo))).size !== work.length) { S.toast('Há títulos de pontos repetidos.', 'err'); return; }
      a.pontos = work; if (S.save('Acta: pontos da agenda alterados')) { m.close(); done(); } }));
  };

  const render = (root) => {
    const a = A(); const ed = S.canEdit(); const ad = S.isAdmin(); let doc = curDoc();
    const redraw = () => S.rerender();
    const sel = h('select', { class: 'sx-grow', 'aria-label': 'Acta', on: { change: (e) => { a.cur = e.target.value; S.save(); redraw(); } } }, a.docs.slice().sort((p, q) => q.data.localeCompare(p.data)).map((d) => h('option', { value: d.id, selected: d.id === a.cur }, label(d))));
    const bar = h('div', { class: 'sx-row' }, a.docs.length ? h('div', { class: 'sx-field sx-grow' }, h('label', null, 'Acta'), sel) : h('p', { class: 'sx-sub sx-grow' }, 'Ainda não há actas. Crie a primeira.'),
      ed ? btn('+ Nova acta', 'gold', () => { newDoc(null); S.save('Acta criada'); redraw(); }) : null, ed && doc ? btn('Nova a partir desta', 'ghost', () => { newDoc(doc); S.save('Acta criada a partir de anterior'); redraw(); }, { title: 'Copia só os assuntos marcados como pendentes' }) : null,
      ed && doc ? btn('Eliminar', 'ghost', S.guard(async () => { if (await S.confirm(`Eliminar a acta ${label(doc)}?`, 'Eliminar')) { a.docs = a.docs.filter((d) => d !== doc); a.cur = a.docs.length ? a.docs[a.docs.length - 1].id : null; if (S.save('Acta eliminada')) redraw(); } })) : null, ad ? btn('Pontos da agenda…', 'ghost', () => pontosModal(redraw)) : null);
    root.append(card('Actas', h('p', { class: 'sx-sub' }, 'Escreva os assuntos como surgirem: o sistema classifica-os pelos pontos da agenda, ordena, numera e redige a acta no formato do modelo.'), bar));
    if (!doc) return;

    /* dados da reunião */
    const ass = doc.assinaturas; const mk = (i, k) => (ass[i] ? ass[i][k] : '');
    const f = S.createForm([
      { key: 'numero', label: 'Nº da acta', kind: 'number', required: true, min: 1, maxn: 999, value: doc.numero }, { key: 'ano', label: 'Ano', kind: 'number', required: true, min: 2000, maxn: 2100, value: doc.ano },
      { key: 'tipo', label: 'Tipo (no título)', required: true, max: 60, value: doc.tipo }, { key: 'data', label: 'Data da reunião', kind: 'date', required: true, maxDate: S.today(), value: doc.data },
      { key: 'hora', label: 'Hora de início', kind: 'time', required: true, value: doc.hora }, { key: 'encerHora', label: 'Hora de encerramento', kind: 'time', value: doc.encerHora, validate: (v, all) => (v && all.hora && v <= all.hora ? 'Tem de ser posterior à hora de início.' : '') },
      { key: 'local', label: 'Local', required: true, max: 200, full: true, value: doc.local }, { key: 'reuniao', label: 'Reunião', required: true, max: 120, full: true, value: doc.reuniao },
      { key: 'pregador', label: 'Exortação ministrada por', max: 100, value: doc.pregador }, { key: 'tema', label: 'Tema', max: 160, value: doc.tema }, { key: 'texto', label: 'Texto de apoio', max: 80, value: doc.texto }, { key: 'oracaoAbertura', label: 'Oração de abertura por', max: 100, value: doc.oracaoAbertura },
      { key: 'presidente', label: 'Presidida por', required: true, max: 140, full: true, value: doc.presidente }, { key: 'direccao', label: 'Direcção que ladeia (texto livre)', kind: 'textarea', rows: 2, max: 300, full: true, value: doc.direccao },
      { key: 'presentes', label: 'Membros presentes', kind: 'number', min: 0, maxn: 999, value: doc.presentes ?? '' }, { key: 'ausTotal', label: 'Total de ausências (vazio = contar a lista)', kind: 'number', min: 0, maxn: 999, value: doc.ausTotal ?? '' },
      { key: 'oracaoFinal', label: 'Oração final por', max: 100, value: doc.oracaoFinal }, { key: 'localData', label: 'Local da data final', required: true, max: 40, value: doc.localData },
      { key: 'c1', label: 'Assinatura 1 — cargo', max: 40, value: mk(0, 'cargo') }, { key: 'n1', label: 'Assinatura 1 — nome', max: 80, value: mk(0, 'nome') }, { key: 'c2', label: 'Assinatura 2 — cargo', max: 40, value: mk(1, 'cargo') }, { key: 'n2', label: 'Assinatura 2 — nome', max: 80, value: mk(1, 'nome') },
    ]);
    const saveForm = S.guard(() => { const r = f.read(); if (!r.ok) return false; const v = r.values; if (a.docs.some((d) => d !== doc && Number(d.numero) === v.numero && Number(d.ano) === v.ano)) { f.setError('numero', `Já existe a acta Nº ${v.numero}/${v.ano}.`); f.input('numero').focus(); return false; }
      Object.assign(doc, { numero: String(v.numero), ano: v.ano, tipo: v.tipo, data: v.data, hora: v.hora, encerHora: v.encerHora, local: v.local, reuniao: v.reuniao, pregador: v.pregador, tema: v.tema, texto: v.texto, oracaoAbertura: v.oracaoAbertura, presidente: v.presidente, direccao: v.direccao, presentes: v.presentes, ausTotal: v.ausTotal, oracaoFinal: v.oracaoFinal, localData: v.localData, assinaturas: [{ cargo: v.c1, nome: v.n1 }, { cargo: v.c2, nome: v.n2 }].filter((x) => x.cargo || x.nome) });
      Object.assign(a.padrao, { tipo: v.tipo, local: v.local, reuniao: v.reuniao, presidente: v.presidente, direccao: v.direccao, localData: v.localData, assinaturas: doc.assinaturas.map((x) => ({ ...x })) });
      if (!S.save(`Acta Nº ${doc.numero}/${doc.ano} guardada`)) return false; S.toast('Dados guardados.'); paintPrev(); return true; });
    root.append(card('Dados da reunião', f.el, ed ? h('div', { class: 'sx-row' }, btn('Guardar dados', 'gold', saveForm)) : notice('Só pode consultar esta acta.')));

    /* ausências */
    const ausList = h('ul', { class: 'sx-list' }); const an = h('input', { type: 'text', maxlength: 80, 'aria-label': 'Nome do ausente' }); const am = h('input', { type: 'text', maxlength: 120, 'aria-label': 'Motivo da ausência', placeholder: 'por motivos de trabalho' }); const aerr = h('span', { class: 'sx-error', role: 'alert' });
    const paintAus = () => ausList.replaceChildren(...(doc.ausencias.length ? doc.ausencias.map((x, i) => h('li', { class: 'sx-item' }, h('span', { class: 'sx-grow' }, `${x.nome}${x.motivo ? `, ${x.motivo}` : ''}`), ed ? btn('Remover', 'ghost', () => { doc.ausencias.splice(i, 1); S.save(); paintAus(); paintPrev(); }) : null)) : [h('li', { class: 'sx-empty' }, 'Sem ausências registadas.')]));
    root.append(card('Ausências justificadas', ausList, ed ? h('div', { class: 'sx-row' }, h('div', { class: 'sx-field sx-grow' }, h('label', null, 'Nome (com título, ex.: Dcº Mateus Júlio)'), an), h('div', { class: 'sx-field sx-grow' }, h('label', null, 'Motivo'), am), btn('Adicionar', 'ghost', S.guard(() => { const nome = clean(an.value, 80); aerr.textContent = ''; if (nome.length < 3) { aerr.textContent = 'Indique o nome (mínimo 3 letras).'; an.focus(); return; } if (doc.ausencias.length >= 60) { aerr.textContent = 'Máximo de 60 ausências.'; return; } doc.ausencias.push({ nome, motivo: clean(am.value, 120) }); an.value = ''; am.value = ''; S.save(); paintAus(); paintPrev(); an.focus(); })), aerr) : null)); paintAus();

    /* assuntos */
    const asBox = h('div', { class: 'sx-list' });
    const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; const ia = doc.assuntos.indexOf(arr[i]); const ib = doc.assuntos.indexOf(arr[j]); [doc.assuntos[ia], doc.assuntos[ib]] = [doc.assuntos[ib], doc.assuntos[ia]]; S.save(); paintAs(); paintPrev(); };
    const paintAs = () => { const org = organise(doc); asBox.replaceChildren(...org.flatMap((o) => [h('h4', { class: 'sx-h' }, `${o.num}. ${o.ponto.titulo}`), ...(o.grupos.length ? o.grupos.flatMap((g) => [g.sub ? h('p', { class: 'sx-help' }, `${g.letra}. ${g.sub}`) : null, ...g.itens.map((x, i) => h('div', { class: 'sx-item' }, h('span', { class: 'sx-grow' }, h('strong', null, x.titulo || 'Sem título'), ` — ${clean(x.texto, 110)}${x.texto.length > 110 ? '…' : ''}`), x.ponto === 'auto' ? h('span', { class: 'sx-badge', title: 'Classificado automaticamente' }, 'auto') : null,
      ed ? h('span', { class: 'sx-actions' }, btn('▲', 'ghost', () => move(g.itens, i, -1), { 'aria-label': 'Subir', disabled: i === 0 }), btn('▼', 'ghost', () => move(g.itens, i, 1), { 'aria-label': 'Descer', disabled: i === g.itens.length - 1 }), btn('Editar', 'ghost', () => assuntoModal(doc, x, () => { paintAs(); paintPrev(); })), btn('Remover', 'ghost', S.guard(async () => { if (await S.confirm('Remover este assunto?', 'Remover')) { doc.assuntos = doc.assuntos.filter((y) => y !== x); S.save(); paintAs(); paintPrev(); } }))) : null))]) : [h('p', { class: 'sx-help' }, 'Sem assuntos — será usado o texto-padrão deste ponto.')])])); };
    root.append(card('Assuntos (o sistema ordena e numera)', ed ? h('div', { class: 'sx-row' }, btn('+ Novo assunto', 'gold', () => assuntoModal(doc, null, () => { paintAs(); paintPrev(); }))) : null, asBox)); paintAs();

    /* pré-visualização e saída */
    const prev = h('div', { class: 'sx-paperwrap' });
    function paintPrev() { try { prev.replaceChildren(S.docDom(blocksFor(doc))); } catch (e) { console.error(e); prev.replaceChildren(notice(`Não foi possível compor a acta: ${e.message}`, 'err')); } }
    const ready = async () => (ed ? saveForm() : true); // imprime/descarrega sempre o que está no formulário (validado e guardado)
    const out = h('div', { class: 'sx-row' }, btn('Imprimir / PDF', 'gold', S.guard(async () => { if (!(await ready())) return; await S.printNodes([S.docDom(blocksFor(doc))], 'a4'); })), btn('Descarregar Word (.docx)', 'ghost', S.guard(async () => { if (!(await ready())) return; S.download(`Acta_${doc.numero}_${doc.ano}.docx`, await S.buildDocx(blocksFor(doc))); })));
    root.append(card('Pré-visualização (A4)', out, prev)); paintPrev();
  };

  S.registerTab({ key: 'acta', label: 'Acta', render });
  S.acta = { blocksFor, organise, classify, A, assuntoBlocks };
})();
