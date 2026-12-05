/* Agente impressor único – Postos Pichilau (v1.3.0)
 * Roda oculto no PC do posto. Pergunta ao servidor (Comanda - Servidor) se há impressões do posto e imprime:
 * HTML -> PDF (Edge headless) -> impressora (SumatraPDF, silencioso). Sem pacotes extras (Node 18+).
 * Configuração: config.json ao lado deste arquivo (criado pelo INSTALAR-AGENTE.bat).
 * v1.1.0: imprime também PDF/imagem de outros apps (ex.: senha e fechamento do Banho: job "BUSCAR:{url,corpo}")
 *         e se atualiza sozinho pelo GitHub (agente/versao.json), sem precisar reinstalar.
 * v1.2.0: PORTA LOCAL (http://127.0.0.1:17890): qualquer app aberto NESTE computador (Banho, Comanda, Troca, futuros)
 *         pergunta GET /info (nome, impressoras) e manda POST /imprimir {html|pdf|png, impressora, formato, alturaMm}.
 *         Não depende de servidor nenhum: sem "servidor" no config.json o agente só atende a porta local.
 *         Segurança: só aceita páginas dos endereços em "origens" (padrão: apoio-escada.github.io e localhost).
 * v1.2.1: POST /renomear {nome} (de qualquer app deste computador): troca o nome no config.json; no Comanda o nome
 *         antigo vira apelido do novo (impressões já marcadas para o nome antigo continuam saindo aqui).
 *         Código e atualização passam a vir do repositório apoio-escada/agente-impressor.
 * v1.3.0: LIGAÇÃO COM O BANHO (servidor do próprio posto, sem Comanda): o painel/totem deste computador manda
 *         POST /ligar {app:'BANHO', url, token}. O agente informa as impressoras ao Banho (agente_registrar) e imprime
 *         o que for mandado para ele (agente_pendentes), na impressora escolhida em cada pedido. Assim o totem de
 *         qualquer computador vê e usa as impressoras de TODOS os computadores. */
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process');
const VERSAO = '1.3.1';
const http = require('http');
const crypto = require('crypto');
const DIR = __dirname, ARQ_CFG = require('path').join(__dirname, 'config.json'), CFG = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
const TMP = path.join(DIR, 'tmp'); fs.mkdirSync(TMP, { recursive: true });
const LOG = path.join(DIR, 'agente.log');
function log(...a) {
  const l = new Date().toLocaleString('pt-BR') + ' ' + a.join(' ') + '\n';
  try { if (fs.existsSync(LOG) && fs.statSync(LOG).size > 1e6) fs.renameSync(LOG, LOG + '.old'); fs.appendFileSync(LOG, l); } catch (e) { }
}
// uma instância só
const LOCK = path.join(DIR, 'agente.pid');
try { const pid = +fs.readFileSync(LOCK, 'utf8'); if (pid && pid !== process.pid) { process.kill(pid, 0); log('Já existe um agente rodando (pid ' + pid + '). Saindo.'); process.exit(0); } } catch (e) { }
fs.writeFileSync(LOCK, String(process.pid));
process.on('exit', () => { try { fs.unlinkSync(LOCK); } catch (e) { } });

const run = (cmd, args, ms = 60000) => new Promise((ok, erro) => execFile(cmd, args, { timeout: ms, windowsHide: true }, (e, out, err) => e ? erro(new Error((err || e.message || '').toString().slice(0, 300))) : ok(String(out))));
const acha = l => l.find(p => p && fs.existsSync(p));
const EDGE = CFG.edge || acha(['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe']);
// v1.3.1: perfil próprio do Edge (com o Edge do usuário aberto, o headless passava a ordem para a janela aberta e saía sem gerar o PDF)
const NAVS = [CFG.edge].concat(['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')]).filter((p, i, l) => p && l.indexOf(p) === i && fs.existsSync(p));
const PERFIL = path.join(DIR, 'perfil-pdf');
const esperaArq = async (f, ms) => { for (let t = 0; t < ms / 250; t++) { try { if (fs.statSync(f).size > 0) return true; } catch (e) { } await new Promise(ok => setTimeout(ok, 250)); } return false; };
async function gerarPdf(html, pdf) {
  const url = 'file:///' + html.replace(/\\/g, '/');
  let ultimo = '';
  for (const nav of NAVS) for (const modo of ['--headless=new', '--headless']) {
    try { fs.unlinkSync(pdf); } catch (e) { }
    try {
      await run(nav, [modo, '--user-data-dir=' + PERFIL, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu', '--no-sandbox', '--no-pdf-header-footer', '--print-to-pdf-no-header', '--run-all-compositor-stages-before-draw', '--virtual-time-budget=3000', '--print-to-pdf=' + pdf, url], 60000);
    } catch (e) { ultimo = e.message; }
    if (await esperaArq(pdf, 4000)) return;
    log('PDF não saiu com', path.basename(nav), modo, ultimo ? '(' + ultimo.slice(0, 150) + ')' : '');
  }
  throw new Error('PDF não foi gerado' + (NAVS.length ? '' : ' (Edge/Chrome não encontrado)'));
}
const SUMATRA = CFG.sumatra || acha([path.join(DIR, 'SumatraPDF.exe'), 'C:\\AgenteImpressor\\SumatraPDF.exe', 'C:\\Program Files\\SumatraPDF\\SumatraPDF.exe']);

let impressoras = [], padrao = '', ultImp = 0;
async function lerImpressoras() {
  if (Date.now() - ultImp < 10 * 60000 && impressoras.length) return;
  try {
    impressoras = (await run('powershell', ['-NoProfile', '-Command', 'Get-Printer | Select-Object -ExpandProperty Name'])).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    padrao = (await run('powershell', ['-NoProfile', '-Command', "(Get-CimInstance Win32_Printer -Filter 'Default=true').Name"])).trim();
    ultImp = Date.now();
  } catch (e) { ultImp = Date.now(); log('Erro ao listar impressoras:', e.message); }
}
async function api(corpo) {
  const r = await fetch(CFG.servidor, { method: 'POST', body: JSON.stringify(corpo), redirect: 'follow' });
  const t = await r.text();
  try { return JSON.parse(t); } catch (e) { throw new Error('Resposta inesperada do servidor (' + r.status + ')'); }
}
// v1.1.0: job de outro app que guarda o arquivo pronto (PDF ou PNG): o agente busca e imprime igual
function tamanhoPng(buf) { return buf.length > 24 && buf.readUInt32BE(12) === 0x49484452 ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null; }
async function buscarArquivo(job) {
  let b; try { b = JSON.parse(String(job.Html).slice(7)); } catch (e) { throw new Error('Pedido de arquivo inválido'); }
  let r = null;
  for (let t = 0; t < 6; t++) {               // o arquivo pode ainda estar sendo gerado (ex.: robô do Banho)
    r = await fetch(b.url, { method: 'POST', body: JSON.stringify(b.corpo || {}), redirect: 'follow' }).then(x => x.json()).catch(e => ({ erro: e.message }));
    if (r && (r.pdf || r.png)) break;
    if (r && r.erro && !r.esperar) throw new Error(r.erro);
    await new Promise(ok => setTimeout(ok, 2500));
  }
  if (!r || !(r.pdf || r.png)) throw new Error('Arquivo não ficou pronto a tempo');
  return r;
}
async function imprimir(job) {
  if (!SUMATRA) throw new Error('SumatraPDF não encontrado');
  const base = path.join(TMP, String(job.Id || ('L' + Date.now() + Math.random().toString(36).slice(2, 6))).replace(/[^\w-]/g, '')), html = base + '.html', pdf = base + '.pdf';
  let h = String(job.Html || '');
  if (h.indexOf('BUSCAR:') === 0 || job.pdf || job.png) {
    const arq = job.pdf || job.png ? { pdf: job.pdf, png: job.png } : await buscarArquivo(job);
    if (arq.pdf) { fs.writeFileSync(pdf, Buffer.from(arq.pdf, 'base64')); }
    else {
      const png = Buffer.from(arq.png, 'base64'), t = tamanhoPng(png), larg = job.Formato === 'A4' ? 186 : 80;
      job.AlturaMm = t ? Math.ceil(larg * t.h / t.w) + 2 : job.AlturaMm;
      h = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}img{width:${larg}mm;display:block}</style></head><body><img src="data:image/png;base64,${arq.png}"></body></html>`;
    }
  }
  if (!fs.existsSync(pdf)) {
  if (!NAVS.length) throw new Error('Edge/Chrome não encontrado');
  const pagina = job.Formato === 'A4' ? '@page{size:A4;margin:12mm}' : `@page{size:80mm ${Math.max(60, +job.AlturaMm || 200)}mm;margin:0}`;
  h = h.includes('</head>') ? h.replace('</head>', `<style>${pagina}</style></head>`) : `<style>${pagina}</style>` + h;
  fs.writeFileSync(html, h, 'utf8');
  await gerarPdf(html, pdf);
  }
  const imp = job.Impressora || CFG.impressora || '';
  const args = imp ? ['-print-to', imp] : ['-print-to-default'];
  await run(SUMATRA, args.concat(['-print-settings', job.Formato === 'A4' ? 'fit' : 'noscale', '-silent', pdf]), 90000);
  setTimeout(() => { for (const f of [html, pdf]) try { fs.unlinkSync(f); } catch (e) { } }, 60000);
  return imp || padrao || 'padrão';
}
let falhas = 0;
async function ciclo() {
  await lerImpressoras();
  if (!CFG.servidor) return;          // v1.2.0: sem servidor (ex.: só o Banho) o agente atende só a porta local
  try {
    const r = await api({ acao: 'agenteProximo', chave: CFG.chave, posto: CFG.posto, agente: CFG.nome, nomeAnterior: CFG.nomeAnterior || '', impressoras, padrao, versao: VERSAO, computador: os.hostname() });
    if (r.renomeado && CFG.nomeAnterior) { delete CFG.nomeAnterior; salvarCfg(); log('Comanda: nome trocado para', CFG.nome); }
    if (r.erro) { log('Servidor:', r.erro); falhas++; return; }
    falhas = 0;
    imprimindo = (r.jobs || []).length > 0;
    for (const job of r.jobs || []) {
      try { const onde = await imprimir(job); log('Impresso:', job.App, job.Titulo, '->', onde); await api({ acao: 'agenteConcluir', chave: CFG.chave, id: job.Id, ok: true }); }
      catch (e) { log('ERRO ao imprimir', job.Titulo + ':', e.message); await api({ acao: 'agenteConcluir', chave: CFG.chave, id: job.Id, ok: false, erro: e.message }).catch(() => { }); }
    }
  } catch (e) { falhas++; if (falhas < 5 || falhas % 60 === 0) log('Sem conexão:', e.message); }
  imprimindo = false;
}
// v1.1.0: atualização automática (a cada 30 min confere agente/versao.json no GitHub)
const URL_ATUALIZA = CFG.urlAtualizacao || 'https://raw.githubusercontent.com/apoio-escada/agente-impressor/main/';
const maior = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let imprimindo = false;
async function atualizar() {
  if (CFG.semAtualizacao || imprimindo) return;
  try {
    const info = await fetch(URL_ATUALIZA + 'versao.json?t=' + Date.now()).then(r => r.json());
    if (!info || !info.versao || !maior(info.versao, VERSAO)) return;
    const cod = Buffer.from(await (await fetch(URL_ATUALIZA + 'agente.js?t=' + Date.now())).arrayBuffer());
    if (info.sha256 && crypto.createHash('sha256').update(cod).digest('hex') !== info.sha256) { log('Atualização recusada: arquivo diferente do esperado.'); return; }
    if (cod.toString('utf8').indexOf(`const VERSAO = '${info.versao}'`) < 0) { log('Atualização recusada: versão do arquivo não bate.'); return; }
    const atual = path.join(DIR, 'agente.js');
    fs.copyFileSync(atual, atual + '.bak-' + VERSAO);
    fs.writeFileSync(atual, cod);
    log('Atualizado para', info.versao, '– reiniciando.');
    try { fs.unlinkSync(LOCK); } catch (e) { }
    require('child_process').spawn(process.execPath, [atual], { cwd: DIR, detached: true, stdio: 'ignore', windowsHide: true }).unref();
    process.exit(0);
  } catch (e) { log('Atualização não conferida:', e.message); }
}
setTimeout(atualizar, 60000); setInterval(atualizar, 30 * 60000);
// ---------------------------------------------------------------- v1.2.0: porta local para os apps deste computador
const PORTA = +CFG.porta || 17890;
const ORIGENS = (CFG.origens || ['https://apoio-escada.github.io']).concat(['http://localhost', 'http://127.0.0.1']);
const origemOk = o => !o || ORIGENS.some(x => o === x || o.indexOf(x + ':') === 0);
let filaLocal = Promise.resolve();
function salvarCfg() { try { fs.writeFileSync(ARQ_CFG, JSON.stringify(CFG, null, 1)); } catch (e) { log('Não consegui gravar o config.json:', e.message); } }
const servidorLocal = http.createServer((req, res) => {
  const o = req.headers.origin || '';
  const cab = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (o && origemOk(o)) Object.assign(cab, { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Private-Network': 'true', 'Vary': 'Origin' });
  const fim = (st, obj) => { res.writeHead(st, cab); res.end(JSON.stringify(obj)); };
  if (!origemOk(o)) return fim(403, { ok: false, erro: 'Origem não autorizada' });
  if (req.method === 'OPTIONS') { res.writeHead(204, cab); return res.end(); }
  const rota = String(req.url || '').split('?')[0];
  if (req.method === 'GET' && rota === '/info') {
    return lerImpressoras().then(() => fim(200, { ok: true, agente: 'pichilau', nome: CFG.nome || os.hostname(), computador: os.hostname(), versao: VERSAO, impressoras, padrao, edge: !!EDGE, sumatra: !!SUMATRA, servidor: !!CFG.servidor, banho: !!(CFG.banho && CFG.banho.url && CFG.banho.token), banhoUrl: CFG.banho ? CFG.banho.url : '' }));
  }
  if (req.method === 'POST' && rota === '/ligar') {
    let corpo = ''; req.on('data', d => { corpo += d; if (corpo.length > 1e4) req.destroy(); });
    req.on('end', () => {
      let p; try { p = JSON.parse(corpo || '{}'); } catch (e) { return fim(400, { ok: false, erro: 'JSON inválido' }); }
      if (String(p.app || '').toUpperCase() !== 'BANHO') return fim(400, { ok: false, erro: 'App desconhecido' });
      if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(p.url || '')) || !/^[\w-]{16,80}$/.test(String(p.token || ''))) return fim(400, { ok: false, erro: 'Dados de ligação inválidos' });
      const mudou = !CFG.banho || CFG.banho.url !== p.url || CFG.banho.token !== p.token;
      CFG.banho = { url: p.url, token: p.token }; if (mudou) { delete CFG.banhoDesde; salvarCfg(); log('Ligado ao Banho.'); banhoRegistrar(); }
      fim(200, { ok: true });
    });
    return;
  }
  if (req.method === 'POST' && rota === '/renomear') {
    let corpo = ''; req.on('data', d => { corpo += d; if (corpo.length > 1e4) req.destroy(); });
    req.on('end', () => {
      let p; try { p = JSON.parse(corpo || '{}'); } catch (e) { return fim(400, { ok: false, erro: 'JSON inválido' }); }
      const novo = String(p.nome || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30);
      if (!novo) return fim(400, { ok: false, erro: 'Nome inválido (use letras, números, - ou _).' });
      const velho = CFG.nome || '';
      if (novo !== velho) { if (CFG.servidor && velho && !CFG.nomeAnterior) CFG.nomeAnterior = velho; CFG.nome = novo; salvarCfg(); log('Agente renomeado:', velho, '->', novo); }
      fim(200, { ok: true, nome: novo, anterior: velho });
    });
    return;
  }
  if (req.method === 'POST' && (rota === '/imprimir' || rota === '/teste')) {
    let corpo = '';
    req.on('data', d => { corpo += d; if (corpo.length > 20e6) req.destroy(); });
    req.on('end', () => {
      let p; try { p = JSON.parse(corpo || '{}'); } catch (e) { return fim(400, { ok: false, erro: 'JSON inválido' }); }
      if (rota === '/teste') p = { html: `<!doctype html><html><head><meta charset="utf-8"></head><body style="font-family:Arial;width:72mm;text-align:center"><h3>Teste do agente ${CFG.nome || ''}</h3><p>${new Date().toLocaleString('pt-BR')}</p><p>Impressora: ${String(p.impressora || 'padrão').replace(/[<>&]/g, '')}</p></body></html>`, impressora: p.impressora, alturaMm: 60, titulo: 'Teste', app: p.app || 'TESTE' };
      if (!p.html && !p.pdf && !p.png) return fim(400, { ok: false, erro: 'Nada para imprimir' });
      const job = { Titulo: String(p.titulo || 'Impressão').slice(0, 80), App: String(p.app || 'APP').slice(0, 20), Html: p.html || '', pdf: p.pdf, png: p.png, Formato: p.formato === 'A4' ? 'A4' : '80mm', AlturaMm: p.alturaMm, Impressora: String(p.impressora || '') };
      const copias = Math.min(5, Math.max(1, +p.copias || 1));
      filaLocal = filaLocal.then(async () => {
        imprimindo = true;
        try { let onde = ''; for (let i = 0; i < copias; i++) onde = await imprimir(job); log('Impresso (local):', job.App, job.Titulo, '->', onde); fim(200, { ok: true, impressora: onde }); }
        catch (e) { log('ERRO ao imprimir (local)', job.Titulo + ':', e.message); fim(500, { ok: false, erro: e.message }); }
        finally { imprimindo = false; }
      });
    });
    return;
  }
  fim(404, { ok: false, erro: 'Rota desconhecida' });
});
servidorLocal.on('error', e => log('Porta local', PORTA, 'indisponível:', e.message));
servidorLocal.listen(PORTA, '127.0.0.1', () => log('Porta local pronta: http://127.0.0.1:' + PORTA));
log('Agente', VERSAO, 'iniciado –', CFG.nome, '/', CFG.posto, '– Edge:', EDGE ? 'ok' : 'NÃO', '– Sumatra:', SUMATRA ? 'ok' : 'NÃO');
// ---------------------------------------------------------------- v1.3.0: Banho (servidor do posto)
async function banhoApi(acao, dados) {
  const r = await fetch(CFG.banho.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ acao, token: CFG.banho.token, nome: CFG.nome || os.hostname() }, dados || {})) });
  return r.json();
}
let banhoCfgImp = {};
async function banhoRegistrar() {
  if (!CFG.banho || !CFG.banho.url) return;
  try {
    await lerImpressoras();
    const r = await banhoApi('agente_registrar', { lista: impressoras, padrao, versao: VERSAO, computador: os.hostname() });
    if (r && r.ok) banhoCfgImp = r.cfg || {}; else log('Banho recusou o registro:', (r && r.erro) || '?');
  } catch (e) { log('Banho: falha ao registrar:', e.message); }
}
async function banhoLaco() {
  for (;;) {
    if (!CFG.banho || !CFG.banho.url) { await new Promise(ok => setTimeout(ok, 15000)); continue; }
    try {
      if (!CFG.banhoDesde) {   // primeira vez: começa do agora (não imprime o que já passou)
        const r0 = await banhoApi('agente_pendentes', { desde: '0', operadores: ['__nenhum__'] });
        CFG.banhoDesde = (r0 && r0.ultimo) || String(Date.now()); salvarCfg();
      }
      const r = await banhoApi('agente_pendentes', { desde: CFG.banhoDesde, operadores: ['__nenhum__'], esperar: true });
      if (!r || !r.ok) { log('Banho:', (r && r.erro) || 'sem resposta'); await new Promise(ok => setTimeout(ok, 15000)); continue; }
      for (const it of r.itens || []) {
        try {
          if (!it.pdf) throw new Error('sem PDF');
          const a = await banhoApi('agente_imagem', { arquivo: it.pdf });
          if (!a || !a.ok || !a.png) throw new Error((a && a.erro) || 'arquivo não veio');
          const imp = it.impressora || (it.tipo === 'senha' ? banhoCfgImp.senha : (banhoCfgImp.fechamento || banhoCfgImp.senha)) || '';
          imprimindo = true;
          const onde = await imprimir({ Id: 'B' + it.id, Titulo: it.tipo + ' ' + it.ref, App: 'BANHO', pdf: a.png, Formato: '80mm', Impressora: imp });
          log('Impresso (Banho):', it.tipo, it.ref, '->', onde);
        } catch (e) { log('ERRO ao imprimir (Banho)', it.tipo, it.ref + ':', e.message); }
        finally { imprimindo = false; }
        if (Number(it.id) > Number(CFG.banhoDesde)) { CFG.banhoDesde = String(it.id); salvarCfg(); }
      }
      if (r.ultimo && Number(r.ultimo) > Number(CFG.banhoDesde)) { CFG.banhoDesde = String(r.ultimo); salvarCfg(); }
      await new Promise(ok => setTimeout(ok, 1500));
    } catch (e) { log('Banho: erro no laço:', e.message); await new Promise(ok => setTimeout(ok, 10000)); }
  }
}
banhoRegistrar(); setInterval(banhoRegistrar, 60000); banhoLaco();
(async function laco() { await ciclo(); setTimeout(laco, Math.max(3, +CFG.intervaloSeg || 4) * 1000 * (falhas > 5 ? 5 : 1)); })();
