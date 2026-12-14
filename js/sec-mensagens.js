/* =====================================================================
   sec-mensagens.js — Mensagens automáticas (ausências e aniversários) por WhatsApp e SMS
   · O sistema GERA a fila de mensagens a partir das presenças e das datas de nascimento
   · O envio é feito com o WhatsApp (wa.me) ou a aplicação de SMS do telemóvel (um toque por mensagem),
     ou, opcionalmente, por um gateway HTTPS próprio. Uma página estática não consegue enviar SMS sozinha.
   · Modelos sugeridos pelo sistema e editáveis pelo administrador (com marcadores {nome}, {faltas}, …)
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; const PR = S && S.presencas; if (!S || !PR) { console.error('sec-core.js / sec-presencas.js não carregados'); return; }
  const { h, clean, uid, btn, card, notice } = S; const P = PR.P;

  const TIPOS = { ausencia: 'Ausência', aniversario: 'Aniversário' };
  const MARCADORES = { nome: 'Nome completo', primeiro_nome: 'Primeiro nome', faltas: 'Nº de faltas seguidas', ultima_presenca: 'Data da última presença', data: 'Data de hoje', idade: 'Idade', igreja: 'Identificação da igreja' };
  const SUG = {
    ausencia: [
      'Paz do Senhor, {primeiro_nome}! Sentimos a sua falta nos últimos {faltas} cultos. Está tudo bem consigo? Estamos a orar por si e à sua espera. Que Deus abençoe a sua vida. — {igreja}',
      'Graça e paz, {primeiro_nome}. Notámos a sua ausência nos últimos {faltas} encontros; a última presença registada foi em {ultima_presenca}. Se precisar de oração ou de uma visita, fale connosco. — {igreja}',
      '{primeiro_nome}, a sua presença faz diferença na nossa família da fé. Esperamos por si no próximo culto e estamos a interceder por si. — {igreja}',
    ],
    aniversario: [
      'Feliz aniversário, {primeiro_nome}! Que o Senhor lhe conceda saúde, paz e alegria neste novo ano de vida. Os seus irmãos do {igreja} abençoam a sua vida!',
      'Parabéns, {primeiro_nome}! Hoje celebramos a sua vida. «O Senhor te abençoe e te guarde.» (Números 6:24). Muitas felicidades! — {igreja}',
      'Paz do Senhor, {nome}! Neste dia especial, a igreja agradece a Deus pela sua vida. Que cada dia seja de graça e de vitória. Feliz aniversário!',
    ],
  };
  const MAX = 480;

  /* ---------- modelos ---------- */
  const modelo = (tipo) => { const m = P().modelos[tipo]; return m && typeof m.texto === 'string' && m.texto.trim() ? m.texto : SUG[tipo][0]; };
  const validateModel = (txt) => {
    const t = S.cleanText(txt, MAX + 50); if (!t) return 'A mensagem não pode estar vazia.'; if (t.length > MAX) return `A mensagem tem ${t.length} caracteres (máximo ${MAX}).`;
    const bad = [...new Set([...t.matchAll(/\{([^{}]*)\}/g)].map((x) => x[1]).filter((k) => !(k in MARCADORES)))]; if (bad.length) return `Marcador(es) desconhecido(s): ${bad.map((b) => `{${b}}`).join(', ')}.`;
    if (/[{}]/.test(t.replace(/\{[a-z_]+\}/g, ''))) return 'Há chavetas { } mal fechadas.'; return '';
  };
  const fill = (tpl, vars) => String(tpl).replace(/\{([a-z_]+)\}/g, (_, k) => (k in vars ? clean(vars[k], 120) : '')).replace(/ {2,}/g, ' ').trim();
  const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
  const segments = (t) => { const gsm = [...t].every((c) => GSM.includes(c)); const n = t.length; const [one, multi] = gsm ? [160, 153] : [70, 67]; return { gsm, n, parts: n <= one ? 1 : Math.ceil(n / multi) }; };
  const varsFor = (m, extra = {}) => { const a = S.age(m); return { nome: m.nome, primeiro_nome: S.firstName(m), faltas: '', ultima_presenca: 'data não registada', data: S.fmtLong(S.today()), idade: a === null ? '' : String(a), igreja: P().config.identificacao, ...extra }; };

  /* ---------- geração da fila ---------- */
  const mdKey = (iso) => { const p = S.parts(iso); return `${S.pad(p.m)}-${S.pad(p.d)}`; };
  const birthdaysOn = (ref) => {
    const p = S.parts(ref); const leap = (p.y % 4 === 0 && p.y % 100 !== 0) || p.y % 400 === 0; const want = [mdKey(ref)]; if (p.m === 2 && p.d === 28 && !leap) want.push('02-29');
    return PR.eligible().filter((m) => S.isoOk(m.dataNascimento) && want.includes(mdKey(m.dataNascimento)));
  };
  /** Cria as mensagens pendentes (sem duplicar). Devolve o resumo. */
  const generate = (ref = S.today()) => {
    const p = P(); const c = p.config; const sum = { aus: 0, aniv: 0, semContacto: [], repetidas: 0 }; const have = new Set(p.fila.map((x) => x.chave)); const now = new Date().toISOString();
    const add = (m, tipo, chave, vars) => { if (have.has(chave)) { sum.repetidas += 1; return; } const para = S.phone(m.tel, c.ddi); if (!para) { sum.semContacto.push(`${m.nome} (${tipo === 'ausencia' ? 'ausência' : 'aniversário'})`); return; }
      p.fila.push({ id: uid('m'), mid: String(m.id), tipo, chave, canal: c.canal, para, texto: fill(modelo(tipo), varsFor(m, vars)), estado: 'pendente', criado: now }); have.add(chave); sum[tipo === 'ausencia' ? 'aus' : 'aniv'] += 1; };
    PR.streaks().filter((x) => x.auto && x.faltas >= c.limite && x.faltas % c.limite === 0).forEach((x) => add(x.m, 'ausencia', `aus:${x.m.id}:${x.faltas}`, { faltas: String(x.faltas), ultima_presenca: x.ultima ? S.fmtLong(x.ultima) : 'data não registada' }));
    birthdaysOn(ref).forEach((m) => add(m, 'aniversario', `aniv:${m.id}:${S.parts(ref).y}`, { data: S.fmtLong(ref) }));
    if (p.fila.length > 500) { const keep = p.fila.filter((x) => x.estado === 'pendente'); const done = p.fila.filter((x) => x.estado !== 'pendente').slice(-200); p.fila = [...done, ...keep]; }
    return sum;
  };

  /* ---------- envio ---------- */
  const waUrl = (m) => `https://wa.me/${m.para}?text=${encodeURIComponent(m.texto)}`;
  const smsUrl = (m) => `sms:+${m.para}?&body=${encodeURIComponent(m.texto)}`;
  const openChannel = (m) => {
    if (!/^\d{10,15}$/.test(m.para)) throw new Error('Número de telefone inválido.');
    if (m.canal === 'sms') { window.location.href = smsUrl(m); return; }
    // ligação com target=_blank (window.open com noopener devolve sempre null e esconderia falhas reais)
    const a = h('a', { href: waUrl(m), target: '_blank', rel: 'noopener noreferrer' }); document.body.append(a); a.click(); a.remove();
  };
  const viaGateway = async (m) => {
    const g = P().config.gateway; if (!g.ativo || !/^https:\/\/[^\s]+$/.test(g.url)) throw new Error('O gateway não está configurado.');
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch(g.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: `+${m.para}`, channel: m.canal, text: m.texto, id: m.id }), signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(`O gateway respondeu com o erro ${r.status}.`); }
    catch (e) { throw new Error(e.name === 'AbortError' ? 'O gateway não respondeu a tempo.' : e instanceof TypeError ? 'Não foi possível contactar o gateway (rede ou CORS).' : e.message); } finally { clearTimeout(t); }
  };
  const fmtPhone = (n) => (n.startsWith('244') && n.length === 12 ? `+244 ${n.slice(3, 6)} ${n.slice(6, 9)} ${n.slice(9)}` : `+${n}`);

  /* ---------- vistas ---------- */
  let fEstado = 'pendente'; let fTipo = '';
  const editModal = (m, done) => {
    const f = S.createForm([{ key: 'texto', label: 'Texto da mensagem', kind: 'textarea', rows: 6, max: MAX, required: true, full: true, value: m.texto }, { key: 'canal', label: 'Canal', kind: 'select', options: [['whatsapp', 'WhatsApp'], ['sms', 'SMS']], value: m.canal, required: true }]);
    const mo = MMUI.modal({ title: 'Editar mensagem', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar</button>', size: 'narrow' }); mo.body.append(f.el);
    mo.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => { const r = f.read(); if (!r.ok) return; m.texto = r.values.texto; m.canal = r.values.canal; if (S.save()) { mo.close(); done(); } }));
  };

  const viewMensagens = (panel) => {
    const p = P(); const c = p.config; const ed = S.canEdit(); const ad = S.isAdmin(); const today = S.today();
    const fila = p.fila; const pend = fila.filter((x) => x.estado === 'pendente').length; const st = PR.streaks(); const aniv = birthdaysOn(today);
    const refInput = h('input', { type: 'date', value: today, max: today, 'aria-label': 'Data de referência dos aniversários' });
    const list = h('div', { class: 'sx-list', 'aria-live': 'polite' });
    const paintList = () => {
      const rows = fila.filter((x) => (!fEstado || (fEstado === 'pendente' ? x.estado === 'pendente' : x.estado !== 'pendente')) && (!fTipo || x.tipo === fTipo)).slice().reverse().slice(0, 80);
      list.replaceChildren(...(rows.length ? rows.map((x) => { const m = S.memberById(x.mid); const done = x.estado !== 'pendente';
        const act = (label, fn, cls = 'ghost') => btn(label, cls, S.guard(fn));
        return h('article', { class: `sx-msg${done ? ' sx-done' : ''}` }, h('div', { class: 'sx-row' }, h('span', { class: `sx-badge ${x.tipo === 'ausencia' ? 'sx-badge-warn' : 'sx-badge-ok'}` }, TIPOS[x.tipo]), h('strong', { class: 'sx-grow' }, m ? m.nome : '(membro removido)'), h('span', { class: 'sx-badge' }, fmtPhone(x.para)), h('span', { class: 'sx-badge' }, x.canal === 'sms' ? 'SMS' : 'WhatsApp'), done ? h('span', { class: 'sx-badge' }, x.estado === 'enviada' ? 'Enviada' : 'Ignorada') : null),
          h('p', null, x.texto), segments(x.texto).parts > 1 && x.canal === 'sms' ? h('small', { class: 'sx-help' }, `Em SMS ocupa ${segments(x.texto).parts} mensagens (${segments(x.texto).n} caracteres).`) : null,
          ed ? h('div', { class: 'sx-actions' }, ...(done ? [act('Reabrir', () => { x.estado = 'pendente'; S.save(); show('mensagens'); })] : [
            act(x.canal === 'sms' ? 'Abrir SMS' : 'Abrir WhatsApp', () => { openChannel(x); S.toast('Envie a mensagem na aplicação e volte para «Marcar enviada».'); }, 'gold'),
            c.gateway.ativo ? act('Enviar por gateway', async () => { await viaGateway(x); x.estado = 'enviada'; x.enviado = new Date().toISOString(); x.via = 'gateway'; S.save(); S.toast('Mensagem enviada pelo gateway.'); show('mensagens'); }) : null,
            act('Marcar enviada', () => { x.estado = 'enviada'; x.enviado = new Date().toISOString(); x.via = 'manual'; S.save(); show('mensagens'); }), act('Editar', () => editModal(x, () => show('mensagens'))), act('Ignorar', () => { x.estado = 'ignorada'; S.save(); show('mensagens'); })])) : null); }) : [h('p', { class: 'sx-empty' }, 'Sem mensagens neste filtro. Use «Gerar mensagens agora».')]));
    };
    const filters = h('div', { class: 'sx-row' }, h('div', { class: 'sx-field' }, h('label', null, 'Estado'), h('select', { on: { change: (e) => { fEstado = e.target.value; paintList(); } } }, [['pendente', 'Pendentes'], ['', 'Todas'], ['feito', 'Enviadas / ignoradas']].map(([v, l]) => h('option', { value: v, selected: v === fEstado }, l)))), h('div', { class: 'sx-field' }, h('label', null, 'Tipo'), h('select', { on: { change: (e) => { fTipo = e.target.value; paintList(); } } }, [['', 'Todos'], ['ausencia', 'Ausências'], ['aniversario', 'Aniversários']].map(([v, l]) => h('option', { value: v, selected: v === fTipo }, l)))));
    const genBtn = btn('Gerar mensagens agora', 'gold', S.guard(() => { const ref = refInput.value; if (!S.isoOk(ref) || ref > today) { S.toast('Data de referência inválida.', 'err'); return; } const r = generate(ref); if (!S.save('Mensagens: fila gerada')) return; S.toast(`${r.aus} de ausência e ${r.aniv} de aniversário criadas${r.repetidas ? ` (${r.repetidas} já existiam)` : ''}.`); if (r.semContacto.length) { S.toast(`${r.semContacto.length} sem telefone válido na ficha.`, 'warn'); } show('mensagens'); }));
    const nextBtn = btn('Abrir a próxima pendente', 'ghost', S.guard(() => { const x = fila.find((y) => y.estado === 'pendente'); if (!x) { S.toast('Não há mensagens pendentes.'); return; } openChannel(x); }));
    const faltosos = st.filter((x) => x.faltas >= c.limite);
    const semTel = faltosos.concat(aniv.map((m) => ({ m }))).filter((x) => !S.phone(x.m.tel, c.ddi));
    const stats = h('div', { class: 'sx-stats' }, ...[[faltosos.length, `Com ${c.limite}+ faltas seguidas`], [aniv.length, 'Aniversariantes hoje'], [pend, 'Mensagens pendentes'], [semTel.length, 'Sem telefone válido']].map(([v, l]) => h('div', { class: 'sx-stat' }, h('b', null, v), h('span', null, l))));
    const absRows = st.slice(0, 40).map((x) => h('tr', null, h('td', null, x.m.nome), h('td', { class: 'sx-num' }, x.faltas), h('td', null, x.ultima ? S.fmtShort(x.ultima) : '—'), h('td', null, S.phone(x.m.tel, c.ddi) ? fmtPhone(S.phone(x.m.tel, c.ddi)) : h('span', { class: 'sx-badge sx-badge-err' }, 'sem telefone')), h('td', null, x.faltas >= c.limite ? h('span', { class: `sx-badge ${x.auto ? 'sx-badge-warn' : ''}` }, x.auto ? 'Avisar' : 'Em disciplina: sem aviso automático') : h('span', { class: 'sx-badge' }, 'Em observação'))));
    const out = [card('Mensagens automáticas', h('p', { class: 'sx-sub' }, 'Gere os avisos a partir das sessões fechadas (faltas seguidas) e das datas de nascimento. Membros «Em disciplina» ou «Suspensos» não recebem aviso automático de ausência.'), stats,
      ed ? h('div', { class: 'sx-row' }, h('div', { class: 'sx-field' }, h('label', null, 'Aniversários referentes a'), refInput), genBtn, nextBtn) : null, semTel.length ? notice(`Sem telefone válido: ${semTel.slice(0, 8).map((x) => x.m.nome).join(', ')}${semTel.length > 8 ? '…' : ''}. Complete o contacto na ficha para poderem receber mensagens.`, 'warn') : null), card('Fila de mensagens', filters, list)];
    out.push(card('Ausentes (faltas seguidas)', absRows.length ? h('div', { class: 'sx-table-wrap' }, h('table', { class: 'sx-table' }, h('caption', { class: 'sr-only' }, 'Membros com faltas seguidas'), h('thead', null, h('tr', null, ['Membro', 'Faltas', 'Última presença', 'Telefone', 'Estado'].map((x, i) => h('th', { scope: 'col', class: i === 1 ? 'sx-num' : '' }, x)))), h('tbody', null, absRows))) : h('p', { class: 'sx-empty' }, PR.closedSessions().length ? 'Nenhum membro tem faltas seguidas.' : 'Ainda não há sessões fechadas. Feche uma sessão em «Sessões» para calcular as ausências.')));
    if (ad) {
      const f = S.createForm([
        { key: 'canal', label: 'Canal predefinido', kind: 'select', required: true, options: [['whatsapp', 'WhatsApp'], ['sms', 'SMS']], value: c.canal },
        { key: 'ddi', label: 'Indicativo do país (sem +)', required: true, max: 3, pattern: /^\d{1,3}$/, patternMsg: 'Use 1 a 3 dígitos (Angola: 244).', value: c.ddi },
        { key: 'identificacao', label: 'Nome da igreja nas mensagens ({igreja})', required: true, max: 60, value: c.identificacao },
        { key: 'ativo', label: 'Usar gateway HTTPS próprio (opcional)', kind: 'checkbox', value: c.gateway.ativo },
        { key: 'url', label: 'Endereço do gateway (https://…)', max: 300, full: true, value: c.gateway.url, help: 'Receberá um POST em JSON: {to, channel, text, id}. Não coloque chaves secretas aqui: guarde-as no seu servidor.', validate: (v, all) => { if (!all.ativo && !v) return ''; try { const u = new URL(v); return u.protocol === 'https:' ? '' : 'O endereço tem de começar por https://'; } catch (_) { return all.ativo ? 'Endereço inválido.' : (v ? 'Endereço inválido.' : ''); } } },
      ]);
      out.push(card('Definições de envio (administrador)', f.el, h('div', { class: 'sx-row' }, btn('Guardar', 'gold', S.guard(() => { const r = f.read(); if (!r.ok) return; Object.assign(c, { canal: r.values.canal, ddi: r.values.ddi, identificacao: r.values.identificacao }); c.gateway = { ativo: !!r.values.ativo, url: r.values.url }; if (S.save('Mensagens: definições de envio')) { S.toast('Definições guardadas.'); show('mensagens'); } })),
        btn('Testar gateway', 'ghost', S.guard(async () => { const r = f.read(); if (!r.ok) return; const saved = c.gateway; c.gateway = { ativo: true, url: r.values.url }; try { await viaGateway({ para: '244900000000', canal: 'sms', texto: 'Teste do gateway — Centro Monte Moriá', id: 'teste' }); S.toast('Gateway respondeu com sucesso.'); } finally { c.gateway = saved; } })))));
    }
    panel.replaceChildren(...out); paintList();
  };
  const show = (k) => PR.show(k);

  const viewModelos = (panel) => {
    const ad = S.isAdmin(); const out = [notice(ad ? 'O sistema sugere o texto; pode escolher uma sugestão ou escrever o seu. Os marcadores entre chavetas são substituídos por dados do membro.' : 'Só o administrador pode alterar os modelos. Esta é a vista de consulta.')];
    Object.keys(TIPOS).forEach((tipo) => {
      const ta = h('textarea', { rows: 5, maxlength: MAX + 50, 'aria-label': `Modelo de ${TIPOS[tipo]}`, readOnly: !ad, value: modelo(tipo), class: 'sx-modelo' }); const cnt = h('div', { class: 'sx-count' }); const err = h('span', { class: 'sx-error', role: 'alert' }); const prev = h('blockquote', { class: 'sx-prev' });
      const sample = () => { const st = PR.streaks()[0]; const m = tipo === 'ausencia' ? (st && st.m) : birthdaysOn(S.today())[0]; const base = m || { nome: 'Maria Fernanda Silva', dataNascimento: '1990-05-01' };
        return varsFor(base, tipo === 'ausencia' ? { faltas: String(st ? st.faltas : P().config.limite), ultima_presenca: st && st.ultima ? S.fmtLong(st.ultima) : '3 de Outubro de 2026' } : {}); };
      const upd = () => { const e = validateModel(ta.value); err.textContent = e; ta.setAttribute('aria-invalid', e ? 'true' : 'false'); const sg = segments(ta.value); cnt.textContent = `${sg.n}/${MAX} caracteres · ${sg.parts} SMS${sg.gsm ? '' : ' (com acentos/emoji ocupa mais)'}`; cnt.classList.toggle('sx-over', sg.n > MAX); prev.textContent = e ? '' : fill(ta.value, sample()); };
      ta.addEventListener('input', upd);
      const chips = h('div', { class: 'sx-row', role: 'group', 'aria-label': 'Inserir marcador' }, Object.entries(MARCADORES).map(([k, l]) => btn(`{${k}}`, 'ghost', () => { if (!ad) return; const a = ta.selectionStart ?? ta.value.length; const b = ta.selectionEnd ?? a; ta.setRangeText(`{${k}}`, a, b, 'end'); ta.focus(); upd(); }, { title: l, disabled: !ad })));
      const sugg = h('div', { class: 'sx-sugg' }, SUG[tipo].map((t, i) => h('div', null, h('blockquote', null, t), ad ? btn(`Usar sugestão ${i + 1}`, 'ghost', () => { ta.value = t; upd(); ta.focus(); }) : null)));
      out.push(card(`Modelo — ${TIPOS[tipo]}`, ta, cnt, err, ad ? chips : null, h('p', { class: 'sx-help' }, 'Pré-visualização:'), prev,
        ad ? h('div', { class: 'sx-row' }, btn('Guardar modelo', 'gold', S.guard(() => { const e = validateModel(ta.value); if (e) { err.textContent = e; ta.focus(); return; } P().modelos[tipo] = { texto: S.cleanText(ta.value, MAX), alterado: S.today() }; if (S.save(`Mensagens: modelo de ${TIPOS[tipo]} alterado`)) S.toast('Modelo guardado. Aplica-se às próximas mensagens geradas.'); })), btn('Repor sugestão 1', 'ghost', () => { ta.value = SUG[tipo][0]; delete P().modelos[tipo]; S.save(); upd(); })) : null,
        h('details', null, h('summary', null, 'Sugestões do sistema'), sugg))); upd();
    });
    panel.replaceChildren(...out);
  };

  PR.addView({ key: 'mensagens', label: 'Mensagens', order: 3, render: viewMensagens }); PR.addView({ key: 'modelos', label: 'Modelos', order: 4, render: viewModelos });
  S.mensagens = { generate, fill, validateModel, segments, SUG, MARCADORES, birthdaysOn, waUrl, smsUrl, modelo };
})();
