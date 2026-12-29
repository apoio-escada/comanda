/* Comanda Eletrônica – app (frentista, caixa, líder, gerente). */
const VERSAO = '1.18.3'; // ao mudar, trocar também o CACHE do sw.js
const CFG = window.CONFIG || {};
const S = { token: null, user: null, posto: null, postos: [], produtos: [], equipe: [], naoLidas: 0, tela: '', desloc: 0, filtro: 'abertas', atual: null, lista: [] };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normPlaca = s => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const placaValida = p => /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normPlaca(p));
const fmtPlaca = p => { p = normPlaca(p); return /^[A-Z]{3}\d{4}$/.test(p) ? p.slice(0, 3) + '-' + p.slice(3) : p; };
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const num = s => { s = String(s ?? '').trim(); const n = parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isNaN(n) ? 0 : n; };
const brl = v => v === '' || v == null ? '' : 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const qtd = v => v === '' || v == null ? '' : String(v).replace('.', ',');
const hora = iso => iso ? String(iso).slice(11, 16) : '';
const dataBR = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const isoMs = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):?(\d\d)?/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : 0; };
const agoraMs = () => Date.now() + S.desloc;
const minDesde = iso => Math.max(0, Math.floor((agoraMs() - isoMs(iso)) / 60000));
const NIVEL = { FRENTISTA: 1, CAIXA: 2, LIDER: 3, GERENTE: 4, ADMIN: 5 };
const nivel = () => NIVEL[(S.user || {}).Perfil] || 0;
const ESCALAS = [['diario', 'Todos os dias'], ['par', 'Dias pares'], ['impar', 'Dias ímpares'], ['12x36', '12x36 (dia sim, dia não)'], ['6x1', '6x1 (6 dias e 1 folga)'], ['6x2', '6x2 (6 dias e 2 folgas)'], ['5x2', '5x2 (segunda a sexta)']];
const CICLO = { '12x36': [2, 1], '6x1': [7, 6], '6x2': [8, 6] };
const nomeEscala = t => ((ESCALAS.find(x => x[0] === (t || 'diario')) || ESCALAS[0])[1]).split(' (')[0];
function escalaNoDia(x, d) { const l = (x.Escalas || []).filter(e => !e.desde || e.desde <= d).sort((a, b) => (a.desde || '') < (b.desde || '') ? -1 : 1); return l[l.length - 1] || null; }
function trabalhaNoDia(x, d) {
  const e = escalaNoDia(x, d); if (!e) return true; const t = e.tipo || 'diario'; if (t === 'diario') return true;
  const dia = +d.slice(8, 10); if (t === 'par') return dia % 2 === 0; if (t === 'impar') return dia % 2 === 1;
  const ms = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, dia); if (t === '5x2') { const ds = new Date(ms).getUTCDay(); return ds >= 1 && ds <= 5; }
  const c = CICLO[t]; if (!c || !e.base) return true; const n = Math.round((ms - Date.UTC(+e.base.slice(0, 4), +e.base.slice(5, 7) - 1, +e.base.slice(8, 10))) / 864e5); return ((n % c[0]) + c[0]) % c[0] < c[1];
}
const NOME_PERFIL = { FRENTISTA: 'Frentista', CAIXA: 'Caixa', LIDER: 'Líder', GERENTE: 'Gerente', ADMIN: 'Administrador' };
const STATUS = { ENVIADA: ['Enviada', 'azul'], EM_ATENDIMENTO: ['Em atendimento', 'oleo'], PENDENTE: ['Pendente', 'alerta'], CONCLUIDA: ['Concluída', 'ok'], CANCELADA: ['Cancelada', ''] };
const ABERTOS = ['ENVIADA', 'EM_ATENDIMENTO', 'PENDENTE'];
const selo = s => { const x = STATUS[s] || [s, '']; return `<span class="selo ${x[1]}">${esc(x[0])}</span>`; };
const ls = (k, v) => { try { if (k === 'cmd_sessao' && window.LU && LU.painel) { if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || 'null'); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); return; }   /* dentro do painel do Banho a sessão é só daquela aba */
  if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };
const nCmd = n => '#' + String(n).padStart(3, '0');
function corTempo(c) {
  if (!ABERTOS.includes(c.Status)) return '';
  const m = minDesde(c.CriadoEm), p = S.posto || {};
  return m >= (p.AlertaVermelhoMin || 15) ? 'vermelho' : m >= (p.AlertaAmareloMin || 10) ? 'amarelo' : '';
}

/* ============ AVISOS E JANELAS ============ */
function toast(msg, tipo) {
  const t = document.createElement('div');
  t.className = 'toast' + (tipo ? ' ' + tipo : ''); t.setAttribute('role', tipo === 'erro' ? 'alert' : 'status'); t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('saindo'); setTimeout(() => t.remove(), 300); }, tipo === 'erro' ? 5000 : 2600);
}
function abrirModal(titulo, html, { aoFechar } = {}) {
  const fundo = document.createElement('div');
  fundo.className = 'modal-fundo';
  fundo.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><div class="modal-cab"><h2>${esc(titulo)}</h2><button class="btn-link fechar" aria-label="Fechar">×</button></div><div class="modal-corpo">${html}</div></div>`;
  document.body.appendChild(fundo);
  let fechado = false;
  const fechar = () => { if (fechado) return; fechado = true; fundo.remove(); document.removeEventListener('keydown', tecla); if (aoFechar) aoFechar(); };
  const tecla = e => { if (e.key === 'Escape') fechar(); };
  document.addEventListener('keydown', tecla);
  $('.fechar', fundo).onclick = fechar;
  fundo.addEventListener('click', e => { if (e.target === fundo) fechar(); });
  setTimeout(() => { const f = $('input,textarea,select', fundo); if (f) f.focus(); }, 30);
  return { el: fundo, fechar };
}
function perguntarTexto(titulo, rotulo, { obrig = true, valor = '', botao = 'Confirmar', area = true, numerico = false } = {}) {
  return new Promise(res => {
    let feito = false;
    const m = abrirModal(titulo, `<div class="campo"><label for="ptx">${esc(rotulo)}</label>${area ? `<textarea id="ptx" rows="3">${esc(valor)}</textarea>` : `<input id="ptx" type="text" ${numerico ? 'inputmode="numeric"' : ''} value="${esc(valor)}">`}</div>${area && temVoz() ? '<button class="btn btn-peq" id="ptMic" type="button">🎤 Falar</button>' : ''}<div class="botoes fim"><button class="btn" id="ptC">Cancelar</button><button class="btn btn-oleo" id="ptO">${esc(botao)}</button></div>`, { aoFechar: () => { if (!feito) res(null); } });
    const ok = () => { const v = $('#ptx', m.el).value.trim(); if (obrig && !v) return toast('Preencha o campo.', 'erro'); feito = true; m.fechar(); res(v); };
    $('#ptO', m.el).onclick = ok; $('#ptC', m.el).onclick = () => m.fechar();
    if ($('#ptMic', m.el)) $('#ptMic', m.el).onclick = () => ditar($('#ptx', m.el), $('#ptMic', m.el));
    if (!area) $('#ptx', m.el).onkeydown = e => { if (e.key === 'Enter') ok(); };
  });
}
function confirmar(msg, sim = 'Confirmar') {
  return new Promise(res => {
    let feito = false;
    const m = abrirModal('Confirme', `<p>${esc(msg)}</p><div class="botoes fim"><button class="btn" id="cfN">Cancelar</button><button class="btn btn-oleo" id="cfS">${esc(sim)}</button></div>`, { aoFechar: () => { if (!feito) res(false); } });
    $('#cfN', m.el).onclick = () => m.fechar();
    $('#cfS', m.el).onclick = () => { feito = true; m.fechar(); res(true); };
  });
}
async function ocupado(btn, fn) {
  if (btn.disabled) return; btn.disabled = true; btn.classList.add('carregando');
  try { await fn(); } catch (e) { toast(e.message || String(e), 'erro'); } finally { btn.disabled = false; btn.classList.remove('carregando'); }
}
async function copiarTexto(t, comanda, campo) {
  t = String(t ?? '');
  try { await navigator.clipboard.writeText(t); }
  catch (e) { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast('Copiado: ' + (t.length > 40 ? t.slice(0, 40) + '…' : t));
  if (comanda) { marcarCopiado(campo); copiaGuardar(comanda, campo); }
}
/* 1.17.0: as cópias vão juntas num pedido só (1,5 s depois da última), sem segurar a fila do servidor. */
const COP = { id: '', campos: [], t: 0 };
function copiaGuardar(id, campo) {
  if (COP.id && COP.id !== id) copiaEnviar(); COP.id = id; COP.campos.push(campo); clearTimeout(COP.t); COP.t = setTimeout(copiaEnviar, 1500);
  if (S.atual && S.atual.Id === id) (S.atual.Copias = S.atual.Copias || []).push({ h: '', u: S.user.Nome, c: campo });
}
function copiaEnviar() { clearTimeout(COP.t); const { id, campos } = COP; if (!id || !campos.length) return Promise.resolve(); COP.id = ''; COP.campos = []; return api('copiou', { id, campos, campo: campos[campos.length - 1] }).catch(() => {}); }
function marcarCopiado(campo) { $$(`[data-campo="${CSS.escape(campo)}"]`).forEach(b => b.classList.add('copiado')); }

/* ============ VOZ E CÂMERA ============ */
const temVoz = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
function ditar(campo, btn) {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return toast('Este aparelho não transcreve áudio. Use o microfone do teclado.', 'erro');
  const r = new R(); r.lang = 'pt-BR'; r.interimResults = false; r.maxAlternatives = 1;
  if (btn) { btn.classList.add('gravando'); btn.textContent = '🔴 Ouvindo…'; }
  const fim = () => { if (btn) { btn.classList.remove('gravando'); btn.textContent = '🎤 Falar'; } };
  r.onresult = e => { const t = e.results[0][0].transcript; campo.value = (campo.value ? campo.value.trim() + ' ' : '') + t; campo.dispatchEvent(new Event('input')); toast('Confira o texto antes de enviar.'); };
  r.onerror = e => { toast(e.error === 'not-allowed' ? 'Permita o uso do microfone.' : 'Não entendi. Tente de novo.', 'erro'); fim(); };
  r.onend = fim;
  try { r.start(); } catch (e) { fim(); }
}
function carregarScript(src) { return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Sem internet para o leitor.')); document.head.appendChild(s); }); }
function escanear() {
  return new Promise(res => {
    let parar = () => {}, feito = false;
    const m = abrirModal('Ler código de barras', '<div class="scan"><video id="scV" playsinline muted autoplay></video><p class="suave peq">Aponte a câmera para o código de barras do produto.</p></div>', { aoFechar: () => { parar(); if (!feito) res(null); } });
    const fim = c => { if (feito) return; feito = true; if (navigator.vibrate) navigator.vibrate(80); m.fechar(); res(String(c).trim()); };
    const video = $('#scV', m.el);
    (async () => {
      try {
        if ('BarcodeDetector' in window) {
          const formatos = await BarcodeDetector.getSupportedFormats();
          const det = new BarcodeDetector({ formats: formatos });
          const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          video.srcObject = st; await video.play();
          let vivo = true;
          parar = () => { vivo = false; st.getTracks().forEach(t => t.stop()); };
          const loop = async () => { if (!vivo) return; try { const r = await det.detect(video); if (r.length) return fim(r[0].rawValue); } catch (e) {} setTimeout(loop, 200); };
          loop();
        } else {
          await carregarScript('https://cdn.jsdelivr.net/npm/@zxing/library@0.19.1/umd/index.min.js');
          const leitor = new window.ZXing.BrowserMultiFormatReader();
          parar = () => { try { leitor.reset(); } catch (e) {} };
          leitor.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, r => { if (r) fim(r.getText()); });
        }
      } catch (e) { toast('Não consegui abrir a câmera: ' + (e.message || e), 'erro'); m.fechar(); }
    })();
  });
}

/* ============ SERVIDOR ============ */
async function api(acao, dados = {}) {
  let j;
  const corpo = { acao, token: S.token, posto: S.posto && S.posto.Codigo, ...dados };
  if (CFG.DEMO && window.DEMO) { await new Promise(ok => setTimeout(ok, 150)); j = window.DEMO.chamar(corpo); }
  else {
    if (!CFG.SERVIDOR || /COLE/.test(CFG.SERVIDOR)) throw new Error('Servidor não configurado: preencha o config.js.');
    let r;
    try { r = await fetch(CFG.SERVIDOR, { method: 'POST', body: JSON.stringify(corpo) }); }
    catch (e) { const er = new Error('Sem conexão com o servidor. Confira a internet e tente de novo.'); er.rede = true; marcarRede(false); throw er; }
    marcarRede(true);
    try { j = await r.json(); } catch (e) { throw new Error('O servidor respondeu de um jeito inesperado. Tente de novo.'); }
  }
  if (j.erro === 'SESSAO') { sair(true); throw new Error(j.msg || 'Sessão terminou.'); }
  if (j.erro === 'TROCAR_SENHA') { LU.trocarObrigatorio().then(() => iniciar()); throw new Error('Defina uma nova senha para continuar.'); }
  if (j.erro) throw new Error(j.erro);
  if (j.agora) S.desloc = isoMs(j.agora) - Date.now();
  if (typeof j.naoLidas === 'number') { S.naoLidas = j.naoLidas; marcarBadge(); }
  return j;
}
function salvarSessao() { ls('cmd_sessao', { token: S.token, user: S.user, posto: S.posto, postos: S.postos }); }
function sair(expirou) {
  S.token = null; S.user = null; ls('cmd_sessao', null); pararVigia();
  if (expirou) telaLogin('Sua sessão terminou. Entre de novo.'); else LU.sair();
}

/* ============ ESTRUTURA ============ */
function V(html) { $('#v').innerHTML = html; window.scrollTo(0, 0); }
/** 1.18.0 (José, 27/12): todos fazem comanda. Gerente e administrador sempre; caixa e líder seguem o liga/desliga de Ajustes › Posto (nasce ligado). */
function fazComanda() { const p = (S.user || {}).Perfil; return ['FRENTISTA', 'GERENTE', 'ADMIN'].includes(p) || ((p === 'LIDER' || p === 'CAIXA') && !(S.posto && S.posto.LiderComanda === false)); }
function abas() {
  const p = (S.user || {}).Perfil;
  if (p === 'FRENTISTA') { const n = (S.posto && S.posto.MaxRascunhos) || 2; return Array.from({ length: n }, (_, i) => ['c' + (i + 1), '📝', n > 2 ? 'Cmd ' + (i + 1) : 'Comanda ' + (i + 1)]).concat([['status', '📋', 'Status'], ['chat', '💬', 'Chat']]); }
  const l = [['fila', '🧾', 'Comandas']].concat(fazComanda() ? [['c1', '📝', 'Fazer']] : [], [['abast', '⛽', 'Abastecendo']], fazComanda() ? [['status', '📋', 'Minhas']] : []).concat([['chat', '💬', 'Chat']]);
  if (nivel() >= 3) l.push(['precos', '💲', 'Preços']);
  if (nivel() >= 3) l.push(['painel', '📊', 'Painel']);
  if (nivel() >= 3) l.push(['ajustes', '⚙️', 'Ajustes']);
  return l;
}
function montarTopo() {
  const t = $('#topo');
  if (!S.user) { t.innerHTML = '<div class="marca"><span class="logo">🧾</span><span class="txt"><b>Comanda</b><small>Postos Pichilau</small></span></div>'; $('#nav').innerHTML = ''; document.body.classList.remove('com-nav'); return; }
  t.innerHTML = `<div class="marca"><span class="logo">🧾</span><span class="txt"><b>Comanda</b><small>${esc(S.posto ? S.posto.Nome : '')}</small></span></div>
    ${S.postos.length > 1 ? `<select id="tPosto" aria-label="Posto">${S.postos.map(p => `<option value="${esc(p.Codigo)}"${S.posto && p.Codigo === S.posto.Codigo ? ' selected' : ''}>${esc(p.Nome)}</option>`).join('')}</select>` : '<span class="cresce"></span>'}
    <span id="rede" class="rede oculto"></span><button class="topo-btn" id="tApps" title="Outros apps" onclick="LU.menuApps()">▦</button><button class="topo-btn" id="tUser" title="Conta">${esc((S.user.Nome || '').split(' ')[0])} ▾</button>`;
  if ($('#tPosto')) $('#tPosto').onchange = e => { S.posto = S.postos.find(p => p.Codigo === e.target.value); S.lista = null; salvarSessao(); carregarInicio().then(() => ir(abas()[0][0])); };
  $('#tUser').onclick = menuConta;
  $('#nav').innerHTML = abas().map(([k, ic, n]) => `<button data-tela="${k}"><span class="ic">${ic}</span>${esc(n)}${k === 'chat' ? '<span class="badge oculto" id="bChat"></span>' : ''}${/^c\d$/.test(k) ? `<span class="ponto oculto" id="p${k}"></span>` : ''}</button>`).join('');
  $$('#nav button').forEach(b => { b.onclick = () => ir(b.dataset.tela); });
  document.body.classList.add('com-nav');
  marcarBadge(); marcarRascunhos(); marcarSaida(); if (!navigator.onLine) marcarRede(false);
}
function marcarBadge() { const b = $('#bChat'); if (!b) return; b.textContent = S.naoLidas > 9 ? '9+' : S.naoLidas; b.classList.toggle('oculto', !S.naoLidas); }
function marcarRascunhos() { ['c1', 'c2', 'c3', 'c4'].forEach(k => { const p = $('#p' + k); if (p) p.classList.toggle('oculto', !temConteudo(lerRasc(k))); }); }
function menuConta() {
  const m = abrirModal('Conta', `<p><b>${esc(S.user.Nome)}</b><br><span class="suave">${esc(NOME_PERFIL[S.user.Perfil])} · ${esc(S.user.Login)}</span></p><div class="botoes col">
    <button class="btn" id="mAvisos">🔔 Avisos e som neste aparelho</button>${nivel() >= 2 ? '<button class="btn" id="mCasa">⭐ Meus clientes da casa</button>' : ''}${nivel() >= 2 ? '<button class="btn" id="mImpr">🖨️ Impressão neste computador</button>' : ''}
    <button class="btn" id="mApps">▦ Outros apps</button><button class="btn" id="mSenha">Trocar meu PIN / senha</button><button class="btn" id="mSair">Sair (todos os apps)</button></div><p class="suave peq">Comanda v${VERSAO} de ${window.APP_DATA}</p>`);
  $('#mAvisos', m.el).onclick = () => { m.fechar(); configurarAvisos(); };
  if ($('#mCasa', m.el)) $('#mCasa', m.el).onclick = () => { m.fechar(); meusDaCasa(); };
  if ($('#mImpr', m.el)) $('#mImpr', m.el).onclick = () => { m.fechar(); configurarImpressao(); };
  $('#mSenha', m.el).onclick = () => { m.fechar(); LU.trocarSenha().then(ok => { if (ok) toast('Trocado.'); }); };
  $('#mApps', m.el).onclick = () => { m.fechar(); LU.menuApps(); };
  $('#mSair', m.el).onclick = () => { m.fechar(); sair(); };
}
function ir(tela) {
  S.tela = tela;
  $$('#nav button').forEach(b => b.classList.toggle('ativo', b.dataset.tela === tela));
  const f = { c1: () => telaComanda('c1'), c2: () => telaComanda('c2'), c3: () => telaComanda('c3'), c4: () => telaComanda('c4'), status: telaStatus, chat: telaChat, fila: telaFila, abast: telaAbast, painel: telaPainel, ajustes: telaAjustes, precos: telaPrecos }[tela];
  Promise.resolve(f && f()).catch(e => toast(e.message, 'erro'));
}

/* ============ LOGIN ============ */
/* 1.14.0: login único (código do colaborador + PIN/senha) – login-unico.js do Parciais */
async function telaLogin(msg) {
  S.token = null; S.user = null; montarTopo(); pararVigia();
  V('<div class="login"><h1>Comanda</h1><p class="suave">Entre com o seu código de colaborador.</p></div>');
  const s = msg ? await LU.expirou(msg) : await LU.entrar();
  S.token = s.tok; S.user = null; S.posto = null; S.postos = []; salvarSessao();
  await iniciar();
}
function esqueciSenha(login0, frent) {
  const m = abrirModal('Esqueci / primeiro acesso', `<div id="esq1"><div class="campo"><label for="eL">${frent ? 'Matrícula' : 'Usuário'}</label><input id="eL" ${frent ? 'inputmode="numeric"' : 'autocapitalize="off"'} value="${esc(login0 || '')}"></div>
    <div class="botoes fim"><button class="btn btn-oleo" id="ePed">Enviar código</button></div></div>
    <div id="esq2" class="oculto"><p id="eMsg" class="peq"></p>
    <div class="campo"><label for="eC">Código (6 números)</label><input id="eC" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
    <div class="campo"><label for="eN" id="eNl">Novo PIN (4 números) ou senha (mín. 6)</label><input id="eN" type="password" autocomplete="new-password"></div>
    <div class="campo"><label for="eN2">Repita</label><input id="eN2" type="password" autocomplete="new-password"></div>
    <div class="botoes fim"><button class="btn" id="eDeNovo">Pedir outro</button><button class="btn btn-oleo" id="eOk">Salvar</button></div></div>`);
  const pedir = e => ocupado(e.currentTarget, async () => {
    const login = $('#eL', m.el).value.trim(); if (!login) throw new Error('Informe ' + (frent ? 'a matrícula.' : 'o usuário.'));
    const j = await api('pedirCodigo', { login });
    $('#eMsg', m.el).textContent = j.msg; $('#esq1', m.el).classList.add('oculto'); $('#esq2', m.el).classList.remove('oculto');
    const f = j.perfil ? j.perfil === 'FRENTISTA' : frent;
    $('#eNl', m.el).textContent = f ? 'Novo PIN (4 números)' : 'Nova senha (mín. 6 caracteres)';
    ['#eN', '#eN2'].forEach(id => { const x = $(id, m.el); if (f) { x.setAttribute('inputmode', 'numeric'); x.maxLength = 4; } });
    $('#eC', m.el).focus();
  });
  $('#ePed', m.el).onclick = pedir;
  $('#eDeNovo', m.el).onclick = () => { $('#esq2', m.el).classList.add('oculto'); $('#esq1', m.el).classList.remove('oculto'); };
  $('#eOk', m.el).onclick = e => ocupado(e.currentTarget, async () => {
    const a = $('#eN', m.el).value, b = $('#eN2', m.el).value;
    if (a !== b) throw new Error('Os dois campos não são iguais.');
    await api('redefinirComCodigo', { login: $('#eL', m.el).value.trim(), codigo: $('#eC', m.el).value.trim(), nova: a });
    m.fechar(); toast('Pronto! Agora entre com ' + (a.length === 4 && /^\d+$/.test(a) ? 'o PIN novo.' : 'a senha nova.'));
    if ($('#lU')) { $('#lU').value = $('#eL', m.el).value.trim(); $('#lS').value = ''; $('#lS').focus(); }
  });
  setTimeout(() => $('#eL', m.el).focus(), 50);
}
function telaTrocarSenha(obrig) {
  const f = S.user.Perfil === 'FRENTISTA';
  const m = abrirModal(f ? 'Novo PIN' : 'Nova senha', `${obrig ? `<p>Primeiro acesso: defina ${f ? 'seu PIN de 4 números' : 'sua senha'}.</p>` : ''}
    <div class="campo"><label for="ts1">${f ? 'Novo PIN (4 números)' : 'Nova senha (mín. 6)'}</label><input id="ts1" type="password" ${f ? 'inputmode="numeric" maxlength="4" class="pin"' : ''}></div>
    <div class="campo"><label for="ts2">Repita</label><input id="ts2" type="password" ${f ? 'inputmode="numeric" maxlength="4" class="pin"' : ''}></div>
    <div class="botoes fim"><button class="btn btn-oleo" id="tsOk">Salvar</button></div>`, { aoFechar: () => { if (obrig && S.user && S.user.TrocarSenha === 'SIM') sair(); } });
  $('#tsOk', m.el).onclick = e => ocupado(e.currentTarget, async () => {
    const a = $('#ts1', m.el).value, b = $('#ts2', m.el).value;
    if (a !== b) throw new Error('Os dois campos não são iguais.');
    const j = await api('trocarSenha', { nova: a });
    S.user = j.usuario; salvarSessao(); m.fechar(); toast(f ? 'PIN salvo.' : 'Senha salva.');
    if (obrig) await iniciar();
  });
}
/** 1.15.0: produtos só vêm do servidor quando mudaram (prodVer); junto = dados da 1ª tela no mesmo pedido. */
async function carregarInicio(junto) {
  const pc = S.posto && S.posto.Codigo, guardados = pc && ls('cmd_prod_' + pc);
  const j = await api('inicio', { prodVer: guardados ? (ls('cmd_prodver_' + pc) || '') : '', junto: junto || [] });
  S.user = j.usuario; S.posto = j.posto; S.postos = j.postos; S.equipe = j.equipe || []; setTimeout(carregarEstoque, 1500);
  if (j.produtos) { S.produtos = j.produtos; ls('cmd_prod_' + S.posto.Codigo, S.produtos); ls('cmd_prodver_' + S.posto.Codigo, j.prodVer || ''); }
  else S.produtos = ls('cmd_prod_' + S.posto.Codigo) || S.produtos || [];
  ls('cmd_posto', S.posto.Codigo); ls('cmd_eq_' + S.posto.Codigo, S.equipe); salvarSessao();
  indexarProdutos();
  return j;
}
/** Promessa com os dados que o "inicio" traz para a 1ª tela (vale por 20 s); null = pedir ao servidor. */
function preCarregado(acao) {
  const p = S.pre; if (!p || p.acao !== acao || Date.now() - p.em > 20000) return null;
  S.pre = null; return p.p.catch(() => null);
}
const acaoDaTela = t => t === 'fila' ? 'fila' : t === 'status' ? 'minhas' : '';
function estTxt(x) { return x.Estoque === '' || x.Estoque == null ? '' : ' · estoque ' + qtd(x.Estoque); }
/** Saldo do estoque único vem depois, sem atrasar a abertura do app. */
let estCarregando = false;
async function carregarEstoque() { if (estCarregando || !S.produtos || !S.produtos.length) return; estCarregando = true;
  try { const j = await api('estoqueSaldo'); if (j && (j.produtosNovos || j.lote && S.prodEm !== j.lote.relEm && !S.produtos.some(p => String(p.PrecoEm || '').replace('T', ' ') >= j.lote.relEm))) { S.prodEm = j.lote.relEm; const n = await api('inicio', { prodVer: '' }); if (n.produtos) { S.produtos = n.produtos; ls('cmd_prod_' + S.posto.Codigo, n.produtos); ls('cmd_prodver_' + S.posto.Codigo, n.prodVer || ''); indexarProdutos(); } }   // 1.18.1: relatório novo no Parciais
    if (j && j.sd) { S.produtos.forEach(p => { p.Estoque = p.Codigo in j.sd ? j.sd[p.Codigo] : ''; }); } } catch (e) { } finally { estCarregando = false; } }
function indexarProdutos() { S.prodBar = {}; S.produtos.forEach(p => { p._n = norm(p.Nome + ' ' + p.Codigo); String(p.Barras || '').split(/[;,\s]+/).forEach(b => { if (b) S.prodBar[b] = p; }); }); }
const telaInicial = () => ls('cmd_tela_' + S.user.Login) && abas().some(a => a[0] === ls('cmd_tela_' + S.user.Login)) ? ls('cmd_tela_' + S.user.Login) : abas()[0][0];
/** O que pedir junto com o "inicio" para a 1ª tela abrir sem esperar outro pedido. */
const juntoDe = t => (!S.user || fazComanda() ? ['meusRascunhos'] : []).concat(t === 'fila' ? ['fila'] : t === 'status' ? ['minhas'] : []);   // sem usuário ainda: o servidor só devolve o que o perfil pode ver
async function iniciar() {
  montarTopo();
  // 1.15.0: com dados guardados no aparelho, abre na hora e atualiza por trás (antes esperava 2–3 pedidos ao servidor).
  const temCache = !!(S.user && S.posto && ls('cmd_prod_' + S.posto.Codigo));
  if (temCache) {
    S.produtos = ls('cmd_prod_' + S.posto.Codigo) || []; S.equipe = ls('cmd_eq_' + S.posto.Codigo) || S.equipe || []; indexarProdutos();
    const t = telaInicial(), pIni = carregarInicio(juntoDe(t)), ac = acaoDaTela(t);
    S.pre = ac ? { acao: ac, p: pIni.then(j => (j.junto || {})[ac] || null), em: Date.now() } : null;
    iniciarVigia();
    if (fazComanda()) { const k = await perguntarRascunho(); if (k && abas().some(a => a[0] === k)) { ir(k); return depoisDoInicio(pIni); } }
    ir(t);
    return depoisDoInicio(pIni);
  }
  V('<p class="vazio">Carregando…</p>');
  let j = null;
  try { j = await carregarInicio(juntoDe(S.user ? telaInicial() : 'fila')); }
  catch (e) { S.produtos = ls('cmd_prod_' + (S.posto || {}).Codigo) || []; indexarProdutos(); toast(e.message, 'erro');
    if (!S.user) { V(`<div class="login"><p>${esc(e.message)}</p><div class="botoes col"><button class="btn btn-oleo" onclick="iniciar()">Tentar de novo</button><button class="btn" onclick="LU.menuApps()">▦ Outros apps</button><button class="btn" onclick="sair()">Sair</button></div></div>`); return; } }
  montarTopo();
  iniciarVigia();
  const jj = (j && j.junto) || {};
  if (fazComanda()) recuperarRascunhos(jj.meusRascunhos);
  S.pre = jj.fila ? { acao: 'fila', p: Promise.resolve(jj.fila), em: Date.now() } : jj.minhas ? { acao: 'minhas', p: Promise.resolve(jj.minhas), em: Date.now() } : null;
  if (fazComanda()) { const k = await perguntarRascunho(); if (k && abas().some(a => a[0] === k)) return ir(k); }
  ir(telaInicial());
}
/** Depois de abrir com o que estava guardado: confere o servidor e acerta topo, menu e rascunhos. */
async function depoisDoInicio(pIni) {
  const antes = JSON.stringify([S.posto && S.posto.AtualizarSeg, S.user && S.user.Perfil]);
  let j; try { j = await pIni; } catch (e) { if (!e.rede) toast(e.message, 'erro'); return; }
  montarTopo(); $$('#nav button').forEach(b => b.classList.toggle('ativo', b.dataset.tela === S.tela));
  if (antes !== JSON.stringify([S.posto && S.posto.AtualizarSeg, S.user && S.user.Perfil])) iniciarVigia();
  if (fazComanda()) recuperarRascunhos((j.junto || {}).meusRascunhos);
}

/* ============ COMANDA (FRENTISTA) ============ */
const chaveRasc = k => `cmd_rasc_${S.user.Login}_${k}`;
const novoRasc = () => ({ placa: '', km: '', motorista: '', empresa: '', ab: [], ar: [], pr: [], obs: '', fotos: [], idLocal: Date.now().toString(36) + Math.random().toString(36).slice(2, 7) });
const lerRasc = k => { const r = S.user && ls(chaveRasc(k)); return r && r.ab ? r : novoRasc(); };
const temConteudo = r => !!(r && ((r.fotos || []).length || r.placa || r.km || r.motorista || r.empresa || r.ab.length || r.ar.length || r.pr.length || r.obs));
/** 1.18.0: preço de venda sempre com a data da última atualização; passou da validade do posto, aparece em alerta para conferir. */
const precoEmTxt = p => p && p.PrecoEm ? `atualizado ${dataBR(p.PrecoEm).slice(0, 5)} ${hora(p.PrecoEm)}` : 'sem data';
const precoVelho = p => p && p.Preco !== '' && p.Preco != null ? `<b class="preco-velho">${esc(brl(p.Preco))}</b><br><span class="peq preco-velho">⚠ ${precoEmTxt(p)}: confira</span>` : '<span class="suave peq">sem preço</span>';
const precoValido = p => p && p.Preco !== '' && p.Preco != null && p.PrecoEm && (agoraMs() - isoMs(p.PrecoEm)) / 3600000 <= ((S.posto || {}).PrecoValidadeHoras || 24);
function acharBico(n) {
  const p = S.posto || {}, alvo = String(n).trim().replace(/^0+/, '');
  const eq = b => String(b.bico).replace(/^0+/, '') === alvo;
  const c = (p.Bicos || []).find(eq); if (c) return { tipo: c.area === 'ARLA' || /ARLA/i.test(c.produto) ? 'ARLA' : 'COMB', bico: c.bico, produto: c.produto, lacrado: c.lacrado, motivo: c.motivo, preco: c.preco, ilha: c.ilha, area: c.area };
  const a = (p.BicosArla || []).find(eq); if (a) return { tipo: 'ARLA', bico: a.bico, produto: a.produto || 'ARLA 32' };
  return null;
}
function telaComanda(k) {
  ls('cmd_tela_' + S.user.Login, k);
  const r = lerRasc(k);
  const guardar = () => { ls(chaveRasc(k), r); marcarRascunhos(); agendarSyncRasc(k); };
  const modoP = (S.posto || {}).ModoComanda || 'AMBOS', nEsp = lerEspera().length;
  V(`<div class="cab"><h1>Comanda ${k.slice(1)}</h1><div class="botoes" style="margin:0">${nEsp ? `<button class="btn btn-peq" id="cEsp">⏸ Em espera (${nEsp})</button>` : ''}<button class="btn btn-peq" id="cLimpar">Limpar</button></div></div>
    ${modoP !== 'MANUAL' ? `<button class="btn btn-oleo largo grande" id="cAssist">📷 Preencher por foto (placa, bomba e produtos)</button><p class="suave peq" style="text-align:center;margin:.3rem 0 .6rem">${modoP === 'FOTO' ? 'Use as fotos; confira os dados abaixo antes de enviar.' : 'ou preencha digitando abaixo ✍️'}</p>` : ''}
    <div class="bloco"><h2>1. Bico</h2>
      <div class="linha-busca"><input id="cBico" inputmode="numeric" placeholder="Nº do bico" aria-label="Número do bico" class="bico-in"><button class="btn btn-oleo" id="cBicoOk">Adicionar bico</button></div>
      <p class="suave peq">Comece pelo nº do bico. Litros e valor são opcionais (use <b>+ litros</b> para somar no mesmo bico). O caixa e o líder já veem o bico em abastecimento.</p>
      <div id="cAb"></div>
      <div class="botoes"><button class="btn btn-peq" id="fBomba">⛽ Foto da bomba (opcional)</button></div>
      <div class="chips"><button class="chip" data-arlat="BALDE">ARLA balde<small>unidade</small></button><button class="chip" data-arlat="GRANEL">ARLA granel<small>litros</small></button></div>
      <div id="cAr"></div></div>
    <div class="bloco"><h2>2. Foto da frente (placa)</h2><p class="suave peq">Tire uma ou mais fotos da frente do veículo/carreta: o app tenta ler a placa (confira). Pode tirar outra se não ficar boa.</p>
      <div class="botoes"><button class="btn btn-oleo" id="fPlaca">🚗 Tirar foto da frente</button></div><div class="fotos-mini" id="fMini"></div></div>
    <div class="bloco"><h2>3. Dados do cliente</h2><div class="campos">
      <div class="campo"><label for="cPlaca">Placa</label><input id="cPlaca" class="placa-in" autocapitalize="characters" maxlength="8" value="${esc(fmtPlaca(r.placa))}" placeholder="ABC1D23"></div>
      <div class="campo"><label for="cKm">KM</label><input id="cKm" inputmode="numeric" value="${esc(r.km)}"></div>
      <div class="campo"><label for="cMot">Motorista</label><input id="cMot" autocapitalize="words" value="${esc(r.motorista)}"></div>
      <div class="campo"><label for="cEmp">Empresa (se houver)</label><input id="cEmp" autocomplete="off" value="${esc(r.empresa)}"></div>
    </div><div id="cSug"></div></div>
    ${avisoPix()}
    <div class="bloco"><h2>Produtos</h2>
      <div class="linha-busca"><input id="cBusca" type="search" placeholder="Nome, código ou código de barras" autocomplete="off"><button class="btn" id="cScan" aria-label="Ler código de barras">📷</button></div>
      <div id="cRes"></div><div id="cPr"></div></div>
    <div class="bloco"><h2>Observação</h2><textarea id="cObs" rows="3" placeholder="Ex.: cliente pediu nota com KM">${esc(r.obs)}</textarea>${temVoz() ? '<button class="btn btn-peq" id="cMic" type="button">🎤 Falar</button>' : ''}</div>
    <button class="btn btn-oleo largo grande" id="cEnviar">Enviar comanda</button>`);
  const vinc = (id, campo, f) => { $(id).oninput = e => { r[campo] = f ? f(e.target.value) : e.target.value; guardar(); }; };
  vinc('#cKm', 'km', v => v.replace(/\D/g, '')); vinc('#cMot', 'motorista'); vinc('#cObs', 'obs');
  $('#cPlaca').oninput = e => { const v = normPlaca(e.target.value); r.placa = v; guardar(); if (placaValida(v)) buscarSug({ placa: v }); };
  $('#cPlaca').onblur = e => { e.target.value = fmtPlaca(r.placa); };
  let tm;
  $('#cEmp').oninput = e => { r.empresa = e.target.value; guardar(); clearTimeout(tm); const q = e.target.value.trim(); if (q.length >= 3) tm = setTimeout(() => buscarSug({ q }), 600); else $('#cSug').innerHTML = ''; };
  async function buscarSug(q) {
    try {
      const j = await api('sugerir', q);
      const l = j.lista || [];
      $('#cSug').innerHTML = l.length ? `<p class="peq suave" style="margin:.6rem 0 .2rem">${q.placa ? 'Esta placa já veio antes. Cliente sugerido:' : 'Clientes parecidos:'}</p><div class="resultados">${l.map((c, i) => `<button data-s="${i}"><span><b>${esc(c.Empresa || c.Nome)}</b>${c.Empresa && c.Nome && c.Empresa !== c.Nome ? `<br><span class="suave peq">${esc(c.Nome)}</span>` : ''}</span><span class="suave peq">${esc(c.motivo || '')}</span></button>`).join('')}</div>` : '';
      $$('#cSug [data-s]').forEach(b => { b.onclick = () => { const c = l[+b.dataset.s]; r.empresa = c.Empresa || c.Nome; $('#cEmp').value = r.empresa; $('#cSug').innerHTML = ''; guardar(); }; });
    } catch (e) { /* sugestão é opcional */ }
  }
  // bicos (combustível): agrupa por bico, várias linhas de litros
  const desenharAb = () => {
    const grupos = [];
    r.ab.forEach((a, i) => { let g = grupos.find(x => x.bico === a.bico); if (!g) grupos.push(g = { bico: a.bico, produto: a.produto, idx: [] }); g.idx.push(i); });
    $('#cAb').innerHTML = grupos.map(g => `<div class="item"><div class="item-cab"><span class="bico-num">${esc(g.bico)}</span><b>${esc(g.produto || 'Bico ' + g.bico)}</b></div>
      ${g.idx.map((i, n) => `${S.equipe.some(x => x.Perfil === 'FRENTISTA' && x.Login !== S.user.Login) ? `<label class="peq vend-ab">De quem: <select data-abvd="${i}">${opcoesVendedor(r.ab[i].vendedor)}</select></label>` : ''}<div class="dupla linha-ab"><label>${n ? '+ Litros' : 'Litros'}<input data-abl="${i}" inputmode="decimal" value="${esc(qtd(r.ab[i].litros))}"></label><label>Valor R$<span class="com-x"><input data-abv="${i}" inputmode="decimal" value="${esc(qtd(r.ab[i].valor))}"><button class="btn-link rm" data-rmab="${i}" aria-label="Remover">×</button></span></label></div>`).join('')}
      ${(() => { const bc = acharBico(g.bico) || {}; return (bc.ilha ? `<p class="peq suave">${bc.area === 'DIESEL' ? 'Diesel' : bc.area === 'ARLA' ? 'ARLA' : 'Ciclo Otto'} · ilha ${esc(bc.ilha)}</p>` : '') + precoLinha(g.produto, bc.preco); })()}<button class="btn btn-peq" data-mais-ab="${esc(g.bico)}">+ litros neste bico</button></div>`).join('');
    $$('[data-rmab]').forEach(b => { b.onclick = () => { r.ab.splice(+b.dataset.rmab, 1); guardar(); desenharAb(); }; });
    $$('[data-abl]').forEach(x => { x.oninput = () => { r.ab[+x.dataset.abl].litros = x.value; guardar(); }; });
    $$('[data-abv]').forEach(x => { x.oninput = () => { r.ab[+x.dataset.abv].valor = x.value; guardar(); }; });
    $$('[data-abvd]').forEach(x => { x.onchange = () => { r.ab[+x.dataset.abvd].vendedor = x.value; guardar(); if (x.value) toast('O outro frentista também vê esta comanda e pode adicionar abastecimento.'); }; });
    $$('[data-mais-ab]').forEach(b => { b.onclick = () => { const g = r.ab.find(a => a.bico === b.dataset.maisAb); const pos = r.ab.map(a => a.bico).lastIndexOf(g.bico) + 1; r.ab.splice(pos, 0, { bico: g.bico, produto: g.produto, litros: '', valor: '' }); guardar(); desenharAb(); const el = $(`[data-abl="${pos}"]`); if (el) el.focus(); }; });
  };
  const addBico = () => {
    const v = $('#cBico').value.trim(); if (!v) return toast('Digite o número do bico.', 'erro');
    const b = acharBico(v);
    if (!b) { toast(`Bico ${v} não cadastrado. Peça ao líder para cadastrar em Ajustes.`, 'erro'); return; }
    if (b.lacrado) { toast(`Bico ${b.bico} está LACRADO${b.motivo ? ': ' + b.motivo : ''}. Use outro bico.`, 'erro'); return; }
    $('#cBico').value = '';
    if (b.tipo === 'ARLA') { r.ar.push({ tipo: 'BICO', bico: b.bico, produto: b.produto, qtd: '', valor: '' }); guardar(); desenharAr(); const el = $(`[data-arq="${r.ar.length - 1}"]`); if (el) el.focus(); return; }
    r.ab.push({ bico: b.bico, produto: b.produto, litros: '', valor: '' }); guardar(); desenharAb(); const el = $(`[data-abl="${r.ab.length - 1}"]`); if (el) el.focus();
  };
  $('#cBicoOk').onclick = addBico;
  $('#cBico').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addBico(); } };
  // ARLA
  const desenharAr = () => {
    $('#cAr').innerHTML = r.ar.map((a, i) => `<div class="item"><div class="item-cab">${a.tipo === 'BICO' ? `<span class="bico-num">${esc(a.bico)}</span><b>${esc(a.produto || 'ARLA')}</b>` : `<b>ARLA ${a.tipo === 'BALDE' ? 'balde' : 'granel'}</b>`}<button class="btn-link rm" data-rmar="${i}" aria-label="Remover">×</button></div>
      <div class="dupla"><label>${a.tipo === 'BALDE' ? 'Quantidade (un)' : 'Litros'}<input data-arq="${i}" inputmode="decimal" value="${esc(qtd(a.qtd))}"></label><label>Valor R$<input data-arv="${i}" inputmode="decimal" value="${esc(qtd(a.valor))}"></label></div></div>`).join('');
    $$('[data-rmar]').forEach(b => { b.onclick = () => { r.ar.splice(+b.dataset.rmar, 1); guardar(); desenharAr(); }; });
    $$('[data-arq]').forEach(x => { x.oninput = () => { r.ar[+x.dataset.arq].qtd = x.value; guardar(); }; });
    $$('[data-arv]').forEach(x => { x.oninput = () => { r.ar[+x.dataset.arv].valor = x.value; guardar(); }; });
  };
  $$('[data-arlat]').forEach(b => { b.onclick = () => { r.ar.push({ tipo: b.dataset.arlat, bico: '', qtd: b.dataset.arlat === 'BALDE' ? '1' : '', valor: '' }); guardar(); desenharAr(); }; });
  // produtos
  const opVend = sel => `<option value="">Minha venda</option>${S.equipe.filter(x => x.Login !== S.user.Login).map(x => `<option value="${esc(x.Login)}"${x.Login === sel ? ' selected' : ''}>${esc(x.Nome)} (${esc(NOME_PERFIL[x.Perfil] || '')})</option>`).join('')}`;
  const desenharPr = () => {
    $('#cPr').innerHTML = r.pr.map((x, i) => {
      const cad = S.produtos.find(p => p.Codigo === x.codigo), ok = precoValido(cad);
      return `<div class="item"><div class="item-cab"><span><b>${esc(x.nome)}</b><br><span class="suave peq">cód. ${esc(x.codigo || '—')}</span></span><button class="btn-link rm" data-rmpr="${i}" aria-label="Remover">×</button></div>
      <div class="dupla"><label>Quantidade<span class="passo"><button type="button" data-menos="${i}">−</button><input data-prq="${i}" inputmode="decimal" value="${esc(qtd(x.qtd))}"><button type="button" data-mais="${i}">+</button></span></label>
      <label>Preço un.${ok ? `<span class="preco">${esc(brl(cad.Preco))}<small>atualizado ${dataBR(cad.PrecoEm).slice(0, 5)} ${hora(cad.PrecoEm)}</small></span>` : `<input data-prp="${i}" inputmode="decimal" placeholder="${cad && cad.Preco ? 'desatualizado – digite' : 'digite o preço'}" value="${esc(x.precoDigitado ? qtd(x.preco) : '')}">${cad && cad.Preco ? `<small class="preco-velho">último: ${esc(brl(cad.Preco))} · ${precoEmTxt(cad)}</small>` : ''}`}</label></div>
      <label>De quem é a venda<select data-prv="${i}">${opcoesVendedor(x.vendedor)}</select></label>
      ${num(x.qtd) > 1 && !x.vendedor ? `<button class="btn-link peq" data-div="${i}">Dividir com outro vendedor</button>` : ''}</div>`;
    }).join('');
    $$('[data-rmpr]').forEach(b => { b.onclick = () => { r.pr.splice(+b.dataset.rmpr, 1); guardar(); desenharPr(); }; });
    $$('[data-prq]').forEach(x => { x.oninput = () => { r.pr[+x.dataset.prq].qtd = x.value; guardar(); }; x.onchange = desenharPr; });
    $$('[data-prp]').forEach(x => { x.oninput = () => { const it = r.pr[+x.dataset.prp]; it.preco = x.value; it.precoDigitado = !!x.value; it.precoEm = ''; guardar(); }; });
    $$('[data-menos]').forEach(b => { b.onclick = () => { const it = r.pr[+b.dataset.menos]; it.qtd = String(Math.max(1, num(it.qtd) - 1)); guardar(); desenharPr(); }; });
    $$('[data-mais]').forEach(b => { b.onclick = () => { const it = r.pr[+b.dataset.mais]; it.qtd = String(num(it.qtd) + 1); guardar(); desenharPr(); }; });
    $$('[data-prv]').forEach(x => { x.onchange = () => { r.pr[+x.dataset.prv].vendedor = x.value; guardar(); }; });
    $$('[data-div]').forEach(b => { b.onclick = async () => { const i = +b.dataset.div, it = r.pr[i]; const d = await dividirVenda(it.qtd, 'un'); if (!d) return; it.qtd = String(d.resto); it.vendedor = ''; r.pr.splice(i + 1, 0, { ...it, qtd: String(d.qtd), vendedor: d.vendedor }); guardar(); desenharPr(); }; });
  };
  const addProd = pr => {
    const ok = precoValido(pr);
    const ja = r.pr.find(x => x.codigo === pr.Codigo && !x.vendedor); if (ja) ja.qtd = String(num(ja.qtd) + 1);
    else r.pr.push({ codigo: pr.Codigo, nome: pr.Nome, barras: String(pr.Barras || '').split(/[;,\s]+/)[0] || '', qtd: '1', vendedor: '', preco: ok ? pr.Preco : '', precoEm: ok ? pr.PrecoEm : '', precoDigitado: false });
    guardar(); desenharPr();
  };
  const busca = $('#cBusca');
  const mostrar = () => {
    const q = norm(busca.value);
    if (q.length < 2) { $('#cRes').innerHTML = ''; return []; }
    const l = S.produtos.filter(x => x._n.includes(q) || String(x.Barras || '').includes(busca.value.trim())).slice(0, 8);
    $('#cRes').innerHTML = l.length ? `<div class="resultados">${l.map((x, i) => `<button data-i="${i}"><span><b>${esc(x.Nome)}</b><br><span class="suave peq">${esc(x.Codigo)}${estTxt(x)}</span></span><span class="r">${precoValido(x) ? `<b>${esc(brl(x.Preco))}</b><br><span class="suave peq">${precoEmTxt(x)}</span>` : precoVelho(x)}</span></button>`).join('')}</div>` : `<p class="suave peq">Não achei no cadastro. <button class="btn-link" id="cAvulso">Adicionar "${esc(busca.value.trim())}" assim mesmo</button></p>`;
    $$('#cRes [data-i]').forEach(b => { b.onclick = () => { addProd(l[+b.dataset.i]); busca.value = ''; $('#cRes').innerHTML = ''; }; });
    if ($('#cAvulso')) $('#cAvulso').onclick = () => { r.pr.push({ codigo: '', nome: busca.value.trim(), barras: '', qtd: '1', vendedor: '', preco: '', precoDigitado: false }); busca.value = ''; $('#cRes').innerHTML = ''; guardar(); desenharPr(); };
    return l;
  };
  busca.oninput = mostrar;
  busca.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); const v = busca.value.trim(); const ex = S.prodBar[v] || S.produtos.find(x => x.Codigo === v); if (ex) { addProd(ex); busca.value = ''; $('#cRes').innerHTML = ''; } else mostrar(); };
  $('#cScan').onclick = async () => { const cod = await escanear(); if (!cod) return; const ex = S.prodBar[cod] || S.produtos.find(x => x.Codigo === cod); if (ex) { addProd(ex); toast(ex.Nome + ' adicionado.'); } else { busca.value = cod; mostrar(); toast('Código ' + cod + ' não está no cadastro.', 'erro'); } };
  if ($('#cMic')) $('#cMic').onclick = () => ditar($('#cObs'), $('#cMic'));
  r.fotos = r.fotos || [];
  const desenharFotos = () => { $('#fMini').innerHTML = r.fotos.map((f, i) => `<span class="foto-mini"><img src="${f.dados}" alt="${f.tipo}"><small>${f.tipo === 'PLACA' ? 'placa' : 'bomba'}</small><button class="btn-link rm" data-rmf="${i}" aria-label="Remover foto">×</button></span>`).join(''); $$('[data-rmf]').forEach(b => { b.onclick = () => { r.fotos.splice(+b.dataset.rmf, 1); guardar(); desenharFotos(); }; }); };
  $('#fPlaca').onclick = () => tirarFoto(async (img, mini) => {
    if (r.fotos.length >= 8) return toast('Máximo de 8 fotos.', 'erro');
    r.fotos.push({ tipo: 'PLACA', dados: mini, idLocal: idFoto() }); guardar(); desenharFotos();
    if (placaValida(r.placa)) return toast('Foto guardada. Placa já preenchida: ' + fmtPlaca(r.placa) + '.');
    toast('Lendo a placa…');
    const t = await lerTexto(img, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-');
    const m = normPlaca(t).match(/[A-Z]{3}[0-9][A-Z0-9][0-9]{2}/);
    if (m) { r.placa = m[0]; $('#cPlaca').value = fmtPlaca(m[0]); guardar(); toast('Placa lida: ' + fmtPlaca(m[0]) + ' – confira.'); buscarSug({ placa: m[0] }); }
    else toast('Não consegui ler a placa. Tire outra foto ou digite.', 'erro');
  });
  $('#fBomba').onclick = () => tirarFoto(async (img, mini) => {
    if (r.fotos.length >= 8) return toast('Máximo de 8 fotos.', 'erro');
    r.fotos.push({ tipo: 'BOMBA', dados: mini, idLocal: idFoto() }); guardar(); desenharFotos();
    toast('Lendo a bomba…');
    const t = await lerTexto(img, '0123456789.,');
    const nums = (t.match(/\d{1,5}[.,]\d{1,3}/g) || []).map(x => x.replace('.', ',')).filter((x, i, l) => l.indexOf(x) === i).slice(0, 6);
    const m = abrirModal('Dados da bomba', `<img src="${mini}" class="foto-grande" alt="Foto da bomba"><p class="peq">${nums.length ? 'Números encontrados: <b>' + nums.join(' · ') + '</b>. Confira e corrija.' : 'Não consegui ler os números. Digite.'}</p>
      <div class="campos"><div class="campo"><label for="bbB">Bico</label><input id="bbB" inputmode="numeric"></div><div class="campo"><label for="bbL">Litros</label><input id="bbL" inputmode="decimal" value="${esc(nums.find(x => /,\d{3}$/.test(x)) || nums[1] || '')}"></div><div class="campo"><label for="bbV">Valor R$</label><input id="bbV" inputmode="decimal" value="${esc(nums.find(x => /,\d{2}$/.test(x)) || nums[0] || '')}"></div></div>
      <div class="botoes fim"><button class="btn btn-oleo" id="bbOk">Adicionar abastecimento</button></div>`);
    $('#bbOk', m.el).onclick = () => { const b = acharBico($('#bbB', m.el).value); if (!b) return toast('Bico não cadastrado.', 'erro'); if (b.lacrado) return toast('Bico ' + b.bico + ' LACRADO.', 'erro'); const it = { bico: b.bico, produto: b.produto, litros: $('#bbL', m.el).value, valor: $('#bbV', m.el).value }; if (b.tipo === 'ARLA') r.ar.push({ tipo: 'BICO', bico: b.bico, produto: b.produto, qtd: it.litros, valor: it.valor }); else r.ab.push(it); guardar(); m.fechar(); desenharAb(); desenharAr(); };
  });
  desenharFotos();
  $$('[data-modo]').forEach(b => { b.onclick = () => { ls('cmd_modo_comanda', b.dataset.modo); telaComanda(k); }; });
  if ($('#cEsp')) $('#cEsp').onclick = () => abrirEspera(k);
  if ($('#cAssist')) $('#cAssist').onclick = () => assistenteFoto(r, guardar, () => telaComanda(k));
  $('#cLimpar').onclick = async () => { if (temConteudo(r) && !await confirmar('Apagar o que foi preenchido nesta comanda?', 'Limpar')) return; ls(chaveRasc(k), null); marcarRascunhos(); apagarRascServ(k); telaComanda(k); };
  $('#cEnviar').onclick = e => ocupado(e.currentTarget, async () => {
    if (!r.placa && !r.empresa.trim() && !r.motorista.trim()) throw new Error('Informe a placa (ou motorista/empresa).');
    if (r.placa && !placaValida(r.placa) && !await confirmar(`A placa "${r.placa}" parece incompleta. Enviar assim?`, 'Enviar')) return;
    if (!r.ab.length && !r.ar.length && !r.pr.length) throw new Error('Adicione um bico, ARLA ou produto.');
    const corpo = { idLocal: r.idLocal, slot: k, dados: { placa: r.placa, km: r.km, motorista: r.motorista, empresa: r.empresa, abastecimentos: r.ab, arla: r.ar, produtos: r.pr, obs: r.obs, fotos: (r.fotos || []).map(f => ({ tipo: f.tipo, dados: f.dados })) } };
    let j;
    try { j = await api('criarComanda', corpo); }
    catch (e) {
      if (!e.rede) throw e;
      porNaSaida(corpo); ls(chaveRasc(k), null); marcarRascunhos(); clearTimeout(SYNC_T[k]);
      toast('Sem internet: a comanda ficou guardada e sobe sozinha quando a conexão voltar.', 'erro');
      return ir('status');
    }
    ls(chaveRasc(k), null); marcarRascunhos(); clearTimeout(SYNC_T[k]);
    toast(`Comanda ${nCmd(j.comanda.Numero)} enviada${j.impressao && j.impressao.ok ? ' e impressa no balcão' : ''}.`);
    if (j.impressao && j.impressao.erro) toast(j.impressao.erro, 'erro');
    ir('status');
  });
  desenharAb(); desenharAr(); desenharPr();
}

/* ============ STATUS (FRENTISTA) ============ */
async function telaStatus() {
  ls('cmd_tela_' + S.user.Login, 'status');
  V('<p class="vazio">Atualizando…</p>');
  let j, semRede = false;
  try { const pp = preCarregado('minhas'); j = (pp && await pp) || await api('minhas'); ls('cmd_minhas_' + S.user.Login, j.lista); }
  catch (e) { if (!e.rede) throw e; semRede = true; j = { lista: ls('cmd_minhas_' + S.user.Login) || [] }; }
  if (j.posto) S.posto = j.posto;
  const l = j.lista.sort((a, b) => (ABERTOS.includes(b.Status) - ABERTOS.includes(a.Status)) || (ABERTOS.includes(a.Status) ? a.CriadoEm.localeCompare(b.CriadoEm) : b.CriadoEm.localeCompare(a.CriadoEm)));
  const cont = s => l.filter(c => s.includes(c.Status)).length;
  const saida = lerSaida(), abs = j.abertas || [];
  V(`<div class="cab"><h1>Minhas comandas</h1><button class="btn btn-peq" id="sAt">↻ Atualizar</button></div>
    ${saida.length ? `<div class="bloco aguardando"><div class="cab"><h2>📤 Aguardando internet (${saida.length})</h2><button class="btn btn-peq btn-oleo" id="sEnv">Enviar agora</button></div>
      ${saida.map(x => `<div class="card amarelo"><b>${x.dados.placa ? esc(fmtPlaca(x.dados.placa)) : 'sem placa'}</b> <span class="selo oleo">⏳ não chegou ao caixa</span><br><span class="peq suave">feita ${new Date(x.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${x.dados.abastecimentos.length} abast. · ${x.dados.produtos.length} prod. · ${x.tent ? x.tent + ' tentativa(s), última ' + new Date(x.ult).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'aguardando conexão'}</span></div>`).join('')}
      <p class="peq suave">Sobe sozinha quando a internet voltar (Wi-Fi ou dados). Não feche sem internet por muito tempo.</p></div>` : ''}
    <div class="kpis">${kpi('Aguardando', cont(['ENVIADA']))}${kpi('Em atendimento', cont(['EM_ATENDIMENTO']))}${kpi('Pendentes', cont(['PENDENTE']))}${kpi('Concluídas hoje', cont(['CONCLUIDA']))}</div>
    ${semRede ? '<p class="aviso-pend">📵 Sem internet: mostrando a última lista salva.</p>' : ''}<p class="suave peq">Atualizado às ${hora(new Date(agoraMs()).toISOString())}. A lista atualiza quando você toca em Atualizar ou muda de aba.</p>
    ${l.length ? `<ul class="cards">${l.map(cardFrentista).join('')}</ul>` : '<p class="vazio">Nenhuma comanda hoje.</p>'}
    ${abs.length ? `<div class="cab" style="margin-top:1rem"><h2>Abertas do posto (${abs.length})</h2></div><p class="suave peq">Comandas dos colegas. Toque em Adicionar para pôr seu abastecimento ou produto.</p><input id="sAb" type="search" placeholder="Placa, bico, nº ou nome" aria-label="Procurar nas abertas do posto"><ul class="cards" id="sAbL"></ul>` : ''}`);
  if (abs.length) {
    const pinta = () => { const q = $('#sAb').value.trim().toUpperCase().replace(/[^A-Z0-9À-Ú ]/g, ''); const f = abs.filter(c => !q || (c.bicos || []).map(String).includes(q) || String(c.Numero) === q || String(c.Placa || '').toUpperCase().includes(q.replace(/ /g, '')) || String(c.FrentistaNome || '').toUpperCase().includes(q));
      $('#sAbL').innerHTML = f.map(c => `<li class="card ${corTempo(c)}"><div class="card-cab">${(c.bicos || []).map(b => `<span class="bico-num">${esc(b)}</span>`).join('')}<span class="ncmd">${nCmd(c.Numero)}</span>${c.Placa ? `<span class="placa mini">${esc(fmtPlaca(c.Placa))}</span>` : ''}<span class="cresce"></span>${selo(c.Status)}</div><p class="peq">👤 ${esc(c.FrentistaNome)} · ${hora(c.CriadoEm)} · ${c.itens} ${c.itens === 1 ? 'item' : 'itens'}</p><div class="botoes"><button class="btn btn-peq btn-oleo" data-addp="${esc(c.Id)}">+ Adicionar</button></div></li>`).join('') || '<li class="vazio">Nada encontrado.</li>';
      $$('[data-addp]').forEach(b => { b.onclick = () => adicionarNaComanda(abs.find(c => c.Id === b.dataset.addp)); }); };
    $('#sAb').oninput = pinta; pinta();
  }
  $('#sAt').onclick = () => telaStatus();
  if ($('#sEnv')) $('#sEnv').onclick = e => ocupado(e.currentTarget, async () => { const n = await enviarSaida(); toast(n ? n + ' comanda(s) enviada(s) ao caixa.' : 'Ainda sem conexão.', n ? '' : 'erro'); telaStatus(); });
  $$('[data-obs]').forEach(b => { b.onclick = async () => { const t = await perguntarTexto('Observação extra', 'O que acrescentar? (o que já foi enviado não muda)', { botao: 'Enviar' }); if (!t) return; await ocupado(b, async () => { await api('obsExtra', { id: b.dataset.obs, texto: t }); toast('Observação enviada.'); telaStatus(); }); }; });
  $$('[data-msg]').forEach(b => { b.onclick = () => { S.chatComanda = l.find(c => c.Id === b.dataset.msg); ir('chat'); }; });
  $$('[data-add]').forEach(b => { b.onclick = () => adicionarNaComanda(l.find(c => c.Id === b.dataset.add)); });
  $$('[data-ver]').forEach(b => { b.onclick = () => { const d = $('#d' + b.dataset.ver); d.classList.toggle('oculto'); b.textContent = d.classList.contains('oculto') ? 'Ver itens' : 'Esconder'; }; });
}
const kpi = (r, v) => `<div class="kpi"><b class="num">${v}</b><span>${esc(r)}</span></div>`;
function cardFrentista(c) {
  const cor = corTempo(c), m = minDesde(c.CriadoEm);
  const pend = c.Status === 'PENDENTE' ? ((c.Historico || []).filter(h => h.e === 'Pendente').pop() || {}).t : '';
  const bc = (c.Abastecimentos || []).map(a => a.bico).concat((c.Arla || []).filter(a => a.tipo === 'BICO').map(a => a.bico)).filter((b, i, l) => b && l.indexOf(b) === i);
  return `<li class="card ${cor}"><div class="card-cab">${bc.map(b => `<span class="bico-num">${esc(b)}</span>`).join('')}<span class="ncmd">${nCmd(c.Numero)}</span>${(c.Donos || []).length > 1 ? '<span class="selo azul">compartilhada</span>' : ''}${c.Placa ? `<span class="placa mini">${esc(fmtPlaca(c.Placa))}</span>` : ''}<span class="cresce suave peq">${esc(c.Empresa || c.Motorista || '')}</span>${selo(c.Status)}</div>
    <p class="peq">${c.Status === 'ENVIADA' ? '✅ <b>Chegou ao caixa</b> – aguardando atendimento · ' : ''}Enviada ${hora(c.CriadoEm)}${c.Data !== new Date(agoraMs()).toISOString().slice(0, 10) ? ' de ' + dataBR(c.Data) : ''}
      ${ABERTOS.includes(c.Status) ? ` · <b class="tempo">${m} min</b>` : ''}
      ${c.CaixaNome ? ` · caixa ${esc(c.CaixaNome)}` : ''}
      ${c.ConcluidaEm ? ` · concluída ${hora(c.ConcluidaEm)} (${Math.round((isoMs(c.ConcluidaEm) - isoMs(c.CriadoEm)) / 60000)} min)` : ''}</p>
    ${pend ? `<p class="aviso-pend">⚠️ Pendência: ${esc(pend)}</p>` : ''}
    ${cor === 'vermelho' ? `<p class="aviso-pend">Mais de ${S.posto.AlertaVermelhoMin} min sem concluir.</p>` : cor === 'amarelo' ? `<p class="aviso-am">Mais de ${S.posto.AlertaAmareloMin} min aguardando.</p>` : ''}
    <div id="d${esc(c.Id)}" class="oculto">${itensHtml(c)}${(c.ObsExtras || []).map(o => `<p class="peq">+ ${hora(o.h)} ${esc(o.t)}</p>`).join('')}</div>
    <div class="botoes"><button class="btn btn-peq" data-ver="${esc(c.Id)}">Ver itens</button>${c.Status !== 'CANCELADA' ? `<button class="btn btn-peq" data-obs="${esc(c.Id)}">+ Obs. extra</button>` : ''}<button class="btn btn-peq" data-msg="${esc(c.Id)}">💬 Mensagem</button>${['ENVIADA', 'EM_ATENDIMENTO', 'PENDENTE'].includes(c.Status) ? `<button class="btn btn-peq" data-add="${esc(c.Id)}">+ Abastecimento/produto</button>` : ''}</div></li>`;
}
/** Com mais de 1 unidade o código sai "2*789..." (quantidade × código, como no B2Click). */
function codBip(p) { const cod = String(p.barras || p.codigo || '').split(/[;,\s]+/)[0]; if (!cod) return ''; const q = num(p.qtd); return q > 1 && Math.round(q) === q ? q + '*' + cod : cod; }
function itensHtml(c, copiar) {
  const ab = c.Abastecimentos || [], ar = c.Arla || [], pr = c.Produtos || [];
  let h = '';
  if (ab.length) h += `<table class="tab"><thead><tr><th>Bico</th><th>Combustível</th><th class="r">Litros</th><th class="r">Valor</th></tr></thead><tbody>${ab.map(a => `<tr><td><b>${esc(a.bico)}</b></td><td>${esc(a.produto)}${a.vendedorNome && a.vendedor !== c.Frentista ? `<br><span class="peq suave">👤 ${esc(a.vendedorNome)}</span>` : ''}</td><td class="r num">${esc(qtd(a.litros))}</td><td class="r num">${esc(brl(a.valor))}</td></tr>`).join('')}</tbody></table>`;
  if (ar.length) h += `<table class="tab"><thead><tr><th>ARLA</th><th class="r">Qtd</th><th class="r">Valor</th></tr></thead><tbody>${ar.map(a => `<tr><td>${a.tipo === 'BICO' ? 'Bico ' + esc(a.bico) : a.tipo === 'BALDE' ? 'Balde' : 'Granel'}</td><td class="r num">${esc(qtd(a.qtd))} ${a.tipo === 'BALDE' ? 'un' : 'L'}</td><td class="r num">${esc(brl(a.valor))}</td></tr>`).join('')}</tbody></table>`;
  if (pr.length) h += `<div class="prods">${pr.map((p, i) => { const b = codBip(p); return `<div class="prod"><div><b>${esc(qtd(p.qtd))} × ${esc(p.nome)}</b><br><span class="suave peq">cód. ${esc(p.codigo || '—')}${p.preco ? ' · ' + esc(brl(p.preco)) + (p.precoDigitado ? ' (digitado)' : '') : ''} · venda: ${esc(p.vendedorNome || p.vendedor)}</span></div>
    ${copiar && b ? `<div class="prod-acoes"><div class="bip">${svgBarras(b, { larg: 210, alt: 40 })}</div><button class="btn btn-peq" data-cp="${esc(b)}" data-campo="Produto ${i + 1}">Copiar ${esc(b)}</button></div>` : ''}</div>`; }).join('')}</div>`;
  return h || '<p class="suave peq">Sem itens.</p>';
}

/* ============ FILA (CAIXA / LÍDER) ============ */
async function telaFila(manterAtual, silencioso) {
  ls('cmd_tela_' + S.user.Login, 'fila');
  if (!$('#fila')) {
    V(`<div class="fila-wrap"><section id="fila" class="fila-lista"><p class="vazio">Atualizando…</p></section><section id="det" class="fila-det"></section></div>`);
    // 1.15.0: mostra na hora a última lista guardada; a atualizada chega em seguida
    const guard = S.posto && ls('cmd_fila_' + S.posto.Codigo);
    if (guard && !S.lista) { S.lista = guard; desenharFila(); const p = $('#fila .suave'); if (p) p.textContent = 'Atualizando…'; $('#det').innerHTML = '<p class="vazio">Escolha uma comanda na lista.</p>'; }
  }
  const pp = preCarregado('fila');
  let j = pp ? await pp : null;
  if (!j) j = await api('fila');
  S.lista = j.lista; if (j.posto) S.posto = j.posto; ls('cmd_fila_' + S.posto.Codigo, j.lista);
  desenharFila();
  if (manterAtual && S.atual) { if (!silencioso) abrirComanda(S.atual.Id, {}); }
  else if (!S.atual) $('#det').innerHTML = '<p class="vazio">Escolha uma comanda na lista.</p>';
}
const bicosTxt = c => (c.Bicos || []).length ? c.Bicos.map(b => `<span class="bico-num">${esc(b)}</span>`).join('') : '<span class="bico-num sem">—</span>';
function desenharFila() {
  aoPainel({ pich: 'pendentes', app: 'comanda', n: S.lista.filter(c => c.Status === 'ENVIADA').length });
  const F = { abertas: ['Abertas', c => c.Status === 'ENVIADA' || c.Status === 'EM_ATENDIMENTO'], minhas: ['Minhas', c => c.CaixaNome === S.user.Nome && ABERTOS.includes(c.Status)], pend: ['Pendentes', c => c.Status === 'PENDENTE'], conc: ['Concluídas', c => c.Status === 'CONCLUIDA' || c.Status === 'CANCELADA'], todas: ['Todas', () => true] };
  const q = (S.busca || '').trim();
  let l = S.lista.filter(F[S.filtro][1]);
  if (q) {
    const m = q.toUpperCase().match(/^CMD(\d+)/), n = m ? m[1] : (/^\d{1,4}$/.test(q) ? q : '');
    l = S.lista.filter(c => (n && (String(+c.Numero) === String(+n) || (c.Bicos || []).some(b => +b === +n))) || normPlaca(c.Placa).includes(normPlaca(q)) && normPlaca(q).length >= 3 || norm(c.Empresa + ' ' + c.Motorista + ' ' + c.FrentistaNome).includes(norm(q)) && q.length >= 3);
  }
  // abertas: do abastecimento mais antigo para o mais recente
  l.sort((a, b) => (ABERTOS.includes(b.Status) - ABERTOS.includes(a.Status)) || (ABERTOS.includes(a.Status) ? a.CriadoEm.localeCompare(b.CriadoEm) : b.CriadoEm.localeCompare(a.CriadoEm)));
  $('#fila').innerHTML = `<div class="cab"><h1>Comandas</h1><button class="btn btn-peq" id="fAt">↻ Atualizar</button></div>
    <input id="fBusca" type="search" placeholder="Bico, placa, empresa, nº ou bipe a comanda" value="${esc(q)}" autocomplete="off">
    <div class="abas peq">${Object.entries(F).map(([k, [n, f]]) => `<button data-f="${k}" class="${k === S.filtro && !q ? 'ativo' : ''}">${n} (${S.lista.filter(f).length})</button>`).join('')}</div>
    <p class="suave peq">Atualizado às ${hora(new Date(agoraMs()).toISOString())} · mais antiga primeiro</p>
    ${l.length ? `<ul class="cards">${l.map(c => `<li><button class="card linha ${corTempo(c)} ${S.atual && S.atual.Id === c.Id ? 'sel' : ''}" data-id="${esc(c.Id)}">
      <span class="card-cab"><span class="bicos">${bicosTxt(c)}</span>${c.Litros ? `<span class="litros">${esc(qtd(c.Litros))} L</span>` : ''}<span class="cresce"></span>${selo(c.Status)}</span>
      <span class="peq">${c.Placa ? `<span class="placa mini">${esc(fmtPlaca(c.Placa))}</span> ` : ''}${esc(c.Empresa || c.Motorista || '')}</span>
      <span class="peq suave">${c.NFotos ? '📷 ' : ''}${hora(c.CriadoEm)} · ${esc(c.Frentista)} ${esc(c.FrentistaNome)}${ABERTOS.includes(c.Status) ? ` · <b class="tempo">${minDesde(c.CriadoEm)} min</b>` : ''}${c.CaixaNome ? ' · ' + esc(c.CaixaNome) : ''}${c.TemSugestao ? ' · 👤' : ''}${c.Impressa === 'SIM' ? ' · 🖨️' : ''} · ${nCmd(c.Numero)}</span>
      ${c.Pendencia ? `<span class="aviso-pend peq">⚠️ ${esc(c.Pendencia)}</span>` : ''}</button></li>`).join('')}</ul>` : '<p class="vazio">Nada aqui.</p>'}`;
  $('#fAt').onclick = e => ocupado(e.currentTarget, () => telaFila(true));
  const b = $('#fBusca');
  b.oninput = () => { S.busca = b.value; const pos = b.selectionStart; desenharFila(); const nb = $('#fBusca'); nb.focus(); nb.setSelectionRange(pos, pos); };
  b.onkeydown = e => { if (e.key === 'Enter') { const um = $$('#fila [data-id]'); if (um.length === 1) um[0].click(); } };
  $$('#fila [data-f]').forEach(x => { x.onclick = () => { S.filtro = x.dataset.f; S.busca = ''; desenharFila(); }; });
  $$('#fila [data-id]').forEach(x => { x.onclick = () => abrirComanda(x.dataset.id, {}).catch(e => toast(e.message, 'erro')); });
}
async function abrirComanda(id, op) {
  // 1.17.0: a comanda aparece na hora com o que veio na lista; o servidor confirma por trás (trava do caixa) e só então libera os botões
  const vez = S.abrindo = {}, item = S.lista.find(c => c.Id === id), pre = S.atual && S.atual.Id === id ? S.atual : item && item.Det;
  document.body.classList.add('vendo-det');
  if (pre) { S.atual = pre; desenharFila(); desenharDetalhe(pre); $$('#det .acoes button, #det .sugestao button').forEach(b => { b.disabled = true; }); $('#det .quadro-status').insertAdjacentHTML('beforeend', ' <span class="peq suave" id="dConfirma">confirmando…</span>'); }
  else $('#det').innerHTML = '<p class="vazio">Abrindo…</p>';
  let j; try { j = await abrirNoServidor(id, op); } catch (e) { if (S.abrindo === vez) { S.atual = null; $('#det').innerHTML = `<p class="vazio">${esc(e.message)}</p>`; desenharFila(); } throw e; }
  if (S.abrindo !== vez) return;   // já clicou em outra
  const cod = $('#dCod') && $('#dCod').value, nome = $('#dCodNome') && $('#dCodNome').value, foco = document.activeElement && document.activeElement.id, rol = $('#det').scrollTop;
  mostrarAberta(id, op, j);
  if (cod && $('#dCod')) $('#dCod').value = cod; if (nome && $('#dCodNome')) $('#dCodNome').value = nome; if ((foco === 'dCod' || foco === 'dCodNome') && $('#' + foco)) $('#' + foco).focus(); $('#det').scrollTop = rol;
}
function atualizarNaLista(c) {
  const x = (S.lista || []).find(k => k.Id === c.Id); if (!x) return;
  Object.assign(x, { Status: c.Status, CaixaNome: c.CaixaNome, Impressa: c.Impressa, AtendimentoEm: c.AtendimentoEm, ConcluidaEm: c.ConcluidaEm, Cupom: c.Cupom, Pendencia: c.Status === 'PENDENTE' ? ((c.Historico || []).filter(h => h.e === 'Pendente').pop() || {}).t || '' : '' });
  if (ABERTOS.includes(c.Status)) x.Det = c; else delete x.Det;
}
function abrirNoServidor(id, op) {
  const ci = cfgImpr(); return api('abrir', { id, ...op, impDestino: ci.destino === 'POSTO' ? '' : ci.destino, impAgente: ci.agente || '', impImpressora: ci.impressora || '', impFormato: ci.formato === 'POSTO' ? '' : ci.formato });
}
function mostrarAberta(id, op, j) {
  S.atual = j.comanda;
  if (j.ocupada && !op.assumir) { desenharDetalhe(j.comanda, j.ocupada); return; }
  const i = S.lista.findIndex(c => c.Id === id); if (i >= 0) atualizarNaLista(j.comanda);
  desenharFila();
  desenharDetalhe(j.comanda);
  if (j.impressao) toast(j.impressao.ok ? j.impressao.msg : j.impressao.erro, j.impressao.ok ? '' : 'erro');
  if (j.imprimirAgora && j.html) imprimirNoNavegador(j.html, j.comanda.Id, true);
}
function desenharDetalhe(c, ocupada) {
  const cli = c.Cliente, ab = ABERTOS.includes(c.Status), sug = c.Sugestao;
  const ref = [c.Placa ? 'PLACA ' + c.Placa : '', c.Km ? 'KM ' + c.Km : '', c.Motorista ? 'MOT ' + c.Motorista.toUpperCase() : ''].filter(Boolean).join(' ');
  const campos = [['Placa', c.Placa], ['KM', c.Km], ['Motorista', c.Motorista], ['Empresa', c.Empresa], ['Cód. cliente B2Click', cli && cli.confirmado ? cli.Codigo : ''], ['Texto p/ obs. do cupom', ref]];
  const copiados = new Set((c.Copias || []).map(x => x.c));
  const bicos = (c.Abastecimentos || []).map(a => a.bico).concat((c.Arla || []).filter(a => a.tipo === 'BICO').map(a => a.bico)).filter((b, i, l) => b && l.indexOf(b) === i);
  $('#det').innerHTML = `<button class="btn btn-peq so-cel" id="dVolta">← Lista</button>
    <div class="quadro">
      <div class="quadro-topo"><span>${dataBR(c.CriadoEm)} ${hora(c.CriadoEm)}</span><span class="bicos grande">${bicos.length ? bicos.map(b => `<span class="bico-num">${esc(b)}</span>`).join('') : nCmd(c.Numero)}</span><span>Frentista ${esc(c.Frentista)} – ${esc(c.FrentistaNome)}</span></div>
      <div class="quadro-status">${selo(c.Status)} <span class="peq suave">${nCmd(c.Numero)}</span> ${c.CaixaNome ? `<span class="peq">caixa <b>${esc(c.CaixaNome)}</b> desde ${hora(c.AtendimentoEm)}</span>` : ''} ${ab ? `<span class="tempo ${corTempo(c)}">${minDesde(c.CriadoEm)} min</span>` : ''} ${c.Impressa === 'SIM' ? `<span class="peq">🖨️ impressa ${hora(c.ImpressaEm)}</span>` : '<span class="peq suave">não impressa</span>'}${c.ForaHorario ? ` <span class="selo oleo" title="Visível só para líder e gerente">⏰ ${esc(c.ForaHorario)}</span>` : ''}</div>
      ${ocupada ? `<div class="aviso-am">Em atendimento por <b>${esc(ocupada.nome)}</b> desde ${hora(ocupada.desde)}. <button class="btn btn-peq" id="dAssumir">Assumir esta comanda</button></div>` : ''}
      <div class="sugestao ${cli && cli.confirmado ? 'conf' : ''}">
        ${cli ? `<b>${cli.confirmado ? 'Cliente confirmado' : 'Sugestão do app'}:</b> ${cli.confirmado ? '' : 'parece ser '}<b>${esc(cli.Nome)}</b>${cli.Empresa && cli.Empresa !== cli.Nome ? ' (' + esc(cli.Empresa) + ')' : ''} · cód. <b>${esc(cli.Codigo)}</b>${sug && !cli.confirmado ? ` <span class="suave peq">– ${esc(sug.motivo || '')}</span>` : ''}
          ${cli.ObsImprimir ? `<p>📌 ${esc(cli.ObsImprimir)}</p>` : ''}${cli.ObsInterna ? `<p class="interna">🔒 Só na tela: ${esc(cli.ObsInterna)}</p>` : ''}` : '<b>Cliente:</b> <span class="suave">sem sugestão do app</span>'}
        <p class="peq"><b>Verifique o código/cliente correto no B2Click.</b> Se for outro, digite o código certo:</p>
        <div class="linha-busca"><input id="dCod" inputmode="numeric" placeholder="Código do cliente" value="${esc(cli ? cli.Codigo : '')}"><input id="dCodNome" placeholder="Nome (só se for cadastro novo)"><button class="btn btn-peq btn-oleo" id="dConf">${cli && cli.confirmado ? 'Trocar' : 'Confirmar'}</button>${cli && !cli.confirmado ? '<button class="btn btn-peq" id="dNao">Não é</button>' : ''}</div>
      </div>
      <div class="campos-cp">${campos.map(([r, v]) => `<div class="cp"><span class="rot">${esc(r)}</span><span class="val">${v ? esc(r === 'Placa' ? fmtPlaca(v) : v) : '<span class="suave">—</span>'}</span>${v ? `<button class="btn btn-peq ${copiados.has(r) ? 'copiado' : ''}" data-cp="${esc(v)}" data-campo="${esc(r)}">Copiar</button>` : '<span></span>'}</div>`).join('')}</div>
      ${avisoPix()}${porVendedorHtml(c)}${itensHtml(c, true)}${ab ? '<p><button class="btn btn-peq" id="dAdd">➕ Adicionar abastecimento ou produto</button></p>' : ''}${precosHtml((c.Abastecimentos || []).map(a => a.produto).concat((c.Arla || []).map(a => a.produto || 'ARLA')))}
      ${c.Obs || (c.ObsExtras || []).length ? `<div class="obs"><b>Obs.:</b> ${esc(c.Obs)}${(c.ObsExtras || []).map(o => `<p class="peq">+ ${hora(o.h)} ${esc(o.u)}${o.para ? ' → ' + esc(NOME_PARA[o.para] || o.para) : ''}: ${esc(o.t)}</p>`).join('')}</div>` : ''}
    </div>
    <div class="botoes acoes">
      <button class="btn" id="dImpr">🖨️ Imprimir</button>
      ${c.Status === 'ENVIADA' && nivel() >= 3 ? '<button class="btn" id="dAtender">Atender</button>' : ''}
      ${c.Status === 'PENDENTE' ? '<button class="btn" id="dRetomar">Retomar</button>' : ''}
      ${ab ? '<button class="btn btn-alerta" id="dPend">Pendente</button><button class="btn btn-ok" id="dConc">✔ Concluir</button>' : ''}
      <button class="btn" id="dObs">📝 Observação</button>
      ${c.Status === 'CONCLUIDA' && nivel() >= 3 ? '<button class="btn" id="dReabrir">Reabrir</button>' : ''}
      ${c.Status !== 'CANCELADA' && nivel() >= 3 ? '<button class="btn btn-link" id="dCanc">Cancelar comanda</button>' : ''}
      <button class="btn" id="dMsg">💬 Chat</button>
      <button class="btn" id="dCasa">⭐ Cliente da casa</button>${(c.Fotos || []).length ? `<button class="btn" id="dFotos">📷 Fotos (${c.Fotos.length})</button>` : ''}
    </div>
    <details class="hist"><summary>Histórico${nivel() >= 3 ? ' e cópias' : ''}</summary><ul>${(c.Historico || []).map(h => `<li>${hora(h.h)} – ${esc(h.u)}: ${esc(h.e)}${h.t ? ' – ' + esc(h.t) : ''}</li>`).join('')}</ul>
      ${nivel() >= 3 && (c.Copias || []).length ? `<p class="peq"><b>Copiado:</b> ${(c.Copias || []).map(x => `${hora(x.h)} ${esc(x.u)} ${esc(x.c)}`).join(' · ')}</p>` : ''}</details>`;
  const id = c.Id, acao = (nome, dados, msg) => async e => ocupado(e.currentTarget || e.target.closest('button'), async () => { copiaEnviar(); const j = await api(nome, { id, ...dados }); S.atual = j.comanda; atualizarNaLista(j.comanda); desenharFila(); desenharDetalhe(j.comanda); if (msg) toast(msg + (j.estoque ? ' ' + j.estoque : '')); if (j.estoqueErro) setTimeout(() => toast(j.estoqueErro, 'erro'), 3300); telaFila(true, true).catch(() => {}); });   // 1.17.0: já mostra o resultado; a lista confere por trás
  $('#dVolta').onclick = () => { document.body.classList.remove('vendo-det'); S.atual = null; desenharFila(); };
  $$('#det [data-cp]').forEach(b => { b.onclick = () => copiarTexto(b.dataset.cp, id, b.dataset.campo); });
  if ($('#dAssumir')) $('#dAssumir').onclick = e => ocupado(e.currentTarget, () => abrirComanda(id, { assumir: true, atender: true }));
  if ($('#dAtender')) $('#dAtender').onclick = e => ocupado(e.currentTarget, () => abrirComanda(id, { atender: true }));
  $('#dConf').onclick = e => { const cod = $('#dCod').value.trim(); if (!cod) return toast('Digite o código do cliente.', 'erro'); acao('confirmarCliente', { codigo: cod, nome: $('#dCodNome').value.trim() }, 'Cliente confirmado. A placa fica ligada a ele.')(e); };
  if ($('#dNao')) $('#dNao').onclick = acao('confirmarCliente', { codigo: '', descartar: true }, 'Sugestão descartada.');
  if ($('#dRetomar')) $('#dRetomar').onclick = acao('reabrir', {}, 'Pendência retomada.');
  if ($('#dReabrir')) $('#dReabrir').onclick = acao('reabrir', {}, 'Comanda reaberta.');
  if ($('#dPend')) $('#dPend').onclick = async e => { const t = await perguntarTexto('Pendência', 'O que aconteceu? (todos serão avisados no chat)', { botao: 'Marcar pendente' }); if (t) acao('pendente', { obs: t }, 'Marcada como pendente.')(e); };
  if ($('#dConc')) $('#dConc').onclick = async e => { const ob = !!S.posto.CupomObrigatorio; const t = await perguntarTexto('Concluir comanda', 'Nº do cupom no B2Click' + (ob ? '' : ' (opcional – pode deixar em branco)'), { obrig: ob, area: false, numerico: true, botao: '✔ Concluir' }); if (t !== null) acao('concluir', { cupom: t }, `Comanda concluída.`)(e); };
  if ($('#dCanc')) $('#dCanc').onclick = async e => { const t = await perguntarTexto('Cancelar comanda', 'Motivo do cancelamento', { botao: 'Cancelar comanda' }); if (t) acao('cancelar', { motivo: t }, 'Comanda cancelada.')(e); };
  if ($('#dAdd')) $('#dAdd').onclick = () => adicionarNaComanda(c);
  $('#dObs').onclick = () => obsComanda(c);
  $('#dImpr').onclick = e => ocupado(e.currentTarget, () => imprimirComanda(id, false));
  $('#dMsg').onclick = () => { S.chatComanda = c; ir('chat'); };
  if ($('#dFotos')) $('#dFotos').onclick = e => ocupado(e.currentTarget, () => verFotos(c));
  $('#dCasa').onclick = () => formDaCasa({ ClienteCodigo: cli ? cli.Codigo : '', ClienteNome: cli ? cli.Nome : (c.Empresa || ''), Placas: c.Placa || '' });
}
const NOME_PARA = { COMANDA: 'conversa da comanda', TODOS: 'Todos', CAIXA: 'Caixas', LIDER: 'Líderes', LIDER_CAIXA: 'Líder de caixa', LIDER_PISTA: 'Líder de pista', GERENTE: 'Gerente' };
function obsComanda(c) {
  const m = abrirModal('Observação na comanda ' + nCmd(c.Numero), `<div class="campo"><label for="obT">Observação</label><textarea id="obT" rows="3" placeholder="Ex.: cliente perguntou por desconto para a frota"></textarea></div>
    ${temVoz() ? '<button class="btn btn-peq" id="obMic" type="button">🎤 Falar</button>' : ''}
    <div class="campo"><label for="obP">Avisar no chat</label><select id="obP"><option value="">Ninguém (só registrar)</option><option value="LIDER_CAIXA">Líder de caixa</option><option value="LIDER_PISTA">Líder de pista</option><option value="GERENTE">Gerente</option><option value="LIDER">Líderes (todos)</option></select></div>
    <label class="check"><input type="checkbox" id="obCap"> É uma possível captação de cliente (abrir ficha de captação)</label>
    <div class="botoes fim"><button class="btn btn-oleo" id="obOk">Salvar</button></div>`);
  if ($('#obMic', m.el)) $('#obMic', m.el).onclick = () => ditar($('#obT', m.el), $('#obMic', m.el));
  $('#obOk', m.el).onclick = e => ocupado(e.currentTarget, async () => {
    const t = $('#obT', m.el).value.trim(), cap = $('#obCap', m.el).checked;
    if (!t && !cap) throw new Error('Escreva a observação.');
    if (t) { const j = await api('obsExtra', { id: c.Id, texto: t, para: $('#obP', m.el).value || (cap ? 'GERENTE' : '') }); S.atual = j.comanda; }
    m.fechar(); toast('Observação salva.');
    if (cap) fichaCaptacao({ Placa: c.Placa, Empresa: c.Empresa, Motorista: c.Motorista, ComandaId: c.Id, obs: t });
    else if (S.tela === 'fila') telaFila(true);
  });
}
/* Impressão: configuração fica neste computador (como o totem do banho). */
const cfgImpr = () => Object.assign({ destino: 'POSTO', formato: 'POSTO', agente: '' }, ls('cmd_impressao') || {});
async function imprimirComanda(id, auto) {
  const c = cfgImpr(), p = S.posto;
  const destino = c.destino === 'POSTO' ? p.ImprimirDestino : c.destino;
  const formato = c.formato === 'POSTO' ? p.ImpressaoFormato : c.formato;
  const j = await api('imprimir', { id, destino, formato, agente: c.agente || '', impressora: c.impressora || '' });
  if (j.agente) { toast(j.msg); if (S.tela === 'fila') telaFila(true, true); return; }
  imprimirNoNavegador(j.html, id, auto);
}
async function configurarImpressao() {
  const c = cfgImpr(), p = S.posto;
  let ags = []; try { ags = (await api('agentes')).lista || []; } catch (e) { }
  const m = abrirModal('Impressão neste computador', `<p class="suave peq">Vale só para este aparelho. "Padrão do posto": ${p.ImprimirDestino === 'AGENTE' ? 'agente' : 'impressora do computador'}, ${p.ImpressaoFormato === 'COMPLETA' ? 'completa' : 'resumida'}.</p>
    <div class="campo"><label for="ciD">Onde imprimir</label><select id="ciD"><option value="POSTO">Padrão do posto</option><option value="CAIXA">Navegador deste computador (janela do Chrome)</option><option value="AGENTE">Agente impressor (sem janela)</option></select></div>
    <div id="ciAg"><div class="campo"><label for="ciA">Agente</label><select id="ciA"><option value="">Qualquer agente ligado</option>${ags.map(a => `<option value="${esc(a.Nome)}"${a.Nome === c.agente ? ' selected' : ''}>${a.online ? '🟢' : '⚪'} ${esc(a.Nome)}</option>`).join('')}</select></div>
    <div class="campo"><label for="ciI">Impressora</label><select id="ciI"></select></div>${ags.length ? '' : '<p class="aviso-am peq">Nenhum agente instalado neste posto. Gerente/líder: Ajustes › Agente impressor.</p>'}</div>
    <div class="campo"><label for="ciF">Modelo</label><select id="ciF"><option value="POSTO">Padrão do posto</option><option value="RESUMIDA">Resumida (bico, litros, placa, frentista, produtos com código)</option><option value="COMPLETA">Completa</option></select></div>
    <div class="botoes fim"><button class="btn btn-oleo" id="ciOk">Salvar</button></div>`);
  const imps = () => { const a = ags.find(x => x.Nome === $('#ciA', m.el).value) || ags.find(x => x.online) || ags[0]; const l = a ? a.Impressoras : []; $('#ciI', m.el).innerHTML = `<option value="">Impressora padrão do agente${a && a.Padrao ? ' (' + esc(a.Padrao) + ')' : ''}</option>` + l.map(n => `<option${n === c.impressora ? ' selected' : ''}>${esc(n)}</option>`).join(''); };
  const ver = () => { $('#ciAg', m.el).classList.toggle('oculto', !($('#ciD', m.el).value === 'AGENTE' || ($('#ciD', m.el).value === 'POSTO' && p.ImprimirDestino === 'AGENTE'))); };
  $('#ciD', m.el).value = c.destino; $('#ciF', m.el).value = c.formato; imps(); ver();
  $('#ciD', m.el).onchange = ver; $('#ciA', m.el).onchange = imps;
  $('#ciOk', m.el).onclick = () => { ls('cmd_impressao', { destino: $('#ciD', m.el).value, formato: $('#ciF', m.el).value, agente: $('#ciA', m.el).value, impressora: $('#ciI', m.el).value }); m.fechar(); toast('Impressão salva neste computador.'); };
}
function escolher(titulo, ops) {
  return new Promise(res => {
    let feito = false;
    const m = abrirModal(titulo, `<div class="botoes col">${ops.map(([v, r]) => `<button class="btn" data-v="${esc(v)}">${esc(r)}</button>`).join('')}</div>`, { aoFechar: () => { if (!feito) res(null); } });
    $$('[data-v]', m.el).forEach(b => { b.onclick = () => { feito = true; m.fechar(); res(b.dataset.v); }; });
  });
}
function imprimirNoNavegador(html, id) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.onload = () => {
    try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('O navegador bloqueou a impressão.', 'erro'); }
    setTimeout(() => f.remove(), 60000);
    api('marcarImpressa', { id, onde: 'caixa' }).then(j => { if (S.atual && S.atual.Id === id) { S.atual = j.comanda; } const i = S.lista.findIndex(c => c.Id === id); if (i >= 0) S.lista[i].Impressa = 'SIM'; }).catch(() => {});
  };
  f.srcdoc = html;
}

/* ============ CHAT ============ */
const CHATV = { t: 0, html: '', atualiza: null };
/** Chat aberto na tela: confere a cada 2 s (resposta curta do servidor quando nada mudou). Fora do chat, o ritmo normal do posto. */
function chatRapido() { clearTimeout(CHATV.t); CHATV.t = setTimeout(async () => { if (S.tela !== 'chat' || !S.token) return; if (!document.hidden) { try { await vigiar(); } catch (e) { } } chatRapido(); }, 2000); }
async function telaChat() {
  ls('cmd_tela_' + S.user.Login, 'chat');
  V('<p class="vazio">Carregando mensagens…</p>');
  const j = await api('mensagens');
  S.naoLidas = 0; marcarBadge();
  const pessoas = j.pessoas || [];
  const nomePara = p => (NOME_PARA[p] || (p.startsWith('U:') ? ((pessoas.find(x => 'U:' + x.Login === p) || {}).Nome || p.slice(2)) : p));
  const ck = S.chatComanda;
  const lista = j => j.lista.length ? j.lista.map(m => `<div class="msg ${m.Minha ? 'minha' : ''} ${m.Nova ? 'nova' : ''}"><div class="msg-cab"><b>${esc(m.Minha ? 'Você' : m.DeNome)}</b> <span class="suave">${esc(NOME_PERFIL[m.DePerfil] || '')} → ${esc(nomePara(m.Para))}</span> <span class="suave">${dataBR(m.Data) !== dataBR(new Date(agoraMs()).toISOString()) ? dataBR(m.Data) + ' ' : ''}${hora(m.Data)}</span></div>
      ${m.ComandaNum ? `<span class="selo azul">comanda ${nCmd(m.ComandaNum)}</span> ` : ''}${esc(m.Texto)}
      ${!m.Minha ? (m.ComandaId && m.Para === 'COMANDA' ? `<button class="btn-link peq" data-respc="${esc(m.ComandaId)}" data-num="${esc(m.ComandaNum)}">Responder na comanda</button>` : `<button class="btn-link peq" data-resp="${esc(m.De)}" data-nome="${esc(m.DeNome)}">Responder</button>`) : ''}</div>`).join('') : '<p class="vazio">Nenhuma mensagem.</p>';
  V(`<div class="cab"><h1>Chat</h1><button class="btn btn-peq" id="mAt">↻ Atualizar</button></div>
    <div class="chat" id="chatL">${lista(j)}</div>
    <div class="bloco compor">
      ${ck ? `<p class="peq"><span class="selo azul">comanda ${nCmd(ck.Numero)}</span> <button class="btn-link" id="mTiraC">tirar</button><br>Vai só para o frentista dono da comanda e quem atendeu; o líder de pista acompanha.</p>` : ''}
      <div class="dupla${ck ? ' oculto' : ''}"><label>Para<select id="mPara"><option value="CAIXA">Caixas</option><option value="LIDER_CAIXA">Líder de caixa</option><option value="LIDER_PISTA">Líder de pista</option><option value="LIDER">Líderes (todos)</option><option value="GERENTE">Gerente</option><option value="TODOS">Todos</option>${pessoas.map(p => `<option value="U:${esc(p.Login)}">${esc(p.Nome)} (${esc(NOME_PERFIL[p.Perfil])})</option>`).join('')}</select></label>
</div>
      <textarea id="mTx" rows="2" placeholder="Escreva a mensagem"></textarea>
      <div class="botoes">${temVoz() ? '<button class="btn btn-peq" id="mMic" type="button">🎤 Falar</button>' : ''}<span class="cresce"></span><button class="btn btn-oleo" id="mEnv">Enviar</button></div></div>`);
  const L = $('#chatL'); L.scrollTop = L.scrollHeight;
  // 1.18.0: mensagens quase na hora com o chat aberto. Troca só a lista: o que a pessoa está escrevendo não se perde.
  CHATV.atualiza = async () => { const n = await api('mensagens'); if (S.tela !== 'chat' || !L.isConnected) return; const h = lista(n); if (h === CHATV.html) return; const fim = L.scrollHeight - L.scrollTop - L.clientHeight < 80; CHATV.html = h; L.innerHTML = h; ligaResp(); if (fim) L.scrollTop = L.scrollHeight; S.naoLidas = 0; marcarBadge(); };
  CHATV.html = lista(j); chatRapido();
  $('#mAt').onclick = () => telaChat();
  if ($('#mTiraC')) $('#mTiraC').onclick = () => { S.chatComanda = null; telaChat(); };
  if ($('#mMic')) $('#mMic').onclick = () => ditar($('#mTx'), $('#mMic'));
  function ligaResp() {
  $$('[data-respc]').forEach(b => { b.onclick = () => { S.chatComanda = { Id: b.dataset.respc, Numero: b.dataset.num }; telaChat(); }; });
  $$('[data-resp]').forEach(b => { b.onclick = () => { const sel = $('#mPara'); if (!$$('option', sel).some(o => o.value === 'U:' + b.dataset.resp)) sel.insertAdjacentHTML('beforeend', `<option value="U:${esc(b.dataset.resp)}">${esc(b.dataset.nome)}</option>`); sel.value = 'U:' + b.dataset.resp; $('#mTx').focus(); }; });
  }
  ligaResp();
  $('#mEnv').onclick = e => ocupado(e.currentTarget, async () => {
    const t = $('#mTx').value.trim(); if (!t) throw new Error('Escreva a mensagem.');
    const para = $('#mPara').value, p = document.createElement('div'); p.className = 'msg minha'; p.innerHTML = `<div class="msg-cab"><b>Você</b> <span class="suave">enviando…</span></div>${esc(t)}`;
    if ($('.vazio', L)) L.innerHTML = ''; L.appendChild(p); L.scrollTop = L.scrollHeight; $('#mTx').value = '';   // aparece na hora
    try { await api('enviarMensagem', { para, texto: t, comandaId: ck ? ck.Id : '' }); } catch (e) { p.remove(); if ($('#mTx') && !$('#mTx').value) $('#mTx').value = t; throw e; }
    if (ck) { S.chatComanda = null; return telaChat(); } CHATV.html = ''; await CHATV.atualiza().catch(() => {});
  });
}

/* ============ PAINEL (LÍDER / GERENTE) ============ */
async function telaPainel(de, ate) {
  ls('cmd_tela_' + S.user.Login, 'painel');
  const hoje = new Date(agoraMs()).toISOString().slice(0, 10);
  const aba = S.painelAba || 'comandas';
  const tabs = `<div class="abas">${[['comandas', 'Comandas'], ['captacoes', 'Possíveis captações'], ['acessos', 'Acessos', 3]].filter(x => !x[2] || nivel() >= x[2]).map(([k, n]) => `<button data-pa="${k}" class="${k === aba ? 'ativo' : ''}">${n}</button>`).join('')}</div>`;
  const ligar = () => $$('[data-pa]').forEach(b => { b.onclick = () => { S.painelAba = b.dataset.pa; telaPainel(); }; });
  if (aba !== 'comandas') { V(`<div class="cab"><h1>Painel</h1></div>${tabs}<div id="pnl"></div>`); ligar(); return aba === 'captacoes' ? painelCaptacoes($('#pnl')) : painelAcessos($('#pnl')); }
  de = de || S.painelDe || hoje; ate = ate || de; S.painelDe = de;
  V('<p class="vazio">Carregando…</p>');
  const j = await api('painel', { de, ate });
  const l = j.lista, conc = l.filter(c => c.Status === 'CONCLUIDA');
  const media = a => { const v = a.filter(x => x !== '' && x != null); return v.length ? Math.round(v.reduce((s, x) => s + +x, 0) / v.length) : '–'; };
  const porCaixa = {};
  conc.forEach(c => { const k = c.CaixaNome || '—'; (porCaixa[k] = porCaixa[k] || []).push(c); });
  V(`<div class="cab"><h1>Painel</h1><button class="btn btn-peq" id="pAt">↻ Atualizar</button></div>${tabs}
    <div class="bloco"><div class="dupla"><label>De<input id="pDe" type="date" value="${de}"></label><label>Até<input id="pAte" type="date" value="${ate}"></label></div></div>
    <div class="kpis">${kpi('Comandas', l.length)}${kpi('Abertas', l.filter(c => ['ENVIADA', 'EM_ATENDIMENTO'].includes(c.Status)).length)}${kpi('Pendentes', l.filter(c => c.Status === 'PENDENTE').length)}${kpi('Concluídas', conc.length)}${kpi('Espera média (min)', media(l.map(c => c.EsperaMin)))}${kpi('Atendimento médio (min)', media(conc.map(c => c.AtendimentoMin)))}${kpi('Impressas', l.filter(c => c.Impressa === 'SIM').length)}</div>
    ${Object.keys(porCaixa).length ? `<div class="bloco"><h2>Por caixa</h2><table class="tab"><thead><tr><th>Caixa</th><th class="r">Concluídas</th><th class="r">Atend. médio</th><th class="r">Total médio</th></tr></thead><tbody>${Object.entries(porCaixa).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r num">${v.length}</td><td class="r num">${media(v.map(c => c.AtendimentoMin))} min</td><td class="r num">${media(v.map(c => c.TotalMin))} min</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="bloco"><h2>Comandas</h2><div class="rolar"><table class="tab"><thead><tr><th>Nº</th><th>Criada</th><th>Placa / empresa</th><th>Frentista</th><th>Status</th><th>Caixa</th><th class="r">Espera</th><th class="r">Atend.</th><th>Concluída</th><th>Cópias</th><th>Impr.</th></tr></thead>
    <tbody>${l.map(c => `<tr class="${corTempo(c)}"><td><b>${nCmd(c.Numero)}</b>${de !== ate ? '<br><span class="peq suave">' + dataBR(c.Data) + '</span>' : ''}</td><td>${hora(c.CriadoEm)}</td><td>${esc(fmtPlaca(c.Placa))}<br><span class="peq suave">${esc(c.Empresa)}</span></td><td>${esc(c.FrentistaNome)}</td><td>${selo(c.Status)}${c.Pendencia ? '<br><span class="peq">' + esc(c.Pendencia) + '</span>' : ''}${c.ForaHorario ? '<br><span class="selo oleo peq" title="' + esc(c.ForaHorario) + '">⏰ fora da escala</span>' : ''}</td><td>${esc(c.CaixaNome)}<br><span class="peq suave">${hora(c.AtendimentoEm)}</span></td><td class="r num">${c.EsperaMin === '' ? '' : c.EsperaMin + ' min'}</td><td class="r num">${c.AtendimentoMin === '' ? '' : c.AtendimentoMin + ' min'}</td><td>${hora(c.ConcluidaEm)}${c.Cupom ? '<br><span class="peq suave">cupom ' + esc(c.Cupom) + '</span>' : ''}</td><td class="peq">${c.Copias}${c.UltimaCopia ? '<br><span class="suave">últ.: ' + esc(c.UltimaCopia.c) + ' ' + hora(c.UltimaCopia.h) + '</span>' : ''}</td><td>${c.Impressa === 'SIM' ? 'sim' : 'não'}</td></tr>`).join('') || '<tr><td colspan="11" class="vazio">Nenhuma comanda no período.</td></tr>'}</tbody></table></div></div>`);
  ligar();
  $('#pAt').onclick = () => telaPainel($('#pDe').value, $('#pAte').value);
  $('#pDe').onchange = () => telaPainel($('#pDe').value, $('#pAte').value < $('#pDe').value ? $('#pDe').value : $('#pAte').value);
  $('#pAte').onchange = () => telaPainel($('#pDe').value, $('#pAte').value);
}

/* ============ AJUSTES ============ */
async function telaAjustes(aba) {
  ls('cmd_tela_' + S.user.Login, 'ajustes');
  aba = aba || S.abaAjustes || 'posto';
  S.abaAjustes = aba;
  const A = [['posto', 'Posto', 3], ['agente', 'Agente impressor', 3], ['usuarios', 'Usuários', 3], ['clientes', 'Clientes', 3], ['produtos', 'Produtos', 3]].filter(x => nivel() >= x[2]);
  V(`<div class="cab"><h1>Ajustes</h1></div><div class="abas">${A.map(([k, n]) => `<button data-a="${k}" class="${k === aba ? 'ativo' : ''}">${n}</button>`).join('')}</div><div id="aj"><p class="vazio">Carregando…</p></div>`);
  $$('[data-a]').forEach(b => { b.onclick = () => telaAjustes(b.dataset.a); });
  await ({ agente: ajAgente, posto: ajPosto, usuarios: ajUsuarios, clientes: ajClientes, produtos: ajProdutos }[aba])();
}
function ajPosto() {
  const p = S.posto;
  const txtB = l => (l || []).map(b => b.bico + (b.produto ? '=' + b.produto : '')).join('\n');
  const sel = (id, ops, v) => `<select id="${id}">${ops.map(([k, n]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  $('#aj').innerHTML = `<div class="bloco"><h2>${esc(p.Nome)} <span class="suave peq">(${esc(p.Codigo)})</span></h2><div class="campos">
    <div class="campo largo"><label for="aNome">Nome do posto</label><input id="aNome" value="${esc(p.Nome)}"></div>
  </div></div>
  <div class="bloco"><div class="cab"><h2>Bicos</h2><button class="btn btn-peq" id="bMais">+ bico</button></div>
    <p class="suave peq">Bico lacrado não pode ser usado na comanda (o frentista vê o motivo). <b>TQ sistema</b> = tanque como está no B2Click (o sistema unifica alguns tanques ao lançar NF-e).</p>
    <div class="rolar"><table class="tab bicos-tab"><thead><tr><th>Nº</th><th>Produto</th><th>Preço</th><th>Área</th><th>Ilha</th><th>Série bomba</th><th>Tanque</th><th>TQ sistema</th><th>Capac. (L)</th><th>Lacrado</th><th>Motivo</th><th></th></tr></thead><tbody id="bTb"></tbody></table></div></div>
  <div class="bloco"><h2>Tempos e avisos</h2><div class="campos">
    <div class="campo"><label for="aAm">Amarelo depois de (min)</label><input id="aAm" inputmode="numeric" value="${esc(p.AlertaAmareloMin)}"></div>
    <div class="campo"><label for="aVm">Vermelho depois de (min)</label><input id="aVm" inputmode="numeric" value="${esc(p.AlertaVermelhoMin)}"></div>
    <div class="campo"><label for="aSeg">Conferir novidades a cada (segundos)</label><input id="aSeg" inputmode="numeric" value="${esc(p.AtualizarSeg)}"></div>
    <div class="campo"><label for="aSom">Som padrão dos avisos</label>${sel('aSom', [['AMBOS', 'Bipe + fala "comanda"'], ['BIPE', 'Só bipe'], ['FALA', 'Só fala'], ['NAO', 'Sem som']], p.SomAviso)}</div>
    <div class="campo"><label for="aRas">Comandas em montagem por frentista</label>${sel('aRas', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], p.MaxRascunhos)}</div>
    <div class="campo"><label for="aPv">Preço do produto vale por (horas)</label><input id="aPv" inputmode="numeric" value="${esc(p.PrecoValidadeHoras)}"></div>
    <div class="campo"><label for="aModoC">Como o frentista preenche</label>${sel('aModoC', [['AMBOS', 'Foto ou digitando (os dois na tela)'], ['FOTO', 'Sempre via foto'], ['MANUAL', 'Sempre manual']], p.ModoComanda)}</div>
    <div class="campo"><label for="aLc">Caixa e líder fazem comanda</label>${sel('aLc', [['SIM', 'Sim (abastecem com cartão do frentista)'], ['NAO', 'Não']], p.LiderComanda === false ? 'NAO' : 'SIM')}</div>
    <div class="campo"><label for="aAt">Adicionar em qualquer comanda aberta</label>${sel('aAt', [['SIM', 'Sim, todos do posto'], ['NAO', 'Só quem fez e o caixa']], p.AdicionarTodos === false ? 'NAO' : 'SIM')}</div>
    <div class="campo"><label for="aPa">Produtos e preços pelo relatório do Parciais</label>${sel('aPa', [['SIM', 'Automático'], ['NAO', 'Só pelo botão Importar']], p.ProdutosAuto === false ? 'NAO' : 'SIM')}</div>
    <div class="campo"><label for="aCup">Nº do cupom ao concluir</label>${sel('aCup', [['NAO', 'Opcional'], ['SIM', 'Obrigatório']], p.CupomObrigatorio ? 'SIM' : 'NAO')}</div>
    <div class="campo"><label for="aTol">Tolerância da escala (min)</label><input id="aTol" inputmode="numeric" value="${esc(p.ToleranciaEscalaMin)}"></div>
  </div></div>
  <div class="bloco"><h2>Impressão (padrão do posto)</h2><div class="campos">
    <div class="campo"><label for="aModo">Quando imprimir</label>${sel('aModo', [['NAO', 'Só no botão Imprimir'], ['AO_ABRIR', 'Automático quando o caixa abre'], ['AO_ENVIAR', 'Automático quando o frentista envia (só com agente)']], p.ImprimirModo)}</div>
    <div class="campo"><label for="aDest">Onde</label>${sel('aDest', [['CAIXA', 'Impressora do computador do caixa'], ['AGENTE', 'Agente impressor do balcão']], p.ImprimirDestino)}</div>
    <div class="campo"><label for="aFmt">Modelo</label>${sel('aFmt', [['RESUMIDA', 'Resumida (só o essencial)'], ['COMPLETA', 'Completa']], p.ImpressaoFormato)}</div>
    <div class="campo"><label for="aAg">Nome do agente (vazio = qualquer)</label><input id="aAg" value="${esc(p.AgenteNome)}"></div>
    <div class="campo"><label for="aTr">Código do posto no Troca de Óleo</label><input id="aTr" value="${esc(p.TrocaPosto)}"></div>
  </div><p class="suave peq">Cada computador pode trocar onde e como imprime em Conta › Impressão neste computador.</p></div>
  <div class="bloco"><h2>Captação de clientes</h2><div class="campos">
    <div class="campo largo"><label for="aLk">Link do formulário de captação (opcional)</label><input id="aLk" value="${esc(p.LinkCaptacao)}" placeholder="https://"></div>
    <div class="campo largo"><label for="aTm">Webhook do Teams "CAPTAÇÃO - ${esc(p.Nome)}" (Power Automate)</label><input id="aTm" placeholder="${p.TemTeamsCaptacao ? '(configurado – cole outro para trocar)' : 'cole o link do fluxo'}" autocomplete="off"></div>
    <div class="campo largo"><label for="aPg">Perguntas da ficha de captação (uma por linha)</label><textarea id="aPg" rows="7">${esc((p.PerguntasCaptacao || []).join('\n'))}</textarea></div>
  </div><p class="suave peq">O link do webhook não aparece depois de salvo (segurança).</p></div>
  <div class="botoes fim">${nivel() >= 5 ? '<button class="btn" id="aNovo">+ Novo posto</button>' : ''}<button class="btn btn-oleo" id="aSalvar">Salvar</button></div>`;
  const linB = (b = {}) => `<tr><td><input data-b="bico" value="${esc(b.bico || '')}" inputmode="numeric" style="width:3.5rem"></td><td><input data-b="produto" value="${esc(b.produto || '')}"></td>
    <td><select data-b="preco"><option value="VISTA">À vista</option><option value="PRAZO"${b.preco === 'PRAZO' ? ' selected' : ''}>A prazo</option></select></td>
    <td><select data-b="area"><option value="OTTO">Ciclo Otto</option><option value="DIESEL"${b.area === 'DIESEL' ? ' selected' : ''}>Diesel</option><option value="ARLA"${b.area === 'ARLA' ? ' selected' : ''}>ARLA</option></select></td>
    <td><input data-b="ilha" value="${esc(b.ilha || '')}" style="width:3.5rem"></td><td><input data-b="serie" value="${esc(b.serie || '')}"></td><td><input data-b="tanque" value="${esc(b.tanque || '')}" placeholder="Tanque 1"></td><td><input data-b="tqSistema" value="${esc(b.tqSistema || '')}" placeholder="TQ no B2Click" title="Tanque como aparece no sistema (unificado ao lançar NF-e)"></td>
    <td><input data-b="capacidade" value="${esc(qtd(b.capacidade || ''))}" inputmode="numeric" style="width:6rem"></td><td><input type="checkbox" data-b="lacrado"${b.lacrado ? ' checked' : ''}></td>
    <td><input data-b="motivo" value="${esc(b.motivo || '')}" placeholder="se lacrado"></td><td><button class="btn-link rm" data-brm aria-label="Remover">×</button></td></tr>`;
  const ligarB = () => $$('[data-brm]').forEach(x => { x.onclick = () => x.closest('tr').remove(); });
  $('#bTb').innerHTML = (p.Bicos || []).map(linB).join(''); ligarB();
  $('#bMais').onclick = () => { $('#bTb').insertAdjacentHTML('beforeend', linB({})); ligarB(); };
  $('#aSalvar').onclick = e => ocupado(e.currentTarget, async () => {
    const BicosCad = $$('#bTb tr').map(tr => { const o = {}; $$('[data-b]', tr).forEach(x => { o[x.dataset.b] = x.type === 'checkbox' ? x.checked : x.value.trim(); }); return o; }).filter(b => b.bico);
    const semMotivo = BicosCad.find(b => b.lacrado && !b.motivo); if (semMotivo) throw new Error('Informe o motivo do bico ' + semMotivo.bico + ' lacrado.');
    const dados = { Nome: $('#aNome').value, BicosCad, AlertaAmareloMin: $('#aAm').value, AlertaVermelhoMin: $('#aVm').value, AtualizarSeg: $('#aSeg').value, SomAviso: $('#aSom').value, MaxRascunhos: $('#aRas').value, PrecoValidadeHoras: $('#aPv').value, ToleranciaEscalaMin: $('#aTol').value, CupomObrigatorio: $('#aCup').value, ModoComanda: $('#aModoC').value, LiderComanda: $('#aLc').value, AdicionarTodos: $('#aAt').value, ProdutosAuto: $('#aPa').value,
      ImprimirModo: $('#aModo').value, ImprimirDestino: $('#aDest').value, ImpressaoFormato: $('#aFmt').value, AgenteNome: $('#aAg').value, TrocaPosto: $('#aTr').value, LinkCaptacao: $('#aLk').value.trim(), PerguntasCaptacao: $('#aPg').value };
    if ($('#aTm').value.trim()) dados.TeamsCaptacao = $('#aTm').value.trim();
    const j = await api('salvarPosto', { dados });
    S.posto = j.posto; const i = S.postos.findIndex(x => x.Codigo === j.posto.Codigo); if (i >= 0) S.postos[i] = j.posto; salvarSessao(); montarTopo(); iniciarVigia(); ir('ajustes'); toast('Posto salvo.');
  });
  if ($('#aNovo')) $('#aNovo').onclick = async () => {
    const cod = await perguntarTexto('Novo posto', 'Código curto (ex.: CARUARU)', { area: false, botao: 'Continuar' }); if (!cod) return;
    const nome = await perguntarTexto('Novo posto', 'Nome do posto', { area: false, botao: 'Criar posto' }); if (!nome) return;
    try { const j = await api('novoPosto', { codigo: cod, nome }); S.postos = j.postos; salvarSessao(); montarTopo(); toast('Posto criado. Escolha-o no topo para configurar.'); } catch (e) { toast(e.message, 'erro'); }
  };
}
async function ajAgente() {
  const [a, k] = await Promise.all([api('agentes'), api('chaveAgente')]);
  $('#aj').innerHTML = `<div class="bloco"><h2>Agente impressor (único para todos os apps)</h2>
    <p class="peq">Programa que fica <b>oculto</b> no computador ligado à impressora (caixa, balcão). Ele imprime o que os apps mandarem para este posto, sem abrir janela.</p>
    <ol class="peq"><li>No computador da impressora, toque em <b>Baixar instalador</b> e dê um nome (ex.: CAIXA1).</li><li>Abra o arquivo <b>INSTALAR-AGENTE.bat</b> (se o Windows avisar, "Mais informações › Executar assim mesmo").</li><li>Pronto: ele inicia sozinho com o Windows. Aparece aqui como 🟢 com as impressoras.</li></ol>
    <div class="botoes"><button class="btn btn-oleo" id="agBaixar">⬇️ Baixar instalador</button>${nivel() >= 4 ? '<button class="btn" id="agNova">Gerar chave nova</button>' : ''}</div></div>
    <div class="bloco"><h2>Agentes deste posto</h2>${a.lista.length ? `<table class="tab"><thead><tr><th>Agente</th><th>Situação</th><th>Impressoras</th><th>Versão</th></tr></thead><tbody>${a.lista.map(x => `<tr><td><b>${esc(x.Nome)}</b></td><td>${x.online ? '<span class="selo ok">ligado</span>' : `<span class="selo">desligado</span><br><span class="peq suave">último sinal ${dataBR(x.UltimoSinal).slice(0, 5)} ${hora(x.UltimoSinal)}</span>`}</td><td class="peq">${x.Impressoras.map(n => esc(n) + (n === x.Padrao ? ' <b>(padrão)</b>' : '')).join('<br>')}</td><td class="peq">${esc(x.Versao)}</td></tr>`).join('')}</tbody></table>` : '<p class="vazio">Nenhum agente instalado ainda.</p>'}
    <p class="suave peq">Cada computador escolhe agente e impressora em Conta › Impressão neste computador.</p></div>
    ${nivel() >= 4 ? `<div class="bloco"><h2>Ligar outros apps a este agente</h2><p class="peq">No app que vai imprimir (ex.: <b>Troca de Óleo</b>), abra a planilha dele › aba <b>Config</b> e acrescente 2 linhas (coluna Chave / Valor):</p>
      <div class="cp"><span class="rot">AGENTE_UNICO_URL</span><span class="val peq">endereço do servidor do Comanda</span><button class="btn btn-peq" id="agCpU">Copiar</button></div>
      <div class="cp"><span class="rot">AGENTE_UNICO_CHAVE</span><span class="val peq">${esc(String(k.appChave || '').slice(0, 4))}•••••••• (secreta)</span><button class="btn btn-peq" id="agCpK">Copiar</button></div>
      <p class="suave peq">Opcional: AGENTE_UNICO_POSTO = código do posto aqui (${esc(S.posto.Codigo)}), se no outro app o código for diferente. Sem essas linhas o outro app continua no agente antigo. Não compartilhe a chave.</p></div>` : ''}`;
  $('#agBaixar').onclick = async () => {
    const nome = await perguntarTexto('Nome deste agente', 'Ex.: CAIXA1, BALCAO, TROCA-OLEO', { area: false, botao: 'Baixar', valor: 'CAIXA1' }); if (!nome) return;
    const N = nome.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30) || 'AGENTE';
    const site = new URL('agente/', location.href).href.replace(/\/$/, '');
    const L = [
      '@echo off', 'chcp 65001 >nul', 'title Instalar agente impressor - Postos Pichilau', 'set "DEST=C:\\AgentePichilau"', `set "SITE=${site}"`,
      'echo Instalando o agente impressor (' + N + ') em %DEST% ...', 'mkdir "%DEST%" 2>nul',
      'if exist "%DEST%\\agente.pid" powershell -NoProfile -Command "try{Stop-Process -Id (Get-Content \'%DEST%\\agente.pid\') -Force}catch{}"',
      'where node >nul 2>nul || if not exist "C:\\Program Files\\nodejs\\node.exe" (echo Instalando Node.js... & winget install -e --id OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements)',
      'powershell -NoProfile -Command "$ProgressPreference=\'SilentlyContinue\'; Invoke-WebRequest \'%SITE%/agente.js?x=%RANDOM%\' -OutFile \'%DEST%\\agente.js\'; Invoke-WebRequest \'%SITE%/iniciar-oculto.vbs?x=%RANDOM%\' -OutFile \'%DEST%\\iniciar-oculto.vbs\'"',
      'if not exist "%DEST%\\SumatraPDF.exe" if exist "C:\\AgenteImpressor\\SumatraPDF.exe" copy /y "C:\\AgenteImpressor\\SumatraPDF.exe" "%DEST%\\SumatraPDF.exe" >nul',
      'if not exist "%DEST%\\SumatraPDF.exe" (echo Baixando SumatraPDF... & powershell -NoProfile -Command "$ProgressPreference=\'SilentlyContinue\'; Invoke-WebRequest \'https://www.sumatrapdfreader.org/dl/rel/3.6.1/SumatraPDF-3.6.1-64.exe\' -OutFile \'%DEST%\\SumatraPDF.exe\'")',
      `powershell -NoProfile -Command "$c=@{servidor='${CFG.SERVIDOR}';chave='${k.chave}';posto='${S.posto.Codigo}';nome='${N}';intervaloSeg=4}; [IO.File]::WriteAllText('%DEST%\\config.json', ($c|ConvertTo-Json))"`,
      'powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath(\'Startup\')+\'\\AgentePichilau.lnk\'); $s.TargetPath=\'wscript.exe\'; $s.Arguments=\'%DEST%\\iniciar-oculto.vbs\'; $s.Save()"',
      'start "" wscript.exe "%DEST%\\iniciar-oculto.vbs"', 'echo.', 'echo Pronto! O agente ' + N + ' esta rodando oculto e inicia com o Windows.', 'echo Log: %DEST%\\agente.log', 'pause'];
    const b = new Blob([L.join('\r\n') + '\r\n'], { type: 'application/octet-stream' });
    const u = URL.createObjectURL(b), x = document.createElement('a'); x.href = u; x.download = 'INSTALAR-AGENTE-' + N + '.bat'; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast('Instalador baixado. Abra-o no computador da impressora.');
  };
  if ($('#agCpU')) $('#agCpU').onclick = () => copiarTexto(CFG.SERVIDOR);
  if ($('#agCpK')) $('#agCpK').onclick = () => copiarTexto(k.appChave);
  if ($('#agNova')) $('#agNova').onclick = async () => { if (!await confirmar('Os agentes já instalados param até serem reinstalados com o instalador novo. Gerar chave nova?', 'Gerar')) return; await api('chaveAgente', { nova: true }); toast('Chave nova gerada. Baixe e rode o instalador de novo em cada computador.'); ajAgente(); };
}
async function ajUsuarios(jaSinc) {
  let j = await api('usuarios');
  const hojeD = new Date(agoraMs()).toISOString().slice(0, 10);
  // atualiza sozinho do Parciais se a última vez foi há mais de 6 h
  if (!jaSinc && j.cfg.ParciaisPlanilha && (!j.cfg.UltimaSinc || Date.now() - isoMs(j.cfg.UltimaSinc) > 6 * 3600e3 + (S.desloc || 0))) {
    try { await api('sincronizarParciais'); return ajUsuarios(true); } catch (e) { toast('Parciais: ' + e.message, 'erro'); }
  }
  const ord = { ADMIN: 0, GERENTE: 1, LIDER: 2, CAIXA: 3, FRENTISTA: 4 };
  const l = j.lista.sort((a, b) => ord[a.Perfil] - ord[b.Perfil] || a.Nome.localeCompare(b.Nome));
  const c = j.cfg, ger = nivel() >= 4;
  const escTxt = u => { const e = escalaNoDia(u, hojeD); return (e && e.tipo !== 'diario' ? esc(nomeEscala(e.tipo)) + ' · ' : '') + (u.HoraInicio ? esc(u.HoraInicio + '–' + u.HoraFim) : '') + (u.Folgas ? '<br>folga ' + esc(u.Folgas) : '') + (u.Ativo !== 'NAO' && !u.TrabalhaHoje ? ' <span class="selo">folga hoje</span>' : ''); };
  $('#aj').innerHTML = `<div class="aviso">👥 <b>Quem entra na Comanda agora se define no Parciais</b> (Ajustes › Central de usuários): acesso, perfil e senha. Aqui ficam só a escala e os e-mails. <a href="../parciais-venda/#ajustes">Abrir a central</a></div><div class="bloco"><div class="cab"><h2>Usuários</h2><span>${c.ParciaisPlanilha ? '<button class="btn btn-peq" id="uSinc">⟳ Atualizar do Parciais</button> ' : ''}<button class="btn btn-oleo btn-peq" id="uNovo">+ Novo</button></span></div>
    ${c.ParciaisPlanilha ? `<p class="suave peq">Base de colaboradores: app Parciais (posto ${esc(c.ParciaisPosto || S.posto.Codigo)}) · última atualização ${c.UltimaSinc ? dataBR(c.UltimaSinc) + ' ' + hora(c.UltimaSinc) : 'nunca'}. Nome, horário e escala de quem veio do Parciais são atualizados de lá.</p>` : '<p class="suave peq">Ligue a planilha do Parciais abaixo para trazer colaboradores, horários e escalas de lá.</p>'}
    <div class="rolar"><table class="tab"><thead><tr><th>Login</th><th>Nome</th><th>Perfil</th><th>Escala</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead><tbody>
    ${l.map((u, i) => `<tr><td>${esc(u.Login)}</td><td>${esc(u.Nome)}${u.Origem === 'PARCIAIS' ? ' <span class="selo peq" title="Vem do app Parciais">Parciais</span>' : ''}</td><td>${esc(NOME_PERFIL[u.Perfil])}${u.Funcao ? ' ' + esc(u.Funcao.toLowerCase()) : ''}</td><td class="peq">${escTxt(u)}</td><td>${u.Ativo === 'NAO' ? '<span class="selo">inativo</span>' : u.Bloqueado ? '<span class="selo alerta">bloqueado</span>' : u.SemSenha ? '<span class="selo oleo" title="Cria a senha pelo código no e-mail">sem senha</span>' : u.TrocarSenha === 'SIM' ? '<span class="selo oleo">1º acesso</span>' : '<span class="selo ok">ativo</span>'}</td><td class="peq">${u.UltimoAcesso ? dataBR(u.UltimoAcesso) + ' ' + hora(u.UltimoAcesso) : ''}</td><td><button class="btn btn-peq" data-u="${i}">Editar</button></td></tr>`).join('')}</tbody></table></div>
    <p class="suave peq">Frentista entra com a matrícula e PIN de 4 números. Quem está "sem senha" cria a sua em <b>Esqueci a senha / primeiro acesso</b> (código no e-mail abaixo). O gerente também pode definir uma senha no Editar.</p></div>
  <div class="bloco"><h2>Base de colaboradores e códigos de senha</h2><div class="campos">
    <div class="campo largo"><label for="cPl">Link da planilha "Parciais de Venda – Controle"${ger ? '' : ' (só o gerente muda)'}</label><input id="cPl" value="${esc(c.ParciaisPlanilha)}" placeholder="https://docs.google.com/spreadsheets/d/…" ${ger ? '' : 'disabled'}></div>
    <div class="campo"><label for="cPp">Código do posto no Parciais</label><input id="cPp" value="${esc(c.ParciaisPosto)}" placeholder="${esc(S.posto.Codigo)}"></div>
    <div class="campo"><label for="cEf">Códigos de frentista vão para</label><input id="cEf" type="email" value="${esc(c.EmailCodFrentista)}"></div>
    <div class="campo"><label for="cEc">Códigos de caixa vão para</label><input id="cEc" type="email" value="${esc(c.EmailCodCaixa)}"></div>
    <div class="campo"><label for="cEl">Códigos de líder vão para</label><input id="cEl" type="email" value="${esc(c.EmailCodLider)}"></div>
    <div class="campo"><label for="cEg">Códigos de gerente vão para${ger ? '' : ' (só o gerente)'}</label><input id="cEg" type="email" value="${esc(c.EmailCodGerente)}" ${ger ? '' : 'disabled'}></div>
  </div><p class="suave peq">Sem e-mail do perfil, o código vai para o e-mail da própria pessoa (se tiver no cadastro). O código vale 15 minutos e só serve uma vez.</p>
  <div class="botoes fim"><button class="btn btn-oleo" id="cSal">Salvar</button></div></div>`;
  $('#cSal').onclick = e => ocupado(e.currentTarget, async () => {
    const dados = { ParciaisPosto: $('#cPp').value.trim(), EmailCodFrentista: $('#cEf').value.trim(), EmailCodCaixa: $('#cEc').value.trim(), EmailCodLider: $('#cEl').value.trim() };
    if (ger) { dados.ParciaisPlanilha = $('#cPl').value.trim(); dados.EmailCodGerente = $('#cEg').value.trim(); }
    await api('salvarCfgUsuarios', { dados }); toast('Salvo.');
    if (dados.ParciaisPlanilha && dados.ParciaisPlanilha !== c.ParciaisPlanilha) { const r = await api('sincronizarParciais'); toast(`Parciais: ${r.criados} novo(s), ${r.atualizados} atualizado(s).`); }
    ajUsuarios(true);
  });
  if ($('#uSinc')) $('#uSinc').onclick = e => ocupado(e.currentTarget, async () => {
    const r = await api('sincronizarParciais');
    toast(`Parciais (${r.posto}): ${r.colaboradores} colaborador(es) · ${r.criados} novo(s) · ${r.atualizados} atualizado(s)${r.desativados ? ' · ' + r.desativados + ' inativado(s)' : ''}${r.semSenha ? ' · ' + r.semSenha + ' sem senha' : ''}.`);
    ajUsuarios(true);
  });
  const form = u => {
    const novo = !u; u = u || { Perfil: 'FRENTISTA', Ativo: 'SIM', Escalas: [] };
    const perfis = ['FRENTISTA', 'CAIXA', 'LIDER'].concat(S.user.Perfil === 'ADMIN' ? ['GERENTE', 'ADMIN'] : []);
    const eAtual = escalaNoDia(u, hojeD) || { tipo: 'diario', base: '' };
    const doP = u.Origem === 'PARCIAIS';
    const m = abrirModal(novo ? 'Novo usuário' : 'Editar usuário', `<div class="campos">
      ${doP ? '<p class="aviso largo peq">Este colaborador vem do app <b>Parciais</b>: nome, horário e escala são atualizados de lá (mude no Parciais). Aqui você muda perfil, e-mail e senha.</p>' : ''}
      <div class="campo"><label for="uP">Perfil</label><select id="uP">${perfis.map(p => `<option value="${p}"${p === u.Perfil ? ' selected' : ''}>${NOME_PERFIL[p]}</option>`).join('')}</select></div>
      <div class="campo"><label for="uL">Login (matrícula do frentista)</label><input id="uL" value="${esc(u.Login || '')}" ${novo ? '' : 'disabled'} autocapitalize="off"></div>
      <div class="campo largo"><label for="uN">Nome</label><input id="uN" value="${esc(u.Nome || '')}"></div>
      ${S.user.Perfil === 'ADMIN' ? `<div class="campo"><label for="uPo">Posto(s) (código, vírgula ou *)</label><input id="uPo" value="${esc(u.Posto || S.posto.Codigo)}"></div>` : ''}
      <div class="campo"><label for="uF">Função (líder)</label><select id="uF"><option value="">—</option><option value="PISTA"${u.Funcao === 'PISTA' ? ' selected' : ''}>Pista</option><option value="CAIXA"${u.Funcao === 'CAIXA' ? ' selected' : ''}>Caixa</option></select></div>
      <div class="campo"><label for="uEm">E-mail da pessoa (opcional)</label><input id="uEm" type="email" value="${esc(u.Email || '')}"></div>
      <div class="campo"><label for="uEt">Escala</label><select id="uEt">${ESCALAS.map(([k, n]) => `<option value="${k}"${k === (eAtual.tipo || 'diario') ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="campo" id="uEbC"><label for="uEb">1º dia de trabalho do ciclo</label><input id="uEb" type="date" value="${esc(eAtual.base || '')}"></div>
      <div class="campo"><label for="uEd">Vale a partir de</label><input id="uEd" type="date" value="${esc(hojeD)}"></div>
      <div class="campo"><label for="uHi">Horário: entra</label><input id="uHi" type="time" value="${esc(u.HoraInicio || '')}"></div>
      <div class="campo"><label for="uHf">Horário: sai</label><input id="uHf" type="time" value="${esc(u.HoraFim || '')}"></div>
      <div class="campo largo"><span class="rot">Folgas fixas na semana (além da escala)</span><div class="chips">${['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].map(d => `<label class="check"><input type="checkbox" data-fol="${d}" ${String(u.Folgas || '').includes(d) ? 'checked' : ''}> ${d}</label>`).join('')}</div><span class="suave peq">Comanda enviada na folga ou fora do horário ganha aviso ⏰ visível só para líder e gerente.</span></div>
      ${(u.Escalas || []).length > 1 ? `<div class="campo largo peq suave">Histórico: ${(u.Escalas || []).map(e => (e.desde ? dataBR(e.desde) : 'início') + ' ' + esc(nomeEscala(e.tipo))).join(' → ')}</div>` : ''}
      <div class="campo"><label for="uA">Situação</label><select id="uA"><option value="SIM">Ativo</option><option value="NAO"${u.Ativo === 'NAO' ? ' selected' : ''}>Inativo</option></select></div>
      <div class="campo largo"><label for="uS">${novo ? 'Senha ou PIN inicial (opcional)' : 'Nova senha ou PIN (deixe vazio para manter)'}</label><input id="uS" type="text" autocomplete="off"><span class="suave peq">Frentista: 4 números. Demais: mínimo 6. Vazio no novo: a pessoa cria pelo código no e-mail.</span></div></div>
      <div class="botoes fim"><button class="btn btn-oleo" id="uOk">Salvar</button></div>`);
    const verBase = () => $('#uEbC', m.el).classList.toggle('oculto', !CICLO[$('#uEt', m.el).value]);
    $('#uEt', m.el).onchange = verBase; verBase();
    if (doP) ['#uN', '#uEt', '#uEb', '#uEd', '#uHi', '#uHf'].forEach(id => { $(id, m.el).disabled = true; });
    $('#uOk', m.el).onclick = e => ocupado(e.currentTarget, async () => {
      const t = $('#uEt', m.el).value, base = $('#uEb', m.el).value, desde = $('#uEd', m.el).value;
      if (CICLO[t] && !base) throw new Error('Informe o 1º dia de trabalho do ciclo da escala ' + nomeEscala(t) + '.');
      let Escalas = (u.Escalas || []).slice();
      if (!doP && (t !== (eAtual.tipo || 'diario') || (CICLO[t] && base !== (eAtual.base || '')))) {
        const d0 = Escalas.length ? desde : '';
        Escalas = Escalas.filter(x => (x.desde || '') < (d0 || '￿') && (x.desde || '') !== d0).concat([{ desde: d0, tipo: t, base: CICLO[t] ? base : '' }]);
      }
      await api('salvarUsuario', { usuario: { Login: $('#uL', m.el).value.trim(), Nome: $('#uN', m.el).value.trim(), Perfil: $('#uP', m.el).value, Ativo: $('#uA', m.el).value, Posto: $('#uPo', m.el) ? $('#uPo', m.el).value.trim() : '', Funcao: $('#uF', m.el).value, HoraInicio: $('#uHi', m.el).value, HoraFim: $('#uHf', m.el).value, Folgas: $$('[data-fol]', m.el).filter(x => x.checked).map(x => x.dataset.fol).join(','), Escalas, Email: $('#uEm', m.el).value.trim() }, senhaNova: $('#uS', m.el).value.trim() });
      m.fechar(); toast('Usuário salvo.'); ajUsuarios(true);
    });
  };
  $('#uNovo').onclick = () => form(null);
  $$('[data-u]').forEach(b => { b.onclick = () => form(l[+b.dataset.u]); });
}
async function ajClientes(q) {
  const j = await api('clientes', { q: q || '' });
  $('#aj').innerHTML = `<div class="bloco"><div class="cab"><h2>Clientes</h2><div class="botoes"><button class="btn btn-peq" id="clRank">📄 Subir ranking de clientes (B2Click)</button><button class="btn btn-oleo btn-peq" id="clNovo">+ Novo</button></div></div>
    <input id="clQ" type="search" placeholder="Buscar por código, nome, empresa ou placa" value="${esc(q || '')}">
    <p class="suave peq">${j.total} cliente(s)${j.total > 100 ? ' – mostrando 100' : ''}. A obs. para imprimir sai na comanda; a obs. interna aparece só na tela do caixa.</p>
    <ul class="cards">${j.lista.map((c, i) => `<li><button class="card linha" data-c="${i}"><span><b>${esc(c.Nome)}</b> <span class="suave peq">cód. ${esc(c.Codigo)}</span></span><span class="peq suave">${esc(c.Empresa)} ${c.Placas ? '· ' + esc(c.Placas) : ''}</span>${c.ObsImprimir ? `<span class="peq">📌 ${esc(c.ObsImprimir)}</span>` : ''}${c.ObsInterna ? `<span class="peq interna">🔒 ${esc(c.ObsInterna)}</span>` : ''}</button></li>`).join('')}</ul></div>`;
  let tm; $('#clQ').oninput = e => { clearTimeout(tm); tm = setTimeout(() => ajClientes(e.target.value).then(() => { const x = $('#clQ'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }), 500); };
  const form = c => {
    const novo = !c; c = c || {};
    const m = abrirModal(novo ? 'Novo cliente' : 'Cliente', `<div class="campos">
      <div class="campo"><label for="kC">Código no B2Click</label><input id="kC" value="${esc(c.Codigo || '')}" ${novo ? '' : 'disabled'}></div>
      <div class="campo"><label for="kN">Nome</label><input id="kN" value="${esc(c.Nome || '')}"></div>
      <div class="campo"><label for="kE">Empresa / fantasia</label><input id="kE" value="${esc(c.Empresa || '')}"></div>
      <div class="campo"><label for="kP">Placas (separe por vírgula)</label><input id="kP" value="${esc(c.Placas || '')}" autocapitalize="characters"></div>
      <div class="campo largo"><label for="kOi">Obs. para imprimir na comanda</label><textarea id="kOi" rows="2" placeholder="Ex.: exige KM e placa na nota">${esc(c.ObsImprimir || '')}</textarea></div>
      <div class="campo largo"><label for="kOn">Obs. interna (só na tela do caixa, nunca impressa)</label><textarea id="kOn" rows="2" placeholder="Ex.: só a prazo com autorização do gerente">${esc(c.ObsInterna || '')}</textarea></div></div>
      <p class="suave peq">Não guarde CPF nem dados pessoais aqui.</p><div class="botoes fim"><button class="btn btn-oleo" id="kOk">Salvar</button></div>`);
    $('#kOk', m.el).onclick = e => ocupado(e.currentTarget, async () => {
      await api('salvarCliente', { cliente: { Codigo: $('#kC', m.el).value.trim(), Nome: $('#kN', m.el).value.trim(), Empresa: $('#kE', m.el).value.trim(), Placas: $('#kP', m.el).value, ObsImprimir: $('#kOi', m.el).value.trim(), ObsInterna: $('#kOn', m.el).value.trim() } });
      m.fechar(); toast('Cliente salvo.'); ajClientes($('#clQ') ? $('#clQ').value : '');
    });
  };
  $('#clNovo').onclick = () => form(null);
  $('#clRank').onclick = importarRankingClientes;
  $$('[data-c]').forEach(b => { b.onclick = () => form(j.lista[+b.dataset.c]); });
}
async function ajProdutos(q) {
  const j = await api('produtos', { q: q || '' });
  $('#aj').innerHTML = `<div class="bloco"><div class="cab"><h2>Produtos</h2><div class="botoes">${nivel() >= 3 ? '<button class="btn btn-peq btn-oleo" id="prArq">📄 Subir arquivo (Excel/CSV)</button><button class="btn btn-peq" id="prPar">Importar do estoque único (Parciais)</button><button class="btn btn-peq" id="prImp">Importar do Troca de Óleo</button><button class="btn btn-peq" id="prNovo">+ Novo</button>' : ''}</div></div>
    <input id="prQ" type="search" placeholder="Buscar por nome, código ou código de barras" value="${esc(q || '')}">
    <p class="suave peq">${j.total} produto(s)${j.total > 100 ? ' – mostrando 100' : ''}. ${j.estoque ? `Estoque único (Parciais): relatório de ${esc(dataBR(j.estoque.relEm))} ${esc(String(j.estoque.relEm).slice(11, 16))} (${esc(j.estoque.origem === 'TROCA' ? 'enviado pelo Troca de Óleo' : 'enviado pelo Parciais')}) menos as baixas de comandas, O.S. e parciais.` : 'Estoque único: ainda sem relatório de estoque no Parciais.'}</p>
    <div class="rolar"><table class="tab"><thead><tr><th>Código</th><th>Nome</th><th>Código de barras</th><th>Grupo</th><th class="r">Preço</th><th>Atualizado</th><th class="r">Estoque</th></tr></thead><tbody>${j.lista.map((p, i) => `<tr${nivel() >= 3 ? ` data-p="${i}" class="clicavel"` : ''}><td>${esc(p.Codigo)}</td><td>${esc(p.Nome)}</td><td>${esc(p.Barras)}</td><td>${esc(p.Grupo)}</td><td class="r num">${esc(brl(p.Preco))}</td><td class="peq ${precoValido(p) ? '' : 'suave'}">${p.PrecoEm ? dataBR(p.PrecoEm).slice(0, 5) + ' ' + hora(p.PrecoEm) : ''}${p.Preco && !precoValido(p) ? ' (vencido)' : ''}</td><td class="r num">${p.Estoque === '' || p.Estoque == null ? '<span class="suave">–</span>' : `<span style="${+p.Estoque <= 0 ? 'color:#b91c1c;font-weight:700' : ''}">${esc(qtd(p.Estoque))}</span>`}</td></tr>`).join('')}</tbody></table></div></div>`;
  let tm; $('#prQ').oninput = e => { clearTimeout(tm); tm = setTimeout(() => ajProdutos(e.target.value).then(() => { const x = $('#prQ'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }), 500); };
  const form = p => {
    const novo = !p; p = p || {};
    const m = abrirModal(novo ? 'Novo produto' : 'Produto', `<div class="campos"><div class="campo"><label for="qC">Código B2Click</label><input id="qC" value="${esc(p.Codigo || '')}" ${novo ? '' : 'disabled'}></div><div class="campo"><label for="qN">Nome</label><input id="qN" value="${esc(p.Nome || '')}"></div><div class="campo"><label for="qB">Código(s) de barras</label><input id="qB" value="${esc(p.Barras || '')}" inputmode="numeric"></div><div class="campo"><label for="qG">Grupo</label><input id="qG" value="${esc(p.Grupo || '')}"></div><div class="campo"><label for="qP">Preço (R$)</label><input id="qP" inputmode="decimal" value="${esc(qtd(p.Preco || ''))}"></div></div><div class="botoes fim"><button class="btn btn-oleo" id="qOk">Salvar</button></div>`);
    $('#qOk', m.el).onclick = e => ocupado(e.currentTarget, async () => { await api('salvarProduto', { produto: { Codigo: $('#qC', m.el).value.trim(), Nome: $('#qN', m.el).value.trim(), Barras: $('#qB', m.el).value.trim(), Grupo: $('#qG', m.el).value.trim(), Preco: $('#qP', m.el).value.trim() } }); m.fechar(); toast('Produto salvo.'); await carregarInicio(); ajProdutos($('#prQ').value); });
  };
  if ($('#prNovo')) $('#prNovo').onclick = () => form(null);
  if ($('#prArq')) $('#prArq').onclick = importarArquivoProdutos;
  if ($('#prPar')) $('#prPar').onclick = e => ocupado(e.currentTarget, async () => { if (!await confirmar('Atualizar nome, código de barras, grupo e preço dos produtos pelo último relatório de estoque do Parciais?', 'Importar')) return; const r = await api('importarParciais'); toast(r.msg); await carregarInicio(); ajProdutos(); });
  if ($('#prImp')) $('#prImp').onclick = e => ocupado(e.currentTarget, async () => { if (!await confirmar('Copiar produtos e clientes (código, nome e placas) da planilha do Troca de Óleo? As observações daqui são mantidas.', 'Importar')) return; const r = await api('importarTroca'); toast(r.msg); await carregarInicio(); ajProdutos(); });
  $$('[data-p]').forEach(r => { r.onclick = () => form(j.lista[+r.dataset.p]); });
}

/* ============ AVISOS (a cada minuto) ============ */
const cfgAvisos = () => Object.assign({ som: 'POSTO', notif: true }, ls('cmd_avisos') || {});
let VIG = null, AUDIO = null;
function iniciarVigia() {
  pararVigia();
  // v1.12.0: frentista confere a cada 45 s ou mais; caixa/líder no tempo do posto (mínimo 15 s)
  const base = (S.posto && S.posto.AtualizarSeg) || 60, seg = (S.user || {}).Perfil === 'FRENTISTA' ? Math.max(20, base) : Math.max(15, base);
  VIG = { t: setInterval(vigiar, seg * 1000), ver: '', mudou: null, msg: null, enviadas: null, ultEnv: null, status: null };
  const v0 = VIG; setTimeout(() => { if (VIG === v0) vigiar(true); }, 2500);   // 1.15.0: deixa a 1ª tela carregar antes
}
function pararVigia() { if (VIG) clearInterval(VIG.t); VIG = null; }
document.addEventListener('click', () => { try { if (!AUDIO) AUDIO = new (window.AudioContext || window.webkitAudioContext)(); if (AUDIO.state === 'suspended') AUDIO.resume(); } catch (e) { } }, { capture: true });
function bipe() { try { if (!AUDIO) AUDIO = new (window.AudioContext || window.webkitAudioContext)(); [0, .22].forEach(t => { const o = AUDIO.createOscillator(), g = AUDIO.createGain(); o.frequency.value = 880; o.connect(g); g.connect(AUDIO.destination); g.gain.setValueAtTime(.25, AUDIO.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, AUDIO.currentTime + t + .18); o.start(AUDIO.currentTime + t); o.stop(AUDIO.currentTime + t + .2); }); } catch (e) { } }
function falar(t) { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { } }
function avisar(titulo, texto, fala) {
  const c = cfgAvisos(), som = c.som === 'POSTO' ? ((S.posto || {}).SomAviso || 'AMBOS') : c.som;
  if (som === 'BIPE' || som === 'AMBOS') bipe();
  if (som === 'FALA' || som === 'AMBOS') setTimeout(() => falar(fala || 'Comanda'), som === 'AMBOS' ? 500 : 0);
  toast(titulo + (texto ? ': ' + texto : ''));
  if (c.notif && 'Notification' in window && Notification.permission === 'granted' && document.hidden) { try { new Notification(titulo, { body: texto || '', icon: 'icone.svg', tag: 'comanda' }); } catch (e) { } }
}
async function vigiar(primeira) {
  if (!S.token || !VIG) return;
  if (lerSaida().length) enviarSaida();
  syncRascPendentes();
  let j;
  try { j = await api('novidades', { ver: (VIG && VIG.ver) || '' }); } catch (e) { return; }
  if (j.mesmo) return; // nada mudou no posto desde a última conferência (resposta rápida do servidor)
  if (VIG && j.ver) VIG.ver = j.ver;
  const V0 = VIG; if (!V0) return;
  if (j.ultimaMsg && V0.msg !== null && j.ultimaMsg.Id !== V0.msg && !(S.tela === 'chat' && !document.hidden)) avisar('Mensagem de ' + j.ultimaMsg.DeNome, j.ultimaMsg.Texto, 'Mensagem');
  V0.msg = j.ultimaMsg ? j.ultimaMsg.Id : (V0.msg || '');
  if (nivel() >= 2 && V0.ultEnv !== null && j.ultimaEnviada && j.ultimaEnviada !== V0.ultEnv && j.enviadas >= (V0.enviadas || 0)) avisar('Nova comanda', j.enviadas + ' aguardando', 'Comanda');
  V0.ultEnv = j.ultimaEnviada; V0.enviadas = j.enviadas;
  if (V0.mudou !== null && j.mudou !== V0.mudou) {
    if (fazComanda()) await mudancasFrentista();
    const digitando = document.querySelector('.modal-fundo') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (!digitando) { if (S.tela === 'status') telaStatus().catch(() => {}); if (S.tela === 'fila') telaFila(true, true).catch(() => {}); if (S.tela === 'painel') telaPainel().catch(() => {}); }
  }
  if (fazComanda() && V0.status === null) await mudancasFrentista(true);
  if (S.tela === 'abast' && j.abastAssin !== V0.abast && V0.abast !== undefined && !document.querySelector('.modal-fundo')) telaAbast().catch(() => {});
  V0.abast = j.abastAssin;
  V0.mudou = j.mudou;
  if (S.tela === 'chat' && j.ultimaMsg && !primeira && CHATV.atualiza) await CHATV.atualiza().catch(() => {});
}
async function mudancasFrentista(soGuardar) {
  try {
    const j = await api('minhas'), novo = {};
    j.lista.forEach(c => { novo[c.Id] = c.Status; });
    if (!soGuardar && VIG && VIG.status) j.lista.forEach(c => { const a = VIG.status[c.Id]; if (a && a !== c.Status) avisar('Comanda ' + nCmd(c.Numero), (STATUS[c.Status] || [c.Status])[0] + (c.Placa ? ' – ' + c.Placa : ''), 'Comanda ' + (STATUS[c.Status] || [''])[0]); });
    if (VIG) VIG.status = novo;
  } catch (e) { }
}
function configurarAvisos() {
  const c = cfgAvisos();
  const perm = 'Notification' in window ? Notification.permission : 'indisponível';
  const m = abrirModal('Avisos neste aparelho', `<p class="suave peq">O app confere novidades a cada ${(S.posto || {}).AtualizarSeg || 60} segundos enquanto estiver aberto (mesmo em outra aba).</p>
    <div class="campo"><label for="avS">Som</label><select id="avS"><option value="POSTO">Padrão do posto</option><option value="AMBOS">Bipe + fala "comanda"</option><option value="BIPE">Só bipe</option><option value="FALA">Só fala</option><option value="NAO">Sem som</option></select></div>
    <label class="check"><input type="checkbox" id="avN" ${c.notif ? 'checked' : ''}> Notificação do navegador quando o app estiver em segundo plano</label>
    <p class="peq">Permissão de notificação: <b>${perm === 'granted' ? 'liberada' : perm === 'denied' ? 'bloqueada (libere no cadeado da barra de endereço)' : perm}</b></p>
    <div class="botoes"><button class="btn" id="avT">Testar aviso</button>${perm === 'default' ? '<button class="btn" id="avP">Liberar notificações</button>' : ''}<span class="cresce"></span><button class="btn btn-oleo" id="avOk">Salvar</button></div>`);
  $('#avS', m.el).value = c.som;
  $('#avT', m.el).onclick = () => { ls('cmd_avisos', { som: $('#avS', m.el).value, notif: $('#avN', m.el).checked }); avisar('Teste', 'assim chegam os avisos', 'Comanda'); };
  if ($('#avP', m.el)) $('#avP', m.el).onclick = () => Notification.requestPermission().then(() => { m.fechar(); configurarAvisos(); });
  $('#avOk', m.el).onclick = () => { ls('cmd_avisos', { som: $('#avS', m.el).value, notif: $('#avN', m.el).checked }); m.fechar(); toast('Avisos salvos.'); };
}

/* ============ CAPTAÇÕES E ACESSOS (líder / gerente) ============ */
async function painelCaptacoes(el) {
  el.innerHTML = '<p class="vazio">Carregando…</p>';
  const j = await api('captacoes', { dias: 90 });
  S.capPerguntas = j.perguntas; S.capLink = j.link;
  const possiveis = j.lista.filter(x => !x.Cliente && !x.Captada);
  el.innerHTML = `<div class="bloco"><h2>Possíveis captações <span class="selo alerta">${possiveis.length}</span></h2>
    <p class="suave peq">Placas e empresas atendidas nos últimos 90 dias sem cliente cadastrado/confirmado. Toque em "Virar captação" para preencher a ficha (vai para o Teams do posto).</p>
    <div class="rolar"><table class="tab"><thead><tr><th>Placa</th><th>Empresa / motorista</th><th class="r">Vezes</th><th>Última</th><th>Frentistas</th><th>Situação</th><th></th></tr></thead><tbody>
    ${j.lista.map((x, i) => `<tr class="${!x.Cliente && !x.Captada ? 'destaque' : ''}"><td>${esc(fmtPlaca(x.Placa)) || '—'}</td><td>${esc(x.Empresa)}<br><span class="peq suave">${esc(x.Motorista)}</span></td><td class="r num">${x.Vezes}</td><td>${dataBR(x.Ultima + 'T')}</td><td class="peq">${esc(x.Frentistas)}</td>
      <td>${x.Cliente ? `<span class="selo ok">cliente</span><br><span class="peq">${esc(x.Cliente)}</span>` : x.Captada ? `<span class="selo azul">captada ${dataBR(x.Captada)}</span>` : '<span class="selo alerta">possível captação</span>'}</td>
      <td>${!x.Cliente ? `<button class="btn btn-peq" data-cap="${i}">Virar captação</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="vazio">Nada no período.</td></tr>'}</tbody></table></div></div>`;
  $$('[data-cap]', el).forEach(b => { b.onclick = () => { const x = j.lista[+b.dataset.cap]; fichaCaptacao({ Placa: x.Placa, Empresa: x.Empresa, Motorista: x.Motorista, ComandaId: x.ComandaId }, () => painelCaptacoes(el)); }; });
}
async function fichaCaptacao(d, depois) {
  const pg = (S.posto && S.posto.PerguntasCaptacao) || S.capPerguntas || [];
  S.capLink = (S.posto && S.posto.LinkCaptacao) || S.capLink || '';
  const m = abrirModal('Ficha de captação', `<div class="campos"><div class="campo"><label for="kpPl">Placa</label><input id="kpPl" value="${esc(fmtPlaca(d.Placa || ''))}"></div><div class="campo"><label for="kpEm">Empresa</label><input id="kpEm" value="${esc(d.Empresa || '')}"></div><div class="campo"><label for="kpMo">Motorista</label><input id="kpMo" value="${esc(d.Motorista || '')}"></div></div>
    ${pg.map((p, i) => `<div class="campo"><label for="kq${i}">${esc(p)}</label><input id="kq${i}" value="${i === pg.length - 1 && d.obs ? esc(d.obs) : ''}"></div>`).join('')}
    <p class="suave peq">Não anote CPF. ${S.capLink ? 'Depois de salvar, dá para abrir também o link oficial de captação.' : ''}</p>
    <div class="botoes fim">${S.capLink ? `<a class="btn" href="${esc(S.capLink)}" target="_blank" rel="noopener">Abrir link de captação</a>` : ''}<button class="btn btn-oleo" id="kpOk">Salvar e enviar ao Teams</button></div>`);
  $('#kpOk', m.el).onclick = e => ocupado(e.currentTarget, async () => {
    const r = await api('registrarCaptacao', { dados: { placa: $('#kpPl', m.el).value, empresa: $('#kpEm', m.el).value, motorista: $('#kpMo', m.el).value, comandaId: d.ComandaId || '', respostas: pg.map((p, i) => ({ p, r: $('#kq' + i, m.el).value })) } });
    m.fechar(); toast('Captação registrada' + (r.teams === 'enviado' ? ' e enviada ao Teams.' : r.teams === 'não configurado' ? ' (Teams não configurado em Ajustes).' : ' – Teams: ' + r.teams), r.teams === 'enviado' || r.teams === 'não configurado' ? '' : 'erro');
    if (depois) depois();
  });
}
async function painelAcessos(el) {
  const hoje = new Date(agoraMs()).toISOString().slice(0, 10);
  el.innerHTML = '<p class="vazio">Carregando…</p>';
  const de = S.acessosDe || hoje;
  const j = await api('acessos', { de });
  el.innerHTML = `<div class="bloco"><div class="cab"><h2>Acessos ao app</h2><label class="peq">Desde <input type="date" id="acDe" value="${de}" style="min-height:2.2rem"></label></div>
    <p class="suave peq">"Até" é o último sinal do app aberto (atualiza a cada ~2 min de uso).</p>
    <div class="rolar"><table class="tab"><thead><tr><th>Pessoa</th><th>Perfil</th><th>Entrou</th><th>Até</th><th class="r">Tempo</th></tr></thead><tbody>
    ${j.lista.map(a => `<tr><td>${esc(a.Nome)} <span class="peq suave">${esc(a.Login)}</span></td><td>${esc(NOME_PERFIL[a.Perfil] || a.Perfil)}</td><td>${dataBR(a.Inicio).slice(0, 5)} ${hora(a.Inicio)}</td><td>${hora(a.UltimoSinal)}</td><td class="r num">${a.Minutos >= 60 ? Math.floor(a.Minutos / 60) + 'h' + String(a.Minutos % 60).padStart(2, '0') : a.Minutos + ' min'}</td></tr>`).join('') || '<tr><td colspan="5" class="vazio">Nenhum acesso.</td></tr>'}</tbody></table></div></div>`;
  $('#acDe', el).onchange = e => { S.acessosDe = e.target.value; painelAcessos(el); };
}

/* ============ ARQUIVO DE PRODUTOS (Excel/CSV do B2Click) ============ */
async function lerPlanilhaArquivo(f) {
  if (!window.XLSX) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const buf = await f.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
}
function mapearColunas(linhas) {
  const alvo = { Codigo: /^(cod(igo)?|c[oó]d\.?|codigo produto|cod\.? produto|c[oó]digo interno)$/i, Nome: /(descri|produto|nome)/i, Barras: /(barra|ean|gtin)/i, Grupo: /(grupo|setor|categoria)/i, Preco: /(pre[cç]o|valor venda|venda|unit)/i };
  for (let i = 0; i < Math.min(15, linhas.length); i++) {
    const cab = linhas[i].map(x => String(x).trim()), m = {}, U = cab.map(h => h.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    if (cab.filter(Boolean).length < 3) continue; // linhas de cabeçalho do relatório ("Exibir código interno…")
    // relatório de estoque do B2Click: PRODUTO = código, NOME = descrição, NOME_GRUPO = grupo, PRECO = preço de venda
    if (U.includes('PRODUTO') && U.includes('NOME')) { m.Codigo = U.indexOf('PRODUTO'); m.Nome = U.indexOf('NOME'); if (U.includes('NOME_GRUPO')) m.Grupo = U.indexOf('NOME_GRUPO'); if (U.includes('BARRAS')) m.Barras = U.indexOf('BARRAS'); if (U.includes('PRECO')) m.Preco = U.indexOf('PRECO'); }
    cab.forEach((h, k) => { const hn = h.normalize('NFD').replace(/[̀-ͯ]/g, ''); Object.entries(alvo).forEach(([c, re]) => { if (m[c] === undefined && re.test(hn) && !(c === 'Nome' && /barra/i.test(hn)) && !(c === 'Codigo' && /barra/i.test(hn))) m[c] = k; }); });
    if (m.Codigo === undefined) cab.forEach((h, k) => { if (m.Codigo === undefined && /c[oó]d/i.test(h) && !/barra/i.test(h)) m.Codigo = k; });
    if (m.Codigo !== undefined && (m.Nome !== undefined || m.Preco !== undefined)) return { linha: i, m, cab };
  }
  return null;
}
/** Relatório "Ranking de clientes" do B2Click: só código e nome do cliente (valor e lucro não são enviados). */
async function importarRankingClientes() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xls,.csv';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const L = await lerPlanilhaArquivo(f), U = r => r.map(x => String(x).trim().toUpperCase());
      const hi = L.findIndex(r => U(r).includes('CODIGO') && U(r).includes('NOME'));
      if (hi < 0) throw new Error('Não achei as colunas CODIGO e NOME (relatório Ranking de clientes do B2Click).');
      const H = U(L[hi]), cE = H.indexOf('COD_EMPRESA'), cF = H.indexOf('NOME_FANTASIA'), cC = H.indexOf('CODIGO'), cN = H.indexOf('NOME');
      const rows = L.slice(hi + 1).map(r => ({ e: cE >= 0 ? String(r[cE]).replace(/\.0+$/, '').trim() : '', f: cF >= 0 ? String(r[cF]).trim() : '', Codigo: String(r[cC] ?? '').replace(/\.0+$/, '').trim(), Nome: String(r[cN] ?? '').trim().slice(0, 120) })).filter(r => /^\d+$/.test(r.Codigo) && r.Nome);
      const emps = {}; rows.forEach(r => { emps[r.e] = emps[r.e] || { f: r.f, n: 0 }; emps[r.e].n++; });
      const nz = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/POSTO|PICHILAU/g, '').replace(/\s+/g, ' ').trim();
      const meu = [S.posto.ParciaisPosto, S.posto.Codigo].map(x => String(x || '')).find(x => emps[x]) || Object.keys(emps).find(e => emps[e].f && (nz(S.posto.Nome).includes(nz(emps[e].f)) || nz(emps[e].f) === nz(S.posto.Codigo))), pad = meu || Object.keys(emps)[0];
      const m = abrirModal('Ranking de clientes', `<p>Arquivo <b>${esc(f.name)}</b>: ${rows.length} clientes.</p>
        <div class="campo"><label for="rkE">Empresa do B2Click</label><select id="rkE">${Object.entries(emps).map(([e, x]) => `<option value="${esc(e)}" ${e === pad ? 'selected' : ''}>${esc(e)} ${esc(x.f)} (${x.n})</option>`).join('')}</select></div>
        <p class="suave peq">Entram só o código e o nome do cliente (valores e lucro do relatório não são enviados). Cliente que já existe mantém placas e observações; clientes novos ficam só para este posto (${esc(S.posto.Nome)}).</p>
        <div class="botoes fim"><button class="btn btn-oleo" id="rkOk">Importar</button></div>`);
      $('#rkOk', m.el).onclick = e => ocupado(e.currentTarget, async () => { const e2 = $('#rkE', m.el).value, lista = rows.filter(r => r.e === e2).map(r => ({ Codigo: r.Codigo, Nome: r.Nome })); const r = await api('importarClientes', { lista }); m.fechar(); toast(r.msg); ajClientes(); });
    } catch (e) { toast(e.message, 'erro'); }
  };
  inp.click();
}
async function importarArquivoProdutos() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.xlsx,.xls,.csv';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const linhas = await lerPlanilhaArquivo(f), mp = mapearColunas(linhas);
      if (!mp) throw new Error('Não achei as colunas de código e descrição/preço no arquivo.');
      const rows = linhas.slice(mp.linha + 1).map(l => { const o = {}; Object.entries(mp.m).forEach(([c, k]) => { o[c] = String(l[k] ?? '').trim(); }); return o; }).filter(o => o.Codigo && /\d/.test(o.Codigo));
      const ex = rows.slice(0, 5);
      const m = abrirModal('Importar produtos', `<p>Arquivo <b>${esc(f.name)}</b>: ${rows.length} produtos.</p><p class="peq">Colunas encontradas: ${Object.entries(mp.m).map(([c, k]) => `${c} = "${esc(mp.cab[k])}"`).join(' · ')}</p>
        <div class="rolar"><table class="tab"><thead><tr><th>Código</th><th>Nome</th><th>Barras</th><th>Preço</th></tr></thead><tbody>${ex.map(o => `<tr><td>${esc(o.Codigo)}</td><td>${esc(o.Nome || '')}</td><td>${esc(o.Barras || '')}</td><td>${esc(o.Preco || '')}</td></tr>`).join('')}</tbody></table></div>
        <label class="check"><input type="checkbox" id="ipSo"> Produtos novos só para este posto (${esc(S.posto.Nome)})</label>
        <p class="suave peq">Preço importado vale por ${S.posto.PrecoValidadeHoras || 24} h no app do frentista. Depois disso o frentista digita.</p>
        <div class="botoes fim"><button class="btn btn-oleo" id="ipOk">Importar</button></div>`);
      $('#ipOk', m.el).onclick = e => ocupado(e.currentTarget, async () => { const r = await api('importarProdutos', { linhas: rows, soPosto: $('#ipSo', m.el).checked }); m.fechar(); toast(r.msg); await carregarInicio(); ajProdutos(); });
    } catch (e) { toast(e.message, 'erro'); }
  };
  inp.click();
}

/* ============ FILA DE SAÍDA (sem internet) ============ */
const chaveSaida = () => `cmd_saida_${S.user.Login}`;
const lerSaida = () => (S.user && ls(chaveSaida())) || [];
function porNaSaida(corpo) { const l = lerSaida(); l.push({ ...corpo, ts: Date.now(), tent: 0 }); ls(chaveSaida(), l); marcarSaida(); }
let ENVIANDO = false;
async function enviarSaida() {
  if (ENVIANDO || !S.user) return 0; const l = lerSaida(); if (!l.length) return 0;
  ENVIANDO = true; let n = 0;
  try {
    for (const x of l.slice()) {
      try { await api('criarComanda', { idLocal: x.idLocal, slot: x.slot, dados: x.dados }); n++; ls(chaveSaida(), lerSaida().filter(y => y.idLocal !== x.idLocal)); }
      catch (e) { const l2 = lerSaida(), y = l2.find(z => z.idLocal === x.idLocal); if (y) { y.tent = (y.tent || 0) + 1; y.ult = Date.now(); if (!e.rede) y.erro = e.message; ls(chaveSaida(), l2); } if (e.rede) break; }
    }
  } finally { ENVIANDO = false; marcarSaida(); }
  if (n) { avisar('Comanda enviada', n + ' comanda(s) chegaram ao caixa', 'Comanda enviada'); if (S.tela === 'status') telaStatus().catch(() => {}); }
  return n;
}
function marcarSaida() { const b = $('#nav [data-tela="status"]'); if (!b) return; let x = $('#bSaida'); const n = lerSaida().length; if (!x) { b.insertAdjacentHTML('beforeend', '<span class="badge amarela oculto" id="bSaida"></span>'); x = $('#bSaida'); } x.textContent = n; x.classList.toggle('oculto', !n); }
function marcarRede(ok) { S.online = ok; const t = $('#rede'); if (t) { t.textContent = ok ? '' : '📵 sem internet'; t.classList.toggle('oculto', ok); } }
window.addEventListener('online', () => { marcarRede(true); enviarSaida(); });
window.addEventListener('offline', () => marcarRede(false));
setInterval(() => { if (lerSaida().length) enviarSaida(); }, 20000);

/* ============ EQUIPE / PLANTÃO ============ */
function emPlantao(x) {
  const d = new Date(agoraMs());
  if (!/^\d\d:\d\d$/.test(x.HoraInicio || '') || !/^\d\d:\d\d$/.test(x.HoraFim || '')) return false;
  const m = d.getUTCHours() * 60 + d.getUTCMinutes(), a = +x.HoraInicio.slice(0, 2) * 60 + +x.HoraInicio.slice(3), b = +x.HoraFim.slice(0, 2) * 60 + +x.HoraFim.slice(3);
  const dentro = a <= b ? m >= a && m <= b : m >= a || m <= b;
  if (!dentro) return false;
  const dt = new Date(d.getTime() - (a > b && m <= b ? 864e5 : 0)), dIso = dt.toISOString().slice(0, 10), dia = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'][dt.getUTCDay()];
  if (String(x.Folgas || '').includes(dia)) return false;
  return trabalhaNoDia(x, dIso);
}
function opcoesVendedor(sel, incluirEu = true) {
  const outros = S.equipe.filter(x => x.Login !== S.user.Login);
  const pl = outros.filter(x => x.Perfil === 'FRENTISTA' && emPlantao(x)), resto = outros.filter(x => !pl.includes(x));
  const op = x => `<option value="${esc(x.Login)}"${x.Login === sel ? ' selected' : ''}>${esc(x.Nome)}</option>`;
  return (incluirEu ? `<option value="">${S.user.Perfil === 'FRENTISTA' ? 'Minha venda' : 'Minha venda (meu cartão)'}</option>` : '') + (pl.length ? `<optgroup label="No meu plantão">${pl.map(op).join('')}</optgroup>` : '') + (resto.length ? `<optgroup label="Demais">${resto.map(op).join('')}</optgroup>` : '');
}
/** Dividir: escolhe o outro vendedor e a quantidade dele; o restante fica com quem fez a comanda. */
function dividirVenda(total, unidade) {
  return new Promise(res => {
    let feito = false;
    const m = abrirModal('Dividir venda', `<p class="peq">Total: <b>${esc(qtd(total))} ${esc(unidade)}</b>. Escolha o outro vendedor e quanto é dele; o restante fica com você.</p>
      <div class="campo"><label for="dvV">Outro vendedor</label><select id="dvV">${opcoesVendedor('', false)}</select></div>
      <div class="campo"><label for="dvQ">Quantidade dele (${esc(unidade)})</label><input id="dvQ" inputmode="decimal"></div><p class="peq" id="dvR"></p>
      <div class="botoes fim"><button class="btn btn-oleo" id="dvOk">Dividir</button></div>`, { aoFechar: () => { if (!feito) res(null); } });
    const calc = () => { const q = num($('#dvQ', m.el).value); $('#dvR', m.el).textContent = q > 0 && q < num(total) ? `Fica com você: ${qtd(Math.round((num(total) - q) * 1000) / 1000)} ${unidade}` : ''; };
    $('#dvQ', m.el).oninput = calc;
    $('#dvOk', m.el).onclick = () => { const v = $('#dvV', m.el).value, q = num($('#dvQ', m.el).value); if (!v) return toast('Escolha o vendedor.', 'erro'); if (!(q > 0 && q < num(total))) return toast('Quantidade deve ser menor que o total.', 'erro'); feito = true; m.fechar(); res({ vendedor: v, qtd: q, resto: Math.round((num(total) - q) * 1000) / 1000 }); };
  });
}

function porVendedorHtml(c) {
  const g = {};
  (c.Abastecimentos || []).forEach(a => { const k = a.vendedorNome || a.vendedor || c.FrentistaNome; (g[k] = g[k] || { l: 0, v: 0, n: 0, p: 0 }); g[k].l += num(a.litros); g[k].v += num(a.valor); g[k].n++; });
  (c.Produtos || []).forEach(p => { const k = p.vendedorNome || p.vendedor || c.FrentistaNome; (g[k] = g[k] || { l: 0, v: 0, n: 0, p: 0 }); g[k].p += num(p.qtd); });
  const ks = Object.keys(g); if (ks.length < 2) return '';
  return `<div class="precos-box"><b>Vendas por vendedor</b>${ks.map(k => `<p class="peq precos-l">👤 <b>${esc(k)}</b>: ${g[k].n ? `${g[k].n} abast.${g[k].l ? ' · ' + qtd(g[k].l) + ' L' : ''}${g[k].v ? ' · ' + brl(g[k].v) : ''}` : ''}${g[k].p ? ` · ${qtd(g[k].p)} un. produtos` : ''}</p>`).join('')}</div>`;
}

/* ============ ADICIONAR NA COMANDA ENVIADA (comanda compartilhada) ============ */
async function adicionarNaComanda(c) {
  const r = { ab: [], ar: [], pr: [], fotos: [] };
  const p = await passo('Adicionar na comanda ' + nCmd(c.Numero), '<p>Acrescente abastecimento ou produto. Fica na mesma comanda, no nome de <b>' + esc(S.user.Perfil === 'FRENTISTA' || c.Frentista === S.user.Login || (c.Donos || []).includes(S.user.Login) ? S.user.Nome : c.FrentistaNome) + '</b>.</p>', [['foto', '⛽ Foto da bomba', 'btn-oleo'], ['manual', '✍️ Digitar bico/litros'], ['scan', '📷 Produto (código de barras)']]);
  if (!p) return;
  if (p.v === 'scan') {
    const cod = await escanear(); if (!cod) return; const pr = S.prodBar[cod] || S.produtos.find(x => x.Codigo === cod); if (!pr) return toast('Código não cadastrado.', 'erro');
    const q = await perguntarTexto(pr.Nome, 'Quantidade', { area: false, numerico: true, valor: '1', botao: 'Adicionar' }); if (!q) return;
    r.pr.push({ codigo: pr.Codigo, nome: pr.Nome, barras: String(pr.Barras || '').split(/[;,\s]+/)[0] || '', qtd: String(num(q) || 1), preco: precoValido(pr) ? pr.Preco : '' });
  } else {
    let mini = null, nums = [];
    if (p.v === 'foto') { const f = await fotoPromise(); mini = f.mini; toast('Lendo a bomba…'); nums = ((await lerTexto(f.img, '0123456789.,')).match(/\d{1,5}[.,]\d{1,3}/g) || []).map(x => x.replace('.', ',')); }
    const d = await passo('Abastecimento', `${mini ? `<img src="${mini}" class="foto-grande" alt="Bomba">` : ''}<div class="campos"><div class="campo"><label for="aB">Bico</label><input id="aB" inputmode="numeric"></div><div class="campo"><label for="aV">Valor R$</label><input id="aV" inputmode="decimal" value="${esc(nums.find(x => /,\d{2}$/.test(x)) || '')}"></div><div class="campo"><label for="aL">Litros</label><input id="aL" inputmode="decimal" value="${esc(nums.find(x => /,\d{3}$/.test(x)) || '')}"></div></div>`, [['ok', 'Adicionar', 'btn-oleo']]);
    if (!d) return; const b = acharBico(d.dados.aB); if (!b) return toast('Bico não cadastrado.', 'erro'); if (b.lacrado) return toast('Bico LACRADO.', 'erro');
    if (b.tipo === 'ARLA') r.ar.push({ tipo: 'BICO', bico: b.bico, produto: b.produto, qtd: d.dados.aL, valor: d.dados.aV }); else r.ab.push({ bico: b.bico, produto: b.produto, litros: d.dados.aL, valor: d.dados.aV });
    if (mini) r.fotos.push({ tipo: 'BOMBA', dados: mini });
  }
  try { const j = await api('adicionarItens', { id: c.Id, dados: { abastecimentos: r.ab, arla: r.ar, produtos: r.pr, fotos: r.fotos } }); toast('Adicionado na comanda ' + nCmd(c.Numero) + '.'); if (S.tela === 'fila') { S.atual = j.comanda; atualizarNaLista(j.comanda); desenharFila(); desenharDetalhe(j.comanda); } else telaStatus(); } catch (e) { toast(e.message, 'erro'); }
}

/* ============ ASSISTENTE "VIA FOTO" ============ */
function passo(titulo, html, botoes) {
  return new Promise(res => {
    let feito = false;
    const m = abrirModal(titulo, html + `<div class="botoes col" style="margin-top:.8rem">${botoes.map(([v, t, c]) => `<button class="btn ${c || ''}" data-ps="${v}">${t}</button>`).join('')}</div>`, { aoFechar: () => { if (!feito) res(null); } });
    $$('[data-ps]', m.el).forEach(b => { b.onclick = () => { feito = true; const ret = { v: b.dataset.ps, el: m.el }; const dados = {}; $$('input,select,textarea', m.el).forEach(x => { if (x.id) dados[x.id] = x.value; }); m.fechar(); res({ ...ret, dados }); }; });
  });
}
const fotoPromise = () => new Promise(res => tirarFoto(async (img, mini) => res({ img, mini })));
async function assistenteFoto(r, guardar, fim) {
  r.fotos = r.fotos || [];
  // 1) bico(s) digitado(s)
  for (;;) {
    const p = await passo(r.ab.length || r.ar.length ? 'Mais um bico?' : '1. Bico', `${r.ab.length || r.ar.length ? `<p class="peq">Bicos: <b>${esc(r.ab.map(a => a.bico).concat(r.ar.filter(a => a.tipo === 'BICO').map(a => a.bico)).join(', '))}</b></p>` : ''}
      <div class="campos"><div class="campo"><label for="wB">Nº do bico</label><input id="wB" inputmode="numeric" class="bico-in"></div><div class="campo"><label for="wL">Litros (opcional)</label><input id="wL" inputmode="decimal"></div><div class="campo"><label for="wV">Valor R$ (opcional)</label><input id="wV" inputmode="decimal"></div>
      ${S.equipe.some(x => x.Perfil === 'FRENTISTA' && x.Login !== S.user.Login) ? `<div class="campo"><label for="wVd">De quem</label><select id="wVd">${opcoesVendedor('')}</select></div>` : ''}</div>`,
      r.ab.length || r.ar.length ? [['ok', 'Adicionar este bico', 'btn-oleo'], ['seguir', 'Seguir para a foto da frente']] : [['ok', 'Adicionar bico', 'btn-oleo'], ['seguir', 'Sem bico (só produto) – seguir']]);
    if (!p) return fim();
    if (p.v !== 'ok') break;
    const b = acharBico(p.dados.wB);
    if (!b) { toast('Bico não cadastrado.', 'erro'); continue; }
    if (b.lacrado) { toast('Bico ' + b.bico + ' LACRADO' + (b.motivo ? ': ' + b.motivo : '') + '.', 'erro'); continue; }
    if (b.tipo === 'ARLA') r.ar.push({ tipo: 'BICO', bico: b.bico, produto: b.produto, qtd: p.dados.wL || '', valor: p.dados.wV || '' });
    else r.ab.push({ bico: b.bico, produto: b.produto, litros: p.dados.wL || '', valor: p.dados.wV || '', vendedor: p.dados.wVd || '' });
    guardar();
  }
  // 2) foto(s) da frente – lê a placa
  for (;;) {
    const n = r.fotos.filter(f => f.tipo === 'PLACA').length;
    const p = await passo('2. Frente do veículo', `<p>${n ? n + ' foto(s) da frente. ' : ''}Tire a foto da <b>frente da carreta/veículo</b> mostrando a placa.${r.placa ? ' Placa: <b>' + esc(fmtPlaca(r.placa)) + '</b>.' : ''}</p>`,
      [['foto', n ? '📷 Tirar outra foto' : '📷 Tirar foto da frente', 'btn-oleo'], ['seguir', n || r.placa ? 'Seguir para produtos' : 'Pular (digitar a placa depois)']]);
    if (!p) return fim();
    if (p.v !== 'foto') break;
    const f = await fotoPromise(); r.fotos.push({ tipo: 'PLACA', dados: f.mini, idLocal: idFoto() }); guardar(); toast('Lendo a placa…');
    const t = await lerTexto(f.img, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'); const m = normPlaca(t).match(/[A-Z]{3}[0-9][A-Z0-9][0-9]{2}/);
    const c = await passo('Placa', `<img src="${f.mini}" class="foto-grande" alt="Frente do veículo"><p class="peq">${m ? 'Placa lida – confira.' : 'Não consegui ler a placa nesta foto. Digite ou tire outra.'}</p><div class="campo"><label for="wPl">Placa</label><input id="wPl" class="placa-in" value="${esc(m ? fmtPlaca(m[0]) : fmtPlaca(r.placa))}" autocapitalize="characters"></div>`, [['ok', 'Confirmar', 'btn-oleo'], ['outra', 'Tirar outra foto']]);
    if (c && c.dados.wPl) { r.placa = normPlaca(c.dados.wPl); guardar(); }
    if (c && c.v === 'ok' && r.placa) break;
  }
  // 3) produtos
  for (;;) {
    p = await passo('3. Produtos', `<p>${r.pr.length ? `${r.pr.length} produto(s) na comanda. ` : ''}Leia o <b>código de barras</b> do produto.</p>`, [['scan', '📷 Ler código de barras', 'btn-oleo'], ['seguir', 'Sem mais produtos – seguir']]);
    if (!p) return fim();
    if (p.v !== 'scan') break;
    const cod = await escanear(); if (!cod) continue;
    const pr = S.prodBar[cod] || S.produtos.find(x => x.Codigo === cod);
    if (!pr) { toast('Código ' + cod + ' não está no cadastro.', 'erro'); continue; }
    const ok = precoValido(pr);
    const c = await passo(pr.Nome, `<p class="peq">cód. ${esc(pr.Codigo)} ${ok ? '· <b>' + esc(brl(pr.Preco)) + '</b> <small>' + precoEmTxt(pr) + '</small>' : pr.Preco ? '· último preço ' + esc(brl(pr.Preco)) + ' <small class="preco-velho">⚠ ' + precoEmTxt(pr) + '</small>' : ''}</p><div class="campos"><div class="campo"><label for="wQ">Quantidade</label><input id="wQ" inputmode="decimal" value="1"></div>${ok ? '' : '<div class="campo"><label for="wP">Preço un. (desatualizado – digite)</label><input id="wP" inputmode="decimal"></div>'}</div>`,
      [['meu', 'É tudo meu', 'btn-oleo'], ['dividir', 'Dividir com outro vendedor']]);
    if (!c) continue;
    const q = num(c.dados.wQ) || 1, base = { codigo: pr.Codigo, nome: pr.Nome, barras: String(pr.Barras || '').split(/[;,\s]+/)[0] || '', preco: ok ? pr.Preco : (c.dados.wP || ''), precoEm: ok ? pr.PrecoEm : '', precoDigitado: !ok && !!c.dados.wP };
    if (c.v === 'dividir' && q > 0) {
      const d = await dividirVenda(q, 'un');
      if (d) { r.pr.push({ ...base, qtd: String(d.resto), vendedor: '' }, { ...base, qtd: String(d.qtd), vendedor: d.vendedor }); guardar(); continue; }
    }
    r.pr.push({ ...base, qtd: String(q), vendedor: '' }); guardar();
  }
  // 4) obs
  const o = await passo('4. Observação', `<div class="campo"><label for="wO">Observação (opcional)</label><textarea id="wO" rows="3">${esc(r.obs || '')}</textarea></div>`, [['ok', 'Revisar e enviar', 'btn-oleo']]);
  if (o) { r.obs = o.dados.wO || ''; guardar(); }
  fim();
  toast('Confira os dados e toque em Enviar comanda.');
}

/* ============ RASCUNHO NO SERVIDOR (v1.11.0) – continua em outro celular ============ */
const idFoto = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const SYNC_T = {};
const SYNC_SIG = {}, SYNC_URG = {};
/** Assinatura do que importa para o caixa/líder e para recuperar: bicos, placa, fotos, ARLA e produtos. */
const sigRasc = r => JSON.stringify([(r.ab || []).map(a => a.bico + ':' + (a.litros || '') + ':' + (a.valor || '')), (r.ar || []).length, (r.pr || []).map(p => p.codigo + 'x' + p.qtd), r.placa, (r.fotos || []).length, r.empresa ? 1 : 0]);
/** v1.12.0: mudança importante (bico, placa, foto, produto) sobe em 2,5 s; texto (KM, motorista, obs.) sobe 30 s depois da última letra. */
function agendarSyncRasc(k) {
  const r = lerRasc(k), urg = sigRasc(r) !== SYNC_SIG[k];
  if (SYNC_URG[k] && !urg) return; // já tem envio rápido marcado
  clearTimeout(SYNC_T[k]); SYNC_URG[k] = urg;
  SYNC_T[k] = setTimeout(() => { SYNC_URG[k] = false; syncRasc(k); }, urg ? 2500 : 30000);
}
async function syncRasc(k) {
  if (!S.user || !S.token) return;
  const r = lerRasc(k);
  if (!temConteudo(r)) { if (r._srv) await apagarRascServ(k); return; }
  r.fotos = r.fotos || []; r.fotos.forEach(f => { if (!f.id && !f.idLocal) f.idLocal = idFoto(); });
  const novas = r.fotos.filter(f => !f.id).map(f => ({ tipo: f.tipo, dados: f.dados, idLocal: f.idLocal }));
  const dados = { placa: r.placa, km: r.km, motorista: r.motorista, empresa: r.empresa, ab: r.ab, ar: r.ar, pr: r.pr, obs: r.obs, idLocal: r.idLocal };
  try {
    const j = await api('salvarRascunho', { slot: k, dados, fotosNovas: novas, fotoIds: r.fotos.filter(f => f.id).map(f => f.id) });
    const atual = lerRasc(k); if (atual.idLocal !== r.idLocal) return; // comanda foi enviada/limpa nesse meio tempo
    (j.fotos || []).forEach(x => { const f = (atual.fotos || []).find(y => y.idLocal === x.idLocal); if (f) f.id = x.id; });
    atual._srv = j.em; atual._pend = false; ls(chaveRasc(k), atual); SYNC_SIG[k] = sigRasc(r);
  } catch (e) { const atual = lerRasc(k); if (temConteudo(atual)) { atual._pend = true; ls(chaveRasc(k), atual); } }
}
function syncRascPendentes() { if (!S.user) return; ['c1', 'c2', 'c3', 'c4'].forEach(k => { const r = S.user && ls(chaveRasc(k)); if (r && r._pend) syncRasc(k); }); }
async function apagarRascServ(k) { clearTimeout(SYNC_T[k]); SYNC_URG[k] = false; delete SYNC_SIG[k]; try { await api('apagarRascunho', { slot: k }); } catch (e) { } }
/** Ao entrar: traz do servidor as comandas em montagem (outro celular, internet caiu, saiu do app). */
async function recuperarRascunhos(pronto) {
  let j = pronto; if (!j) { try { j = await api('meusRascunhos'); } catch (e) { return; } }
  let n = 0;
  (j.lista || []).forEach(x => {
    const loc = lerRasc(x.slot), d = x.dados || {};
    if (temConteudo(loc) && (loc._pend || String(loc._srv || '') >= String(x.em))) return;
    const r = Object.assign(novoRasc(), { placa: d.placa || '', km: d.km || '', motorista: d.motorista || '', empresa: d.empresa || '', ab: d.ab || [], ar: d.ar || [], pr: d.pr || [], obs: d.obs || '', idLocal: d.idLocal || novoRasc().idLocal, fotos: (x.fotos || []).map(f => ({ tipo: f.tipo, dados: f.dados, id: f.id })), _srv: x.em });
    ls(chaveRasc(x.slot), r); n++;
  });
  if (n) { marcarRascunhos(); toast(n === 1 ? 'Comanda em montagem recuperada – continue de onde parou.' : n + ' comandas em montagem recuperadas.'); }
}

/* ============ ABASTECENDO (caixa, líder, gerente) ============ */
async function telaAbast() {
  ls('cmd_tela_' + S.user.Login, 'abast');
  if (!$('#abL')) V('<div class="cab"><h1>Abastecendo agora</h1><button class="btn btn-peq" id="abAt">↻ Atualizar</button></div><p class="suave peq">Comandas que os frentistas estão montando (ainda não enviadas ao caixa). Atualiza sozinho.</p><div id="abL"><p class="vazio">Carregando…</p></div>');
  $('#abAt').onclick = e => ocupado(e.currentTarget, () => telaAbast());
  const j = await api('abastecendo');
  const l = j.lista || [];
  const bicos = {}; l.forEach(x => x.bicos.forEach(b => { (bicos[b] = bicos[b] || []).push(x.nome); }));
  $('#abL').innerHTML = l.length ? `<div class="chips" style="margin:.3rem 0 .8rem">${Object.keys(bicos).sort((a, b) => +a - +b).map(b => `<span class="chip" style="cursor:default"><span class="bico-num">${esc(b)}</span> ${esc(bicos[b].map(n => String(n).split(' ')[0]).join(', '))}</span>`).join('')}</div>
    <ul class="cards">${l.map(x => { const m = minDesde(x.inicio); return `<li class="card ${m >= ((S.posto || {}).AlertaVermelhoMin || 15) ? 'vermelho' : m >= ((S.posto || {}).AlertaAmareloMin || 10) ? 'amarelo' : ''}"><div class="card-cab">${x.bicos.length ? x.bicos.map(b => `<span class="bico-num">${esc(b)}</span>`).join('') : '<span class="bico-num sem">—</span>'}<b class="cresce">${esc(x.nome)}</b>${x.placa ? `<span class="placa mini">${esc(fmtPlaca(x.placa))}</span>` : ''}</div>
      <p class="peq">Começou ${hora(x.inicio)} · <b class="tempo">${m} min</b> · atualizado ${hora(x.em)}${x.litros ? ' · ' + esc(qtd(Math.round(x.litros * 1000) / 1000)) + ' L' : ''}${x.nProd ? ' · ' + x.nProd + ' produto(s)' : ''}${x.nFotos ? ' · 📷 ' + x.nFotos : ''}${x.empresa ? ' · ' + esc(x.empresa) : ''}</p></li>`; }).join('')}</ul>`
    : '<p class="vazio">Nenhum frentista montando comanda agora.</p>';
}

/* ============ COMANDAS EM ESPERA (24 h) ============ */
const chaveEspera = () => `cmd_espera_${S.user.Login}`;
function lerEspera() { const l = (ls(chaveEspera()) || []).filter(x => Date.now() - x.ts < 24 * 3600000); ls(chaveEspera(), l); return l; }
function porEmEspera(r) { const l = lerEspera(); l.unshift({ ts: Date.now(), r }); ls(chaveEspera(), l.slice(0, 10)); }
async function perguntarRascunho() {
  const n = (S.posto && S.posto.MaxRascunhos) || 2;
  const abertos = Array.from({ length: n }, (_, i) => 'c' + (i + 1)).filter(k => temConteudo(lerRasc(k)));
  if (!abertos.length) return null;
  const k = abertos[0], r = lerRasc(k);
  return new Promise(res => {
    let feito = false;
    const m = abrirModal('Comanda em aberto', `<p>Você tem uma comanda em aberto${r.placa ? ' da placa <b>' + esc(fmtPlaca(r.placa)) + '</b>' : ''} (${r.ab.length} abastecimento(s), ${r.pr.length} produto(s)).</p>
      <div class="botoes col"><button class="btn btn-oleo" id="rcC">Continuar esta comanda</button><button class="btn" id="rcN">Nova comanda (esta fica em espera por 24 h)</button></div>`, { aoFechar: () => { if (!feito) res(k); } });
    $('#rcC', m.el).onclick = () => { feito = true; m.fechar(); res(k); };
    $('#rcN', m.el).onclick = () => { feito = true; porEmEspera(r); ls(chaveRasc(k), null); marcarRascunhos(); m.fechar(); toast('Comanda guardada em espera por 24 h.'); res(k); };
  });
}
function abrirEspera(k) {
  const l = lerEspera();
  const m = abrirModal('Comandas em espera', l.length ? `<ul class="cards">${l.map((x, i) => `<li><button class="card linha" data-es="${i}"><b>${x.r.placa ? esc(fmtPlaca(x.r.placa)) : 'sem placa'}</b><span class="peq suave">${x.r.ab.length} abast. · ${x.r.pr.length} prod. · guardada ${new Date(x.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · some em ${Math.max(1, Math.round(24 - (Date.now() - x.ts) / 3600000))} h</span></button></li>`).join('')}</ul>` : '<p class="vazio">Nada em espera.</p>');
  $$('[data-es]', m.el).forEach(b => { b.onclick = async () => { const atual = lerRasc(k); if (temConteudo(atual)) { if (!await confirmar('A comanda atual vai para a espera. Continuar?', 'Trocar')) return; porEmEspera(atual); } const l2 = lerEspera(); const x = l2.splice(+b.dataset.es, 1)[0]; ls(chaveEspera(), l2); ls(chaveRasc(k), x.r); m.fechar(); telaComanda(k); }; });
}

/* ============ FOTOS (placa e bomba) ============ */
function tirarFoto(fn) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Imagem inválida')); i.src = URL.createObjectURL(f); });
      const red = (max, q) => { const k = Math.min(1, max / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); return { cv, url: cv.toDataURL('image/jpeg', q) }; };
      const grande = red(1400, .85).cv;
      let mini = red(640, .55).url; if (mini.length > 46000) mini = red(480, .45).url; if (mini.length > 46000) mini = red(360, .4).url;
      await fn(grande, mini);
    } catch (e) { toast(e.message, 'erro'); }
  };
  inp.click();
}
async function lerTexto(canvas, lista) {
  try {
    if (!window.Tesseract) await carregarScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    const w = await Tesseract.createWorker('eng');
    await w.setParameters({ tessedit_char_whitelist: lista });
    const { data } = await w.recognize(canvas);
    await w.terminate();
    return String(data.text || '').toUpperCase();
  } catch (e) { return ''; }
}
async function verFotos(c) {
  const j = await api('fotos', { id: c.Id });
  abrirModal('Fotos da comanda ' + nCmd(c.Numero), j.lista.length ? j.lista.map(f => `<figure class="foto-fig"><img src="${f.Dados}" class="foto-grande" alt="${esc(f.Tipo)}"><figcaption class="peq suave">${f.Tipo === 'PLACA' ? 'Placa' : f.Tipo === 'BOMBA' ? 'Bomba' : 'Foto'} · ${hora(f.CriadoEm)}</figcaption></figure>`).join('') : '<p class="vazio">Sem fotos.</p>');
}

/* ============ PREÇOS (líder / gerente) ============ */
const precoDe = prod => ((S.posto && S.posto.Precos) || []).find(x => norm(x.produto) === norm(prod));
function precoLinha(prod, tipo) { const x = precoDe(prod); if (!x) return ''; if (tipo) return `<p class="peq precos-l">💲 bico ${tipo === 'PRAZO' ? 'a prazo' : 'à vista'}: <b>${esc(brl(tipo === 'PRAZO' ? (x.prazo || x.vista) : x.vista))}</b>${x.pix ? ` · PIX QR <b class="pix">${esc(brl(x.pix))}</b>` : ''}</p>`; return `<p class="peq precos-l">💲 à vista <b>${esc(brl(x.vista))}</b>${x.prazo ? ` · a prazo <b>${esc(brl(x.prazo))}</b>` : ''}${x.pix ? ` · PIX QR <b class="pix">${esc(brl(x.pix))}</b>` : ''}</p>`; }
function precosHtml(prods) { const u = prods.filter((p, i, l) => p && l.indexOf(p) === i && precoDe(p)); return u.length ? `<div class="precos-box">${u.map(p => `<div><b>${esc(p)}</b> ${precoLinha(p)}</div>`).join('')}</div>` : ''; }
function avisoPix() { const p = S.posto || {}; return p.PixMensagem ? `<div class="aviso-pix">⚡ ${esc(p.PixMensagem)}${p.PixFormas ? `<br><span class="peq">Formas com desconto: ${esc(p.PixFormas)}</span>` : ''}</div>` : ''; }
async function telaPrecos() {
  ls('cmd_tela_' + S.user.Login, 'precos');
  await carregarInicio();
  const p = S.posto, prods = [];
  (p.Bicos || []).concat(p.BicosArla || []).forEach(b => { if (b.produto && !prods.some(x => norm(x) === norm(b.produto))) prods.push(b.produto); });
  (p.Precos || []).forEach(x => { if (!prods.some(y => norm(y) === norm(x.produto))) prods.push(x.produto); });
  if (!prods.some(x => /ARLA/i.test(x))) prods.push('ARLA 32');
  const lin = prod => { const x = precoDe(prod) || {}; return `<tr><td><input data-pp value="${esc(prod)}"></td><td><input data-pv inputmode="decimal" value="${esc(qtd(x.vista || ''))}"></td><td><input data-pz inputmode="decimal" value="${esc(qtd(x.prazo || ''))}"></td><td><input data-px inputmode="decimal" value="${esc(qtd(x.pix || ''))}"></td></tr>`; };
  V(`<div class="cab"><h1>Preços</h1></div>
    <div class="bloco"><p class="suave peq">${p.PrecosEm ? `Atualizado por ${esc(p.PrecosPor)} em ${dataBR(p.PrecosEm)} ${hora(p.PrecosEm)}.` : 'Ainda sem preços.'} Frentistas e caixas veem estes preços na comanda.</p>
    <div class="rolar"><table class="tab precos-tab"><thead><tr><th>Produto</th><th>À vista</th><th>A prazo</th><th>PIX QR (desconto)</th></tr></thead><tbody id="ptb">${prods.map(lin).join('')}</tbody></table></div>
    <button class="btn btn-peq" id="pMais">+ produto</button></div>
    <div class="bloco"><h2>Desconto (PIX QR Code)</h2><div class="campos">
      <div class="campo largo"><label for="pF">Formas de pagamento com desconto</label><input id="pF" value="${esc(p.PixFormas)}" placeholder="Ex.: PIX QR Code no caixa"></div>
      <div class="campo largo"><label for="pM">Mensagem para frentista e caixa</label><textarea id="pM" rows="2" placeholder="Ex.: Ofereça o PIX QR: diesel sai R$ 0,10 mais barato">${esc(p.PixMensagem)}</textarea></div></div></div>
    <button class="btn btn-oleo largo grande" id="pSalvar">Salvar preços</button>`);
  $('#pMais').onclick = () => $('#ptb').insertAdjacentHTML('beforeend', lin(''));
  $('#pSalvar').onclick = e => ocupado(e.currentTarget, async () => {
    const precos = $$('#ptb tr').map(tr => ({ produto: $('[data-pp]', tr).value.trim(), vista: $('[data-pv]', tr).value.trim(), prazo: $('[data-pz]', tr).value.trim(), pix: $('[data-px]', tr).value.trim() })).filter(x => x.produto && (x.vista || x.prazo || x.pix));
    const j = await api('salvarPrecos', { precos, pixFormas: $('#pF').value.trim(), pixMensagem: $('#pM').value.trim() });
    S.posto = j.posto; salvarSessao(); toast('Preços salvos.'); telaPrecos();
  });
}

/* ============ CLIENTES DA CASA ============ */
function formDaCasa(d) {
  const m = abrirModal('⭐ Cliente da casa', `<p class="suave peq">Você recebe um aviso no chat (com bipe) sempre que este cliente abastecer.</p><div class="campos">
    <div class="campo"><label for="dcC">Código do cliente (B2Click)</label><input id="dcC" inputmode="numeric" value="${esc(d.ClienteCodigo || '')}"></div>
    <div class="campo"><label for="dcP">Placas (vírgula)</label><input id="dcP" value="${esc(d.Placas || '')}" autocapitalize="characters"></div>
    <div class="campo largo"><label for="dcL">Lembrete (o que te avisar)</label><input id="dcL" value="${esc(d.Lembrete || '')}" placeholder="Ex.: me chame, quero falar com ele"></div></div>
    <div class="botoes fim">${d.Id ? '<button class="btn" id="dcR">Remover</button>' : ''}<button class="btn btn-oleo" id="dcOk">Salvar</button></div>`);
  $('#dcOk', m.el).onclick = e => ocupado(e.currentTarget, async () => { await api('salvarAcompanhar', { dados: { Id: d.Id, ClienteCodigo: $('#dcC', m.el).value.trim(), ClienteNome: d.ClienteNome || '', Placas: $('#dcP', m.el).value, Lembrete: $('#dcL', m.el).value.trim() } }); m.fechar(); toast('Pronto: você será avisado.'); });
  if ($('#dcR', m.el)) $('#dcR', m.el).onclick = e => ocupado(e.currentTarget, async () => { await api('salvarAcompanhar', { dados: { Id: d.Id, remover: true } }); m.fechar(); toast('Removido.'); meusDaCasa(); });
}
async function meusDaCasa() {
  const j = await api('acompanhar');
  const m = abrirModal('⭐ Meus clientes da casa', `${j.lista.length ? `<ul class="cards">${j.lista.map((a, i) => `<li><button class="card linha" data-dc="${i}"><b>${esc(a.ClienteNome || a.Placas)}</b><span class="peq suave">${a.ClienteCodigo ? 'cód. ' + esc(a.ClienteCodigo) : ''} ${esc(a.Placas)}</span>${a.Lembrete ? `<span class="peq">🔔 ${esc(a.Lembrete)}</span>` : ''}</button></li>`).join('')}</ul>` : '<p class="vazio">Nenhum ainda.</p>'}<div class="botoes fim"><button class="btn btn-oleo" id="dcN">+ Adicionar</button></div>`);
  $('#dcN', m.el).onclick = () => { m.fechar(); formDaCasa({}); };
  $$('[data-dc]', m.el).forEach(b => { b.onclick = () => { m.fechar(); formDaCasa(j.lista[+b.dataset.dc]); }; });
}

/* 1.16.0: dentro do painel do Banho a tela ocupa a largura toda, avisa quantas comandas esperam e Esc minimiza */
const EMBUTIDO = window.self !== window.top;
const aoPainel = m => { if (EMBUTIDO) try { window.parent.postMessage(m, location.origin); } catch (e) { } };
window.CREDITO_DENTRO = true; window.APP_DATA = '29/12/2026';   // data desta versão: mudar junto com VERSAO
//   // "Desenvolvido por J.Magno" aparece também na janela do Banho
if (EMBUTIDO) { document.documentElement.classList.add('embutido'); document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('.modal-fundo')) aoPainel({ pich: 'minimizar' }); }, true); }
/* ============ INÍCIO ============ */
/* Voltar para a aba: só atualiza a lista em silêncio (não reabre a comanda nem mostra "Abrindo…"), no máximo a cada 30 s. */
let ULT_FOCO = 0;
window.addEventListener('focus', () => { if (!S.user || document.querySelector('.modal-fundo')) return; if (S.tela !== 'fila' || Date.now() - ULT_FOCO < 30000) return; ULT_FOCO = Date.now(); telaFila(true, true).catch(() => {}); });
function iniciarApp() {
  LU.config({ app: 'comanda', nome: 'Comanda', servidor: CFG.SERVIDOR, aoSair: () => ls('cmd_sessao', null), aoMudar: x => { if (!x || x.tok !== S.token) location.reload(); } });
  const s = ls('cmd_sessao'), lu = LU.sessao();
  if (lu) { if (s && s.token === lu.tok) Object.assign(S, s); else { S.token = lu.tok; S.user = null; S.posto = null; S.postos = []; } iniciar(); }
  else telaLogin();
  if ('serviceWorker' in navigator && !CFG.DEMO && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ============ CÓDIGO DE BARRAS (mesmo desenho do Troca de Óleo) ============ */
const EAN_L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const EAN_G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const EAN_R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
const EAN_P = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const C128 = ['212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212','112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131','311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321','112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121','313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111','314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114','122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212','124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113','114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'];
function eanOk(d) { if (!/^\d{13}$/.test(d)) return false; let s = 0; for (let i = 0; i < 12; i++) s += +d[i] * (i % 2 ? 3 : 1); return (10 - s % 10) % 10 === +d[12]; }
function ean8Ok(d) { if (!/^\d{8}$/.test(d)) return false; let s = 0; for (let i = 0; i < 7; i++) s += +d[i] * (i % 2 ? 1 : 3); return (10 - s % 10) % 10 === +d[7]; }
/** Devolve a sequência de módulos (1 = barra, 0 = espaço) e o tipo. */
function modulosBarras(v) {
  v = String(v || '').trim();
  if (/^\d{12}$/.test(v) && eanOk('0' + v)) v = '0' + v;
  if (eanOk(v)) {
    const p = EAN_P[+v[0]];
    let m = '101';
    for (let i = 1; i <= 6; i++) m += (p[i - 1] === 'L' ? EAN_L : EAN_G)[+v[i]];
    m += '01010';
    for (let i = 7; i <= 12; i++) m += EAN_R[+v[i]];
    return { m: m + '101', tipo: 'EAN-13' };
  }
  if (ean8Ok(v)) {
    let m = '101';
    for (let i = 0; i < 4; i++) m += EAN_L[+v[i]];
    m += '01010';
    for (let i = 4; i < 8; i++) m += EAN_R[+v[i]];
    return { m: m + '101', tipo: 'EAN-8' };
  }
  if (!v || /[^\x20-\x7e]/.test(v)) return null;
  // Code 128: conjunto B para letras/símbolos e C para cada trecho de números (o 2*789… fica bem mais curto)
  const vals = vals128_(v);
  let soma = vals[0]; for (let i = 1; i < vals.length; i++) soma += vals[i] * i;
  vals.push(soma % 103, 106);
  let m = '';
  vals.forEach(x => { [...C128[x]].forEach((w, k) => { m += (k % 2 ? '0' : '1').repeat(+w); }); });
  return { m, tipo: 'Code 128' };
}
function vals128_(v) {
  const out = []; let i = 0, set = '';
  const digs = k => { let n = 0; while (k + n < v.length && /\d/.test(v[k + n])) n++; return n; };
  while (i < v.length) {
    let n = digs(i);
    if (n >= 4 || (n >= 2 && n % 2 === 0 && i + n === v.length && set === 'C')) {
      if (n % 2) { if (set !== 'B') { out.push(set ? 100 : 104); set = 'B'; } out.push(v.charCodeAt(i) - 32); i++; n--; }
      if (set !== 'C') { out.push(set ? 99 : 105); set = 'C'; }
      for (let j = 0; j < n; j += 2) out.push(+v.substr(i + j, 2));
      i += n;
    } else {
      if (set !== 'B') { out.push(set ? 100 : 104); set = 'B'; }
      out.push(v.charCodeAt(i) - 32); i++;
    }
  }
  return out;
}
/** SVG do código de barras. largura em px (tela) ou mm (impressão, com unidade 'mm'). */
function svgBarras(v, { alt = 46, larg = 260, un = 'px', texto = true } = {}) {
  const r = modulosBarras(v);
  if (!r) return '';
  const q = 10, n = r.m.length + q * 2, k = n / 115, fs = 11 * k, tx = texto ? fs * 1.2 : 0;
  // cada barra com largura inteira (2 pontos na tela; 0,125 mm = 1 ponto na térmica, mínimo 2): sem isso o 2*789… sai espremido e o leitor não lê
  const alto = larg / n; if (un === 'px') larg = n * Math.max(2, Math.round(larg / n)); else larg = larg >= 50 ? n * 0.125 * Math.max(2, Math.floor(larg / n / 0.125)) : Math.max(larg, n * 0.25);
  alt = alt * k * alto * n / larg; const H = alt + tx;
  let x = q, rects = '';
  r.m.replace(/1+|0+/g, s => { if (s[0] === '1') rects += `<rect x="${x}" y="0" width="${s.length}" height="${alt}"/>`; x += s.length; return s; });
  const num = texto ? `<text x="${n / 2}" y="${alt + fs}" text-anchor="middle" font-family="Consolas,'Courier New',monospace" font-size="${fs}" font-weight="700" textLength="${Math.min(n - 8 * k, String(v).length * 8.5 * k)}" lengthAdjust="spacingAndGlyphs">${String(v).replace(/[<&>]/g, '')}</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="cod-barras" viewBox="0 0 ${n} ${H}" width="${larg}${un}" height="${H * larg / n}${un}" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Código de barras ${String(v).replace(/"/g, '')}"><rect width="${n}" height="${H}" fill="#fff"/><g fill="#000">${rects}${num}</g></svg>`;
}
