/* =====================================================================
   sec-presencas.js — Sub-aba «Presenças» da Secretaria
   Métodos de registo (à escolha):
     1) Nº do cartão / leitor de código de barras USB ou Bluetooth (o leitor «escreve» o código no campo)
     2) Câmara do telemóvel/computador (BarcodeDetector: Code 128 e QR) — navegadores compatíveis
     3) Biométrico: impressão digital/rosto do dispositivo via WebAuthn (passkey), com verificação local da assinatura
     4) Pesquisa por nome (quem não tem cartão)
   Os dados ficam em DB.secretaria.ext.presencas. As mensagens (SMS/WhatsApp) estão em sec-mensagens.js.
   ===================================================================== */
(() => {
  'use strict';
  const S = window.MMSec; if (!S) { console.error('sec-core.js não carregado'); return; }
  const { h, clean, uid, btn, card, notice } = S;

  S.defaults('presencas', () => ({
    tipos: ['Culto de Domingo', 'Culto de Oração', 'Culto de Doutrina', 'Vigília', 'Escola Dominical'],
    sessoes: [], bio: {}, fila: [],
    config: { limite: 3, contam: [], igreja: '', ddi: '244', canal: 'whatsapp', identificacao: 'Centro Monte Moriá', gateway: { ativo: false, url: '' } },
    modelos: {},
  }));
  const P = () => {
    const p = S.data('presencas');
    if (!Array.isArray(p.tipos) || !p.tipos.length) p.tipos = ['Culto de Domingo']; if (!Array.isArray(p.sessoes)) p.sessoes = []; if (!p.bio || typeof p.bio !== 'object') p.bio = {}; if (!Array.isArray(p.fila)) p.fila = []; if (!p.modelos || typeof p.modelos !== 'object') p.modelos = {};
    p.config = { limite: 3, contam: [], igreja: '', ddi: '244', canal: 'whatsapp', identificacao: 'Centro Monte Moriá', ...(p.config || {}) }; p.config.gateway = { ativo: false, url: '', ...(p.config.gateway || {}) };
    return p;
  };

  /* ---------- consultas (também usadas pelas mensagens) ---------- */
  const sessLabel = (s) => `${S.fmtShort(s.data)} · ${s.tipo}${s.hora ? ` · ${s.hora}` : ''}`;
  const byDate = (a, b) => a.data.localeCompare(b.data) || String(a.hora || '').localeCompare(String(b.hora || '')) || a.id.localeCompare(b.id);
  const counts = (s) => { const c = P().config; return !c.contam.length || c.contam.includes(s.tipo); };
  const closedSessions = () => P().sessoes.filter((s) => s.fechada && counts(s)).sort(byDate);
  const eligible = () => { const c = P().config; return S.members().filter((m) => S.isActive(m) && (!c.igreja || m.igreja === c.igreja)); };
  const presentSet = (s) => new Set(s.registos.map((r) => String(r.mid)));
  const NO_AUTO = ['em disciplina', 'suspenso', 'suspensa'];
  /** Membros com faltas consecutivas nas últimas sessões fechadas (mais recente primeiro). */
  const streaks = () => {
    const ss = closedSessions().reverse(); const sets = ss.map(presentSet); const out = [];
    if (!ss.length) return out;
    eligible().forEach((m) => {
      let n = 0; while (n < ss.length && !sets[n].has(String(m.id))) n += 1;
      let last = null; for (let i = 0; i < ss.length; i += 1) if (sets[i].has(String(m.id))) { last = ss[i].data; break; }
      if (n > 0) out.push({ m, faltas: n, ultima: last, auto: !NO_AUTO.includes(S.norm(m.situacao)) });
    });
    return out.sort((a, b) => b.faltas - a.faltas || String(a.m.nome).localeCompare(String(b.m.nome), 'pt'));
  };

  /* ---------- feedback sonoro/vibração ---------- */
  let actx = null;
  const beep = (ok) => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(); const g = actx.createGain(); o.frequency.value = ok ? 880 : 220; g.gain.value = 0.08; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + (ok ? 0.12 : 0.3)); if (navigator.vibrate) navigator.vibrate(ok ? 60 : [120, 60, 120]); } catch (_) { /* sem áudio */ } };
  const hhmm = (ts) => { const d = new Date(ts); return `${S.pad(d.getHours())}:${S.pad(d.getMinutes())}`; };

  /* ---------- biometria (WebAuthn) ---------- */
  const b64u = { enc: (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), dec: (s) => { let t = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); } };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const bioSupported = () => !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext && location.hostname);
  const bioWhy = () => (!window.isSecureContext || !location.hostname ? 'A biometria exige HTTPS (GitHub Pages) ou localhost; não funciona com o ficheiro aberto directamente (file://).' : 'Este navegador/dispositivo não suporta biometria WebAuthn.');
  /** Converte a assinatura ECDSA DER (WebAuthn) para o formato r||s esperado pelo WebCrypto. */
  const derToRaw = (der, size = 32) => {
    let o = 2; if (der[1] & 0x80) o += der[1] & 0x7f;
    const read = () => { if (der[o++] !== 0x02) throw new Error('Assinatura mal formada.'); const len = der[o++]; let x = der.slice(o, o + len); o += len; while (x.length > size && x[0] === 0) x = x.slice(1); if (x.length > size) throw new Error('Assinatura mal formada.'); const out = new Uint8Array(size); out.set(x, size - x.length); return out; };
    const r = read(); const s = read(); return new Uint8Array([...r, ...s]);
  };
  const bioEnroll = async (m) => {
    if (!bioSupported()) throw new Error(bioWhy());
    const cred = await navigator.credentials.create({ publicKey: { rp: { name: 'Centro Monte Moriá', id: location.hostname }, user: { id: new TextEncoder().encode(String(m.id)), name: S.memberCode(m), displayName: clean(m.nome, 60) }, challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, timeout: 60000, attestation: 'none' } });
    const r = cred.response; const pub = r.getPublicKey && r.getPublicKey(); if (!pub) throw new Error('Este dispositivo não forneceu a chave pública necessária.');
    P().bio[String(m.id)] = { credId: b64u.enc(cred.rawId), pub: b64u.enc(pub), alg: r.getPublicKeyAlgorithm(), criado: S.today(), rp: location.hostname };
    S.save(`Biometria registada: ${m.nome}`);
  };
  /** Pede a verificação biométrica ao dispositivo e valida localmente a assinatura. Devolve o membro. */
  const bioVerify = async (expected) => {
    if (!bioSupported()) throw new Error(bioWhy());
    const rec0 = expected ? P().bio[String(expected.id)] : null; if (expected && !rec0) throw new Error('Este membro ainda não tem biometria registada.');
    if (!expected && !Object.keys(P().bio).length) throw new Error('Ainda não há biometrias registadas neste sistema.');
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const a = await navigator.credentials.get({ publicKey: { challenge, rpId: location.hostname, userVerification: 'required', timeout: 60000, allowCredentials: rec0 ? [{ type: 'public-key', id: b64u.dec(rec0.credId) }] : [] } });
    const resp = a.response; const cid = b64u.enc(a.rawId); const mid = Object.keys(P().bio).find((k) => P().bio[k].credId === cid);
    if (!mid) throw new Error('Esta biometria não está registada neste sistema.'); if (expected && String(expected.id) !== mid) throw new Error('A biometria não corresponde ao membro indicado.');
    const rec = P().bio[mid]; const cd = JSON.parse(new TextDecoder().decode(resp.clientDataJSON));
    if (cd.type !== 'webauthn.get' || cd.challenge !== b64u.enc(challenge) || cd.origin !== location.origin) throw new Error('Resposta biométrica inválida (desafio ou origem).');
    const ad = new Uint8Array(resp.authenticatorData); const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)));
    if (!same(ad.slice(0, 32), rpHash)) throw new Error('Resposta biométrica de outro site.'); if (!(ad[32] & 0x01) || !(ad[32] & 0x04)) throw new Error('A verificação biométrica não foi confirmada no dispositivo.');
    const cdHash = new Uint8Array(await crypto.subtle.digest('SHA-256', resp.clientDataJSON)); const signed = new Uint8Array([...ad, ...cdHash]); const pub = b64u.dec(rec.pub); const sig = new Uint8Array(resp.signature);
    const ok = rec.alg === -7 ? await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('spki', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), derToRaw(sig), signed)
      : await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, await crypto.subtle.importKey('spki', pub, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']), sig, signed);
    if (!ok) throw new Error('A assinatura biométrica não é válida.');
    const m = S.memberById(mid); if (!m) throw new Error('O membro desta biometria já não existe na base.'); return m;
  };

  /* ---------- câmara ---------- */
  let stopCam = null;
  const startCam = async (video, onCode) => {
    if (!('BarcodeDetector' in window)) throw new Error('Este navegador não lê códigos de barras pela câmara. Use o Chrome/Edge no telemóvel, ou um leitor USB/Bluetooth no campo «Nº / leitor».');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Câmara indisponível (é necessário HTTPS).');
    let formats = ['code_128', 'qr_code']; try { const sup = await BarcodeDetector.getSupportedFormats(); formats = formats.filter((f) => sup.includes(f)); } catch (_) { /* usa predefinição */ }
    if (!formats.length) throw new Error('A câmara deste dispositivo não suporta Code 128 nem QR.');
    const det = new BarcodeDetector({ formats }); const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    video.srcObject = stream; await video.play(); let stop = false; let last = ''; let lastT = 0;
    const end = () => { stop = true; stream.getTracks().forEach((t) => t.stop()); try { video.srcObject = null; } catch (_) { /* já removido */ } if (stopCam === end) stopCam = null; };
    const loop = async () => { if (stop) return; if (!video.isConnected) { end(); return; }
      try { const r = await det.detect(video); if (r.length) { const v = String(r[0].rawValue || ''); const now = Date.now(); if (v && (v !== last || now - lastT > 4000)) { last = v; lastT = now; onCode(v); } } } catch (_) { /* quadro sem código */ }
      setTimeout(loop, 220); };
    loop(); stopCam = end; return end;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && stopCam) stopCam(); });

  /* ---------- vista ---------- */
  const views = []; // {key,label,order,render(panel)}
  let inner = 'registar'; let curId = null; let metodo = 'numero'; let panelEl = null; let barEl = null;
  const cur = () => P().sessoes.find((s) => s.id === curId) || null;
  const autoPick = () => { if (cur()) return; const t = S.today(); const open = P().sessoes.filter((s) => !s.fechada).sort(byDate); curId = (open.filter((s) => s.data === t).pop() || open.pop() || {}).id || null; };
  const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[";\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCsv = (rows) => `\ufeff${rows.map((r) => r.map(csvCell).join(';')).join('\r\n')}`;

  const newSessionModal = (done) => {
    const p = P(); const now = new Date();
    const form = S.createForm([
      { key: 'data', label: 'Data', kind: 'date', required: true, value: S.today(), maxDate: S.today() },
      { key: 'hora', label: 'Hora (opcional)', kind: 'time', value: `${S.pad(now.getHours())}:${S.pad(now.getMinutes())}` },
      { key: 'tipo', label: 'Tipo de reunião', kind: 'select', required: true, options: p.tipos, value: p.tipos[0] },
    ]);
    const m = MMUI.modal({ title: 'Nova sessão de presenças', body: '', foot: '<button type="button" class="btn ghost" data-close>Cancelar</button><button type="button" class="btn gold" data-ok>Criar sessão</button>', size: 'narrow' });
    m.body.append(form.el);
    m.el.querySelector('[data-ok]').addEventListener('click', S.guard(() => {
      const r = form.read(); if (!r.ok) return; const v = r.values;
      const dup = p.sessoes.find((s) => s.data === v.data && s.tipo === v.tipo);
      if (dup) { form.setError('tipo', 'Já existe uma sessão deste tipo nesta data; foi seleccionada.'); curId = dup.id; m.close(); done(); return; }
      const s = { id: uid('s'), data: v.data, hora: v.hora || '', tipo: v.tipo, fechada: false, registos: [] }; p.sessoes.push(s); curId = s.id;
      if (S.save(`Presenças: sessão criada (${sessLabel(s)})`)) { m.close(); done(); }
    }));
  };

  /** Regista a presença; devolve {status:'ok'|'dup'|'bloqueado', m, ts}. */
  const checkIn = (m, via) => {
    const s = cur(); if (!s) throw new Error('Crie ou seleccione uma sessão antes de registar presenças.');
    if (s.fechada) throw new Error('A sessão está fechada. Reabra-a para registar presenças.');
    if (!S.canEdit()) throw new Error('Não tem permissão para registar presenças.');
    if (!S.isActive(m)) return { status: 'bloqueado', m };
    const prev = s.registos.find((r) => r.mid === String(m.id)); if (prev) return { status: 'dup', m, ts: prev.ts };
    const reg = { mid: String(m.id), ts: Date.now(), metodo: via }; s.registos.push(reg); S.save(); return { status: 'ok', m, ts: reg.ts };
  };

  const viewRegistar = (panel) => {
    autoPick(); const p = P(); const s = cur(); const ed = S.canEdit();
    const head = h('div', { class: 'sx-row' });
    const sel = h('select', { 'aria-label': 'Sessão em curso', class: 'sx-grow', on: { change: () => { curId = sel.value; stopCam && stopCam(); show('registar'); } } }, p.sessoes.slice().sort(byDate).reverse().slice(0, 40).map((x) => h('option', { value: x.id, selected: x.id === curId }, `${sessLabel(x)}${x.fechada ? ' (fechada)' : ''}`)));
    if (!p.sessoes.length) sel.append(h('option', { value: '' }, 'Sem sessões'));
    head.append(h('div', { class: 'sx-field sx-grow' }, h('label', null, 'Sessão'), sel), ed ? btn('+ Nova sessão', 'gold', () => newSessionModal(() => { stopCam && stopCam(); show('registar'); })) : null);
    const out = [card('Sessão de presenças', head)];
    if (!s) { out.push(notice(ed ? 'Crie uma sessão (data e tipo de reunião) para começar a registar presenças.' : 'Não há sessões abertas.', 'warn')); panel.replaceChildren(...out); return; }

    /* estatísticas */
    const stats = h('div', { class: 'sx-stats' }); const meter = h('progress', { class: 'sx-meter', max: 100, value: 0, 'aria-label': 'Percentagem de presentes' });
    const listEl = h('ul', { class: 'sx-list', 'aria-label': 'Últimas presenças' }); const result = h('div', { 'aria-live': 'assertive' });
    const paint = () => {
      const act = eligible(); const ids = presentSet(s); const pres = act.filter((m) => ids.has(String(m.id))).length; const outros = s.registos.length - pres; const pct = act.length ? Math.round((pres / act.length) * 100) : 0;
      const by = s.registos.reduce((a, r) => { a[r.metodo] = (a[r.metodo] || 0) + 1; return a; }, {});
      stats.replaceChildren(...[[s.registos.length, 'Presentes'], [act.length, 'Membros activos'], [`${pct}%`, 'Frequência'], [Object.entries(by).map(([k, v]) => `${k} ${v}`).join(' · ') || '—', 'Por método']].map(([v, l]) => h('div', { class: 'sx-stat' }, h('b', null, v), h('span', null, l))));
      meter.value = pct; if (outros > 0) meter.title = `${outros} presença(s) de membros fora do filtro de igreja`;
      listEl.replaceChildren(...s.registos.slice(-12).reverse().map((r) => { const m = S.memberById(r.mid); return h('li', { class: 'sx-item' }, h('span', { class: 'sx-badge' }, hhmm(r.ts)), h('span', { class: 'sx-grow' }, m ? m.nome : '(membro removido)'), h('span', { class: 'sx-badge' }, r.metodo), ed && !s.fechada ? btn('Remover', 'ghost', S.guard(async () => { if (await S.confirm(`Remover a presença de ${m ? m.nome : 'este membro'}?`, 'Remover')) { s.registos = s.registos.filter((x) => x !== r); S.save(); paint(); } }), { 'aria-label': `Remover presença de ${m ? m.nome : ''}` }) : null); }));
      if (!s.registos.length) listEl.replaceChildren(h('li', { class: 'sx-empty' }, 'Ainda sem presenças nesta sessão.'));
    };
    const showResult = (r, msg) => {
      beep(r.status === 'ok'); const cls = r.status === 'ok' ? '' : r.status === 'dup' ? ' sx-dup' : ' sx-bad'; const ph = S.photo(r.m);
      const text = r.status === 'ok' ? `Presença registada às ${hhmm(r.ts)}.` : r.status === 'dup' ? `Já estava registado(a) às ${hhmm(r.ts)}.` : `Membro com situação «${clean(r.m.situacao, 30)}»: não é possível registar.`;
      result.replaceChildren(h('div', { class: `sx-welcome${cls}`, role: 'status' }, ph ? h('img', { src: ph, alt: '' }) : h('div', { class: 'sx-avatar', 'aria-hidden': 'true' }, clean(r.m.nome, 40).split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()), h('div', null, h('strong', null, r.m.nome), `${text}${msg ? ` ${msg}` : ''}`)));
    };
    const showError = (msg, kind = 'err') => { beep(false); result.replaceChildren(h('div', { class: `sx-welcome ${kind === 'err' ? 'sx-bad' : 'sx-dup'}`, role: 'alert' }, h('div', null, h('strong', null, kind === 'err' ? 'Não registado' : 'Atenção'), msg))); };
    const doIn = (m, via) => { try { const r = checkIn(m, via); showResult(r); paint(); } catch (e) { showError(e.message); } };
    const byCode = (raw, via) => {
      const code = clean(raw, 40); if (!code) { showError('Escreva ou leia um código.'); return; } if (!/^[\w*\-./ ]{1,40}$/.test(code)) { showError('Código com caracteres inválidos.'); return; }
      const found = S.findByCode(code);
      if (!found.length) { showError(`Código «${code}» não encontrado. Confirme o número do cartão ou procure o membro pelo nome.`); return; }
      if (found.length === 1) { doIn(found[0], via); return; }
      result.replaceChildren(h('div', { class: 'sx-welcome sx-dup', role: 'group', 'aria-label': 'Vários membros com este número' }, h('div', { class: 'sx-grow' }, h('strong', null, `O número «${code}» está associado a ${found.length} membros. Escolha:`), h('div', { class: 'sx-row' }, found.slice(0, 6).map((m) => btn(`${m.nome}${m.igreja ? ` (${m.igreja})` : ''}`, 'ghost', () => doIn(m, via)))))));
    };

    /* métodos */
    const mTabs = h('div', { class: 'sx-tabs', role: 'tablist', 'aria-label': 'Método de registo' });
    const body = h('div');
    const methods = [['numero', 'Nº do cartão / leitor USB'], ['camara', 'Câmara (código de barras)'], ['bio', 'Biométrico'], ['nome', 'Por nome']];
    const draw = () => {
      stopCam && stopCam(); mTabs.replaceChildren(...methods.map(([k, l]) => h('button', { type: 'button', role: 'tab', class: 'sx-tab', 'aria-selected': String(k === metodo), on: { click: () => { metodo = k; draw(); } } }, l)));
      if (s.fechada || !ed) { body.replaceChildren(notice(s.fechada ? 'Sessão fechada. Reabra-a em «Sessões» para continuar a registar.' : 'Só pode consultar: não tem permissão para registar.', 'warn')); return; }
      if (metodo === 'numero') {
        const inp = h('input', { type: 'text', id: 'sx-scan', class: 'sx-scan', maxlength: 40, autocomplete: 'off', inputmode: 'text', 'aria-describedby': 'sx-scan-h', autofocus: true });
        const f = h('form', { class: 'sx-field', novalidate: true, on: { submit: (e) => { e.preventDefault(); byCode(inp.value, 'cartão'); inp.value = ''; inp.focus(); } } }, h('label', { for: 'sx-scan' }, 'Nº do cartão ou leia o código de barras'), h('div', { class: 'sx-row' }, h('div', { class: 'sx-grow' }, inp), h('button', { type: 'submit', class: 'btn gold' }, 'Registar')), h('small', { class: 'sx-help', id: 'sx-scan-h' }, 'Um leitor USB/Bluetooth escreve o código e prime Enter por si. Mantenha o cursor neste campo.'));
        body.replaceChildren(f); setTimeout(() => inp.focus(), 50);
      } else if (metodo === 'camara') {
        const video = h('video', { class: 'sx-video', playsinline: true, muted: true, 'aria-label': 'Imagem da câmara' }); const st = h('p', { class: 'sx-sub', 'aria-live': 'polite' }, 'Aponte o código de barras do verso do cartão para a câmara.');
        const go = btn('Iniciar câmara', 'gold', S.guard(async () => { go.disabled = true; try { await startCam(video, (v) => byCode(v, 'barras')); st.textContent = 'A ler… aponte o código ao centro da imagem.'; stopBtn.hidden = false; } catch (e) { go.disabled = false; showError(e.name === 'NotAllowedError' ? 'Permissão da câmara recusada. Autorize a câmara nas definições do navegador.' : e.message, 'warn'); } }));
        const stopBtn = btn('Parar câmara', 'ghost', () => { stopCam && stopCam(); go.disabled = false; stopBtn.hidden = true; st.textContent = 'Câmara parada.'; }); stopBtn.hidden = true;
        body.replaceChildren(st, video, h('div', { class: 'sx-row' }, go, stopBtn), 'BarcodeDetector' in window ? '' : notice('Este navegador não lê códigos pela câmara. Use o Chrome/Edge (Android/Windows/Mac) ou um leitor USB no método «Nº do cartão».', 'warn'));
      } else if (metodo === 'bio') {
        const sup = bioSupported(); const n = Object.keys(p.bio).length;
        body.replaceChildren(sup ? '' : notice(bioWhy(), 'warn'), h('p', { class: 'sx-sub' }, `Usa a impressão digital, o rosto ou o PIN do próprio dispositivo (passkey). ${n} membro(s) com biometria registada neste sistema. A biometria é guardada no dispositivo; no sistema fica apenas a chave pública.`),
          h('div', { class: 'sx-row' }, btn('Marcar presença com biometria', 'gold', S.guard(async () => { try { const m = await bioVerify(null); doIn(m, 'biometria'); } catch (e) { showError(e.name === 'NotAllowedError' ? 'Verificação cancelada ou expirou.' : e.message); } }), { disabled: !sup }),
            S.memberPicker({ label: 'Registar biometria de um membro (primeira vez)', onPick: S.guard(async (m) => { try { await bioEnroll(m); S.toast(`Biometria de ${m.nome} registada.`); viewRegistar(panel); } catch (e) { showError(e.name === 'NotAllowedError' ? 'Registo cancelado ou expirou.' : e.name === 'InvalidStateError' ? 'Este dispositivo já tem uma biometria registada para este membro.' : e.message); } }) })));
      } else {
        body.replaceChildren(S.memberPicker({ label: 'Procurar membro pelo nome', onlyActive: true, onPick: (m) => doIn(m, 'manual') }));
      }
    };
    out.push(h('div', { class: 'sx-stats-wrap' }, stats, meter));
    out.push(card('Registar presença', mTabs, body, result));
    out.push(card('Últimas presenças', listEl)); paint(); draw();
    panel.replaceChildren(...out);
  };

  const viewSessoes = (panel) => {
    const p = P(); const ed = S.canEdit(); const ad = S.isAdmin();
    const rows = p.sessoes.slice().sort(byDate).reverse().map((s) => {
      const act = eligible(); const ids = presentSet(s); const pres = act.filter((m) => ids.has(String(m.id))).length;
      return h('tr', null, h('td', null, S.fmtShort(s.data)), h('td', null, s.tipo), h('td', { class: 'sx-num' }, s.registos.length), h('td', { class: 'sx-num' }, act.length ? `${Math.round((pres / act.length) * 100)}%` : '—'), h('td', null, h('span', { class: `sx-badge ${s.fechada ? 'sx-badge-ok' : 'sx-badge-warn'}` }, s.fechada ? 'Fechada' : 'Aberta')),
        h('td', null, h('div', { class: 'sx-actions' }, btn('Abrir', 'ghost', () => { curId = s.id; metodo = 'numero'; show('registar'); }),
          btn('CSV', 'ghost', S.guard(() => { const rowsCsv = [['Nº', 'Nome', 'Igreja', 'Hora', 'Método'], ...s.registos.map((r) => { const m = S.memberById(r.mid) || {}; return [S.memberCode(m.id ? m : { id: r.mid }), m.nome || '(removido)', m.igreja || '', hhmm(r.ts), r.metodo]; })]; S.download(`presencas_${s.data}_${S.fileName(s.tipo)}.csv`, new Blob([toCsv(rowsCsv)], { type: 'text/csv;charset=utf-8' })); })),
          ed ? btn(s.fechada ? 'Reabrir' : 'Fechar', 'ghost', S.guard(async () => { if (!s.fechada && !(await S.confirm(`Fechar a sessão de ${sessLabel(s)}? Depois de fechada conta para as faltas e mensagens.`, 'Fechar'))) return; s.fechada = !s.fechada; if (S.save(`Presenças: sessão ${s.fechada ? 'fechada' : 'reaberta'} (${sessLabel(s)})`)) { S.toast(s.fechada ? 'Sessão fechada. Veja «Mensagens» para as ausências.' : 'Sessão reaberta.'); show('sessoes'); } })) : null,
          ad ? btn('Eliminar', 'ghost', S.guard(async () => { if (await S.confirm(`Eliminar a sessão ${sessLabel(s)} e as suas ${s.registos.length} presenças? Esta acção não pode ser desfeita.`, 'Eliminar')) { p.sessoes = p.sessoes.filter((x) => x !== s); if (curId === s.id) curId = null; if (S.save(`Presenças: sessão eliminada (${sessLabel(s)})`)) show('sessoes'); } })) : null)));
    });
    /* consulta por membro */
    const who = h('div', { 'aria-live': 'polite' });
    const picker = S.memberPicker({ label: 'Histórico de um membro', onPick: (m) => { const ss = closedSessions().reverse(); const hist = ss.slice(0, 12).map((x) => h('li', { class: 'sx-item' }, h('span', { class: 'sx-badge' }, S.fmtShort(x.data)), h('span', { class: 'sx-grow' }, x.tipo), presentSet(x).has(String(m.id)) ? h('span', { class: 'sx-badge sx-badge-ok' }, 'Presente') : h('span', { class: 'sx-badge sx-badge-err' }, 'Ausente')));
      const tot = ss.filter((x) => presentSet(x).has(String(m.id))).length; who.replaceChildren(h('p', { class: 'sx-sub' }, h('strong', null, m.nome), ` — ${tot} presença(s) em ${ss.length} sessão(ões) fechada(s).`), h('ul', { class: 'sx-list' }, hist.length ? hist : h('li', { class: 'sx-empty' }, 'Sem sessões fechadas.'))); } });
    panel.replaceChildren(card('Sessões de presenças', rows.length ? h('div', { class: 'sx-table-wrap' }, h('table', { class: 'sx-table' }, h('caption', { class: 'sr-only' }, 'Sessões'), h('thead', null, h('tr', null, ['Data', 'Tipo', 'Presentes', 'Freq.', 'Estado', ''].map((x, i) => h('th', { scope: 'col', class: i === 2 || i === 3 ? 'sx-num' : '' }, x)))), h('tbody', null, rows))) : h('p', { class: 'sx-empty' }, 'Ainda não há sessões.')), card('Histórico por membro', picker, who));
  };

  const viewConfig = (panel) => {
    const p = P(); const c = p.config; const ad = S.isAdmin();
    if (!ad) { panel.replaceChildren(notice('As definições de presenças estão reservadas ao administrador.')); return; }
    const igrejas = [...new Set(S.members().map((m) => clean(m.igreja, 60)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));
    const form = S.createForm([
      { key: 'limite', label: 'Faltas consecutivas para avisar', kind: 'number', required: true, min: 1, maxn: 10, value: c.limite, help: 'Gera mensagem ao atingir este número e, de novo, em múltiplos dele.' },
      { key: 'igreja', label: 'Considerar só a igreja/centro', kind: 'select', options: [['', 'Todas'], ...igrejas.map((i) => [i, i])], value: c.igreja },
      { key: 'tipos', label: 'Tipos de reunião (um por linha)', kind: 'textarea', rows: 5, max: 600, required: true, full: true, value: p.tipos.join('\n'), validate: (v) => { const l = v.split('\n').map((x) => clean(x, 40)).filter(Boolean); if (!l.length) return 'Indique pelo menos um tipo.'; if (l.length > 15) return 'Máximo de 15 tipos.'; return new Set(l.map(S.norm)).size !== l.length ? 'Há tipos repetidos.' : ''; } },
    ]);
    const contamBox = h('fieldset', { class: 'sx-note' }, h('legend', null, 'Tipos que contam para as faltas (nenhum marcado = todos)'));
    const cks = p.tipos.map((t) => { const cb = h('input', { type: 'checkbox', value: t, checked: c.contam.includes(t) }); contamBox.append(h('label', { class: 'sx-row' }, cb, t)); return cb; });
    panel.replaceChildren(card('Definições das presenças', form.el, contamBox, h('div', { class: 'sx-row' }, btn('Guardar definições', 'gold', S.guard(() => { const r = form.read(); if (!r.ok) return; const tipos = r.values.tipos.split('\n').map((x) => clean(x, 40)).filter(Boolean); c.limite = r.values.limite; c.igreja = r.values.igreja; p.tipos = tipos; c.contam = cks.filter((k) => k.checked).map((k) => k.value).filter((t) => tipos.includes(t)); if (S.save('Presenças: definições alteradas')) { S.toast('Definições guardadas.'); show('config'); } }))))
      , card('Biometrias registadas', h('ul', { class: 'sx-list' }, Object.keys(p.bio).length ? Object.entries(p.bio).map(([mid, b]) => { const m = S.memberById(mid); return h('li', { class: 'sx-item' }, h('span', { class: 'sx-grow' }, m ? m.nome : `(removido ${mid})`), h('span', { class: 'sx-badge' }, `desde ${S.fmtShort(b.criado)}`), btn('Remover', 'ghost', S.guard(async () => { if (await S.confirm(`Remover a biometria de ${m ? m.nome : mid}?`, 'Remover')) { delete p.bio[mid]; if (S.save('Presenças: biometria removida')) show('config'); } }))); }) : h('li', { class: 'sx-empty' }, 'Nenhuma biometria registada.'))));
  };

  const addView = (v) => { if (!views.some((x) => x.key === v.key)) views.push(v); views.sort((a, b) => a.order - b.order); };
  addView({ key: 'registar', label: 'Registar', order: 1, render: viewRegistar }); addView({ key: 'sessoes', label: 'Sessões', order: 2, render: viewSessoes }); addView({ key: 'config', label: 'Parâmetros', order: 9, render: viewConfig });
  const show = (key) => {
    inner = views.some((v) => v.key === key) ? key : 'registar'; stopCam && stopCam();
    if (barEl) barEl.replaceChildren(...views.map((v) => h('button', { type: 'button', role: 'tab', class: 'sx-tab', 'aria-selected': String(v.key === inner), on: { click: () => show(v.key) } }, v.label)));
    try { views.find((v) => v.key === inner).render(panelEl); } catch (e) { console.error(e); panelEl.replaceChildren(notice(`Erro: ${e.message}`, 'err')); }
  };
  const render = (root) => { barEl = h('div', { class: 'sx-tabs', role: 'tablist', 'aria-label': 'Presenças' }); panelEl = h('div', { class: 'sx-root' }); root.append(barEl, panelEl); show(inner); };

  S.registerTab({ key: 'presencas', label: 'Presenças', render });
  S.presencas = { P, views, addView, show: (k) => show(k || inner), sessLabel, closedSessions, eligible, streaks, presentSet, csv: toCsv, derToRaw, checkIn, setCur: (id) => { curId = id; }, hhmm };
})();
