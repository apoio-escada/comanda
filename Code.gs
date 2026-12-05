/**
 * Comanda Eletrônica – Servidor (Google Apps Script)
 * Conta apoio.escadabr · App da Web: executar como Eu · acesso Qualquer pessoa.
 * Primeira instalação: rode configurarPlanilha() no editor e veja a senha inicial do admin no "Registro de execução".
 */
const VERSAO_SERVIDOR = '1.12.1';
const TZ_PADRAO = 'America/Recife';
const SESSAO_HORAS = 14;
const MAX_ERROS = 5, BLOQUEIO_MIN = 15;
const LINHAS_RECENTES = 4000; // comandas/mensagens lidas por clique (as mais novas)

const ABAS = {
  Config: ['Chave', 'Valor'],
  Postos: ['Codigo', 'Nome', 'Ativo', 'Bicos', 'BicosArla', 'AlertaAmareloMin', 'AlertaVermelhoMin', 'ImprimirModo', 'ImprimirDestino', 'AgenteNome', 'TrocaPosto',
    'ImpressaoFormato', 'AtualizarSeg', 'PrecoValidadeHoras', 'SomAviso', 'ToleranciaEscalaMin', 'MaxRascunhos', 'TeamsCaptacao', 'LinkCaptacao', 'PerguntasCaptacao', 'CupomObrigatorio', 'Precos', 'PrecosEm', 'PrecosPor', 'PixFormas', 'PixMensagem', 'BicosCad', 'ModoComanda', 'ParciaisPosto', 'EmailCodFrentista', 'EmailCodCaixa', 'EmailCodLider', 'EmailCodGerente', 'LiderComanda'],
  Usuarios: ['Login', 'Nome', 'Perfil', 'Funcao', 'Posto', 'Hash', 'Sal', 'Ativo', 'TrocarSenha', 'Erros', 'BloqueadoAte', 'CriadoEm', 'UltimoAcesso', 'HoraInicio', 'HoraFim', 'Folgas', 'Escalas', 'Email', 'Origem'],
  Sessoes: ['Token', 'Login', 'Expira', 'Criada', 'AcessoId'],
  Comandas: ['Id', 'IdLocal', 'Numero', 'Posto', 'Data', 'CriadoEm', 'Frentista', 'FrentistaNome', 'Placa', 'Km', 'Motorista', 'Empresa', 'Abastecimentos', 'Arla', 'Produtos', 'Obs', 'ObsExtras', 'Sugestao', 'ClienteCodigo', 'ClienteNome', 'ClienteConfirmado', 'Status', 'CaixaLogin', 'CaixaNome', 'AtendimentoEm', 'ConcluidaEm', 'Cupom', 'Historico', 'Copias', 'Impressa', 'ImpressaEm', 'AtualizadoEm', 'ForaHorario', 'Fotos', 'Donos'],
  Mensagens: ['Id', 'Posto', 'Data', 'De', 'DeNome', 'DePerfil', 'Para', 'ComandaId', 'ComandaNum', 'Texto', 'LidoPor', 'Participantes'],
  Clientes: ['Codigo', 'Nome', 'Empresa', 'Placas', 'ObsImprimir', 'ObsInterna', 'Postos', 'AtualizadoEm'],
  Produtos: ['Codigo', 'Nome', 'Barras', 'Grupo', 'Postos', 'Preco', 'PrecoEm'],
  Captacoes: ['Id', 'Posto', 'Data', 'Placa', 'Empresa', 'Motorista', 'ComandaId', 'Respostas', 'Usuario', 'Teams'],
  Acompanhar: ['Id', 'Posto', 'Login', 'Nome', 'ClienteCodigo', 'ClienteNome', 'Placas', 'Lembrete', 'Ativo', 'CriadoEm'],
  Acessos: ['Id', 'Login', 'Nome', 'Perfil', 'Posto', 'Inicio', 'UltimoSinal', 'Aparelho'],
  Impressoes: ['Id', 'Posto', 'App', 'Titulo', 'Html', 'Formato', 'AlturaMm', 'Agente', 'Impressora', 'Status', 'CriadoEm', 'Usuario', 'PegoEm', 'PegoPor', 'ConcluidoEm', 'Erro'],
  Fotos: ['Id', 'Posto', 'ComandaId', 'Tipo', 'CriadoEm', 'Usuario', 'Dados'],
  Rascunhos: ['Id', 'Posto', 'Login', 'Nome', 'Slot', 'Bicos', 'Placa', 'Inicio', 'AtualizadoEm', 'Dados', 'FotoIds'],
  Agentes: ['Nome', 'Posto', 'Impressoras', 'Padrao', 'Versao', 'UltimoSinal', 'Computador'],
  Log: ['Data', 'Usuario', 'Acao', 'Detalhe']
};
ABAS.ComandasArquivo = ABAS.Comandas.slice(); ABAS.MensagensArquivo = ABAS.Mensagens.slice(); ABAS.FotosArquivo = ABAS.Fotos.slice();
const JSON_COLS = ['Escalas', 'Donos', 'Fotos', 'BicosCad', 'Precos', 'Abastecimentos', 'Arla', 'Produtos', 'ObsExtras', 'Sugestao', 'Historico', 'Copias'];
const PERFIS = ['FRENTISTA', 'CAIXA', 'LIDER', 'GERENTE', 'ADMIN'];
const NIVEL = { FRENTISTA: 1, CAIXA: 2, LIDER: 3, GERENTE: 4, ADMIN: 5 };
const ABERTOS = ['ENVIADA', 'EM_ATENDIMENTO', 'PENDENTE'];
const PERGUNTAS_PADRAO = 'Nome do responsável pela frota\nTelefone/WhatsApp de contato\nQuantos veículos tem a frota?\nConsumo médio por mês (litros)\nOnde abastece hoje?\nForma de pagamento preferida\nObservações';

/* ================= ENTRADA ================= */
function doGet() { return saida_({ ok: true, app: 'Comanda - Servidor', versao: VERSAO_SERVIDOR }); }
function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return saida_({ erro: 'Pedido inválido.' }); }
  return saida_(rotear_(req));
}
function saida_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function rotear_(req) {
  memoNovo_();
  try {
    const a = String(req.acao || '');
    if (a === 'login') return login_(req);
    if (a === 'ping') return { ok: true, versao: VERSAO_SERVIDOR, agora: agora_() };
    if (a === 'agenteProximo') return agenteProximo_(req);
    if (a === 'agenteConcluir') return agenteConcluir_(req);
    if (a === 'imprimirExterno') return imprimirExterno_(req);
    if (a === 'agentesExterno') return agentesExterno_(req);
    if (a === 'pedirCodigo') return pedirCodigo_(req);
    if (a === 'redefinirComCodigo') return redefinirComCodigo_(req);
    const u = sessao_(req.token);
    if (!u) return { erro: 'SESSAO', msg: 'Sua sessão terminou. Entre de novo.' };
    if (a === 'sair') { apagarSessao_(req.token); return { ok: true }; }
    if (a === 'trocarSenha') { const rt = trocarSenha_(u, req); try { CacheService.getScriptCache().remove('ses_' + req.token); } catch (e) { } return rt; }
    if (u.TrocarSenha === 'SIM') return { erro: 'TROCAR_SENHA' };
    // novidades sem mudança: responde sem abrir a planilha (v1.10.0)
    if (a === 'novidades' && req.ver) {
      const pc = String(req.posto || ''), temAcesso = u.Posto === '*' || u.Perfil === 'ADMIN' || String(u.Posto).split(',').map(x => x.trim()).indexOf(pc) >= 0;
      if (pc && temAcesso && String(req.ver) === verDo_(u, pc)) return { ok: true, mesmo: true, ver: String(req.ver), agora: agora_() };
    }
    sinal_(req.token);
    const posto = postoDoPedido_(u, req.posto);
    if (!posto) return { erro: 'Sem acesso a este posto.' };
    if (a === 'novidades' && req.ver && String(req.ver) === verDo_(u, posto.Codigo)) return { ok: true, mesmo: true, ver: String(req.ver), agora: agora_() };
    const F = ACOES[a];
    if (!F) return { erro: 'Ação desconhecida: ' + a };
    if (NIVEL[u.Perfil] < F[0]) return { erro: 'Seu perfil não pode fazer isso.' };
    const r = F[1](u, posto, req) || {};
    if (!r.erro) { if (['novidades', 'mensagens', 'enviarMensagem', 'inicio'].indexOf(a) >= 0) r.naoLidas = naoLidas_(u, posto.Codigo); r.agora = agora_(); }
    return r;
  } catch (err) {
    log_('sistema', 'ERRO', String(err && err.stack || err).slice(0, 900));
    return { erro: 'Erro no servidor. Tente de novo. (' + String(err && err.message || err).slice(0, 120) + ')' };
  }
}

// [nível mínimo, função]
const ACOES = {
  inicio: [1, inicio_],
  novidades: [1, novidades_],
  salvarPrecos: [3, salvarPrecos_],
  acompanhar: [2, acompanhar_],
  salvarAcompanhar: [2, salvarAcompanhar_],
  captacoes: [3, captacoes_],
  registrarCaptacao: [2, registrarCaptacao_],
  acessos: [3, acessos_],
  importarProdutos: [3, importarProdutos_],
  importarParciais: [3, importarParciais_],
  importarClientes: [3, importarClientes_],
  estoqueSaldo: [1, (u, posto) => ({ ok: true, ...estoqueUnico_(posto) })],
  novoPosto: [5, novoPosto_],
  agentes: [2, agentes_],
  adicionarItens: [1, adicionarItens_],
  fotos: [1, fotos_],
  chaveAgente: [3, chaveAgente_],
  sugerir: [1, sugerir_],
  criarComanda: [1, criarComanda_],
  minhas: [1, minhas_],
  obsExtra: [1, obsExtra_],
  mensagens: [1, mensagens_],
  enviarMensagem: [1, enviarMensagem_],
  fila: [2, fila_],
  abrir: [2, abrir_],
  copiou: [2, copiou_],
  confirmarCliente: [2, confirmarCliente_],
  concluir: [2, concluir_],
  pendente: [2, pendente_],
  reabrir: [2, reabrir_],
  imprimir: [2, imprimir_],
  marcarImpressa: [2, marcarImpressa_],
  cancelar: [3, cancelar_],
  painel: [3, painel_],
  usuarios: [3, usuarios_],
  salvarUsuario: [3, salvarUsuario_],
  salvarCfgUsuarios: [3, salvarCfgUsuarios_],
  sincronizarParciais: [3, sincronizarParciais_],
  salvarPosto: [3, salvarPosto_],
  clientes: [3, clientes_],
  salvarCliente: [3, salvarCliente_],
  produtos: [3, produtosLista_],
  salvarProduto: [3, salvarProduto_],
  importarTroca: [3, importarTroca_],
  salvarRascunho: [1, salvarRascunho_],
  meusRascunhos: [1, meusRascunhos_],
  apagarRascunho: [1, apagarRascunho_],
  abastecendo: [2, abastecendo_]
};

/* ================= RASCUNHOS NO SERVIDOR (v1.9.0) =================
 * A comanda em montagem fica no aparelho E no servidor: se cair a internet, trocar de celular ou sair,
 * o frentista entra de novo e continua de onde parou. Caixa e líder veem os bicos em abastecimento (aba ⛽ Abastecendo).
 * Fotos do rascunho ficam na aba Fotos com ComandaId = 'R:<Id do rascunho>' e são apagadas quando a comanda é enviada ou limpa.
 */
const RASC_HORAS = 12;
/** Índice da aba Fotos sem a coluna Dados (pesada); a foto em si só é lida quando precisa (dados()). */
function fotosIdx_(ultimas) {
  const sh = aba_('Fotos'), n = sh.getLastRow(); if (n < 2) return [];
  const cab = cab_(sh), ini = Math.max(2, n - (ultimas || 5000) + 1), iD = cab.indexOf('Dados');
  const col = c => cab.indexOf(c), w = Math.max(col('Id'), col('ComandaId'), col('Tipo'), col('CriadoEm')) + 1;
  const v = sh.getRange(ini, 1, n - ini + 1, w).getValues();
  return v.map((r, i) => ({ _l: ini + i, Id: String(r[col('Id')]), ComandaId: String(r[col('ComandaId')]), Tipo: String(r[col('Tipo')]), CriadoEm: String(r[col('CriadoEm')]), dados: () => String(sh.getRange(ini + i, iD + 1).getValue()) }));
}
function idRasc_(u, slot) { return u.Login + '|' + txt_(slot, 4); }
function apagarFotosRasc_(rid, manter) {
  const sh = aba_('Fotos'), l = fotosIdx_(5000).filter(f => f.ComandaId === 'R:' + rid && (!manter || manter.indexOf(f.Id) < 0));
  l.sort((a, b) => b._l - a._l).forEach(f => sh.deleteRow(f._l));
  inval_('Fotos');
}
function salvarRascunho_(u, posto, req) {
  const slot = txt_(req.slot, 4); if (!/^c\d$/.test(slot)) return { erro: 'Rascunho inválido.' };
  const d = req.dados || {}, rid = idRasc_(u, slot), ag = agora_();
  const bicos = (d.ab || []).map(a => a.bico).concat((d.ar || []).filter(a => a.tipo === 'BICO').map(a => a.bico)).concat(d.bicos || []).filter((b, i, l) => b && l.indexOf(b) === i);
  const novasIn = (req.fotosNovas || []).slice(0, 8).filter(f => f && f.dados && String(f.dados).length < 120000);
  const montar = (r, manter) => Object.assign(r, { Posto: posto.Codigo, Login: u.Login, Nome: u.Nome, Slot: slot, Bicos: bicos.join(','), Placa: normPlaca_(d.placa), AtualizadoEm: ag, Inicio: r.Inicio || ag, Dados: JSON.stringify(d).slice(0, 45000), FotoIds: JSON.stringify(manter) });
  let r = ler_('Rascunhos').find(x => x.Id === rid);
  const antes = r ? jp_(r.FotoIds, []) : [], manterIn = (req.fotoIds || []).map(String);
  const mexeFotos = novasIn.length || antes.some(id => manterIn.indexOf(id) < 0);
  // caminho rápido (v1.10.0): linha já existe e não mexe em foto → grava só a própria linha, sem trava (as linhas de rascunho nunca mudam de lugar)
  if (r && !mexeFotos) { gravar_('Rascunhos', montar(r, manterIn.length ? manterIn : antes)); return { ok: true, em: ag, fotos: [] }; }
  return comTrava_(() => {
    r = ler_('Rascunhos').find(x => x.Id === rid) || { Id: rid };
    const novas = novasIn.map(f => ({ idLocal: txt_(f.idLocal, 40), id: uuid_(), tipo: f.tipo === 'BOMBA' ? 'BOMBA' : 'PLACA', dados: f.dados }));
    anexarLinhas_('Fotos', novas.map(f => ({ Id: f.id, Posto: posto.Codigo, ComandaId: 'R:' + rid, Tipo: f.tipo, CriadoEm: ag, Usuario: u.Login, Dados: f.dados })));
    const manter = manterIn.concat(novas.map(x => x.id));
    if (antes.some(id => manter.indexOf(id) < 0)) apagarFotosRasc_(rid, manter);
    gravar_('Rascunhos', montar(r, manter));
    return { ok: true, em: ag, fotos: novas.map(f => ({ idLocal: f.idLocal, id: f.id })) };
  });
}
function meusRascunhos_(u, posto) {
  const l = ler_('Rascunhos').filter(x => x.Login === u.Login && x.Posto === posto.Codigo && x.Dados);
  if (!l.length) return { ok: true, lista: [] };
  const fotos = fotosIdx_(5000);
  return { ok: true, lista: l.map(x => ({ slot: x.Slot, em: x.AtualizadoEm, inicio: x.Inicio, dados: jp_(x.Dados, {}),
    fotos: fotos.filter(f => f.ComandaId === 'R:' + x.Id).map(f => ({ id: f.Id, tipo: f.Tipo, dados: f.dados() })) })) };
}
/** Enviou ou limpou: a linha fica vazia (não apaga a linha, para as outras não mudarem de lugar). */
function apagarRascunho_(u, posto, req) {
  const rid = idRasc_(u, req.slot), r = ler_('Rascunhos').find(x => x.Id === rid);
  if (!r || (!r.Dados && String(r.FotoIds || '[]') === '[]')) return { ok: true };
  if (jp_(r.FotoIds, []).length) comTrava_(() => apagarFotosRasc_(rid, null));
  Object.assign(r, { Bicos: '', Placa: '', Inicio: '', Dados: '', FotoIds: '[]', AtualizadoEm: agora_() });
  gravar_('Rascunhos', r);
  return { ok: true };
}
function rascunhosAtivos_(postoCod) {
  const lim = somaMin_(agora_(), -RASC_HORAS * 60);
  return ler_('Rascunhos').filter(x => x.Posto === postoCod && x.AtualizadoEm >= lim && (x.Bicos || x.Placa));
}
function abastecendo_(u, posto) {
  const l = rascunhosAtivos_(posto.Codigo).map(x => { const d = jp_(x.Dados, {}); return { login: x.Login, nome: x.Nome, slot: x.Slot, bicos: String(x.Bicos || '').split(',').filter(Boolean), placa: x.Placa, inicio: x.Inicio, em: x.AtualizadoEm,
    litros: (d.ab || []).reduce((s, a) => s + (Number(String(a.litros || '').replace(',', '.')) || 0), 0), nProd: (d.pr || []).length, nFotos: jp_(x.FotoIds, []).length, empresa: d.empresa || '' }; });
  l.sort((a, b) => a.inicio < b.inicio ? -1 : 1);
  return { ok: true, lista: l };
}

/* ================= ARQUIVAMENTO (v1.10.0) =================
 * Planilha leve = servidor rápido. Todo dia (gatilho das 3h): comandas fechadas/canceladas com mais de ARQ_DIAS dias vão para
 * ComandasArquivo; mensagens antigas para MensagensArquivo; fotos de comandas antigas para FotosArquivo; rascunhos abandonados (>2 dias) são apagados.
 * 1ª vez: rodar instalarArquivamento() no editor (o José autoriza). Pode rodar arquivarAntigas() à mão.
 */
const ARQ_DIAS = 30;
function moverLinhas_(nome, destino, sair) {
  const sh = aba_(nome), n = sh.getLastRow(); if (n < 2) return 0;
  const cab = cab_(sh), vals = sh.getRange(2, 1, n - 1, cab.length).getValues();
  const vai = [], fica = [];
  vals.forEach(v => { const o = {}; cab.forEach((c, i) => { o[c] = v[i] === null || v[i] === undefined ? '' : String(v[i]); }); (sair(o) ? vai : fica).push(v); });
  if (!vai.length) return 0;
  if (destino) { const d = aba_(destino), dc = cab_(d); const idx = dc.map(c => cab.indexOf(c)); const rows = vai.map(v => idx.map(i => i >= 0 ? v[i] : '')); d.getRange(d.getLastRow() + 1, 1, rows.length, dc.length).setNumberFormat('@').setValues(rows); }
  sh.getRange(2, 1, n - 1, cab.length).clearContent();
  if (fica.length) sh.getRange(2, 1, fica.length, cab.length).setNumberFormat('@').setValues(fica);
  if (n - 1 - fica.length > 0) sh.deleteRows(fica.length + 2, n - 1 - fica.length);
  inval_(nome); if (destino) inval_(destino);
  return vai.length;
}
function arquivarAntigas() {
  memoNovo_();
  const lim = somaMin_(agora_(), -ARQ_DIAS * 1440).slice(0, 10), limMin = somaMin_(agora_(), -2 * 1440);
  return comTrava_(() => {
    const antigas = {};
    const nC = moverLinhas_('Comandas', 'ComandasArquivo', o => { const sai = o.Data < lim && ABERTOS.indexOf(o.Status) < 0; if (sai) antigas[o.Id] = 1; return sai; });
    const nM = moverLinhas_('Mensagens', 'MensagensArquivo', o => String(o.Data).slice(0, 10) < lim);
    const nF = moverLinhas_('Fotos', 'FotosArquivo', o => (antigas[o.ComandaId] || String(o.CriadoEm).slice(0, 10) < lim) && String(o.ComandaId).indexOf('R:') !== 0);
    let nR = 0; ler_('Rascunhos').filter(o => o.Dados && o.AtualizadoEm < limMin).forEach(o => { apagarFotosRasc_(o.Id, null); Object.assign(o, { Bicos: '', Placa: '', Inicio: '', Dados: '', FotoIds: '[]' }); gravar_('Rascunhos', o); nR++; });
    const nS = moverLinhas_('Sessoes', null, o => o.Expira < agora_());
    log_('sistema', 'ARQUIVAMENTO', nC + ' comandas, ' + nM + ' mensagens, ' + nF + ' fotos, ' + nR + ' rascunhos, ' + nS + ' sessões');
    Logger.log('Arquivado: ' + nC + ' comandas, ' + nM + ' mensagens, ' + nF + ' fotos, ' + nR + ' rascunhos, ' + nS + ' sessões');
    return { comandas: nC, mensagens: nM, fotos: nF, rascunhos: nR, sessoes: nS };
  });
}
function instalarArquivamento() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'arquivarAntigas').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('arquivarAntigas').timeBased().everyDays(1).atHour(3).create();
  Logger.log('Arquivamento diário instalado (3h).'); return arquivarAntigas();
}

/* ================= ESQUECI A SENHA / PRIMEIRO ACESSO (código por e-mail) ================= */
function mascaraEmail_(e) { const [a, b] = String(e).split('@'); return (a || '').slice(0, 2) + '***@' + (b || ''); }
/** Para onde vai o código: e-mail do perfil no posto (definido pelo gerente); senão o e-mail da pessoa; admin = EMAIL_ADMIN. */
function emailCodigo_(u) {
  if (u.Perfil === 'ADMIN') return emailOk_(config_().EMAIL_ADMIN || '') || emailOk_(u.Email || '');
  const campo = { FRENTISTA: 'EmailCodFrentista', CAIXA: 'EmailCodCaixa', LIDER: 'EmailCodLider', GERENTE: 'EmailCodGerente' }[u.Perfil];
  const cods = String(u.Posto || '').split(',').map(x => x.trim());
  const p = ler_('Postos').find(x => cods.indexOf(x.Codigo) >= 0 && x[campo]);
  return (p && emailOk_(p[campo])) || emailOk_(u.Email || '') || '';
}
function pedirCodigo_(req) {
  const login = txt_(req.login, 40).toLowerCase();
  if (!login) return { erro: 'Informe o usuário (frentista: a matrícula).' };
  const cache = CacheService.getScriptCache();
  if (cache.get('rsw_' + login)) return { erro: 'Já enviei um código há pouco. Espere 1 minuto para pedir outro.' };
  const u = ler_('Usuarios').find(x => String(x.Login).toLowerCase() === login && x.Ativo !== 'NAO');
  const generico = { ok: true, msg: 'Se o usuário existir, o código foi enviado ao e-mail cadastrado para o perfil dele. Peça o código ao responsável por esse e-mail.' };
  cache.put('rsw_' + login, '1', 60);
  if (!u) { log_(login, 'CODIGO_SENHA', 'usuário inexistente'); return generico; }
  const para = emailCodigo_(u);
  if (!para) return { erro: 'Nenhum e-mail definido para receber códigos de ' + (u.Perfil || '').toLowerCase() + '. Peça ao gerente (Ajustes › Usuários › E-mails dos códigos).' };
  const cod = String(Math.floor(100000 + Math.random() * 900000));
  cache.put('rs_' + login, JSON.stringify({ h: hash_(login, cod), t: 0 }), 15 * 60);
  MailApp.sendEmail({ to: para, subject: 'Comanda – código para ' + (u.Nome || u.Login) + ': ' + cod,
    htmlBody: '<p>Código para criar/trocar ' + (u.Perfil === 'FRENTISTA' ? 'o PIN' : 'a senha') + ' de <b>' + (u.Nome || u.Login) + '</b> (' + u.Login + ', ' + (u.Perfil || '').toLowerCase() + '):</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">' + cod + '</p><p>Vale por 15 minutos. Entregue só para a própria pessoa. Se ninguém pediu, ignore.</p>' });
  log_(u.Login, 'CODIGO_SENHA', 'enviado para ' + mascaraEmail_(para));
  return { ok: true, msg: 'Código enviado para ' + mascaraEmail_(para) + '. Vale 15 minutos.', perfil: u.Perfil };
}
function redefinirComCodigo_(req) {
  const login = txt_(req.login, 40).toLowerCase(), cod = String(req.codigo || '').replace(/\D/g, ''), nova = String(req.nova || '');
  const cache = CacheService.getScriptCache(), k = 'rs_' + login;
  const r = jp_(cache.get(k), null);
  if (!r) return { erro: 'Código vencido ou não pedido. Peça outro.' };
  if (r.h !== hash_(login, cod)) {
    r.t++; if (r.t >= 5) cache.remove(k); else cache.put(k, JSON.stringify(r), 15 * 60);
    return { erro: r.t >= 5 ? 'Muitas tentativas. Peça outro código.' : 'Código incorreto.' };
  }
  return comTrava_(() => {
    const x = ler_('Usuarios').find(y => String(y.Login).toLowerCase() === login && y.Ativo !== 'NAO');
    if (!x) return { erro: 'Usuário não encontrado.' };
    if (x.Perfil === 'FRENTISTA') { if (!/^\d{4}$/.test(nova)) return { erro: 'O PIN tem 4 números.' }; if (/^(\d)\1{3}$|^1234$|^4321$/.test(nova)) return { erro: 'PIN fácil demais. Escolha outro.' }; }
    else if (nova.length < 6) return { erro: 'A senha precisa ter pelo menos 6 caracteres.' };
    x.Sal = uuid_(); x.Hash = hash_(x.Sal, nova); x.TrocarSenha = 'NAO'; x.Erros = '0'; x.BloqueadoAte = '';
    gravar_('Usuarios', x);
    cache.remove(k);
    log_(x.Login, 'SENHA_POR_CODIGO', '');
    return { ok: true, perfil: x.Perfil };
  });
}

/* ================= BASE DE COLABORADORES: app Parciais ================= */
function perfilDaFuncao_(f) {
  f = norm_(f);
  if (/gerente/.test(f)) return 'GERENTE';
  if (/lider|chefe|supervisor|encarregad/.test(f)) return 'LIDER';
  if (/caixa|triagem/.test(f)) return 'CAIXA';
  return 'FRENTISTA';
}
/** Lê colaboradores (aba Config → JSON.colaboradores) e usuários (aba Usuarios) do Parciais e atualiza os usuários do posto. */
function sincronizarParciais_(u, posto, req) {
  const cfg = config_();
  if (!cfg.PARCIAIS_PLANILHA_ID) return { erro: 'Ligue a planilha do Parciais primeiro (Ajustes › Usuários › Base de colaboradores).' };
  let pss; try { pss = SpreadsheetApp.openById(cfg.PARCIAIS_PLANILHA_ID); } catch (e) { return { erro: 'Não consegui abrir a planilha do Parciais: ' + e.message }; }
  const linhas = nome => { const sh = pss.getSheetByName(nome); if (!sh || sh.getLastRow() < 2) return []; const v = sh.getDataRange().getValues(), cab = v[0].map(c => String(c).trim()); return v.slice(1).map(r => { const o = {}; cab.forEach((c, i) => { o[c] = r[i]; o['_' + norm_(c)] = r[i]; }); return o; }); };
  const pcod = String((ler_('Postos').find(x => x.Codigo === posto.Codigo) || {}).ParciaisPosto || posto.Codigo).trim();
  const cfgs = linhas('Config');
  const row = cfgs.find(r => String(r.Posto).trim().toUpperCase() === pcod.toUpperCase()) || (cfgs.length === 1 ? cfgs[0] : null);
  if (!row) return { erro: 'Posto "' + pcod + '" não encontrado no Parciais. Postos lá: ' + cfgs.map(r => r.Posto).join(', ') + '. Ajuste o código em Base de colaboradores.' };
  const pc = jp_(String(row.JSON || ''), {}) || {};
  const colabs = (pc.colaboradores || []).filter(k => k && k.cod !== undefined && String(k.cod).trim());
  // usuários do Parciais (líder/gerente/triagem): colunas achadas pelo título
  const us = linhas('Usuarios').map(r => {
    const pega = re => { const k = Object.keys(r).find(c => c[0] === '_' && re.test(c.slice(1))); return k ? String(r[k]).trim() : ''; };
    return { login: pega(/^(login|usuario)$/), nome: pega(/^nome/), papel: pega(/^(papel|perfil|tipo|funcao)$/), posto: pega(/^posto/), ativo: pega(/^ativo/), email: pega(/^e ?mail/) };
  }).filter(x => x.login && (!x.posto || x.posto.toUpperCase() === pcod.toUpperCase() || x.posto === '*') && /lider|gerente|triagem/.test(norm_(x.papel)));
  const res = { ok: true, criados: 0, atualizados: 0, desativados: 0, semSenha: 0, posto: pcod, colaboradores: colabs.length, usuariosParciais: us.length };
  comTrava_(() => {
    const todos = ler_('Usuarios');
    const doPosto = x => String(x.Posto).split(',').map(s => s.trim()).indexOf(posto.Codigo) >= 0;
    const vistos = {};
    const aplicar = (login, dados, perfilNovo) => {
      login = String(login).toLowerCase().replace(/[^\w.\-]/g, ''); if (!login || vistos[login]) return; vistos[login] = 1;
      let x = todos.find(y => String(y.Login).toLowerCase() === login);
      if (x && x.Perfil === 'ADMIN') return;
      if (x && !doPosto(x) && x.Posto !== '*') { if (x.Origem !== 'PARCIAIS') return; x.Posto = [x.Posto, posto.Codigo].filter(Boolean).join(','); }
      const novo = !x;
      x = x || { Login: login, CriadoEm: agora_(), Erros: '0', Perfil: perfilNovo, Posto: posto.Codigo, Hash: '', Sal: '', TrocarSenha: 'NAO', Origem: 'PARCIAIS' };
      const antes = JSON.stringify([x.Nome, x.HoraInicio, x.HoraFim, x.Escalas, x.Ativo, x.Funcao]);
      if (dados.nome) x.Nome = txt_(dados.nome, 80);
      if ('ini' in dados) { x.HoraInicio = /^\d\d:\d\d$/.test(dados.ini || '') ? dados.ini : ''; x.HoraFim = /^\d\d:\d\d$/.test(dados.fim || '') ? dados.fim : ''; }
      if (dados.escalas) x.Escalas = limparEscalas_(dados.escalas);
      if (x.Origem === 'PARCIAIS' || novo) x.Ativo = dados.ativo === false ? 'NAO' : 'SIM';
      if (dados.funcao !== undefined && x.Perfil === 'LIDER' && !x.Funcao) x.Funcao = /caixa|triagem/.test(norm_(dados.funcao)) ? 'CAIXA' : 'PISTA';
      if (dados.email && !x.Email) x.Email = emailOk_(dados.email);
      if (novo) { todos.push(x); res.criados++; gravar_('Usuarios', x); }
      else if (antes !== JSON.stringify([x.Nome, x.HoraInicio, x.HoraFim, x.Escalas, x.Ativo, x.Funcao])) { res.atualizados++; if (x.Ativo === 'NAO') res.desativados++; gravar_('Usuarios', x); }
      if (!x.Hash && x.Ativo !== 'NAO') res.semSenha++;
    };
    colabs.forEach(k => {
      const esc = Array.isArray(k.escalas) && k.escalas.length ? k.escalas : [{ desde: '', tipo: k.escala || 'diario', base: '' }];
      aplicar(String(k.cod).trim(), { nome: k.nome, ini: k.ini || '', fim: k.fim || '', escalas: esc, ativo: k.ativo !== false, funcao: k.funcao || '' }, perfilDaFuncao_(k.funcao));
    });
    us.forEach(x => aplicar(x.login, { nome: x.nome, ativo: !/^(nao|não|false|0)$/i.test(x.ativo), funcao: x.papel, email: x.email }, perfilDaFuncao_(x.papel)));
    setConfig_('PARCIAIS_SINC_' + posto.Codigo, agora_());
  });
  log_(u ? u.Login : 'sistema', 'SINC_PARCIAIS', JSON.stringify(res));
  return res;
}
/** Para o acionador diário (opcional): atualiza todos os postos que têm Parciais ligado. */
function sincronizarParciaisTodos() {
  ler_('Postos').filter(p => p.Ativo !== 'NAO').forEach(p => { try { Logger.log(p.Codigo + ': ' + JSON.stringify(sincronizarParciais_(null, p, {}))); } catch (e) { Logger.log(p.Codigo + ': ' + e.message); } });
}
/** Rode uma vez no editor para atualizar do Parciais todo dia às 5h. */
function instalarSincronizacaoDiaria() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'sincronizarParciaisTodos').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarParciaisTodos').timeBased().everyDays(1).atHour(5).create();
  Logger.log('Sincronização diária com o Parciais instalada (5h).');
}

/* ================= PLANILHA ================= */
let SS_ = null;
function ss_() { return SS_ || (SS_ = SpreadsheetApp.getActiveSpreadsheet()); }
/* v1.10.0 – desempenho: cada aba é lida uma vez por pedido (MEMO_). A trava (comTrava_) limpa as leituras para gravar sempre com dados frescos. */
let MEMO_ = { sh: {}, cab: {}, vals: {}, cfg: null };
function memoNovo_() { MEMO_ = { sh: {}, cab: {}, vals: {}, cfg: null }; }
function inval_(nome) {
  if (ABAS_CACHE.indexOf(nome) >= 0) { try { CacheService.getScriptCache().remove('tab_' + nome); } catch (e) { } } Object.keys(MEMO_.vals).forEach(k => { if (k.split('|')[0] === nome) delete MEMO_.vals[k]; }); if (nome === 'Config') MEMO_.cfg = null; }
/* Versão do posto (CacheService): muda a cada gravação de comanda, mensagem, rascunho ou posto. O app manda a última que viu;
   se não mudou, "novidades" responde na hora sem abrir a planilha. */
const ABAS_VERSAO = ['Comandas', 'Mensagens', 'Postos'];
function verChave_(k) { const c = CacheService.getScriptCache(); let v = c.get(k); if (!v) { v = Date.now().toString(36); c.put(k, v, 21600); } return v; }
function mudouChave_(k) { try { CacheService.getScriptCache().put(k, Date.now().toString(36) + Math.random().toString(36).slice(2, 5), 21600); } catch (e) { } }
function verPosto_(cod) { return verChave_('ver_' + cod); }
function mudouPosto_(cod) { if (cod) mudouChave_('ver_' + cod); }
function mudouRasc_(cod) { if (cod) mudouChave_('verr_' + cod); }
/** Frentista só precisa saber de comandas/mensagens; caixa e líder também dos rascunhos (aba Abastecendo). */
function verDo_(u, cod) { return NIVEL[u.Perfil] >= 2 ? verPosto_(cod) + '.' + verChave_('verr_' + cod) : verPosto_(cod); }
/* Abas pequenas que mudam pouco ficam também no CacheService (10 min); gravar nelas apaga o cache. */
const ABAS_CACHE = ['Postos', 'Config', 'Usuarios', 'Produtos'];
function aba_(nome) {
  if (MEMO_.sh[nome]) return MEMO_.sh[nome];
  const s = ss_();
  let sh = s.getSheetByName(nome);
  const cab = ABAS[nome];
  if (!sh) {
    sh = s.insertSheet(nome);
    sh.getRange(1, 1, 1, cab.length).setValues([cab]);
    sh.getRange(1, 1, 1000, cab.length).setNumberFormat('@');
    sh.setFrozenRows(1);
    MEMO_.sh[nome] = sh;
    return sh;
  }
  const atual = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  const faltam = cab.filter(c => atual.indexOf(c) < 0);
  if (faltam.length) {
    const ini = atual.filter(Boolean).length + 1;
    sh.getRange(1, ini, 1, faltam.length).setValues([faltam]);
  }
  MEMO_.sh[nome] = sh; MEMO_.cab[nome] = null;
  return sh;
}
function cab_(sh) { const n = sh.getName(); return MEMO_.cab[n] || (MEMO_.cab[n] = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String)); }
/** Lê a aba como objetos. ultimas = só as N linhas mais novas. */
function ler_(nome, ultimas) {
  const sh = aba_(nome), n = sh.getLastRow();
  if (n < 2) return [];
  const cab = cab_(sh);
  const ini = ultimas ? Math.max(2, n - ultimas + 1) : 2, chave = nome + '|' + (ultimas || 0) + '|' + ini + '|' + n;
  let vals = MEMO_.vals[chave];
  if (!vals && !ultimas && ABAS_CACHE.indexOf(nome) >= 0) {
    const cc = CacheService.getScriptCache(), k = 'tab_' + nome, em = cc.get(k);
    if (em) { try { const o = JSON.parse(em); if (o.n === n && o.w === cab.length) vals = o.v; } catch (e) { } }
    if (!vals) { vals = sh.getRange(ini, 1, n - ini + 1, cab.length).getValues(); try { const j = JSON.stringify({ n: n, w: cab.length, v: vals }); if (j.length < 95000) cc.put(k, j, 600); } catch (e) { } }
    MEMO_.vals[chave] = vals;
  }
  if (!vals) vals = MEMO_.vals[chave] = sh.getRange(ini, 1, n - ini + 1, cab.length).getValues();
  return vals.map((v, i) => {
    const o = { _l: ini + i };
    cab.forEach((c, k) => { if (c) o[c] = v[k] === null || v[k] === undefined ? '' : String(v[k]); });
    JSON_COLS.forEach(c => { if (c in o) o[c] = jp_(o[c], c === 'Sugestao' ? null : []); });
    return o;
  });
}
function gravar_(nome, o) {
  const sh = aba_(nome), cab = cab_(sh);
  const linha = cab.map(c => {
    if (!c) return '';
    const v = o[c];
    if (v === undefined || v === null) return '';
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
  if (o._l) sh.getRange(o._l, 1, 1, cab.length).setNumberFormat('@').setValues([linha]);
  else {
    const r = sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, cab.length).setNumberFormat('@').setValues([linha]);
    o._l = r;
  }
  inval_(nome);
  if (ABAS_VERSAO.indexOf(nome) >= 0) mudouPosto_(nome === 'Postos' ? o.Codigo : o.Posto);
  if (nome === 'Rascunhos') mudouRasc_(o.Posto);
  return o;
}
function anexarLinhas_(nome, objs) {
  if (!objs || !objs.length) return;
  const sh = aba_(nome), cab = cab_(sh), r = sh.getLastRow() + 1;
  const rows = objs.map(o => cab.map(c => { if (!c) return ''; const v = o[c]; return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); }));
  sh.getRange(r, 1, rows.length, cab.length).setNumberFormat('@').setValues(rows);
  inval_(nome);
}
function jp_(s, pad) { if (!s) return pad; try { return JSON.parse(s); } catch (e) { return pad; } }
function config_() { if (MEMO_.cfg) return MEMO_.cfg; const c = {}; ler_('Config').forEach(r => { c[r.Chave] = r.Valor; }); return (MEMO_.cfg = c); }
function setConfig_(k, v) {
  const l = ler_('Config').find(r => r.Chave === k);
  gravar_('Config', l ? Object.assign(l, { Valor: v }) : { Chave: k, Valor: v });
}
function comTrava_(fn) {
  const lk = LockService.getScriptLock();
  lk.waitLock(25000);
  const cfg = MEMO_.cfg; MEMO_.vals = {}; MEMO_.cfg = cfg;
  try { return fn(); } finally { lk.releaseLock(); }
}

/* ================= UTIL ================= */
function tz_() {
  if (MEMO_.tz) return MEMO_.tz;
  const c = CacheService.getScriptCache(); let t = c.get('cfg_tz');
  if (!t) { t = config_().TZ || TZ_PADRAO; c.put('cfg_tz', t, 3600); }
  return (MEMO_.tz = t);
}
function agora_() { return Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd'T'HH:mm:ss"); }
function hoje_() { return agora_().slice(0, 10); }
function minEntre_(a, b) { return Math.round((isoMs_(b) - isoMs_(a)) / 60000); }
function isoMs_(s) { const m = String(s).match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):?(\d\d)?/); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) : 0; }
function somaMin_(iso, min) { const d = new Date(isoMs_(iso) + min * 60000); return d.toISOString().slice(0, 19); }
function normPlaca_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function norm_(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function uuid_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }
function hash_(sal, senha) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + '|' + senha, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(b);
}
function mascaraPlaca_(p) { p = normPlaca_(p); return p ? p.slice(0, 3) + '****' : ''; }
function log_(usuario, acao, det) {
  try { gravar_('Log', { Data: agora_(), Usuario: usuario, Acao: acao, Detalhe: String(det || '').slice(0, 1000) }); } catch (e) { }
}
function txt_(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 300); }
function num_(s) { const n = parseFloat(String(s == null ? '' : s).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? '' : n; }
function numTxt_(s) { const n = num_(String(s).includes(',') ? s : String(s).replace('.', ',')); return n === '' ? '' : String(n); }

/* ================= LOGIN ================= */
function login_(req) {
  const login = txt_(req.login, 40).toLowerCase(), senha = String(req.senha || '');
  if (!login || !senha) return { erro: 'Preencha usuário e senha.' };
  return comTrava_(() => {
    const u = ler_('Usuarios').find(x => String(x.Login).toLowerCase() === login);
    if (!u || u.Ativo === 'NAO') { log_(login, 'LOGIN_FALHA', 'usuário inexistente/inativo'); return { erro: 'Usuário ou senha incorretos.' }; }
    if (!u.Hash) return { erro: 'Primeiro acesso: toque em "Esqueci a senha / primeiro acesso" para receber o código e criar ' + (u.Perfil === 'FRENTISTA' ? 'seu PIN.' : 'sua senha.') };
    const ag = agora_();
    if (u.BloqueadoAte && u.BloqueadoAte > ag) return { erro: 'Muitas tentativas erradas. Tente de novo às ' + u.BloqueadoAte.slice(11, 16) + ' ou peça ao gerente para trocar a senha.' };
    if (hash_(u.Sal, senha) !== u.Hash) {
      u.Erros = String((+u.Erros || 0) + 1);
      if (+u.Erros >= MAX_ERROS) { u.BloqueadoAte = somaMin_(ag, BLOQUEIO_MIN); u.Erros = '0'; }
      gravar_('Usuarios', u);
      log_(login, 'LOGIN_FALHA', 'senha errada');
      return { erro: u.BloqueadoAte && u.BloqueadoAte > ag ? 'Muitas tentativas erradas. Bloqueado por ' + BLOQUEIO_MIN + ' minutos.' : 'Usuário ou senha incorretos.' };
    }
    u.Erros = '0'; u.BloqueadoAte = ''; u.UltimoAcesso = ag;
    gravar_('Usuarios', u);
    const token = Utilities.getUuid().replace(/-/g, '') + uuid_();
    limparSessoes_();
    const ac = gravar_('Acessos', { Id: uuid_(), Login: u.Login, Nome: u.Nome, Perfil: u.Perfil, Posto: u.Posto, Inicio: ag, UltimoSinal: ag, Aparelho: txt_(req.aparelho, 120) });
    gravar_('Sessoes', { Token: token, Login: u.Login, Expira: somaMin_(ag, SESSAO_HORAS * 60), Criada: ag, AcessoId: ac.Id });
    log_(u.Login, 'LOGIN', u.Perfil);
    return { ok: true, token, usuario: pubUsuario_(u), postos: postosDoUsuario_(u).map(pubPosto_), versao: VERSAO_SERVIDOR };
  });
}
function limparSessoes_() {
  const sh = aba_('Sessoes'), ag = agora_();
  const l = ler_('Sessoes');
  const velhas = l.filter(s => s.Expira < ag).map(s => s._l).sort((a, b) => b - a);
  velhas.slice(0, 50).forEach(r => sh.deleteRow(r));
  inval_('Sessoes');
}
function sessao_(token) {
  if (!token) return null;
  const c = CacheService.getScriptCache(), k = 'ses_' + token, em = c.get(k);
  if (em) { try { const o = JSON.parse(em); if (o.exp >= agora_()) return o.u; } catch (e) { } }
  const s = ler_('Sessoes', 3000).find(x => x.Token === token);
  if (!s || s.Expira < agora_()) return null;
  const u = ler_('Usuarios').find(x => x.Login === s.Login);
  if (!u || u.Ativo === 'NAO') return null;
  try { const j = JSON.stringify({ exp: s.Expira, u: u }); if (j.length < 90000) c.put(k, j, 120); } catch (e) { }
  return u;
}
/** Marca a hora do último uso (no máximo 1 gravação a cada 2 min por acesso). */
function sinal_(token) {
  try {
    const c = CacheService.getScriptCache(); if (c.get('sin_' + token)) return; c.put('sin_' + token, '1', 120);
    const s = ler_('Sessoes', 3000).find(x => x.Token === token);
    if (!s || !s.AcessoId) return;
    const a = ler_('Acessos', 3000).find(x => x.Id === s.AcessoId);
    const ag = agora_();
    if (a && minEntre_(a.UltimoSinal, ag) >= 2) { a.UltimoSinal = ag; gravar_('Acessos', a); }
  } catch (e) { }
}
function apagarSessao_(token) {
  comTrava_(() => { const s = ler_('Sessoes').find(x => x.Token === token); if (s) { aba_('Sessoes').deleteRow(s._l); inval_('Sessoes'); } });
  try { CacheService.getScriptCache().removeAll(['ses_' + token, 'sin_' + token]); } catch (e) { }
}
function trocarSenha_(u, req) {
  const nova = String(req.nova || '');
  if (u.Perfil === 'FRENTISTA') { if (!/^\d{4}$/.test(nova)) return { erro: 'O PIN tem 4 números.' }; if (/^(\d)\1{3}$|^1234$|^4321$/.test(nova)) return { erro: 'PIN fácil demais. Escolha outro.' }; }
  else if (nova.length < 6) return { erro: 'A senha precisa ter pelo menos 6 caracteres.' };
  if (req.atual !== undefined && hash_(u.Sal, String(req.atual)) !== u.Hash) return { erro: 'Senha atual incorreta.' };
  return comTrava_(() => {
    const x = ler_('Usuarios').find(y => y.Login === u.Login);
    x.Sal = uuid_(); x.Hash = hash_(x.Sal, nova); x.TrocarSenha = 'NAO';
    gravar_('Usuarios', x);
    log_(u.Login, 'TROCOU_SENHA', '');
    return { ok: true, usuario: pubUsuario_(x) };
  });
}
function pubUsuario_(u) { return { Login: u.Login, Nome: u.Nome, Perfil: u.Perfil, Funcao: u.Funcao || '', Posto: u.Posto, TrocarSenha: u.TrocarSenha }; }
function postosDoUsuario_(u) {
  const l = ler_('Postos').filter(p => p.Ativo !== 'NAO');
  return u.Posto === '*' || u.Perfil === 'ADMIN' ? l : l.filter(p => String(u.Posto).split(',').map(s => s.trim()).indexOf(p.Codigo) >= 0);
}
function postoDoPedido_(u, cod) {
  const l = postosDoUsuario_(u);
  if (cod) return l.find(p => p.Codigo === cod) || null;
  return l[0] || null;
}
function bicosDe_(s) {
  return String(s || '').split(/[;\n]+/).map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf('='); return i < 0 ? { bico: x, produto: '' } : { bico: x.slice(0, i).trim(), produto: x.slice(i + 1).trim() };
  });
}
/** Cadastro completo dos bicos: nº, produto, preço (VISTA/PRAZO), área (OTTO/DIESEL/ARLA), ilha, série da bomba, tanque, capacidade, lacrado + motivo. */
function bicosCad_(p) {
  const cad = Array.isArray(p.BicosCad) ? p.BicosCad : jp_(p.BicosCad, []);
  if (cad.length) return cad;
  return bicosDe_(p.Bicos).concat(bicosDe_(p.BicosArla)).map(b => ({ bico: b.bico, produto: b.produto, preco: 'VISTA', area: /ARLA/i.test(b.produto) ? 'ARLA' : /DIESEL/i.test(b.produto) ? 'DIESEL' : 'OTTO', ilha: '', serie: '', tanque: '', tqSistema: '', capacidade: '', lacrado: false, motivo: '' }));
}
function pubPosto_(p) {
  return {
    Codigo: p.Codigo, Nome: p.Nome, Bicos: bicosCad_(p), BicosArla: [],
    AlertaAmareloMin: +p.AlertaAmareloMin || 10, AlertaVermelhoMin: +p.AlertaVermelhoMin || 15,
    ImprimirModo: p.ImprimirModo || 'NAO', ImprimirDestino: p.ImprimirDestino || 'CAIXA', AgenteNome: p.AgenteNome || '', TrocaPosto: p.TrocaPosto || '',
    ImpressaoFormato: p.ImpressaoFormato || 'RESUMIDA', AtualizarSeg: Math.max(20, +p.AtualizarSeg || 60), PrecoValidadeHoras: +p.PrecoValidadeHoras || 24,
    SomAviso: p.SomAviso || 'AMBOS', ToleranciaEscalaMin: p.ToleranciaEscalaMin === '' || p.ToleranciaEscalaMin === undefined ? 15 : +p.ToleranciaEscalaMin,
    MaxRascunhos: Math.min(4, Math.max(1, +p.MaxRascunhos || 2)), LinkCaptacao: p.LinkCaptacao || '', TemTeamsCaptacao: !!p.TeamsCaptacao,
    PerguntasCaptacao: String(p.PerguntasCaptacao || PERGUNTAS_PADRAO).split(/\n+/).map(x => x.trim()).filter(Boolean),
    CupomObrigatorio: p.CupomObrigatorio === 'SIM', Precos: Array.isArray(p.Precos) ? p.Precos : jp_(p.Precos, []), PrecosEm: p.PrecosEm || '', PrecosPor: p.PrecosPor || '',
    PixFormas: p.PixFormas || '', PixMensagem: p.PixMensagem || '', ModoComanda: ['FOTO', 'MANUAL'].indexOf(p.ModoComanda) >= 0 ? p.ModoComanda : 'AMBOS', LiderComanda: p.LiderComanda !== 'NAO'
  };
}
function doPosto_(lista, cod) { return String(lista || '').trim() === '' || String(lista).split(',').map(s => s.trim()).indexOf(cod) >= 0 || String(lista).trim() === '*'; }

/* ================= FRENTISTA ================= */
function inicio_(u, posto) {
  const produtos = ler_('Produtos').filter(p => doPosto_(p.Postos, posto.Codigo)).map(p => ({ Codigo: p.Codigo, Nome: p.Nome, Barras: p.Barras, Grupo: p.Grupo, Preco: p.Preco, PrecoEm: p.PrecoEm }));
  const equipe = ler_('Usuarios').filter(x => x.Ativo !== 'NAO' && x.Perfil !== 'ADMIN' && String(x.Posto).split(',').map(s => s.trim()).indexOf(posto.Codigo) >= 0).map(x => ({ Login: x.Login, Nome: x.Nome, Perfil: x.Perfil, HoraInicio: x.HoraInicio || '', HoraFim: x.HoraFim || '', Folgas: x.Folgas || '', Escalas: escalasDe_(x) }));
  return { ok: true, usuario: pubUsuario_(u), posto: pubPosto_(posto), postos: postosDoUsuario_(u).map(pubPosto_), produtos, equipe, versao: VERSAO_SERVIDOR };
}
/** Sugestões de cliente pela placa ou nome/empresa. Frentista recebe só nome/empresa. */
function sugerir_(u, posto, req) {
  const r = acharClientes_(posto.Codigo, req.placa, req.q, 5);
  const caixa = NIVEL[u.Perfil] >= 2;
  return { ok: true, lista: r.map(c => caixa ? c : { Nome: c.Nome, Empresa: c.Empresa, motivo: c.motivo }) };
}
function acharClientes_(postoCod, placa, q, max) {
  const pl = normPlaca_(placa), nq = norm_(q);
  if (pl.length < 7 && nq.length < 3) return [];
  const cli = ler_('Clientes').filter(c => doPosto_(c.Postos, postoCod));
  const porCod = {}; cli.forEach(c => { porCod[c.Codigo] = c; });
  const pts = {};
  const dar = (c, p, motivo) => { if (!c) return; if (!pts[c.Codigo] || pts[c.Codigo].p < p) pts[c.Codigo] = { c, p, motivo }; };
  if (pl.length >= 7) {
    cli.forEach(c => { if (String(c.Placas).split(/[,;\s]+/).map(normPlaca_).indexOf(pl) >= 0) dar(c, 100, 'placa cadastrada'); });
    ler_('Comandas', LINHAS_RECENTES).forEach(k => { if (k.ClienteConfirmado === 'SIM' && normPlaca_(k.Placa) === pl) dar(porCod[k.ClienteCodigo], 90, 'placa já atendida'); });
  }
  if (nq.length >= 3) {
    cli.forEach(c => {
      const n = norm_(c.Nome + ' ' + c.Empresa);
      if (n.indexOf(nq) === 0 || (' ' + n).indexOf(' ' + nq) >= 0) dar(c, 70, 'nome parecido');
      else if (n.replace(/ /g, '').indexOf(nq.replace(/ /g, '')) >= 0) dar(c, 55, 'nome parecido');
    });
  }
  return Object.keys(pts).map(k => pts[k]).sort((a, b) => b.p - a.p).slice(0, max || 5)
    .map(x => ({ Codigo: x.c.Codigo, Nome: x.c.Nome, Empresa: x.c.Empresa, ObsImprimir: x.c.ObsImprimir, ObsInterna: x.c.ObsInterna, motivo: x.motivo, pontos: x.p }));
}
function limparItens_(d) {
  const ab = (d.abastecimentos || []).slice(0, 12).map(a => ({ bico: txt_(a.bico, 10), produto: txt_(a.produto, 60), litros: numTxt_(a.litros), valor: numTxt_(a.valor), vendedor: txt_(a.vendedor, 40) })).filter(a => a.bico);
  const ar = (d.arla || []).slice(0, 8).map(a => ({ tipo: ['BICO', 'BALDE', 'GRANEL'].indexOf(a.tipo) >= 0 ? a.tipo : 'BICO', bico: txt_(a.bico, 10), qtd: numTxt_(a.qtd), valor: numTxt_(a.valor) })).filter(a => a.tipo !== 'BICO' || a.bico);
  const pr = (d.produtos || []).slice(0, 30).map(p => ({ codigo: txt_(p.codigo, 30), nome: txt_(p.nome, 100), barras: txt_(p.barras, 30), qtd: numTxt_(p.qtd) || '1', preco: numTxt_(p.preco), precoEm: txt_(p.precoEm, 20), precoDigitado: p.precoDigitado ? 'SIM' : '', vendedor: txt_(p.vendedor, 40), vendedorNome: txt_(p.vendedorNome, 60) })).filter(p => p.codigo || p.nome);
  return { ab, ar, pr };
}
function criarComanda_(u, posto, req) {
  const d = req.dados || {};
  const it = limparItens_(d);
  const placa = normPlaca_(d.placa);
  if (!placa && !txt_(d.empresa) && !txt_(d.motorista)) return { erro: 'Informe a placa (ou o motorista/empresa).' };
  if (!it.ab.length && !it.ar.length && !it.pr.length) return { erro: 'Adicione pelo menos um abastecimento, ARLA ou produto.' };
  const lac = bicosCad_(posto).filter(b => b.lacrado).map(b => b.bico.replace(/^0+/, ''));
  const usados = it.ab.map(a => a.bico).concat(it.ar.filter(a => a.tipo === 'BICO').map(a => a.bico)).map(b => String(b).replace(/^0+/, ''));
  const bl = usados.find(b => lac.indexOf(b) >= 0);
  if (bl) return { erro: 'Bico ' + bl + ' está LACRADO. Fale com o líder.' };
  // leituras que não precisam da trava (v1.10.0): clientes, equipe e produtos
  const sug = acharClientes_(posto.Codigo, placa, d.empresa, 3);
  const eq = {}; ler_('Usuarios').forEach(x => { eq[x.Login] = x.Nome; });
  const cad = {}; ler_('Produtos').forEach(x => { cad[x.Codigo] = x; });
  const cache = CacheService.getScriptCache(), kIdl = req.idLocal ? 'idl_' + u.Login + '_' + txt_(req.idLocal, 40) : '';
  const repetida = () => { if (!req.idLocal) return null; const id = cache.get(kIdl); const ja = ler_('Comandas', LINHAS_RECENTES).find(k => (id && k.Id === id) || (k.IdLocal === req.idLocal && k.Frentista === u.Login)); return ja ? { ok: true, comanda: ja, repetida: true } : null; };
  const rep0 = repetida(); if (rep0) { rep0.comanda = pubComanda_(rep0.comanda, u); return rep0; }
  const res = comTrava_(() => {
    if (req.idLocal && cache.get(kIdl)) { const r2 = repetida(); if (r2) return r2; }
    const dia = hoje_(), ag = agora_(), kNum = 'num_' + posto.Codigo + '_' + dia;
    let ult = Number(cache.get(kNum));
    if (!ult && ult !== 0 || isNaN(ult)) ult = ler_('Comandas', LINHAS_RECENTES).filter(k => k.Posto === posto.Codigo && k.Data === dia).reduce((m, k) => Math.max(m, +k.Numero || 0), 0);
    const numero = ult + 1;
    it.pr.forEach(p => { const x = cad[p.codigo]; if (x) { if (!p.barras) p.barras = String(x.Barras || '').split(/[;,\s]+/)[0] || ''; if (!p.nome) p.nome = x.Nome; } });
    it.pr.forEach(p => { if (!p.vendedor) p.vendedor = u.Login; p.vendedorNome = eq[p.vendedor] || p.vendedorNome || p.vendedor; });
    it.ab.forEach(a => { if (!a.vendedor) a.vendedor = u.Login; a.vendedorNome = eq[a.vendedor] || a.vendedor; });
    const donos = [u.Login].concat(it.ab.map(a => a.vendedor)).filter((x, i, l) => x && eq[x] && l.indexOf(x) === i);
    const c = {
      Id: uuid_(), IdLocal: txt_(req.idLocal, 40), Numero: String(numero), Posto: posto.Codigo, Data: dia, CriadoEm: ag,
      Frentista: u.Login, FrentistaNome: u.Nome, Placa: placa, Km: txt_(d.km, 10).replace(/\D/g, ''), Motorista: txt_(d.motorista, 80), Empresa: txt_(d.empresa, 100),
      Abastecimentos: it.ab, Arla: it.ar, Produtos: it.pr, Obs: txt_(d.obs, 600), ObsExtras: [],
      Sugestao: sug.length ? sug[0] : null, ClienteCodigo: '', ClienteNome: '', ClienteConfirmado: '',
      Status: 'ENVIADA', CaixaLogin: '', CaixaNome: '', AtendimentoEm: '', ConcluidaEm: '', Cupom: '',
      Historico: [{ h: ag, u: u.Nome, e: 'Enviada' }], Copias: [], Impressa: '', ImpressaEm: '', AtualizadoEm: ag,
      ForaHorario: foraHorario_(u, ag, pubPosto_(posto).ToleranciaEscalaMin), Donos: donos
    };
    c.Fotos = gravarFotos_(d.fotos, posto, c, u, ag);
    avisarDaCasa_(c, sug.length ? sug[0].Codigo : '', u);
    gravar_('Comandas', c);
    cache.put(kNum, String(numero), 21600); if (kIdl) cache.put(kIdl, c.Id, 21600);
    log_(u.Login, 'COMANDA_CRIADA', '#' + numero + ' ' + mascaraPlaca_(placa));
    return { ok: true, comanda: c };
  });
  if (res.ok && !res.repetida && pubPosto_(posto).ImprimirModo === 'AO_ENVIAR' && pubPosto_(posto).ImprimirDestino === 'AGENTE') {
    const r = enfileirarAgente_(res.comanda, posto, u);
    res.impressao = r;
  }
  if (res.ok && /^c\d$/.test(String(req.slot || ''))) { try { apagarRascunho_(u, posto, { slot: req.slot }); } catch (e) { } }
  if (res.ok) res.comanda = pubComanda_(res.comanda, u);
  return res;
}
/* ================= ESCALAS (mesmas regras do app Parciais) ================= */
const ESCALAS_ = { diario: 'Todos os dias', par: 'Dias pares', impar: 'Dias ímpares', '12x36': '12x36', '6x1': '6x1', '6x2': '6x2', '5x2': '5x2 (seg a sex)' };
const CICLO_ = { '12x36': [2, 1], '6x1': [7, 6], '6x2': [8, 6] };
function escalasDe_(u) { const l = Array.isArray(u.Escalas) ? u.Escalas : jp_(u.Escalas, []); return (l || []).filter(e => e && ESCALAS_[e.tipo]); }
function escalaNoDia_(u, d) {
  const l = escalasDe_(u).filter(e => !e.desde || e.desde <= d).sort((a, b) => (a.desde || '') < (b.desde || '') ? -1 : 1);
  return l[l.length - 1] || null;
}
/** true = dia de trabalho pela escala (sem escala cadastrada = true). d = 'aaaa-mm-dd'. */
function trabalha_(u, d) {
  const e = escalaNoDia_(u, d); if (!e) return true;
  const t = e.tipo || 'diario'; if (t === 'diario') return true;
  const dia = +d.slice(8, 10);
  if (t === 'par') return dia % 2 === 0;
  if (t === 'impar') return dia % 2 === 1;
  const ds = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, dia)).getUTCDay();
  if (t === '5x2') return ds >= 1 && ds <= 5;
  const c = CICLO_[t]; if (!c || !/^\d{4}-\d\d-\d\d$/.test(e.base || '')) return true;
  const n = Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, dia) - Date.UTC(+e.base.slice(0, 4), +e.base.slice(5, 7) - 1, +e.base.slice(8, 10))) / 864e5);
  return ((n % c[0]) + c[0]) % c[0] < c[1];
}
function somaDia_(d, n) { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 864e5); return t.toISOString().slice(0, 10); }
/** Escala do usuário: tipo (Escalas), HoraInicio/HoraFim (pode virar a meia-noite) e Folgas fixas (DOM,SEG,...). Devolve texto do aviso ou ''. */
function foraHorario_(u, iso, tol) {
  const hi = String(u.HoraInicio || ''), hf = String(u.HoraFim || '');
  const dias = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
  const d = new Date(isoMs_(iso));
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  tol = +tol || 0;
  let diaTurno = iso.slice(0, 10);
  const temHora = /^\d\d:\d\d$/.test(hi) && /^\d\d:\d\d$/.test(hf);
  const mi = temHora ? (+hi.slice(0, 2)) * 60 + (+hi.slice(3)) : 0, mf = temHora ? (+hf.slice(0, 2)) * 60 + (+hf.slice(3)) : 0;
  if (temHora && mi > mf && m <= mf + tol) diaTurno = somaDia_(diaTurno, -1); // turno da noite que começou ontem
  const e = escalaNoDia_(u, diaTurno);
  if (e && e.tipo !== 'diario' && !trabalha_(u, diaTurno)) return 'Enviada na folga (escala ' + ESCALAS_[e.tipo] + ')';
  const diaS = dias[new Date(Date.UTC(+diaTurno.slice(0, 4), +diaTurno.slice(5, 7) - 1, +diaTurno.slice(8, 10))).getUTCDay()];
  const folgas = String(u.Folgas || '').toUpperCase().split(/[,;\s]+/).filter(Boolean);
  if (folgas.indexOf(diaS) >= 0) return 'Enviada na folga (' + diaS + ')';
  if (!temHora) return '';
  const dentro = mi <= mf ? (m >= mi - tol && m <= mf + tol) : (m >= mi - tol || m <= mf + tol);
  return dentro ? '' : 'Enviada às ' + iso.slice(11, 16) + ' – escala ' + hi + '–' + hf;
}
function limparEscalas_(l) {
  return (Array.isArray(l) ? l : []).slice(0, 30).map(e => ({ desde: /^\d{4}-\d\d-\d\d$/.test(e && e.desde || '') ? e.desde : '', tipo: ESCALAS_[e && e.tipo] ? e.tipo : 'diario', base: /^\d{4}-\d\d-\d\d$/.test(e && e.base || '') ? e.base : '' }));
}

function pubComanda_(c, u) {
  const o = {}; Object.keys(c).forEach(k => { if (k !== '_l' && k !== 'IdLocal') o[k] = c[k]; });
  if (!u || NIVEL[u.Perfil] < 3) delete o.ForaHorario;
  if (!u || NIVEL[u.Perfil] < 2) { delete o.Sugestao; delete o.Copias; delete o.ClienteCodigo; o.ClienteNome = ''; }
  return o;
}
function minhas_(u, posto) {
  const dia = hoje_(), lim = somaMin_(agora_(), -3 * 24 * 60).slice(0, 10);
  const l = ler_('Comandas', LINHAS_RECENTES).filter(k => k.Posto === posto.Codigo && ehDono_(k, u) && (k.Data === dia || (k.Data >= lim && ABERTOS.indexOf(k.Status) >= 0)));
  return { ok: true, lista: l.reverse().map(k => pubComanda_(k, u)), posto: pubPosto_(posto) };
}
function acharComanda_(id) { return ler_('Comandas', LINHAS_RECENTES * 3).find(k => k.Id === id); }
function obsExtra_(u, posto, req) {
  const t = txt_(req.texto, 400);
  if (!t) return { erro: 'Escreva a observação.' };
  return comTrava_(() => {
    const c = acharComanda_(req.id);
    if (!c || c.Posto !== posto.Codigo) return { erro: 'Comanda não encontrada.' };
    if (u.Perfil === 'FRENTISTA' && !ehDono_(c, u)) return { erro: 'Esta comanda não é sua.' };
    const ag = agora_();
    const para = /^(TODOS|CAIXA|LIDER|LIDER_CAIXA|LIDER_PISTA|GERENTE)$/.test(String(req.para || '')) ? req.para : '';
    c.ObsExtras.push({ h: ag, u: u.Nome, t, para });
    if (para) novaMensagem_(u, posto.Codigo, para === 'TODOS' ? 'LIDER' : para, 'Obs. na comanda #' + c.Numero + (c.Placa ? ' (' + c.Placa + ')' : '') + ': ' + t, c);
    c.Historico.push({ h: ag, u: u.Nome, e: 'Obs. extra' });
    c.AtualizadoEm = ag;
    gravar_('Comandas', c);
    return { ok: true, comanda: pubComanda_(c, u) };
  });
}

/* ================= CAIXA ================= */
function fila_(u, posto, req) {
  const dia = req.data || hoje_();
  const l = ler_('Comandas', LINHAS_RECENTES).filter(k => k.Posto === posto.Codigo && (k.Data === dia || ABERTOS.indexOf(k.Status) >= 0));
  return { ok: true, lista: l.reverse().map(k => resumo_(k)), posto: pubPosto_(posto) };
}
function resumo_(k) {
  return {
    Id: k.Id, Numero: k.Numero, Data: k.Data, CriadoEm: k.CriadoEm, Frentista: k.Frentista, FrentistaNome: k.FrentistaNome, Placa: k.Placa, Empresa: k.Empresa, Motorista: k.Motorista,
    Status: k.Status, CaixaNome: k.CaixaNome, AtendimentoEm: k.AtendimentoEm, ConcluidaEm: k.ConcluidaEm, Impressa: k.Impressa, Cupom: k.Cupom,
    Itens: (k.Abastecimentos || []).length + (k.Arla || []).length + (k.Produtos || []).length, TemSugestao: !!k.Sugestao,
    Bicos: (k.Abastecimentos || []).map(a => a.bico).concat((k.Arla || []).filter(a => a.tipo === 'BICO').map(a => a.bico)).filter((b, i, l) => b && l.indexOf(b) === i),
    NFotos: (k.Fotos || []).length,
    Litros: (k.Abastecimentos || []).reduce((s, a) => s + (+a.litros || 0), 0),
    Pendencia: k.Status === 'PENDENTE' ? ((k.Historico || []).filter(h => h.e === 'Pendente').pop() || {}).t || '' : ''
  };
}
function abrir_(u, posto, req) {
  return comTrava_(() => {
    const c = acharComanda_(req.id);
    if (!c || c.Posto !== posto.Codigo) return { erro: 'Comanda não encontrada.' };
    const ag = agora_();
    let imprimirAgora = false;
    const atende = u.Perfil === 'CAIXA' || req.atender;
    if (atende && c.Status === 'EM_ATENDIMENTO' && c.CaixaLogin && c.CaixaLogin !== u.Login && !req.assumir) {
      return { ok: true, ocupada: { nome: c.CaixaNome, desde: c.AtendimentoEm }, comanda: detalhe_(c, u, posto) };
    }
    if (atende && (c.Status === 'ENVIADA' || c.Status === 'EM_ATENDIMENTO')) {
      const antes = c.CaixaNome;
      if (c.CaixaLogin !== u.Login || c.Status !== 'EM_ATENDIMENTO') {
        c.Historico.push({ h: ag, u: u.Nome, e: antes && c.CaixaLogin !== u.Login ? 'Assumiu (antes: ' + antes + ')' : 'Em atendimento' });
        c.Status = 'EM_ATENDIMENTO'; c.CaixaLogin = u.Login; c.CaixaNome = u.Nome;
        if (!c.AtendimentoEm) c.AtendimentoEm = ag;
        c.AtualizadoEm = ag;
        const p = pubPosto_(posto);
        if (p.ImprimirModo === 'AO_ABRIR' && !c.Impressa) imprimirAgora = true;
        gravar_('Comandas', c);
      }
    }
    const r = { ok: true, comanda: detalhe_(c, u, posto) };
    if (imprimirAgora) {
      const p = pubPosto_(posto);
      const dest = req.impDestino || p.ImprimirDestino;
      if (dest === 'AGENTE') r.impressao = enfileirarAgente_(c, posto, u, { agente: req.impAgente, impressora: req.impImpressora, formato: req.impFormato });
      else { r.imprimirAgora = true; r.html = htmlComanda_(c, posto, clienteDe_(c), req.impFormato); }
    }
    return r;
  });
}
function clienteDe_(c) {
  const cod = c.ClienteCodigo || (c.Sugestao && c.Sugestao.Codigo);
  return cod ? ler_('Clientes').find(x => x.Codigo === cod) || null : null;
}
function detalhe_(c, u, posto) {
  const o = pubComanda_(c, u);
  const cli = clienteDe_(c);
  if (cli) o.Cliente = { Codigo: cli.Codigo, Nome: cli.Nome, Empresa: cli.Empresa, ObsImprimir: cli.ObsImprimir, ObsInterna: cli.ObsInterna, confirmado: c.ClienteConfirmado === 'SIM' };
  return o;
}
function copiou_(u, posto, req) {
  return comTrava_(() => {
    const c = acharComanda_(req.id);
    if (!c) return { erro: 'Comanda não encontrada.' };
    c.Copias.push({ h: agora_(), u: u.Nome, c: txt_(req.campo, 60) });
    if (c.Copias.length > 80) c.Copias = c.Copias.slice(-80);
    gravar_('Comandas', c);
    return { ok: true };
  });
}
function confirmarCliente_(u, posto, req) {
  return comTrava_(() => {
    const c = acharComanda_(req.id);
    if (!c) return { erro: 'Comanda não encontrada.' };
    const ag = agora_();
    if (!req.codigo) {
      c.ClienteConfirmado = 'NAO'; c.ClienteCodigo = ''; c.ClienteNome = ''; if (req.descartar) c.Sugestao = null;
      c.Historico.push({ h: ag, u: u.Nome, e: 'Sugestão de cliente recusada' });
    } else {
      let cli = ler_('Clientes').find(x => x.Codigo === String(req.codigo).trim());
      if (!cli) {
        if (!txt_(req.nome)) return { erro: 'Código ' + req.codigo + ' não está cadastrado. Informe também o nome para cadastrar.' };
        cli = gravar_('Clientes', { Codigo: txt_(req.codigo, 30), Nome: txt_(req.nome, 120), Empresa: c.Empresa || '', Placas: '', ObsImprimir: '', ObsInterna: '', Postos: posto.Codigo, AtualizadoEm: ag });
      }
      c.ClienteCodigo = cli.Codigo; c.ClienteNome = cli.Nome; c.ClienteConfirmado = 'SIM';
      avisarDaCasa_(c, cli.Codigo, u);
      c.Historico.push({ h: ag, u: u.Nome, e: 'Cliente confirmado: ' + cli.Nome });
      const pl = normPlaca_(c.Placa);
      if (pl && String(cli.Placas).split(/[,;\s]+/).map(normPlaca_).indexOf(pl) < 0) { cli.Placas = [cli.Placas, pl].filter(Boolean).join(', '); cli.AtualizadoEm = ag; gravar_('Clientes', cli); }
    }
    c.AtualizadoEm = ag;
    gravar_('Comandas', c);
    return { ok: true, comanda: detalhe_(c, u, posto) };
  });
}
function mudarStatus_(u, posto, id, fn) {
  return comTrava_(() => {
    const c = acharComanda_(id);
    if (!c || c.Posto !== posto.Codigo) return { erro: 'Comanda não encontrada.' };
    const e = fn(c, agora_());
    if (e && e.erro) return e;
    c.AtualizadoEm = agora_();
    gravar_('Comandas', c);
    return { ok: true, comanda: detalhe_(c, u, posto) };
  });
}
function concluir_(u, posto, req) {
  return comEstoque_(u, posto, req.id, mudarStatus_(u, posto, req.id, (c, ag) => {
    if (c.Status === 'CONCLUIDA' || c.Status === 'CANCELADA') return { erro: 'Esta comanda já está ' + c.Status.toLowerCase() + '.' };
    const cup = txt_(req.cupom, 20).replace(/\D/g, '');
    if (!cup && pubPosto_(posto).CupomObrigatorio) return { erro: 'Informe o nº do cupom para concluir.' };
    c.Status = 'CONCLUIDA'; c.ConcluidaEm = ag; c.Cupom = cup;
    if (!c.CaixaLogin) { c.CaixaLogin = u.Login; c.CaixaNome = u.Nome; c.AtendimentoEm = c.AtendimentoEm || ag; }
    c.Historico.push({ h: ag, u: u.Nome, e: 'Concluída' + (c.Cupom ? ' – cupom ' + c.Cupom : '') });
    log_(u.Login, 'CONCLUIDA', '#' + c.Numero);
  }));
}
function pendente_(u, posto, req) {
  const t = txt_(req.obs, 400);
  if (!t) return { erro: 'Escreva o motivo da pendência.' };
  const r = mudarStatus_(u, posto, req.id, (c, ag) => {
    if (c.Status === 'CONCLUIDA' || c.Status === 'CANCELADA') return { erro: 'Esta comanda já está ' + c.Status.toLowerCase() + '.' };
    c.Status = 'PENDENTE';
    if (!c.CaixaLogin) { c.CaixaLogin = u.Login; c.CaixaNome = u.Nome; c.AtendimentoEm = c.AtendimentoEm || ag; }
    c.Historico.push({ h: ag, u: u.Nome, e: 'Pendente', t });
  });
  if (r.ok) comTrava_(() => novaMensagem_(u, posto.Codigo, 'COMANDA', 'Comanda #' + r.comanda.Numero + ' (' + (r.comanda.Placa || r.comanda.Empresa || 'sem placa') + ') virou PENDÊNCIA: ' + t, r.comanda));
  return r;
}
function reabrir_(u, posto, req) {
  return comEstoque_(u, posto, req.id, mudarStatus_(u, posto, req.id, (c, ag) => {
    if (c.Status !== 'PENDENTE' && !(c.Status === 'CONCLUIDA' && NIVEL[u.Perfil] >= 3)) return { erro: 'Só dá para retomar pendência (ou o líder reabrir uma concluída).' };
    c.Historico.push({ h: ag, u: u.Nome, e: c.Status === 'PENDENTE' ? 'Pendência retomada' : 'Reaberta' });
    c.Status = 'EM_ATENDIMENTO'; c.CaixaLogin = u.Login; c.CaixaNome = u.Nome; c.ConcluidaEm = '';
  }));
}
function cancelar_(u, posto, req) {
  const t = txt_(req.motivo, 300);
  if (!t) return { erro: 'Escreva o motivo do cancelamento.' };
  return comEstoque_(u, posto, req.id, mudarStatus_(u, posto, req.id, (c, ag) => {
    if (c.Status === 'CANCELADA') return { erro: 'Já está cancelada.' };
    c.Status = 'CANCELADA'; c.Historico.push({ h: ag, u: u.Nome, e: 'Cancelada', t });
    log_(u.Login, 'CANCELADA', '#' + c.Numero + ' ' + t);
  }));
}
function imprimir_(u, posto, req) {
  const c = acharComanda_(req.id);
  if (!c || c.Posto !== posto.Codigo) return { erro: 'Comanda não encontrada.' };
  const p = pubPosto_(posto);
  const destino = req.destino || p.ImprimirDestino;
  if (destino === 'AGENTE') { const r = enfileirarAgente_(c, posto, u, { formato: req.formato, agente: req.agente, impressora: req.impressora }); return r.ok ? { ok: true, agente: true, msg: r.msg } : r; }
  return { ok: true, html: htmlComanda_(c, posto, clienteDe_(c), req.formato) };
}
function marcarImpressa_(u, posto, req) {
  return mudarStatus_(u, posto, req.id, (c, ag) => {
    c.Impressa = 'SIM'; c.ImpressaEm = ag; c.Historico.push({ h: ag, u: u.Nome, e: 'Impressa' + (req.onde ? ' (' + txt_(req.onde, 30) + ')' : '') });
  });
}
/* ================= AGENTE IMPRESSOR ÚNICO (todos os apps) =================
 * O agente (C:\AgentePichilau, roda oculto no PC do posto) pergunta a cada poucos segundos se há impressão para o posto dele.
 * Qualquer app pode mandar imprimir: ação imprimirExterno com a chave APP_CHAVE (ou o próprio Comanda, pela sessão).
 */
function chave_(nome) {
  let k = config_()[nome];
  if (!k) { k = Utilities.getUuid().replace(/-/g, '') + uuid_(); setConfig_(nome, k); }
  return k;
}
// v1.12.1: apelidos de agentes renomeados (nome antigo -> novo), por posto, nas propriedades do script
function apelidos_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('AG_APELIDOS') || '{}'); } catch (e) { return {}; } }
function apelido_(posto, nome) { const m = apelidos_()[posto] || {}; let n = nome, k = 0; while (m[n] && k++ < 10) n = m[n]; return n; }
function salvarApelido_(posto, velho, novo) {
  const t = apelidos_(); const m = t[posto] = t[posto] || {};
  delete m[novo]; m[velho] = novo;
  Object.keys(m).forEach(k => { if (m[k] === velho) m[k] = novo; });
  PropertiesService.getScriptProperties().setProperty('AG_APELIDOS', JSON.stringify(t));
}
function enfileirar_(posto, app, titulo, html, formato, alturaMm, agente, impressora, usuario) {
  if (agente) agente = apelido_(posto, agente);   // ajustes antigos com o nome anterior continuam valendo
  return comTrava_(() => gravar_('Impressoes', { Id: uuid_(), Posto: posto, App: txt_(app, 30), Titulo: txt_(titulo, 80), Html: String(html || '').slice(0, 45000), Formato: formato === 'A4' ? 'A4' : '80mm', AlturaMm: String(alturaMm || ''), Agente: txt_(agente, 60), Impressora: txt_(impressora, 120), Status: 'PENDENTE', CriadoEm: agora_(), Usuario: txt_(usuario, 60) }));
}
function enfileirarAgente_(c, posto, u, op) {
  op = op || {};
  const p = pubPosto_(posto);
  const x = enfileirar_(posto.Codigo, 'COMANDA', 'Comanda ' + c.Numero, htmlComanda_(c, posto, clienteDe_(c), op.formato), '80mm', alturaMm_(c), op.agente || p.AgenteNome || '', op.impressora || '', u.Nome);
  const on = agentesOnline_(posto.Codigo).filter(a => !x.Agente || a.Nome === x.Agente);
  comTrava_(() => { const k = acharComanda_(c.Id); if (k) { k.Impressa = 'SIM'; k.ImpressaEm = agora_(); k.Historico.push({ h: agora_(), u: u.Nome, e: 'Enviada ao agente impressor' + (x.Agente ? ' ' + x.Agente : '') }); gravar_('Comandas', k); } });
  return on.length ? { ok: true, msg: 'Enviada para a impressora' + (x.Agente ? ' (' + x.Agente + ')' : '') + '.' } : { ok: true, msg: 'Na fila: nenhum agente ligado agora. Sai assim que ligar.' };
}
function agentesOnline_(posto) {
  const ag = agora_();
  return ler_('Agentes').filter(a => a.Posto === posto).map(a => ({ Nome: a.Nome, Impressoras: jp_(a.Impressoras, []), Padrao: a.Padrao, Versao: a.Versao, UltimoSinal: a.UltimoSinal, online: minEntre_(a.UltimoSinal, ag) <= 2 }));
}
function gravarFotos_(lista, posto, c, u, ag) {
  const l = (lista || []).slice(0, 8).filter(f => /^data:image\/(jpeg|png|webp);base64,/.test(String(f.dados || '')) && String(f.dados).length <= 48000)
    .map(f => ({ Id: uuid_(), Posto: posto.Codigo, ComandaId: c.Id, Tipo: f.tipo === 'PLACA' ? 'PLACA' : f.tipo === 'BOMBA' ? 'BOMBA' : 'OUTRA', CriadoEm: ag, Usuario: u.Login, Dados: String(f.dados) }));
  anexarLinhas_('Fotos', l);
  return l.map(f => ({ id: f.Id, tipo: f.Tipo }));
}
const ehDono_ = (c, u) => c.Frentista === u.Login || (c.Donos || []).indexOf(u.Login) >= 0;
/** Outro frentista (ou o caixa) acrescenta abastecimento/produto na mesma comanda. */
function adicionarItens_(u, posto, req) {
  const d = req.dados || {}, it = limparItens_(d);
  if (!it.ab.length && !it.ar.length && !it.pr.length && !(d.fotos || []).length) return { erro: 'Nada para adicionar.' };
  return comTrava_(() => {
    const c = acharComanda_(req.id);
    if (!c || c.Posto !== posto.Codigo) return { erro: 'Comanda não encontrada.' };
    if (u.Perfil === 'FRENTISTA' && !ehDono_(c, u)) return { erro: 'Esta comanda não é sua.' };
    if (c.Status === 'CONCLUIDA' || c.Status === 'CANCELADA') return { erro: 'Comanda já ' + c.Status.toLowerCase() + '.' };
    const eq = {}; ler_('Usuarios').forEach(x => { eq[x.Login] = x.Nome; });
    const vend = u.Perfil === 'FRENTISTA' || ehDono_(c, u) ? u.Login : '';
    it.ab.forEach(a => { a.vendedor = a.vendedor || vend || c.Frentista; a.vendedorNome = eq[a.vendedor] || a.vendedor; });
    it.pr.forEach(p => { p.vendedor = p.vendedor || vend || c.Frentista; p.vendedorNome = eq[p.vendedor] || p.vendedor; });
    const ag = agora_();
    c.Abastecimentos = c.Abastecimentos.concat(it.ab); c.Arla = c.Arla.concat(it.ar); c.Produtos = c.Produtos.concat(it.pr);
    c.Fotos = (c.Fotos || []).concat(gravarFotos_(d.fotos, posto, c, u, ag));
    c.Donos = (c.Donos || [c.Frentista]); if (vend && c.Donos.indexOf(vend) < 0) c.Donos.push(vend);
    c.Historico.push({ h: ag, u: u.Nome, e: 'Itens adicionados (' + (it.ab.length + it.ar.length + it.pr.length) + ')' });
    c.AtualizadoEm = ag;
    gravar_('Comandas', c);
    return { ok: true, comanda: pubComanda_(c, u) };
  });
}
function fotos_(u, posto, req) {
  const c = acharComanda_(req.id);
  if (!c || c.Posto !== posto.Codigo) return { erro: 'Comanda não encontrada.' };
  if (u.Perfil === 'FRENTISTA' && !ehDono_(c, u)) return { erro: 'Esta comanda não é sua.' };
  return { ok: true, lista: fotosIdx_(5000).filter(f => f.ComandaId === c.Id).map(f => ({ Tipo: f.Tipo, CriadoEm: f.CriadoEm, Dados: f.dados() })) };
}
function agentes_(u, posto) { return { ok: true, lista: agentesOnline_(posto.Codigo) }; }
function chaveAgente_(u, posto, req) {
  if (req.nova && NIVEL[u.Perfil] < 4) return { erro: 'Só o gerente gera chave nova.' };
  if (req.nova) { setConfig_('AGENTE_CHAVE', ''); setConfig_('APP_CHAVE', ''); log_(u.Login, 'CHAVE_AGENTE_NOVA', ''); }
  return { ok: true, chave: chave_('AGENTE_CHAVE'), appChave: chave_('APP_CHAVE') };
}
function agenteProximo_(req) {
  if (!req.chave || req.chave !== config_().AGENTE_CHAVE) return { erro: 'Chave do agente inválida.' };
  const posto = txt_(req.posto, 20), nome = txt_(req.agente, 60) || 'AGENTE';
  return comTrava_(() => {
    const ag = agora_();
    const l = ler_('Agentes'); let a = l.find(x => x.Nome === nome && x.Posto === posto);
    // v1.12.1: agente renomeado (em qualquer app): a linha antiga vira a nova e o nome antigo vira apelido
    let renomeado = false;
    const ant = txt_(req.nomeAnterior, 60);
    if (ant && ant !== nome) {
      const velho = l.find(x => x.Nome === ant && x.Posto === posto);
      if (velho && !a) { velho.Nome = nome; a = velho; }
      salvarApelido_(posto, ant, nome); renomeado = true;
    }
    a = a || { Nome: nome, Posto: posto };
    if (req.impressoras) a.Impressoras = JSON.stringify((req.impressoras || []).slice(0, 40).map(x => txt_(x, 120)));
    if (req.padrao !== undefined) a.Padrao = txt_(req.padrao, 120);
    a.Versao = txt_(req.versao, 20); a.Computador = txt_(req.computador, 60); a.UltimoSinal = ag;
    gravar_('Agentes', a);
    const fila = ler_('Impressoes', 3000).filter(x => x.Posto === posto && (x.Status === 'PENDENTE' || (x.Status === 'PEGO' && minEntre_(x.PegoEm, ag) >= 3)) && (!x.Agente || x.Agente === nome || apelido_(posto, x.Agente) === nome));
    const jobs = fila.slice(0, 3);
    jobs.forEach(x => { x.Status = 'PEGO'; x.PegoEm = ag; x.PegoPor = nome; gravar_('Impressoes', x); });
    return { ok: true, versao: VERSAO_SERVIDOR, renomeado: renomeado, jobs: jobs.map(x => ({ Id: x.Id, Titulo: x.Titulo, Html: x.Html, Formato: x.Formato, AlturaMm: x.AlturaMm, Impressora: x.Impressora, App: x.App })) };
  });
}
function agenteConcluir_(req) {
  if (!req.chave || req.chave !== config_().AGENTE_CHAVE) return { erro: 'Chave do agente inválida.' };
  return comTrava_(() => {
    const x = ler_('Impressoes', 3000).find(y => y.Id === req.id);
    if (!x) return { erro: 'Impressão não encontrada.' };
    x.Status = req.ok ? 'IMPRESSO' : 'ERRO'; x.ConcluidoEm = agora_(); x.Erro = txt_(req.erro, 300);
    gravar_('Impressoes', x);
    return { ok: true };
  });
}
/** Para outros apps (Troca de Óleo, Banho, Parciais...): {acao:'imprimirExterno', appChave, posto, app, titulo, html, formato:'80mm'|'A4', alturaMm, agente, impressora}. */
function imprimirExterno_(req) {
  if (!req.appChave || req.appChave !== config_().APP_CHAVE) return { erro: 'Chave do app inválida.' };
  if (!req.posto || !req.html) return { erro: 'Informe posto e html.' };
  const x = enfileirar_(txt_(req.posto, 20), req.app || 'APP', req.titulo || 'Documento', req.html, req.formato, req.alturaMm, req.agente, req.impressora, req.usuario || req.app);
  return { ok: true, id: x.Id, agentesOnline: agentesOnline_(x.Posto).filter(a => a.online).length };
}
/** v1.12.0: para outros apps (Banho): lista os agentes do posto (nome, computador, impressoras, ligado). */
function agentesExterno_(req) {
  if (!req.appChave || req.appChave !== config_().APP_CHAVE) return { erro: 'Chave do app inválida.' };
  const ag = agora_();
  const postos = ler_('Postos').map(p => ({ codigo: p.Codigo, nome: p.Nome || p.Codigo }));
  const l = ler_('Agentes').filter(a => !req.posto || a.Posto === String(req.posto)).map(a => ({ nome: a.Nome, posto: a.Posto, computador: a.Computador || '', impressoras: jp_(a.Impressoras, []), padrao: a.Padrao || '', versao: a.Versao || '', online: minEntre_(a.UltimoSinal, ag) <= 2 }));
  return { ok: true, agentes: l, postos };
}
function alturaMm_(c) { return 70 + 6 * ((c.Abastecimentos || []).length + (c.Arla || []).length) + 13 * (c.Produtos || []).length + (c.Obs ? 14 : 0); }

/* ================= MENSAGENS ================= */
/**
 * Quem vê cada mensagem:
 * - Conversa de comanda (Para = COMANDA): quem participa (dono da comanda, caixa que atendeu, quem escreveu), líder de pista, gerente e admin.
 * - Chat por fora: quem enviou, o destinatário escolhido (pessoa ou grupo) e "Todos".
 */
function visivel_(m, u) {
  if (m.De === u.Login) return true;
  if (m.Para === 'COMANDA') return String(m.Participantes).split(',').indexOf(u.Login) >= 0 || NIVEL[u.Perfil] >= 3;
  if (m.Para === 'U:' + u.Login || m.Para === 'TODOS') return true;
  if (m.Para === 'CAIXA') return u.Perfil === 'CAIXA';
  if (m.Para === 'LIDER') return u.Perfil === 'LIDER';
  if (m.Para === 'LIDER_CAIXA') return u.Perfil === 'LIDER' && u.Funcao !== 'PISTA';
  if (m.Para === 'LIDER_PISTA') return u.Perfil === 'LIDER' && u.Funcao !== 'CAIXA';
  if (m.Para === 'GERENTE') return NIVEL[u.Perfil] >= 4;
  return false;
}
/** Consulta leve a cada minuto: mensagens novas e mudanças nas comandas. */
function novidades_(u, posto) {
  const ver = verDo_(u, posto.Codigo);
  const msgs = ler_('Mensagens', 600).filter(m => m.Posto === posto.Codigo && m.De !== u.Login && visivel_(m, u) && String(m.LidoPor).split(',').indexOf(u.Login) < 0);
  const ult = msgs.length ? msgs[msgs.length - 1] : null;
  const cs = ler_('Comandas', 1500).filter(k => k.Posto === posto.Codigo && (u.Perfil !== 'FRENTISTA' || ehDono_(k, u)) && (k.Data === hoje_() || ABERTOS.indexOf(k.Status) >= 0));
  const assinatura = cs.map(k => k.Id + k.Status + k.AtualizadoEm).join('|');
  let h = 0; for (let i = 0; i < assinatura.length; i++) h = (h * 31 + assinatura.charCodeAt(i)) | 0;
  const ab = NIVEL[u.Perfil] >= 2 ? rascunhosAtivos_(posto.Codigo) : [];
  return { ok: true, ver: ver, versao: VERSAO_SERVIDOR, abastecendo: ab.length, abastAssin: ab.map(r => r.Id + r.AtualizadoEm).join('|').length + ':' + ab.length, mudou: String(h), enviadas: cs.filter(k => k.Status === 'ENVIADA').length, ultimaEnviada: (cs.filter(k => k.Status === 'ENVIADA').pop() || {}).Id || '',
    ultimaMsg: ult ? { Id: ult.Id, DeNome: ult.DeNome, Texto: ult.Texto.slice(0, 120) } : null };
}
function naoLidas_(u, postoCod) {
  return ler_('Mensagens', 600).filter(m => m.Posto === postoCod && m.De !== u.Login && visivel_(m, u) && String(m.LidoPor).split(',').indexOf(u.Login) < 0).length;
}
function mensagens_(u, posto, req) {
  const l = ler_('Mensagens', 600).filter(m => m.Posto === posto.Codigo && visivel_(m, u));
  const ult = l.slice(-80);
  const marcar = ult.filter(m => m.De !== u.Login && String(m.LidoPor).split(',').indexOf(u.Login) < 0);
  if (marcar.length) comTrava_(() => marcar.forEach(m => { m.LidoPor = [m.LidoPor, u.Login].filter(Boolean).join(','); gravar_('Mensagens', m); }));
  const eq = ler_('Usuarios').filter(x => x.Ativo !== 'NAO' && x.Login !== u.Login && (x.Posto === '*' || String(x.Posto).split(',').map(s => s.trim()).indexOf(posto.Codigo) >= 0)).map(x => ({ Login: x.Login, Nome: x.Nome, Perfil: x.Perfil }));
  return { ok: true, lista: ult.map(m => ({ Id: m.Id, Data: m.Data, De: m.De, DeNome: m.DeNome, DePerfil: m.DePerfil, Para: m.Para, ComandaId: m.ComandaId, ComandaNum: m.ComandaNum, Texto: m.Texto, Minha: m.De === u.Login, Nova: marcar.indexOf(m) >= 0 })), pessoas: eq };
}
function enviarMensagem_(u, posto, req) {
  const t = txt_(req.texto, 600);
  if (!t) return { erro: 'Escreva a mensagem.' };
  const para = String(req.para || 'TODOS');
  if (!/^(TODOS|CAIXA|LIDER|LIDER_CAIXA|LIDER_PISTA|GERENTE|U:[\w.\-]+)$/.test(para)) return { erro: 'Destino inválido.' };
  let c = null;
  if (req.comandaId) { c = acharComanda_(req.comandaId); if (c && c.Posto !== posto.Codigo) c = null; }
  if (c && u.Perfil === 'FRENTISTA' && !ehDono_(c, u)) return { erro: 'Esta comanda não é sua.' };
  comTrava_(() => novaMensagem_(u, posto.Codigo, c ? 'COMANDA' : para, t, c));
  return mensagens_(u, posto, req);
}
function novaMensagem_(u, postoCod, para, texto, c) {
  let part = '';
  if (para === 'COMANDA' && c) {
    const p = {}; [c.Frentista, c.CaixaLogin, u.Login].concat(c.Donos || []).filter(Boolean).forEach(x => { p[x] = 1; });
    ler_('Mensagens', 600).filter(m => m.ComandaId === c.Id && m.Para === 'COMANDA').forEach(m => String(m.Participantes).split(',').concat([m.De]).filter(Boolean).forEach(x => { p[x] = 1; }));
    part = Object.keys(p).join(',');
  }
  gravar_('Mensagens', { Id: uuid_(), Posto: postoCod, Data: agora_(), De: u.Login, DeNome: u.Nome, DePerfil: u.Perfil, Para: para, ComandaId: c ? c.Id : '', ComandaNum: c ? c.Numero : '', Texto: texto, LidoPor: u.Login, Participantes: part });
}

/* ================= LÍDER / GERENTE ================= */
function painel_(u, posto, req) {
  const de = req.de || hoje_(), ate = req.ate || de;
  const l = ler_('Comandas', 20000).filter(k => k.Posto === posto.Codigo && k.Data >= de && k.Data <= ate);
  const ag = agora_();
  const lista = l.reverse().map(k => {
    const r = resumo_(k);
    r.EsperaMin = k.AtendimentoEm ? minEntre_(k.CriadoEm, k.AtendimentoEm) : (ABERTOS.indexOf(k.Status) >= 0 ? minEntre_(k.CriadoEm, ag) : '');
    r.AtendimentoMin = k.AtendimentoEm && k.ConcluidaEm ? minEntre_(k.AtendimentoEm, k.ConcluidaEm) : '';
    r.TotalMin = k.ConcluidaEm ? minEntre_(k.CriadoEm, k.ConcluidaEm) : '';
    r.ForaHorario = k.ForaHorario || '';
    r.Copias = k.Copias.length; r.UltimaCopia = k.Copias.length ? k.Copias[k.Copias.length - 1] : null;
    return r;
  });
  return { ok: true, lista, de, ate };
}
function usuarios_(u, posto) {
  const l = ler_('Usuarios').filter(x => u.Perfil === 'ADMIN' || String(x.Posto).split(',').map(s => s.trim()).indexOf(posto.Codigo) >= 0);
  const p = ler_('Postos').find(x => x.Codigo === posto.Codigo) || {};
  const cfg = config_();
  return {
    ok: true,
    lista: l.map(x => ({ Login: x.Login, Nome: x.Nome, Perfil: x.Perfil, Funcao: x.Funcao || '', HoraInicio: x.HoraInicio || '', HoraFim: x.HoraFim || '', Folgas: x.Folgas || '', Escalas: escalasDe_(x), EscalaHoje: (escalaNoDia_(x, hoje_()) || {}).tipo || '', TrabalhaHoje: trabalha_(x, hoje_()), Email: x.Email || '', Origem: x.Origem || '', SemSenha: !x.Hash, Posto: x.Posto, Ativo: x.Ativo || 'SIM', TrocarSenha: x.TrocarSenha, UltimoAcesso: x.UltimoAcesso, Bloqueado: x.BloqueadoAte && x.BloqueadoAte > agora_() ? 'SIM' : '' })),
    cfg: { ParciaisPlanilha: cfg.PARCIAIS_PLANILHA_ID ? 'https://docs.google.com/spreadsheets/d/' + cfg.PARCIAIS_PLANILHA_ID : '', ParciaisPosto: p.ParciaisPosto || '', UltimaSinc: cfg['PARCIAIS_SINC_' + posto.Codigo] || '',
      EmailCodFrentista: p.EmailCodFrentista || '', EmailCodCaixa: p.EmailCodCaixa || '', EmailCodLider: p.EmailCodLider || '', EmailCodGerente: p.EmailCodGerente || '' }
  };
}
function emailOk_(e) { e = txt_(e, 120).toLowerCase(); return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(e) ? e : ''; }
function salvarCfgUsuarios_(u, posto, req) {
  const d = req.dados || {};
  return comTrava_(() => { try {
    const p = ler_('Postos').find(x => x.Codigo === posto.Codigo);
    ['EmailCodFrentista', 'EmailCodCaixa', 'EmailCodLider', 'EmailCodGerente'].forEach(k => {
      if (!(k in d)) return;
      const v = String(d[k] || '').trim();
      if (v && !emailOk_(v)) throw new Error('E-mail inválido: ' + v);
      if (k === 'EmailCodGerente' && NIVEL[u.Perfil] < NIVEL.GERENTE && v !== (p[k] || '')) throw new Error('Só o gerente muda o e-mail dos códigos de gerente.');
      p[k] = v ? emailOk_(v) : '';
    });
    if ('ParciaisPosto' in d) p.ParciaisPosto = txt_(d.ParciaisPosto, 30);
    gravar_('Postos', p);
    if ('ParciaisPlanilha' in d) {
      const t = String(d.ParciaisPlanilha || '').trim(), m = t.match(/\/d\/([\w-]{20,})/) || t.match(/^([\w-]{20,})$/);
      if (t && !m) throw new Error('Cole o link da planilha "Parciais de Venda – Controle".');
      if (NIVEL[u.Perfil] < NIVEL.GERENTE) throw new Error('Só o gerente liga a planilha do Parciais.');
      setConfig_('PARCIAIS_PLANILHA_ID', m ? m[1] : '');
    }
    log_(u.Login, 'CFG_USUARIOS', posto.Codigo);
    return { ok: true };
  } catch (e) { return { erro: e.message }; } });
}
function salvarUsuario_(u, posto, req) {
  const d = req.usuario || {};
  const login = txt_(d.Login, 40).toLowerCase().replace(/[^\w.\-]/g, '');
  if (!login) return { erro: 'Informe o login (matrícula do frentista).' };
  if (PERFIS.indexOf(d.Perfil) < 0) return { erro: 'Perfil inválido.' };
  if (u.Perfil !== 'ADMIN' && NIVEL[d.Perfil] >= NIVEL.GERENTE && d.Perfil !== 'GERENTE') return { erro: 'Só o administrador cria administrador.' };
  if (u.Perfil !== 'ADMIN' && d.Perfil === 'GERENTE') return { erro: 'Só o administrador cria gerente.' };
  const postoU = u.Perfil === 'ADMIN' ? (txt_(d.Posto, 100) || posto.Codigo) : posto.Codigo;
  if (d.Perfil === 'FRENTISTA' && !/^\d+$/.test(login)) return { erro: 'Login do frentista é a matrícula (só números).' };
  const nova = String(req.senhaNova || '');
  return comTrava_(() => {
    const l = ler_('Usuarios');
    let x = l.find(y => String(y.Login).toLowerCase() === login);
    if (x && u.Perfil !== 'ADMIN' && String(x.Posto).split(',').map(s => s.trim()).indexOf(posto.Codigo) < 0) return { erro: 'Este login já existe em outro posto.' };
    if (x && u.Perfil !== 'ADMIN' && NIVEL[x.Perfil] >= NIVEL.GERENTE && x.Login !== u.Login && u.Perfil !== 'GERENTE') return { erro: 'Só o gerente ou o administrador altera este usuário.' };
    if (x && u.Perfil === 'LIDER' && NIVEL[x.Perfil] >= NIVEL.GERENTE) return { erro: 'Líder não altera gerente/administrador.' };
    const novo = !x;
    if (nova) {
      if (d.Perfil === 'FRENTISTA' && !/^\d{4}$/.test(nova)) return { erro: 'PIN do frentista: 4 números.' };
      if (d.Perfil !== 'FRENTISTA' && nova.length < 6) return { erro: 'Senha com pelo menos 6 caracteres.' };
    }
    x = x || { Login: login, CriadoEm: agora_(), Erros: '0' };
    x.Nome = txt_(d.Nome, 80) || login; x.Perfil = d.Perfil; x.Posto = postoU; x.Ativo = d.Ativo === 'NAO' ? 'NAO' : 'SIM';
    x.Funcao = ['PISTA', 'CAIXA', ''].indexOf(d.Funcao) >= 0 ? (d.Funcao || '') : '';
    x.HoraInicio = /^\d\d:\d\d$/.test(d.HoraInicio || '') ? d.HoraInicio : ''; x.HoraFim = /^\d\d:\d\d$/.test(d.HoraFim || '') ? d.HoraFim : '';
    x.Folgas = String(d.Folgas || '').toUpperCase().split(/[,;\s]+/).filter(f => ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'].indexOf(f) >= 0).join(',');
    if (Array.isArray(d.Escalas)) x.Escalas = limparEscalas_(d.Escalas);
    if ('Email' in d) { const em = String(d.Email || '').trim(); if (em && !emailOk_(em)) return { erro: 'E-mail inválido.' }; x.Email = em ? emailOk_(em) : ''; }
    if (novo) x.Origem = 'MANUAL';
    if (nova) { x.Sal = uuid_(); x.Hash = hash_(x.Sal, nova); x.TrocarSenha = 'SIM'; x.Erros = '0'; x.BloqueadoAte = ''; }
    gravar_('Usuarios', x);
    log_(u.Login, novo ? 'USUARIO_CRIADO' : 'USUARIO_ALTERADO', x.Login + ' ' + x.Perfil + (nova ? ' (senha nova)' : ''));
    return usuarios_(u, posto);
  });
}
function salvarPosto_(u, posto, req) {
  const d = req.dados || {};
  return comTrava_(() => {
    const p = ler_('Postos').find(x => x.Codigo === posto.Codigo);
    ['Nome', 'Bicos', 'BicosArla', 'AgenteNome', 'TrocaPosto', 'LinkCaptacao', 'TeamsCaptacao'].forEach(k => { if (k in d) p[k] = txt_(d[k], 2000); });
    if ('PerguntasCaptacao' in d) p.PerguntasCaptacao = String(d.PerguntasCaptacao || '').slice(0, 3000);
    ['AlertaAmareloMin', 'AlertaVermelhoMin', 'PrecoValidadeHoras', 'ToleranciaEscalaMin'].forEach(k => { if (k in d) p[k] = String(Math.max(0, Math.min(999, parseInt(d[k], 10) || 0))); });
    if ('AtualizarSeg' in d) p.AtualizarSeg = String(Math.max(20, Math.min(600, parseInt(d.AtualizarSeg, 10) || 60)));
    if (Array.isArray(d.BicosCad)) {
      const vistos = {};
      p.BicosCad = d.BicosCad.slice(0, 60).map(b => ({ bico: txt_(b.bico, 6), produto: txt_(b.produto, 60), preco: b.preco === 'PRAZO' ? 'PRAZO' : 'VISTA', area: ['OTTO', 'DIESEL', 'ARLA'].indexOf(b.area) >= 0 ? b.area : 'OTTO',
        ilha: txt_(b.ilha, 10), serie: txt_(b.serie, 40), tanque: txt_(b.tanque, 30), tqSistema: txt_(b.tqSistema, 30), capacidade: numTxt_(b.capacidade), lacrado: !!b.lacrado, motivo: txt_(b.motivo, 200) }))
        .filter(b => b.bico && !vistos[b.bico.replace(/^0+/, '')] && (vistos[b.bico.replace(/^0+/, '')] = 1));
      p.Bicos = p.BicosCad.map(b => b.bico + '=' + b.produto).join(';'); p.BicosArla = '';
      log_(u.Login, 'BICOS', p.BicosCad.map(b => b.bico + (b.lacrado ? ' LACRADO' : '')).join(','));
    }
    if ('MaxRascunhos' in d) p.MaxRascunhos = String(Math.max(1, Math.min(4, parseInt(d.MaxRascunhos, 10) || 2)));
    if (['RESUMIDA', 'COMPLETA'].indexOf(d.ImpressaoFormato) >= 0) p.ImpressaoFormato = d.ImpressaoFormato;
    if (['AMBOS', 'BIPE', 'FALA', 'NAO'].indexOf(d.SomAviso) >= 0) p.SomAviso = d.SomAviso;
    if (['FOTO', 'MANUAL', 'AMBOS'].indexOf(d.ModoComanda) >= 0) p.ModoComanda = d.ModoComanda;
    if ('LiderComanda' in d) p.LiderComanda = d.LiderComanda === 'NAO' ? 'NAO' : 'SIM';
    if ('CupomObrigatorio' in d) p.CupomObrigatorio = d.CupomObrigatorio === 'SIM' ? 'SIM' : 'NAO';
    if (['NAO', 'AO_ENVIAR', 'AO_ABRIR'].indexOf(d.ImprimirModo) >= 0) p.ImprimirModo = d.ImprimirModo;
    if (['CAIXA', 'AGENTE'].indexOf(d.ImprimirDestino) >= 0) p.ImprimirDestino = d.ImprimirDestino;
    if (p.ImprimirModo === 'AO_ENVIAR' && p.ImprimirDestino !== 'AGENTE') return { erro: 'Imprimir ao enviar só funciona com o agente impressor (o PC do caixa não sabe que chegou comanda).' };
    gravar_('Postos', p);
    log_(u.Login, 'POSTO_ALTERADO', p.Codigo);
    return { ok: true, posto: pubPosto_(p), bruto: brutoPosto_(p) };
  });
}
function brutoPosto_(p) { return { TeamsCaptacao: p.TeamsCaptacao ? '(configurado)' : '', PerguntasCaptacao: p.PerguntasCaptacao || PERGUNTAS_PADRAO }; }
function novoPosto_(u, posto, req) {
  const cod = txt_(req.codigo, 20).toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!cod || !txt_(req.nome)) return { erro: 'Informe código e nome do posto.' };
  return comTrava_(() => {
    if (ler_('Postos').some(x => x.Codigo === cod)) return { erro: 'Já existe o posto ' + cod + '.' };
    gravar_('Postos', { Codigo: cod, Nome: txt_(req.nome, 80), Ativo: 'SIM', Bicos: '', BicosArla: '', AlertaAmareloMin: '10', AlertaVermelhoMin: '15', ImprimirModo: 'NAO', ImprimirDestino: 'CAIXA', ImpressaoFormato: 'RESUMIDA', AtualizarSeg: '60', PrecoValidadeHoras: '24', SomAviso: 'AMBOS', ToleranciaEscalaMin: '15', MaxRascunhos: '2' });
    log_(u.Login, 'POSTO_CRIADO', cod);
    return { ok: true, postos: postosDoUsuario_(u).map(pubPosto_) };
  });
}
/** Placas/clientes atendidos sem cadastro confirmado = possíveis captações. */
function captacoes_(u, posto, req) {
  const dias = Math.max(1, Math.min(365, +req.dias || 60));
  const lim = somaMin_(agora_(), -dias * 24 * 60).slice(0, 10);
  const cli = ler_('Clientes').filter(c => doPosto_(c.Postos, posto.Codigo));
  const placaCli = {}; cli.forEach(c => String(c.Placas).split(/[,;\s]+/).map(normPlaca_).filter(Boolean).forEach(p => { placaCli[p] = c; }));
  const feitas = {}; ler_('Captacoes').filter(x => x.Posto === posto.Codigo).forEach(x => { feitas[normPlaca_(x.Placa) || norm_(x.Empresa)] = x.Data; });
  const g = {};
  ler_('Comandas', 20000).filter(k => k.Posto === posto.Codigo && k.Data >= lim && k.Status !== 'CANCELADA').forEach(k => {
    const pl = normPlaca_(k.Placa), chave = pl || ('EMP:' + norm_(k.Empresa));
    if (chave === 'EMP:') return;
    const x = g[chave] = g[chave] || { Chave: chave, Placa: pl, Empresas: {}, Motoristas: {}, Frentistas: {}, Vezes: 0, Primeira: k.Data, Ultima: k.Data, Cliente: '', ComandaId: k.Id };
    x.Vezes++; if (k.Data > x.Ultima) { x.Ultima = k.Data; x.ComandaId = k.Id; } if (k.Data < x.Primeira) x.Primeira = k.Data;
    if (k.Empresa) x.Empresas[k.Empresa] = 1; if (k.Motorista) x.Motoristas[k.Motorista] = 1; x.Frentistas[k.FrentistaNome] = 1;
    if (k.ClienteConfirmado === 'SIM') x.Cliente = k.ClienteNome;
  });
  const lista = Object.keys(g).map(k => g[k]).map(x => {
    const c = x.Placa && placaCli[x.Placa];
    return { Placa: x.Placa, Empresa: Object.keys(x.Empresas).join(' / '), Motorista: Object.keys(x.Motoristas).join(' / '), Frentistas: Object.keys(x.Frentistas).join(', '), Vezes: x.Vezes, Primeira: x.Primeira, Ultima: x.Ultima,
      Cliente: x.Cliente || (c ? c.Nome : ''), ClienteCodigo: c ? c.Codigo : '', Captada: feitas[x.Placa || norm_(Object.keys(x.Empresas)[0] || '')] || '', ComandaId: x.ComandaId };
  }).sort((a, b) => (!a.Cliente && !a.Captada ? 0 : 1) - (!b.Cliente && !b.Captada ? 0 : 1) || b.Vezes - a.Vezes);
  return { ok: true, lista, perguntas: pubPosto_(posto).PerguntasCaptacao, link: pubPosto_(posto).LinkCaptacao };
}
function registrarCaptacao_(u, posto, req) {
  const d = req.dados || {};
  const resp = (d.respostas || []).slice(0, 30).map(r => ({ p: txt_(r.p, 120), r: txt_(r.r, 500) }));
  if (!normPlaca_(d.placa) && !txt_(d.empresa)) return { erro: 'Informe placa ou empresa.' };
  const ag = agora_();
  const x = comTrava_(() => gravar_('Captacoes', { Id: uuid_(), Posto: posto.Codigo, Data: ag, Placa: normPlaca_(d.placa), Empresa: txt_(d.empresa, 120), Motorista: txt_(d.motorista, 80), ComandaId: txt_(d.comandaId, 40), Respostas: JSON.stringify(resp), Usuario: u.Nome, Teams: '' }));
  log_(u.Login, 'CAPTACAO', mascaraPlaca_(d.placa) + ' ' + txt_(d.empresa, 40));
  let teams = 'não configurado';
  if (posto.TeamsCaptacao) {
    try {
      const linhas = ['**CAPTAÇÃO – ' + (posto.Nome || posto.Codigo) + '**', 'Data: ' + ag.slice(8, 10) + '/' + ag.slice(5, 7) + ' ' + ag.slice(11, 16) + ' · por ' + u.Nome,
        d.placa ? 'Placa: ' + normPlaca_(d.placa) : '', d.empresa ? 'Empresa: ' + txt_(d.empresa) : '', d.motorista ? 'Motorista: ' + txt_(d.motorista) : ''].filter(Boolean)
        .concat(resp.filter(r => r.r).map(r => r.p + ': ' + r.r));
      const r = UrlFetchApp.fetch(posto.TeamsCaptacao, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ text: linhas.join('\n\n'), titulo: 'CAPTAÇÃO - ' + (posto.Nome || posto.Codigo), linhas }) });
      teams = r.getResponseCode() < 300 ? 'enviado' : 'erro ' + r.getResponseCode();
    } catch (e) { teams = 'erro'; log_(u.Login, 'ERRO_TEAMS', String(e)); }
    comTrava_(() => { x.Teams = teams; gravar_('Captacoes', x); });
  }
  novaMensagem_(u, posto.Codigo, 'GERENTE', 'Nova captação: ' + [normPlaca_(d.placa), txt_(d.empresa)].filter(Boolean).join(' – '), null);
  return { ok: true, teams };
}
function acessos_(u, posto, req) {
  const de = req.de || hoje_();
  const us = {}; ler_('Usuarios').forEach(x => { us[x.Login] = x; });
  const l = ler_('Acessos', 5000).filter(a => a.Inicio.slice(0, 10) >= de && (u.Perfil === 'ADMIN' || String(a.Posto).split(',').indexOf(posto.Codigo) >= 0 || a.Posto === '*'));
  return { ok: true, lista: l.reverse().slice(0, 500).map(a => ({ Login: a.Login, Nome: a.Nome, Perfil: a.Perfil, Inicio: a.Inicio, UltimoSinal: a.UltimoSinal, Minutos: minEntre_(a.Inicio, a.UltimoSinal) })) };
}
/** Recebe linhas já lidas do arquivo (Excel/CSV do B2Click) no app: Codigo, Nome, Barras, Grupo, Preco. */
function importarProdutos_(u, posto, req) {
  const rows = (req.linhas || []).slice(0, 20000);
  if (!rows.length) return { erro: 'Nenhuma linha para importar.' };
  const soPosto = req.soPosto ? posto.Codigo : '';
  return comTrava_(() => {
    const sh = aba_('Produtos'), cab = cab_(sh), atual = ler_('Produtos'), por = {};
    atual.forEach(p => { por[p.Codigo] = p; });
    const ag = agora_(); let novos = 0, alt = 0, precos = 0;
    const add = [];
    rows.forEach(r => {
      const cod = txt_(r.Codigo, 30); if (!cod) return;
      const p = por[cod] || { Codigo: cod, Postos: soPosto, _novo: true };
      if (txt_(r.Nome)) p.Nome = txt_(r.Nome, 120);
      if (txt_(r.Barras)) p.Barras = txt_(r.Barras, 120);
      if (txt_(r.Grupo)) p.Grupo = txt_(r.Grupo, 60);
      const pr = numTxt_(r.Preco);
      if (pr !== '') { p.Preco = pr; p.PrecoEm = ag; precos++; }
      if (p._novo) { novos++; delete p._novo; por[cod] = p; add.push(p); } else { alt++; p._mud = true; }
    });
    // grava tudo de uma vez (rápido em planilha grande)
    const todos = atual.concat(add);
    const vals = todos.map(o => cab.map(c => c ? String(o[c] == null ? '' : o[c]) : ''));
    if (vals.length) sh.getRange(2, 1, vals.length, cab.length).setNumberFormat('@').setValues(vals);
    log_(u.Login, 'IMPORTOU_PRODUTOS', novos + ' novos, ' + alt + ' atualizados, ' + precos + ' preços');
    return { ok: true, msg: novos + ' novos, ' + alt + ' atualizados, ' + precos + ' preços.' };
  });
}
/* ===== Preços (líder/gerente) ===== */
function salvarPrecos_(u, posto, req) {
  const l = (req.precos || []).slice(0, 30).map(x => ({ produto: txt_(x.produto, 60), vista: numTxt_(x.vista), prazo: numTxt_(x.prazo), pix: numTxt_(x.pix) })).filter(x => x.produto);
  return comTrava_(() => {
    const p = ler_('Postos').find(x => x.Codigo === posto.Codigo);
    p.Precos = l; p.PrecosEm = agora_(); p.PrecosPor = u.Nome;
    if ('pixFormas' in req) p.PixFormas = txt_(req.pixFormas, 300);
    if ('pixMensagem' in req) p.PixMensagem = txt_(req.pixMensagem, 400);
    gravar_('Postos', p);
    log_(u.Login, 'PRECOS', l.map(x => x.produto + ' ' + x.vista + '/' + x.prazo + '/' + x.pix).join('; '));
    return { ok: true, posto: pubPosto_(p) };
  });
}
/* ===== Clientes da casa: quem marcou é avisado quando o cliente abastece ===== */
function acompanhar_(u, posto) {
  return { ok: true, lista: ler_('Acompanhar').filter(a => a.Posto === posto.Codigo && a.Login === u.Login && a.Ativo !== 'NAO').map(a => ({ Id: a.Id, ClienteCodigo: a.ClienteCodigo, ClienteNome: a.ClienteNome, Placas: a.Placas, Lembrete: a.Lembrete })) };
}
function salvarAcompanhar_(u, posto, req) {
  const d = req.dados || {};
  return comTrava_(() => {
    const l = ler_('Acompanhar');
    let a = d.Id ? l.find(x => x.Id === d.Id && x.Login === u.Login) : null;
    if (d.remover) { if (a) { a.Ativo = 'NAO'; gravar_('Acompanhar', a); } return acompanhar_(u, posto); }
    const cod = txt_(d.ClienteCodigo, 30), pl = String(d.Placas || '').split(/[,;\s]+/).map(normPlaca_).filter(Boolean).join(', ');
    if (!cod && !pl) return { erro: 'Informe o cliente ou a placa.' };
    const cli = cod ? ler_('Clientes').find(x => x.Codigo === cod) : null;
    a = a || l.find(x => x.Login === u.Login && x.Posto === posto.Codigo && x.Ativo !== 'NAO' && cod && x.ClienteCodigo === cod) || { Id: uuid_(), Posto: posto.Codigo, Login: u.Login, Nome: u.Nome, CriadoEm: agora_() };
    a.ClienteCodigo = cod; a.ClienteNome = cli ? cli.Nome : txt_(d.ClienteNome, 120); a.Placas = pl; a.Lembrete = txt_(d.Lembrete, 300); a.Ativo = 'SIM';
    gravar_('Acompanhar', a);
    return acompanhar_(u, posto);
  });
}
function avisarDaCasa_(c, codCliente, autor) {
  try {
    const pl = normPlaca_(c.Placa);
    const ja = (c.Historico || []).some(h => h.e === 'Aviso cliente da casa');
    if (ja) return;
    const alvos = ler_('Acompanhar').filter(a => a.Posto === c.Posto && a.Ativo !== 'NAO' && ((codCliente && a.ClienteCodigo === codCliente) || (pl && String(a.Placas).split(/[,;\s]+/).map(normPlaca_).indexOf(pl) >= 0)));
    if (!alvos.length) return;
    const bicos = (c.Abastecimentos || []).map(a => a.bico).filter((b, i, l) => l.indexOf(b) === i).join(', ');
    alvos.forEach(a => novaMensagem_(autor, c.Posto, 'U:' + a.Login, '⭐ Cliente da casa ' + (a.ClienteNome || pl) + ' está abastecendo: comanda #' + c.Numero + (pl ? ' · placa ' + pl : '') + (bicos ? ' · bico ' + bicos : '') + ' · frentista ' + c.FrentistaNome + (a.Lembrete ? '. Lembrete: ' + a.Lembrete : ''), null));
    c.Historico.push({ h: agora_(), u: 'app', e: 'Aviso cliente da casa' });
  } catch (e) { }
}
function clientes_(u, posto, req) {
  const q = norm_(req.q);
  let l = ler_('Clientes').filter(c => doPosto_(c.Postos, posto.Codigo));
  if (q) l = l.filter(c => norm_(c.Codigo + ' ' + c.Nome + ' ' + c.Empresa + ' ' + c.Placas).indexOf(q) >= 0);
  return { ok: true, total: l.length, lista: l.slice(0, 100).map(c => { const o = Object.assign({}, c); delete o._l; return o; }) };
}
function salvarCliente_(u, posto, req) {
  const d = req.cliente || {};
  const cod = txt_(d.Codigo, 30);
  if (!cod) return { erro: 'Informe o código do cliente no B2Click.' };
  return comTrava_(() => {
    let c = ler_('Clientes').find(x => x.Codigo === cod) || { Codigo: cod, Postos: '' };
    c.Nome = txt_(d.Nome, 120); c.Empresa = txt_(d.Empresa, 120);
    c.Placas = String(d.Placas || '').split(/[,;\s]+/).map(normPlaca_).filter(Boolean).join(', ');
    c.ObsImprimir = txt_(d.ObsImprimir, 300); c.ObsInterna = txt_(d.ObsInterna, 300);
    if (u.Perfil === 'ADMIN' && 'Postos' in d) c.Postos = txt_(d.Postos, 200);
    c.AtualizadoEm = agora_();
    gravar_('Clientes', c);
    log_(u.Login, 'CLIENTE_SALVO', cod);
    return { ok: true };
  });
}
function produtosLista_(u, posto, req) {
  const q = norm_(req.q);
  let l = ler_('Produtos').filter(p => doPosto_(p.Postos, posto.Codigo));
  if (q) l = l.filter(p => norm_(p.Codigo + ' ' + p.Nome + ' ' + p.Barras).indexOf(q) >= 0);
  const eu = estoqueUnico_(posto), est = eu.sd;
  return { ok: true, total: l.length, estoque: eu.lote, lista: l.slice(0, 100).map(p => ({ Codigo: p.Codigo, Nome: p.Nome, Barras: p.Barras, Grupo: p.Grupo, Postos: p.Postos, Preco: p.Preco, PrecoEm: p.PrecoEm, Estoque: p.Codigo in est ? est[p.Codigo] : '' })) };
}
function salvarProduto_(u, posto, req) {
  const d = req.produto || {};
  const cod = txt_(d.Codigo, 30);
  if (!cod || !txt_(d.Nome)) return { erro: 'Informe código e nome.' };
  return comTrava_(() => {
    const p = ler_('Produtos').find(x => x.Codigo === cod) || { Codigo: cod, Postos: '' };
    p.Nome = txt_(d.Nome, 120); p.Barras = txt_(d.Barras, 120); p.Grupo = txt_(d.Grupo, 60);
    if ('Preco' in d && numTxt_(d.Preco) !== p.Preco) { p.Preco = numTxt_(d.Preco); p.PrecoEm = p.Preco === '' ? '' : agora_(); }
    if ('Postos' in d) p.Postos = txt_(d.Postos, 200);
    gravar_('Produtos', p);
    return { ok: true };
  });
}
/** Importa produtos e clientes (código, nome, placas) da planilha do Troca de Óleo. NÃO TESTADO com a planilha real. */
function importarTroca_(u, posto) {
  const cfg = config_();
  if (!cfg.TROCA_PLANILHA_ID) return { erro: 'Falta o ID da planilha do Troca de Óleo (Config › TROCA_PLANILHA_ID).' };
  const tr = SpreadsheetApp.openById(cfg.TROCA_PLANILHA_ID);
  const lerT = nome => {
    const sh = tr.getSheetByName(nome); if (!sh || sh.getLastRow() < 2) return [];
    const v = sh.getDataRange().getValues(), cab = v[0].map(String);
    return v.slice(1).map(r => { const o = {}; cab.forEach((c, i) => { o[c] = String(r[i] == null ? '' : r[i]); }); return o; });
  };
  const tProd = lerT('Produtos'), tCli = lerT('Clientes'), tVei = lerT('Veiculos');
  return comTrava_(() => {
    let np = 0, nc = 0;
    const prods = ler_('Produtos'), porCod = {}; prods.forEach(p => { porCod[p.Codigo] = p; });
    const vistos = {};
    tProd.forEach(t => {
      const cod = String(t.Codigo || '').trim(); if (!cod || vistos[cod] || (t.Status && t.Status !== 'ATIVO')) return; vistos[cod] = 1;
      const p = porCod[cod] || { Codigo: cod, Postos: '' };
      const mudou = p.Nome !== t.Nome || p.Barras !== (t.Barras || '') || p.Grupo !== (t.Grupo || '');
      if (!p._l || mudou) { p.Nome = t.Nome; p.Barras = t.Barras || ''; p.Grupo = t.Grupo || ''; gravar_('Produtos', p); np++; }
    });
    const clis = ler_('Clientes'), cPor = {}; clis.forEach(c => { cPor[c.Codigo] = c; });
    const placasPorId = {}; tVei.forEach(v => { if (v.ClienteId && v.Placa && (!v.Status || v.Status === 'ATIVO')) (placasPorId[v.ClienteId] = placasPorId[v.ClienteId] || []).push(normPlaca_(v.Placa)); });
    tCli.forEach(t => {
      const cod = String(t.Codigo || '').trim(); if (!cod || (t.Status && t.Status !== 'ATIVO')) return;
      const c = cPor[cod] || { Codigo: cod, Postos: '', ObsImprimir: '', ObsInterna: '' };
      const pl = {}; String(c.Placas || '').split(/[,;\s]+/).concat(placasPorId[t.Id] || []).map(normPlaca_).filter(Boolean).forEach(x => { pl[x] = 1; });
      c.Nome = t.Nome || c.Nome; c.Empresa = t.Fantasia || c.Empresa || ''; c.Placas = Object.keys(pl).join(', '); c.AtualizadoEm = agora_();
      gravar_('Clientes', c); nc++;
    });
    log_(u.Login, 'IMPORTOU_TROCA', np + ' produtos, ' + nc + ' clientes');
    return { ok: true, msg: np + ' produtos e ' + nc + ' clientes atualizados.' };
  });
}

/* ================= IMPRESSÃO 80 mm ================= */
function escH_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function brl_(v) { if (v === '' || v == null) return ''; const n = Number(v); return isNaN(n) ? '' : 'R$ ' + n.toFixed(2).replace('.', ','); }
function qtdTxt_(v) { return v === '' || v == null ? '' : String(v).replace('.', ','); }
function fmtPlaca_(p) { p = normPlaca_(p); return /^[A-Z]{3}\d{4}$/.test(p) ? p.slice(0, 3) + '-' + p.slice(3) : p; }
/** Conteúdo do código de barras do produto: com mais de 1 unidade sai "2*789..." (quantidade × código, como no B2Click). */
function codBip_(p) {
  const cod = String(p.barras || p.codigo || '').split(/[;,\s]+/)[0];
  if (!cod) return '';
  const q = Number(p.qtd);
  return q > 1 && Math.round(q) === q ? q + '*' + cod : cod;
}
function htmlComanda_(c, posto, cli, formato) {
  const P = pubPosto_(posto);
  formato = formato === 'COMPLETA' || formato === 'RESUMIDA' ? formato : P.ImpressaoFormato;
  const ab = c.Abastecimentos || [], ar = c.Arla || [], pr = c.Produtos || [];
  const css = '@page{size:80mm auto;margin:0}*{box-sizing:border-box}html,body{margin:0}body{width:80mm;padding:3mm 4mm 6mm;font:12px/1.35 Arial,Helvetica,sans-serif;color:#000}h1{font-size:15px;margin:0;text-align:center}.c{text-align:center}.r{text-align:right}p{margin:2px 0}hr{border:0;border-top:1px dashed #000;margin:5px 0}table{width:100%;border-collapse:collapse}td,th{vertical-align:top;padding:1px 0;text-align:left}th{font-size:10px;border-bottom:1px solid #000}.g{font-size:18px;font-weight:bold}.peq{font-size:10px}.cx{border:1px solid #000;padding:3px 4px;margin:4px 0}svg{display:block;margin:2px auto}.bico{font-size:16px;font-weight:bold}td.bar{padding:0 0 3px;border-bottom:1px dotted #000}table.pr td{padding-top:2px}';
  const lin = (r, v) => v ? `<p><b>${r}:</b> ${escH_(v)}</p>` : '';
  const quando = c.CriadoEm.slice(8, 10) + '/' + c.CriadoEm.slice(5, 7) + ' ' + c.CriadoEm.slice(11, 16);
  // v1.12.0: cada linha com o código do vendedor (login) do item
  const vend = x => escH_(x.vendedor || c.Frentista || '');
  const abHtml = ab.length ? `<table><tr><th>BICO</th><th>COMBUSTÍVEL</th><th class="r">LITROS</th>${formato === 'COMPLETA' ? '<th class="r">VALOR</th>' : ''}<th class="r">VEND</th></tr>${ab.map(a => `<tr><td class="bico">${escH_(a.bico)}</td><td>${escH_(a.produto)}</td><td class="r bico">${escH_(qtdTxt_(a.litros))}</td>${formato === 'COMPLETA' ? `<td class="r">${escH_(brl_(a.valor))}</td>` : ''}<td class="r">${vend(a)}</td></tr>`).join('')}</table>` : '';
  const arHtml = ar.length ? `<table><tr><th>ARLA</th><th class="r">QTD</th>${formato === 'COMPLETA' ? '<th class="r">VALOR</th>' : ''}</tr>${ar.map(a => `<tr><td class="bico">${a.tipo === 'BICO' ? 'Bico ' + escH_(a.bico) : a.tipo === 'BALDE' ? 'Balde' : 'Granel'}</td><td class="r bico">${escH_(qtdTxt_(a.qtd))} ${a.tipo === 'BALDE' ? 'un' : 'L'}</td>${formato === 'COMPLETA' ? `<td class="r">${escH_(brl_(a.valor))}</td>` : ''}</tr>`).join('')}</table>` : '';
  // v1.12.0: QTD · produto · VEND (código do vendedor) e o código de barras já com a quantidade (2*789…), menor
  const prHtml = pr.length ? `<table class="pr"><tr><th>QTD</th><th>PRODUTO</th><th class="r">VEND</th></tr>${pr.map(p => { const b = codBip_(p); return `<tr><td class="bico">${escH_(qtdTxt_(p.qtd))}</td><td>${escH_(p.nome)}${formato === 'COMPLETA' ? `<br><span class="peq">cód. ${escH_(p.codigo)}${p.preco ? ' · ' + escH_(brl_(p.preco)) : ''}</span>` : ''}</td><td class="r">${vend(p)}</td></tr>${b ? `<tr><td colspan="3" class="bar">${svgBarrasPeq_(b)}</td></tr>` : ''}`; }).join('')}</table>` : '';
  let h;
  if (formato === 'RESUMIDA') {
    h = `<p class="c"><b>#${escH_(String(c.Numero).padStart(3, '0'))}</b> · ${escH_(quando)}</p>` + abHtml + arHtml
      + (c.Placa ? `<p><b>PLACA:</b> <span class="g">${escH_(fmtPlaca_(c.Placa))}</span></p>` : '') + lin('EMPRESA', c.Empresa)
      + `<p><b>FRENTISTA:</b> ${escH_(c.Frentista)} – ${escH_(c.FrentistaNome)}</p>` + (pr.length ? '<hr>' + prHtml : '')
      + (cli && cli.ObsImprimir ? `<div class="cx"><b>${escH_(cli.Nome)}:</b> ${escH_(cli.ObsImprimir)}</div>` : '');
  } else {
    h = `<h1>COMANDA</h1><p class="c peq">${escH_(posto.Nome || posto.Codigo)}</p><p class="c"><span class="g">#${escH_(String(c.Numero).padStart(3, '0'))}</span><br>${escH_(quando)}</p>`;
    h += svgBarras('CMD' + c.Numero + '-' + c.Data.replace(/-/g, '').slice(2), { larg: 52, un: 'mm', alt: 30, texto: false });
    h += '<hr>' + lin('EMPRESA', c.Empresa) + (c.Placa ? `<p><b>PLACA:</b> <span style="font-size:15px;font-weight:bold">${escH_(fmtPlaca_(c.Placa))}</span></p>` : '') + lin('KM', c.Km) + lin('MOTORISTA', c.Motorista);
    if (abHtml) h += '<hr>' + abHtml;
    if (arHtml) h += '<hr>' + arHtml;
    if (pr.length) h += '<hr>' + prHtml;
    if (c.Obs || (c.ObsExtras || []).length) h += `<hr><p><b>OBS:</b> ${escH_(c.Obs)}</p>${(c.ObsExtras || []).map(o => `<p class="peq">+ ${escH_(o.h.slice(11, 16))} ${escH_(o.t)}</p>`).join('')}`;
    if (cli && cli.ObsImprimir) h += `<div class="cx"><b>CLIENTE ${escH_(cli.Nome)}</b><br>${escH_(cli.ObsImprimir)}</div>`;
    h += `<hr><p><b>FRENTISTA:</b> ${escH_(c.Frentista)} – ${escH_(c.FrentistaNome)}</p>`;
  }
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Comanda ${escH_(c.Numero)}</title><style>${css}</style></head><body>${h}</body></html>`;
}

/* Código de barras (EAN-13/EAN-8/Code 128) – mesmo desenho do Troca de Óleo. */
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const EAN_P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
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
  // Code 128 (v1.12.0): conjunto B para letras/símbolos e C para cada trecho de 4+ números (ex.: 2*789… fica bem mais curto)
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
/** v1.12.0: código de barras de produto para a térmica: barra de 0,25 mm (2 pontos), 7 mm de altura, número embaixo. */
function svgBarrasPeq_(v) {
  const r = modulosBarras(v); if (!r) return '';
  const largMm = Math.min(66, (r.m.length + 20) * 0.25);
  return svgBarras(v, { larg: largMm, un: 'mm', alt: 7 * 115 / largMm });
}
/** SVG do código de barras. largura em px (tela) ou mm (impressão, com unidade 'mm'). */
function svgBarras(v, { alt = 46, larg = 260, un = 'px', texto = true } = {}) {
  const r = modulosBarras(v);
  if (!r) return '';
  const q = 10, n = r.m.length + q * 2, k = n / 115, fs = 11 * k, tx = texto ? fs * 1.2 : 0;
  alt = alt * k; const H = alt + tx;
  let x = q, rects = '';
  r.m.replace(/1+|0+/g, s => { if (s[0] === '1') rects += `<rect x="${x}" y="0" width="${s.length}" height="${alt}"/>`; x += s.length; return s; });
  const num = texto ? `<text x="${n / 2}" y="${alt + fs}" text-anchor="middle" font-family="Consolas,'Courier New',monospace" font-size="${fs}" font-weight="700" textLength="${Math.min(n - 8 * k, String(v).length * 8.5 * k)}" lengthAdjust="spacingAndGlyphs">${String(v).replace(/[<&>]/g, '')}</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="cod-barras" viewBox="0 0 ${n} ${H}" width="${larg}${un}" height="${H * larg / n}${un}" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Código de barras ${String(v).replace(/"/g, '')}"><rect width="${n}" height="${H}" fill="#fff"/><g fill="#000">${rects}${num}</g></svg>`;
}

/* ================= INSTALAÇÃO ================= */
function configurarPlanilha() {
  Object.keys(ABAS).forEach(aba_);
  const cfg = config_();
  if (!cfg.TZ) setConfig_('TZ', TZ_PADRAO);
  if (!('TROCA_PLANILHA_ID' in cfg)) setConfig_('TROCA_PLANILHA_ID', '');
  if (!ler_('Postos').length) gravar_('Postos', { Codigo: 'ESCADA', Nome: 'Posto Pichilau Escada BR', Ativo: 'SIM', Bicos: '01=DIESEL S10;02=DIESEL S10;03=DIESEL S500;04=GASOLINA;05=ETANOL', BicosArla: '07=ARLA 32', AlertaAmareloMin: '10', AlertaVermelhoMin: '15', ImprimirModo: 'NAO', ImprimirDestino: 'CAIXA', AgenteNome: '', TrocaPosto: 'ESCADA' });
  if (!ler_('Usuarios').some(x => x.Perfil === 'ADMIN')) {
    const senha = 'C' + Math.floor(100000 + Math.random() * 899999);
    const sal = uuid_();
    gravar_('Usuarios', { Login: 'admin', Nome: 'Administrador', Perfil: 'ADMIN', Posto: '*', Hash: hash_(sal, senha), Sal: sal, Ativo: 'SIM', TrocarSenha: 'SIM', Erros: '0', CriadoEm: agora_() });
    Logger.log('Usuário admin criado. Senha inicial (troque no 1º acesso): ' + senha);
  }
  Logger.log('Planilha pronta – Comanda servidor ' + VERSAO_SERVIDOR);
}

/* ================= ESTOQUE ÚNICO (app Parciais de Venda) – servidor 1.11.0 =================
 * O estoque do posto fica na planilha do Parciais (Config PARCIAIS_PLANILHA_ID): abas EstoqueRel (último relatório do B2Click),
 * EstoqueLotes e EstoqueMov (baixas). Ao concluir a comanda, os produtos são baixados (origem COMANDA, ref COMANDA:<id>);
 * reabrir/cancelar uma concluída devolve (quantidade negativa). Config ESTOQUE_BAIXA = NAO desliga a baixa.
 * Nunca quebra a comanda: erro na baixa só vai para o Log.
 */
const CAB_EST_MOV = ['Id', 'Posto', 'Em', 'Dia', 'Origem', 'Ref', 'Codigo', 'Nome', 'Qtd', 'Por', 'Vendedor', 'Doc'];
function postoParciais_(posto) { return String((ler_('Postos').find(x => x.Codigo === posto.Codigo) || {}).ParciaisPosto || posto.Codigo).trim(); }
function planParciais_() { const id = config_().PARCIAIS_PLANILHA_ID; return id ? SpreadsheetApp.openById(id) : null; }
function tabP_(ss, nome) { const sh = ss.getSheetByName(nome); if (!sh || sh.getLastRow() < 2) return []; const v = sh.getDataRange().getValues(), H = v[0].map(String);
  const cel = x => { if (x == null) return ''; if (x instanceof Date) { const t = Utilities.formatDate(x, 'America/Recife', 'yyyy-MM-dd HH:mm:ss'); return t.slice(11) === '00:00:00' ? t.slice(0, 10) : t; } return String(x); };
  return v.slice(1).map(r => { const o = {}; H.forEach((h, i) => { o[h] = cel(r[i]); }); return o; }); }
function nP_(s) { s = String(s == null ? '' : s).trim(); if (!s) return 0; return Number(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s) || 0; }
function comEstoque_(u, posto, id, r) {
  if (!r || !r.ok) return r;
  try { const c = acharComanda_(id); if (c) { const m = baixaEstoque_(c, u, posto); if (m) r.estoque = m; } } catch (e) { log_(u.Login, 'ESTOQUE_ERRO', String(e.message || e).slice(0, 200)); r.estoqueErro = 'Estoque não baixado: ' + (e.message || e); }
  return r;
}
/** Deixa a baixa da comanda igual ao que deve estar (concluída = produtos; outro status = zero), lançando só a diferença. */
function baixaEstoque_(c, u, posto) {
  const cfg = config_(); if (!cfg.PARCIAIS_PLANILHA_ID || cfg.ESTOQUE_BAIXA === 'NAO') return '';
  const ss = planParciais_(), pp = postoParciais_(posto), ref = 'COMANDA:' + c.Id;
  let sh = ss.getSheetByName('EstoqueMov');
  if (!sh) { sh = ss.insertSheet('EstoqueMov'); sh.getRange('A:Z').setNumberFormat('@'); sh.getRange(1, 1, 1, CAB_EST_MOV.length).setValues([CAB_EST_MOV]).setFontWeight('bold'); sh.setFrozenRows(1); }
  if (sh.getLastColumn() < CAB_EST_MOV.length) sh.getRange(1, 1, 1, CAB_EST_MOV.length).setValues([CAB_EST_MOV]).setFontWeight('bold');
  // chave = produto + vendedor (o Parciais confere com o relatório de vendas por vendedor)
  const quer = {}, nome = {}, K = (cod, vd) => cod + '\u0001' + (vd || '');
  if (c.Status === 'CONCLUIDA') (c.Produtos || []).forEach(p => { if (!p.codigo) return; const k = K(p.codigo, p.vendedor); quer[k] = (quer[k] || 0) + (Number(p.qtd) || 0); nome[k] = p.nome; });
  const tem = {}; let n = 0;
  if (sh.getLastRow() > 1) sh.getRange(2, 6, sh.getLastRow() - 1, 1).createTextFinder(ref).matchEntireCell(true).findAll().forEach(cel => {
    const r = sh.getRange(cel.getRow(), 1, 1, CAB_EST_MOV.length).getValues()[0]; n++; if (String(r[4]) !== 'COMANDA') return;
    const k = K(String(r[6]), String(r[10] || '')); tem[k] = (tem[k] || 0) + nP_(r[8]); nome[k] = nome[k] || String(r[7]); });
  const ag = agora_().replace('T', ' '), dia = String(c.ConcluidaEm || agora_()).slice(0, 10), novas = [], doc = 'Comanda #' + c.Numero + ' ' + String(c.CriadoEm || dia).slice(8, 10) + '/' + String(c.CriadoEm || dia).slice(5, 7);
  Object.keys(Object.assign({}, quer, tem)).forEach(k => { const d = Math.round(((quer[k] || 0) - (tem[k] || 0)) * 1000) / 1000; if (Math.abs(d) < 0.0005) return; const [cod, vd] = k.split('\u0001');
    novas.push([ref + '|' + cod + '|' + vd + '|' + (n + novas.length + 1), pp, ag, dia, 'COMANDA', ref, cod, String(nome[k] || '').slice(0, 120), String(d), u.Nome || u.Login, vd, doc]); });
  if (novas.length) { sh.getRange(sh.getLastRow() + 1, 1, novas.length, CAB_EST_MOV.length).setNumberFormat('@').setValues(novas);
    try { const cc = CacheService.getScriptCache(), j = JSON.parse(cc.get('EST_' + pp) || 'null'); if (j && j.lote) { novas.forEach(r => { if (r[6] in j.sd) j.sd[r[6]] = Math.round((j.sd[r[6]] - Number(r[8])) * 1000) / 1000; }); cc.put('EST_' + pp, JSON.stringify(j), 600); } } catch (e) { } }
  return novas.length ? (c.Status === 'CONCLUIDA' ? 'Estoque baixado (' + novas.length + ' produto(s)).' : 'Estoque devolvido (' + novas.length + ' produto(s)).') : '';
}
/** Saldo do estoque único (relatório − baixas depois dele), guardado 2 min em cache. */
function estoqueUnico_(posto) {
  const vazio = { sd: {}, lote: null };
  try {
    if (!config_().PARCIAIS_PLANILHA_ID) return vazio;
    const pp = postoParciais_(posto), cache = CacheService.getScriptCache(), k = 'EST_' + pp, c = cache.get(k);
    if (c) return JSON.parse(c);
    const ss = planParciais_(), lotes = tabP_(ss, 'EstoqueLotes').filter(l => l.Posto === pp && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(l.RelEm)).sort((a, b) => a.RelEm < b.RelEm ? -1 : 1), lote = lotes[lotes.length - 1];
    if (!lote) { cache.put(k, JSON.stringify(vazio), 600); return vazio; }
    const bx = {}; tabP_(ss, 'EstoqueMov').forEach(m => { if (m.Posto === pp && String(m.Em).replace('T', ' ') > lote.RelEm) bx[m.Codigo] = (bx[m.Codigo] || 0) + nP_(m.Qtd); });
    const sd = {}; tabP_(ss, 'EstoqueRel').forEach(r => { if (r.Posto === pp) sd[r.Codigo] = Math.round((nP_(r.Qtd) - (bx[r.Codigo] || 0)) * 1000) / 1000; });
    const o = { sd, lote: { relEm: lote.RelEm, origem: lote.Origem } }, txt = JSON.stringify(o);
    if (txt.length < 95000) cache.put(k, txt, 600);
    return o;
  } catch (e) { log_('', 'ESTOQUE_LER_ERRO', String(e.message || e).slice(0, 200)); return vazio; }
}
/** Ajustes › Produtos › "Importar do estoque único (Parciais)": cadastro (nome, barras, grupo, preço do relatório) igual ao do Parciais. */
function importarParciais_(u, posto) {
  if (!config_().PARCIAIS_PLANILHA_ID) return { erro: 'Ligue a planilha do Parciais primeiro (Ajustes › Usuários › Base de colaboradores).' };
  const ss = planParciais_(), pp = postoParciais_(posto), rel = tabP_(ss, 'EstoqueRel').filter(r => r.Posto === pp);
  if (!rel.length) return { erro: 'O Parciais ainda não tem relatório de estoque deste posto (Parciais › Relatórios › Estoque).' };
  return comTrava_(() => {
    const todos = ler_('Produtos'), por = {}, novos = []; todos.forEach(p => { por[p.Codigo] = p; }); let n = 0;
    rel.forEach(r => { const p = por[r.Codigo] || { Codigo: r.Codigo, Postos: '' }, em = String(r.RelEm).replace(' ', 'T');
      const preco = r.Preco !== '' ? numTxt_(r.Preco) : p.Preco, novoPreco = r.Preco !== '' && (!p.PrecoEm || p.PrecoEm < em) && preco !== p.Preco;
      if (p._l && p.Nome === (r.Nome || p.Nome) && p.Barras === (r.Barras || p.Barras) && p.Grupo === (r.Grupo || p.Grupo) && !novoPreco) return;
      p.Nome = r.Nome || p.Nome; p.Barras = r.Barras || p.Barras || ''; p.Grupo = r.Grupo || p.Grupo || ''; if (novoPreco) { p.Preco = preco; p.PrecoEm = em; }
      if (!p._l) { novos.push(p); por[r.Codigo] = p; } n++; });
    const sh = aba_('Produtos'), cab = cab_(sh), linha = o => cab.map(c => c && o[c] != null ? String(o[c]) : '');
    if (todos.length) sh.getRange(todos[0]._l, 1, todos.length, cab.length).setNumberFormat('@').setValues(todos.map(linha));
    if (novos.length) anexarLinhas_('Produtos', novos); else inval_('Produtos');
    CacheService.getScriptCache().remove('EST_' + pp);
    log_(u.Login, 'IMPORTOU_PARCIAIS', n + ' produtos');
    return { ok: true, msg: n + ' produto(s) atualizados pelo estoque único do Parciais (' + rel.length + ' no relatório).' };
  });
}

/** Ajustes › Clientes › "Subir ranking de clientes (B2Click)": só código e nome; quem já existe mantém placas e observações. */
function importarClientes_(u, posto, req) {
  const lista = (req.lista || []).slice(0, 3000).map(x => ({ Codigo: txt_(x.Codigo, 30), Nome: txt_(x.Nome, 120) })).filter(x => /^\d+$/.test(x.Codigo) && x.Nome);
  if (!lista.length) return { erro: 'Nenhum cliente com código e nome.' };
  return comTrava_(() => {
    const todos = ler_('Clientes'), por = {}, novos = []; todos.forEach(c => { por[c.Codigo] = c; }); let at = 0;
    lista.forEach(x => { const c = por[x.Codigo];
      if (c) { if (c.Nome !== x.Nome) { c.Nome = x.Nome; c.AtualizadoEm = agora_(); at++; } return; }
      const n = { Codigo: x.Codigo, Nome: x.Nome, Empresa: '', Placas: '', ObsImprimir: '', ObsInterna: '', Postos: posto.Codigo, AtualizadoEm: agora_() }; novos.push(n); por[x.Codigo] = n; });
    const sh = aba_('Clientes'), cab = cab_(sh), linha = o => cab.map(k => k && o[k] != null ? (typeof o[k] === 'object' ? JSON.stringify(o[k]) : String(o[k])) : '');
    if (at && todos.length) sh.getRange(todos[0]._l, 1, todos.length, cab.length).setNumberFormat('@').setValues(todos.map(linha));
    if (novos.length) anexarLinhas_('Clientes', novos); else inval_('Clientes');
    log_(u.Login, 'IMPORTOU_CLIENTES', novos.length + ' novos, ' + at + ' nomes atualizados');
    return { ok: true, msg: novos.length + ' cliente(s) novo(s) e ' + at + ' nome(s) atualizado(s).' };
  });
}
