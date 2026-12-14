/* =====================================================================
   definicoes.js — Separador «Definições» (versão autónoma)
   Cabeçalho dos documentos e logótipo · Tema · PIN de administrador · Cópia de segurança (exportar/restaurar)
   · Armazenamento do navegador · Histórico de alterações
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; if (!S) { console.error('sec-core.js não carregado'); return; }
  const { h, clean, btn, card, notice } = S;
  const MAX_BACKUP = 60 * 1024 * 1024;

  /** Valida e normaliza uma cópia de segurança antes de substituir os dados. */
  const readBackup = (text) => {
    let j; try { j = JSON.parse(text); } catch (_) { throw new Error('O ficheiro não é uma cópia de segurança válida (JSON danificado).'); }
    if (!j || typeof j !== 'object' || !Array.isArray(j.members)) throw new Error('Este ficheiro não contém a lista de membros («members»).');
    const base = { v: 1, members: [], secretaria: { cab: {}, ext: { v: 1 } }, settings: { logo: '', pin: null, auditoria: [] } };
    base.members = j.members.map((m) => (m && typeof m === 'object' ? S.membros.sanitize(m) : null)).filter((m) => m && m.nome && m.id);
    const sec = j.secretaria && typeof j.secretaria === 'object' ? j.secretaria : {}; const cab = sec.cab && typeof sec.cab === 'object' ? sec.cab : {};
    base.secretaria = { cab: { l1: clean(cab.l1, 60) || 'ASSEMBLEIA DE DEUS PENTECOSTAL', l2: clean(cab.l2, 60) || 'MINISTÉRIO BETEL-LUANDA', l3: clean(cab.l3, 60) || 'CENTRO MONTE MORIÁ' }, ext: sec.ext && typeof sec.ext === 'object' && !Array.isArray(sec.ext) ? sec.ext : { v: 1 } };
    const st = j.settings && typeof j.settings === 'object' ? j.settings : {};
    base.settings.logo = S.dataImage(st.logo); base.settings.pin = st.pin && /^[0-9a-f]+$/.test(st.pin.salt || '') && /^[0-9a-f]+$/.test(st.pin.hash || '') && Number.isInteger(st.pin.iter) ? { salt: st.pin.salt, hash: st.pin.hash, iter: Math.min(st.pin.iter, 1000000) } : null;
    base.settings.auditoria = Array.isArray(st.auditoria) ? st.auditoria.slice(-300).map((a) => ({ ts: Number(a.ts) || 0, quem: clean(a.quem, 30), o: clean(a.o, 160) })) : [];
    return base;
  };
  const backupBlob = () => new Blob([JSON.stringify({ app: 'mm-secretaria-autonoma', v: DB.v || 1, exportadoEm: new Date().toISOString(), members: DB.members, secretaria: DB.secretaria, settings: DB.settings })], { type: 'application/json' });

  const pinModal = (change) => {
    const f = S.createForm([
      { key: 'pin', label: 'Novo PIN (4 a 8 dígitos)', kind: 'password', required: true, pattern: /^\d{4,8}$/, patternMsg: 'O PIN tem 4 a 8 dígitos.' },
      { key: 'pin2', label: 'Repita o PIN', kind: 'password', required: true, validate: (v, all) => (v !== all.pin ? 'Os dois PIN são diferentes.' : '') },
    ]); ['pin', 'pin2'].forEach((k) => { f.input(k).setAttribute('autocomplete', 'new-password'); f.input(k).setAttribute('inputmode', 'numeric'); });
    const m = MMUI.modal({ title: change ? 'Alterar PIN' : 'Definir PIN de administrador', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Guardar PIN</button>', size: 'narrow' });
    m.body.append(f.el, notice('O PIN impede alterações acidentais ou de terceiros neste dispositivo. Não encripta os dados guardados no navegador.'));
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(async () => { const r = f.read(); if (!r.ok) return; await Auth.set(r.values.pin); MMUI.save(change ? 'PIN alterado' : 'PIN definido'); m.close(); MMUI.toast('PIN guardado.'); V20.render(); }));
  };

  /** Pede confirmação do restauro; se a cópia trouxer PIN, deixa escolher mantê-lo ou restaurar sem PIN. */
  const restoreModal = (nb) => new Promise((resolve) => {
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const keep = h('input', { type: 'checkbox', id: 'df-keep', checked: true });
    const m = MMUI.modal({ title: 'Restaurar cópia de segurança', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Substituir</button>', size: 'narrow' });
    m.body.append(h('p', null, `Substituir TODOS os dados actuais por esta cópia (${nb.members.length} membros)? Os dados actuais serão perdidos.`),
      nb.settings.pin ? h('div', { class: 'sx-field sx-check' }, keep, h('label', { for: 'df-keep' }, 'Manter o PIN que vem na cópia (desmarque para restaurar sem PIN)')) : null);
    m.el.querySelector('[data-ok]').addEventListener('click', () => { fin({ keepPin: keep.checked }); m.close(); }); m.el.addEventListener('close', () => fin(null));
  });
  const wipe = async () => { await flushSave(); await Store.clear(); sessionStorage.clear(); location.reload(); };

  const render = (root) => {
    const ad = S.isAdmin(); const cab = V20.D().cab; const locked = Auth.hasPin() && !ad;

    /* cabeçalho + logótipo */
    const f = S.createForm([{ key: 'l1', label: 'Linha 1', required: true, max: 60, value: cab.l1 }, { key: 'l2', label: 'Linha 2', required: true, max: 60, value: cab.l2 }, { key: 'l3', label: 'Linha 3', required: true, max: 60, value: cab.l3 }]);
    const logoPrev = h('img', { class: 'sx-logo-prev', alt: 'Logótipo actual', width: 80, height: 80, src: MMBrand.logo() }); const lerr = h('span', { class: 'sx-error', role: 'alert' });
    const logoIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: 'df-logo', disabled: !ad, on: { change: S.guard(async () => { lerr.textContent = ''; try { DB.settings.logo = await MMUI.resizeImage(logoIn.files[0], 600, 300, 'image/png'); MMUI.save('Logótipo alterado'); logoPrev.src = MMBrand.logo(); V20.render(); MMUI.toast('Logótipo actualizado.'); } catch (e) { lerr.textContent = e.message; } }) } });
    const c1 = card('Cabeçalho dos documentos e logótipo', h('p', { class: 'sx-sub' }, 'Aparece no cartão, nas actas e nas cartas.'), f.el, h('div', { class: 'sx-row' }, ad ? btn('Guardar cabeçalho', 'gold', S.guard(() => { const r = f.read(); if (!r.ok) return; Object.assign(cab, { l1: r.values.l1, l2: r.values.l2, l3: r.values.l3 }); MMUI.save('Cabeçalho alterado'); MMUI.toast('Cabeçalho guardado.'); })) : notice('Entre com o PIN para alterar.', 'warn')),
      h('div', { class: 'sx-field' }, h('label', { for: 'df-logo' }, 'Logótipo (PNG, JPEG ou WebP)'), h('div', { class: 'sx-row' }, logoPrev, logoIn, ad ? btn('Repor predefinido', 'ghost', () => { DB.settings.logo = ''; MMUI.save('Logótipo reposto'); logoPrev.src = MMBrand.logo(); V20.render(); }) : null), lerr));

    /* tema */
    const th = h('select', { id: 'df-tema', 'aria-label': 'Tema', on: { change: () => setTheme(th.value) } }, [['auto', 'Automático (segue o dispositivo)'], ['claro', 'Claro'], ['escuro', 'Escuro']].map(([v, l]) => h('option', { value: v, selected: v === getTheme() }, l)));
    const c2 = card('Aparência', h('div', { class: 'sx-field' }, h('label', { for: 'df-tema' }, 'Tema'), th));

    /* acesso */
    const c3 = card('Acesso (PIN)', h('p', { class: 'sx-sub' }, Auth.hasPin() ? `PIN activo. Estado desta sessão: ${ad ? 'administrador' : 'consulta'}.` : 'Sem PIN: qualquer pessoa com acesso a este navegador pode alterar tudo.'),
      h('div', { class: 'sx-row' }, !Auth.hasPin() ? btn('Definir PIN', 'gold', () => pinModal(false), { disabled: !Auth.available() }) : null, Auth.hasPin() && ad ? btn('Alterar PIN', 'ghost', () => pinModal(true)) : null,
        Auth.hasPin() && ad ? btn('Remover PIN', 'ghost', S.guard(async () => { if (await S.confirm('Remover o PIN? A partir daí qualquer pessoa poderá alterar os dados.', 'Remover')) { Auth.remove(); MMUI.save('PIN removido'); V20.render(); } })) : null,
        locked ? btn('Esqueci o PIN…', 'ghost', S.guard(async () => { if (await S.confirm('Vai descarregar uma cópia de segurança e apagar TODOS os dados deste navegador, incluindo o PIN. Depois restaure a cópia em «Definições». Continuar?', 'Descarregar e apagar')) { MMUI.download(`copia_seguranca_${S.today()}.json`, backupBlob()); await new Promise((r) => setTimeout(r, 700)); await wipe(); } })) : null),
      Auth.available() ? null : notice('A protecção por PIN exige HTTPS ou localhost neste navegador.', 'warn'));

    /* cópia de segurança */
    const rf = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'df-restore', tabindex: -1, on: { change: S.guard(async () => { const file = rf.files[0]; rf.value = ''; if (!file) return; try { if (file.size > MAX_BACKUP) throw new Error('Ficheiro demasiado grande.'); const nb = readBackup(await file.text());
      const choice = await restoreModal(nb); if (!choice) return;
      if (!choice.keepPin) nb.settings.pin = null;
      const p0 = DB.settings.pin; const samePin = !!(p0 && nb.settings.pin && p0.hash === nb.settings.pin.hash && p0.salt === nb.settings.pin.salt);
      DB = { ...DB, ...nb }; if (nb.settings.pin && !samePin) sessionStorage.removeItem('mm-sa-admin'); if (!nb.settings.pin) MMUI.save('Cópia de segurança restaurada'); await flushSave(); MMUI.toast(Auth.hasPin() ? 'Cópia restaurada. Entre com o PIN que a cópia contém.' : 'Cópia restaurada.', Auth.hasPin() ? 'warn' : ''); V20.render(); } catch (e) { MMUI.toast(e.message, 'err'); } }) } });
    const c4 = card('Cópia de segurança', h('p', { class: 'sx-sub' }, 'Os dados ficam só neste navegador. Faça uma cópia regularmente e guarde-a fora do telemóvel/computador (ficheiro com dados pessoais: não a envie para repositórios públicos).'),
      h('div', { class: 'sx-row' }, btn('Descarregar cópia de segurança', 'gold', S.guard(() => { MMUI.download(`copia_seguranca_${S.today()}.json`, backupBlob()); MMUI.toast('Cópia descarregada.'); })), ad ? btn('Restaurar cópia…', 'ghost', () => rf.click()) : null, ad ? btn('Apagar todos os dados…', 'ghost', S.guard(async () => { if (await S.confirm('Apagar TODOS os dados deste navegador (membros, presenças, actas, cartas)? Faça antes uma cópia de segurança.', 'Apagar tudo')) { if (await S.confirm('Última confirmação: esta acção não pode ser desfeita.', 'Sim, apagar')) await wipe(); } })) : null, rf));

    /* armazenamento */
    const est = h('p', { class: 'sx-sub', 'aria-live': 'polite' }, `Motor: ${Store.engine()}. ${DB.members.length} membros.`);
    (async () => { try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); const p = navigator.storage.persisted ? await navigator.storage.persisted() : false; est.textContent = `Motor: ${Store.engine()} · ${DB.members.length} membros · ocupa ${(e.usage / 1048576).toFixed(1)} MB de ${(e.quota / 1048576).toFixed(0)} MB · armazenamento persistente: ${p ? 'sim' : 'não'}.`; } } catch (_) { /* sem estimativa */ } })();
    const c5 = card('Armazenamento do navegador', est, h('div', { class: 'sx-row' }, navigator.storage && navigator.storage.persist ? btn('Pedir armazenamento persistente', 'ghost', S.guard(async () => { const ok = await navigator.storage.persist(); MMUI.toast(ok ? 'O navegador não apagará os dados automaticamente.' : 'O navegador não concedeu armazenamento persistente (pode apagar dados se faltar espaço).', ok ? '' : 'warn'); })) : null));

    /* histórico */
    const aud = (DB.settings.auditoria || []).slice(-40).reverse();
    const c6 = card('Histórico de alterações (últimas 40)', aud.length ? h('ul', { class: 'sx-list' }, aud.map((a) => h('li', { class: 'sx-item' }, h('span', { class: 'sx-badge' }, new Date(a.ts).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })), h('span', { class: 'sx-grow' }, a.o)))) : h('p', { class: 'sx-empty' }, 'Sem alterações registadas.'));
    root.append(c1, c2, c3, c4, c5, c6);
  };

  S.registerTab({ key: 'definicoes', label: 'Definições', render });
  S.definicoes = { readBackup };
})();
