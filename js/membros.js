/* =====================================================================
   membros.js — Separador «Membros» (versão autónoma): a base de dados que alimenta cartões, presenças, mensagens e cartas
   · Lista paginada com pesquisa e filtro · Adicionar/editar com fotografia · Eliminar com confirmação
   · Importar JSON (cópia da V26 ou lista) e CSV · Exportar JSON e CSV
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; if (!S) { console.error('sec-core.js não carregado'); return; }
  const { h, clean, uid, btn, card, notice } = S;

  const SITUACOES = ['Ativo', 'Ausente', 'Em Disciplina', 'Suspenso', 'Enfermo(a)', 'Pendente', 'Transferido', 'Falecido(a)', 'Não definido'];
  const ESTADOS = ['', 'Solteiro(a)', 'Casado(a)', 'União de facto', 'Divorciado(a)', 'Viúvo(a)'];
  const KEYS = ['id', 'nome', 'genero', 'estadoCivil', 'dataNascimento', 'igreja', 'cargo', 'funcao', 'departamento', 'situacao', 'dataBaptismo', 'dataConversao', 'nCartao', 'nBi', 'tel', 'email', 'morada', 'provincia', 'municipio', 'nomePai', 'nomeMae', 'nomeConjuge', 'obs', 'foto'];
  const DATE_KEYS = ['dataNascimento', 'dataBaptismo', 'dataConversao'];
  const LONG = { obs: 500, morada: 160 };
  const SYN = { nome: ['nome', 'nome completo'], genero: ['genero', 'sexo'], dataNascimento: ['datanascimento', 'data de nascimento', 'nascimento'], igreja: ['igreja', 'centro', 'igreja centro'], cargo: ['cargo'], funcao: ['funcao'], departamento: ['departamento'], situacao: ['situacao', 'estado'], dataBaptismo: ['databaptismo', 'data de baptismo', 'baptismo', 'batismo', 'data de batismo'], dataConversao: ['dataconversao', 'data de conversao', 'conversao'], nCartao: ['ncartao', 'n cartao', 'no cartao', 'numero cartao', 'numero do cartao', 'n do cartao'], nBi: ['nbi', 'bi', 'n bi', 'no bi', 'numero bi'], tel: ['tel', 'telefone', 'contacto', 'telemovel', 'telemóvel'], email: ['email', 'e-mail'], morada: ['morada', 'endereco'], estadoCivil: ['estadocivil', 'estado civil'], provincia: ['provincia'], municipio: ['municipio'], nomePai: ['nomepai', 'pai'], nomeMae: ['nomemae', 'mae'], nomeConjuge: ['nomeconjuge', 'conjuge'], obs: ['obs', 'observacoes'] };
  const PAGE = 25;

  /* ---------- sanitização / normalização de um registo ---------- */
  const toIso = (v) => { const s = String(v ?? '').trim(); if (S.isoOk(s)) return s; const m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); if (m) { const iso = `${m[3]}-${S.pad(m[2])}-${S.pad(m[1])}`; return S.isoOk(iso) ? iso : ''; } return ''; };
  const toGenero = (v) => { const s = S.norm(v); return /^(m|masc|masculino|h|homem)$/.test(s) ? 'Masculino' : /^(f|fem|feminino|mulher)$/.test(s) ? 'Feminino' : ''; };
  const sanitize = (raw) => {
    const o = {}; KEYS.forEach((k) => { if (raw[k] === undefined || raw[k] === null) return; let v = raw[k];
      if (k === 'foto') { v = S.dataImage(v); if (v) o.foto = v; return; }
      if (DATE_KEYS.includes(k)) { v = toIso(v); if (v) o[k] = v; return; }
      if (k === 'genero') { v = toGenero(v); if (v) o[k] = v; return; }
      if (k === 'id') { v = String(v); if (/^[A-Za-z0-9_-]{1,40}$/.test(v)) o.id = v; return; }
      v = clean(v, LONG[k] || 120); if (v) o[k] = v; });
    return o;
  };
  const newId = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const validRecord = (o) => o.nome && o.nome.length >= 3 && o.genero;

  /* ---------- CSV ---------- */
  const parseCsv = (text) => {
    const t = String(text).replace(/^\ufeff/, ''); const first = t.split(/\r?\n/)[0] || ''; const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = []; let cur = ''; let q = false;
    for (let i = 0; i < t.length; i += 1) { const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += c; }
      else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i += 1; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; } else cur += c; }
    row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
    return rows;
  };
  const csvToRecords = (text) => {
    const rows = parseCsv(text); if (rows.length < 2) throw new Error('O CSV não tem cabeçalho e linhas de dados.'); if (rows.length > 20001) throw new Error('O CSV tem demasiadas linhas (máximo 20 000).');
    const map = rows[0].map((hd) => { const n = S.norm(hd).replace(/[º°.]/g, ''); return Object.keys(SYN).find((k) => SYN[k].includes(n)) || null; });
    if (!map.includes('nome')) throw new Error('Não encontrei a coluna «Nome» no cabeçalho do CSV.');
    return rows.slice(1).map((r) => { const o = {}; map.forEach((k, i) => { if (k && r[i] !== undefined) o[k] = r[i]; }); return o; });
  };
  const exportCsv = (list) => { const cols = KEYS.filter((k) => k !== 'foto'); return S.presencas.csv([cols, ...list.map((m) => cols.map((k) => m[k] ?? ''))]); };

  /* ---------- importação ---------- */
  const importFile = async (file, done) => {
    if (!file) return; if (file.size > 25 * 1024 * 1024) throw new Error('Ficheiro demasiado grande (máximo 25 MB).');
    const text = await file.text(); let items;
    if (/\.json$/i.test(file.name) || /^\s*[[{]/.test(text)) { let j; try { j = JSON.parse(text); } catch (_) { throw new Error('O ficheiro JSON está danificado.'); } items = Array.isArray(j) ? j : (Array.isArray(j.members) ? j.members : null); if (!items) throw new Error('Não encontrei a lista de membros neste JSON (esperava uma lista ou um campo «members»).'); }
    else items = csvToRecords(text);
    if (items.length > 20000) throw new Error('Demasiados registos (máximo 20 000).');
    const byId = new Map(DB.members.map((m) => [String(m.id), m])); const out = { novos: 0, actualizados: 0, ignorados: 0 }; const add = []; const motivos = [];
    items.forEach((raw, i) => { if (!raw || typeof raw !== 'object') { out.ignorados += 1; return; } const o = sanitize(raw); if (!validRecord(o)) { out.ignorados += 1; if (motivos.length < 5) motivos.push(`linha ${i + 1}: ${o.nome ? 'género em falta' : 'nome em falta'}`); return; }
      if (o.id && byId.has(o.id)) { Object.assign(byId.get(o.id), o); out.actualizados += 1; } else { o.id = o.id && !byId.has(o.id) ? o.id : newId(); if (byId.has(o.id)) o.id = newId(); byId.set(o.id, o); add.push(o); out.novos += 1; } });
    DB.members.push(...add); MMUI.save(`Membros importados: ${out.novos} novos, ${out.actualizados} actualizados`); done(out, motivos);
  };

  /* ---------- formulário de membro ---------- */
  const memberModal = (m, done) => {
    const x = m || { genero: '', igreja: 'CENTRO M.MORIÁ', situacao: 'Ativo' }; let foto = S.dataImage(x.foto);
    const unique = (v) => (v && DB.members.some((o) => o !== m && S.norm(o.nCartao) === S.norm(v)) ? 'Já existe outro membro com este número de cartão.' : '');
    const f = S.createForm([
      { key: 'nome', label: 'Nome completo', required: true, min: 3, max: 100, full: true, value: x.nome },
      { key: 'genero', label: 'Género', kind: 'select', required: true, options: [['', '— escolha —'], 'Masculino', 'Feminino'], value: x.genero },
      { key: 'dataNascimento', label: 'Data de nascimento', kind: 'date', maxDate: S.today(), value: x.dataNascimento },
      { key: 'nCartao', label: 'Nº do cartão (único)', max: 20, pattern: /^[A-Za-z0-9*][A-Za-z0-9*\-./]{0,19}$/, patternMsg: 'Use letras, números, - . / (até 20).', value: x.nCartao, validate: unique },
      { key: 'tel', label: 'Telefone', max: 40, pattern: /^[0-9+()\s\-\/.;,]{6,40}$/, patternMsg: 'Telefone inválido (ex.: 923 456 789).', value: x.tel },
      { key: 'email', label: 'Email', max: 80, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, patternMsg: 'Email inválido.', value: x.email },
      { key: 'igreja', label: 'Igreja / Centro', max: 60, value: x.igreja }, { key: 'cargo', label: 'Cargo', max: 50, value: x.cargo }, { key: 'funcao', label: 'Função', max: 50, value: x.funcao }, { key: 'departamento', label: 'Departamento', max: 50, value: x.departamento },
      { key: 'situacao', label: 'Situação', kind: 'select', options: SITUACOES, value: x.situacao || 'Ativo' }, { key: 'estadoCivil', label: 'Estado civil', kind: 'select', options: ESTADOS, value: x.estadoCivil || '' },
      { key: 'dataBaptismo', label: 'Data de baptismo', kind: 'date', maxDate: S.today(), value: x.dataBaptismo }, { key: 'dataConversao', label: 'Data de conversão', kind: 'date', maxDate: S.today(), value: x.dataConversao },
      { key: 'nBi', label: 'Nº do BI', max: 20, value: x.nBi }, { key: 'morada', label: 'Morada', max: 160, full: true, value: x.morada },
    ]);
    const prev = h('img', { class: 'sx-avatar-img', alt: 'Fotografia do membro', width: 72, height: 96 }); const perr = h('span', { class: 'sx-error', role: 'alert' });
    const showFoto = () => { prev.hidden = !foto; if (foto) prev.src = foto; };
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: 'mm-foto', 'aria-describedby': 'mm-foto-h', on: { change: S.guard(async () => { perr.textContent = ''; try { foto = await MMUI.resizeImage(file.files[0], 480, 640, 'image/jpeg', 0.85); showFoto(); } catch (e) { perr.textContent = e.message; } }) } });
    const fotoBox = h('div', { class: 'sx-field sx-full' }, h('label', { for: 'mm-foto' }, 'Fotografia (opcional)'), h('div', { class: 'sx-row' }, prev, file, btn('Remover foto', 'ghost', () => { foto = ''; file.value = ''; showFoto(); })), h('small', { class: 'sx-help', id: 'mm-foto-h' }, 'PNG, JPEG ou WebP. É reduzida automaticamente (máx. 480 × 640).'), perr); showFoto();
    const mo = MMUI.modal({ title: m ? 'Editar membro' : 'Novo membro', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar</button>', size: 'wide' }); mo.body.append(f.el, fotoBox);
    mo.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => {
      const r = f.read(); if (!r.ok) return; const o = sanitize({ ...r.values, foto });
      if (m) { KEYS.forEach((k) => { if (k !== 'id') delete m[k]; }); Object.assign(m, o, { id: m.id }); } else DB.members.push({ ...o, id: newId() });
      MMUI.save(`Membro ${m ? 'editado' : 'adicionado'}: ${o.nome}`); mo.close(); done();
    }));
  };

  /* ---------- vista ---------- */
  let q = ''; let sit = ''; let page = 0;
  const render = (root) => {
    const ad = S.isAdmin(); const all = DB.members;
    const body = h('div'); const info = h('p', { class: 'sx-sub', 'aria-live': 'polite' });
    const draw = () => {
      const toks = S.norm(q).split(/\s+/).filter(Boolean);
      const rows = all.filter((m) => (!sit || m.situacao === sit) && toks.every((t) => S.norm(`${m.nome} ${m.nCartao} ${m.tel} ${m.igreja} ${m.cargo}`).includes(t))).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt'));
      const pages = Math.max(1, Math.ceil(rows.length / PAGE)); page = Math.min(page, pages - 1); const slice = rows.slice(page * PAGE, page * PAGE + PAGE);
      info.textContent = rows.length ? `${page * PAGE + 1}–${page * PAGE + slice.length} de ${rows.length} membro(s)${rows.length !== all.length ? ` (filtrado de ${all.length})` : ''}` : (all.length ? 'Nenhum membro corresponde à pesquisa.' : '');
      if (!all.length) { body.replaceChildren(h('div', { class: 'sx-empty' }, h('p', null, 'Ainda não há membros nesta Secretaria.'), h('p', null, 'Importe a base (JSON da V26 ou CSV) ou adicione o primeiro membro.'))); return; }
      const idx = S.codeIndex();
      const tr = slice.map((m) => h('tr', null, h('td', null, S.memberCode(m, idx)), h('td', null, h('strong', null, m.nome)), h('td', null, m.igreja || '—'), h('td', null, m.cargo || '—'), h('td', null, m.tel ? String(m.tel) : '—'), h('td', null, h('span', { class: 'sx-badge' }, m.situacao || '—')),
        h('td', null, ad ? h('div', { class: 'sx-actions' }, btn('Editar', 'ghost', () => memberModal(m, draw), { 'aria-label': `Editar ${m.nome}` }), btn('Eliminar', 'ghost', S.guard(async () => { if (await S.confirm(`Eliminar ${m.nome}? Esta acção não pode ser desfeita (faça antes uma cópia de segurança).`, 'Eliminar')) { DB.members = DB.members.filter((o) => o !== m); delete S.presencas.P().bio[String(m.id)]; MMUI.save(`Membro eliminado: ${m.nome}`); draw(); } }), { 'aria-label': `Eliminar ${m.nome}` })) : null)));
      const pager = h('div', { class: 'sx-row sx-end' }, btn('← Anterior', 'ghost', () => { page -= 1; draw(); }, { disabled: page === 0 }), h('span', { class: 'sx-help' }, `Página ${page + 1} de ${pages}`), btn('Seguinte →', 'ghost', () => { page += 1; draw(); }, { disabled: page >= pages - 1 }));
      body.replaceChildren(h('div', { class: 'sx-table-wrap' }, h('table', { class: 'sx-table' }, h('caption', { class: 'sr-only' }, 'Membros'), h('thead', null, h('tr', null, ['Código', 'Nome', 'Igreja', 'Cargo', 'Telefone', 'Situação', ''].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', null, tr))), pager);
    };
    const search = h('input', { type: 'search', maxlength: 60, 'aria-label': 'Pesquisar membros', placeholder: 'Nome, nº, telefone, igreja…', value: q, on: { input: () => { q = search.value; page = 0; clearTimeout(search._t); search._t = setTimeout(draw, 200); } } });
    const sel = h('select', { 'aria-label': 'Filtrar por situação', on: { change: () => { sit = sel.value; page = 0; draw(); } } }, [['', 'Todas as situações'], ...SITUACOES.map((s) => [s, s])].map(([v, l]) => h('option', { value: v, selected: v === sit }, l)));
    const fileIn = h('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', class: 'sr-only', id: 'mm-import', tabindex: -1, on: { change: S.guard(async () => { const fl = fileIn.files[0]; fileIn.value = ''; try { await importFile(fl, (o, motivos) => { draw(); const m = MMUI.modal({ title: 'Importação concluída', body: '', foot: '<button type="button" class="btn gold" data-close>Fechar</button>', size: 'narrow' }); m.body.append(h('p', null, `${o.novos} novo(s), ${o.actualizados} actualizado(s), ${o.ignorados} ignorado(s).`), motivos.length ? h('p', { class: 'sx-help' }, `Exemplos de linhas ignoradas: ${motivos.join('; ')}.`) : null); }); } catch (e) { MMUI.toast(e.message, 'err'); } }) } });
    const tools = h('div', { class: 'sx-row' }, ad ? btn('+ Novo membro', 'gold', () => memberModal(null, draw)) : null, ad ? btn('Importar JSON/CSV…', 'ghost', () => fileIn.click()) : null,
      btn('Exportar JSON', 'ghost', S.guard(() => { MMUI.download(`membros_${S.today()}.json`, new Blob([JSON.stringify({ members: DB.members }, null, 1)], { type: 'application/json' })); })), btn('Exportar CSV', 'ghost', S.guard(() => { MMUI.download(`membros_${S.today()}.csv`, new Blob([exportCsv(DB.members)], { type: 'text/csv;charset=utf-8' })); })), fileIn);
    root.append(card('Membros', h('p', { class: 'sx-sub' }, 'A base de membros alimenta o cartão, as presenças, as mensagens e as cartas. Os dados ficam só neste navegador: faça cópias de segurança em «Definições».'), ad ? null : notice('Modo de consulta: entre com o PIN para adicionar, editar ou eliminar.', 'warn'), tools, h('div', { class: 'sx-row' }, h('div', { class: 'sx-field sx-grow' }, h('label', null, 'Pesquisar'), search), h('div', { class: 'sx-field' }, h('label', null, 'Situação'), sel)), info, body)); draw();
  };

  S.registerTab({ key: 'membros', label: 'Membros', render });
  S.membros = { sanitize, csvToRecords, parseCsv, toIso, toGenero };
})();
