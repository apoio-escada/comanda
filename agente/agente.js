/* Agente impressor único – Postos Pichilau (v1.5.0)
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
 *         qualquer computador vê e usa as impressoras de TODOS os computadores. * v1.4.0: FITA EM TEXTO: o PDF que chega com o texto junto (marca %PICHILAU-TEXTO no fim) sai com as letras do Windows,
 *         sem virar imagem (o SumatraPDF borrava na térmica) e sem perder o fim: o que não couber na página continua na próxima.
 *         Se der erro, imprime pelo SumatraPDF como antes. "textoDireto": false no config.json desliga.
 * v1.5.0: pela ligação com o Banho também chegam documentos em HTML (O.S. da Troca de Óleo), em 80 mm ou A4, na impressora
 *         escolhida. A página do documento não roda programa nem busca nada fora dela (Content-Security-Policy). */
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process');
const VERSAO = '1.5.0';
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
// ---------------------------------------------------------------- v1.4.0: fita em texto
const MARCA = '%PICHILAU-TEXTO:', FITA_CS = String.raw`using System; using System.IO; using System.Text; using System.Drawing; using System.Drawing.Text; using System.Drawing.Printing; using System.Globalization; using System.Collections.Generic;
public class FitaTexto {
  class It { public string T, F; public float X, Y, S, X2, Y2, W; public bool B, L; public float Topo { get { return L ? Y - W : Y - S * 0.95f; } } public float Pe { get { return L ? Y + W : Y + S * 0.28f; } } }
  readonly List<List<It>> G = new List<List<It>>(); float x0 = 1e9f, x1 = 0, h = 0; public bool Folha; int gi = 0;
  static float N(string s) { return float.Parse(s, CultureInfo.InvariantCulture); }
  public FitaTexto(string arq) {
    var L = new List<It>();
    foreach (var l in File.ReadAllLines(arq, Encoding.UTF8)) { var c = l.Split('\t');
      if (c[0] == "P") { h = N(c[2]); Folha = c[3] == "1"; }
      else if (c[0] == "T") { L.Add(new It { X = N(c[1]), Y = N(c[2]), S = N(c[3]), B = c[4] == "1", W = N(c[5]), F = c[6], T = c[7] }); }
      else if (c[0] == "L") { L.Add(new It { L = true, X = N(c[1]), Y = N(c[2]), X2 = N(c[3]), Y2 = N(c[4]), W = N(c[5]) }); } }
    if (L.Count == 0) throw new Exception("fita sem texto");
    foreach (var i in L) { x0 = Math.Min(x0, i.X); x1 = Math.Max(x1, i.L ? i.X2 : i.X + i.W); }
    L.Sort((a, b) => a.Y.CompareTo(b.Y)); List<It> u = null; float y = -99;
    foreach (var i in L) { if (u == null || i.Y - y > 1.2f) { u = new List<It>(); G.Add(u); y = i.Y; } u.Add(i); }
  }
  /* desenha uma pagina; devolve true se ainda falta. Nada se perde: o que nao couber na pagina da impressora vai para a proxima */
  public bool Pagina(Graphics g) {
    /* tudo em pontos da impressora: posicao e letra na mesma medida */
    g.PageUnit = GraphicsUnit.Pixel; float q = g.DpiX / 72f, vw = g.VisibleClipBounds.Width / q, vh = g.VisibleClipBounds.Height / (g.DpiY / 72f); g.TextRenderingHint = TextRenderingHint.SingleBitPerPixelGridFit; float cw = x1 - x0, vao = 20, k = Math.Min(1f, (vw - 3) / cw); int cols = Folha ? Math.Max(1, (int)((vw + vao) / (cw + vao))) : 1;
    var sf = new StringFormat(StringFormat.GenericTypographic); sf.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.NoClip | StringFormatFlags.MeasureTrailingSpaces;
    for (int c = 0; c < cols && gi < G.Count; c++) { float topo = 1e9f; foreach (var i in G[gi]) topo = Math.Min(topo, i.Topo); topo -= 1; int ini = gi; float bx = 1.5f + c * (cw + vao);
      while (gi < G.Count) { float pe = 0; foreach (var i in G[gi]) pe = Math.Max(pe, i.Pe); if (gi > ini && (pe - topo) * k > vh) break;
        foreach (var i in G[gi]) { float x = (bx + (i.X - x0) * k) * q, y = (i.Y - topo) * k * q;
          if (i.L) { using (var p = new Pen(Color.Black, i.W * k * q)) g.DrawLine(p, x, y, (bx + (i.X2 - x0) * k) * q, y); continue; }
          var st = i.B ? FontStyle.Bold : FontStyle.Regular; float t = i.S * k * q; if (i.W > 0) using (var f0 = new Font(i.F, t, st, GraphicsUnit.Pixel)) { float m = g.MeasureString(i.T, f0, 100000, sf).Width; if (m > i.W * k * q * 1.04f) t *= Math.Max(0.8f, i.W * k * q / m); }
          using (var f = new Font(i.F, t, st, GraphicsUnit.Pixel)) { float asc = f.Size * f.FontFamily.GetCellAscent(st) / f.FontFamily.GetEmHeight(st); g.DrawString(i.T, f, Brushes.Black, x, y - asc, sf); } }
        gi++; } }
    return gi < G.Count;
  }
  public static string Imprimir(string arq, string impressora, string titulo) {
    var t = new FitaTexto(arq); int n = 0; var d = new PrintDocument(); d.PrintController = new StandardPrintController(); d.DocumentName = titulo;
    if (!string.IsNullOrEmpty(impressora)) d.PrinterSettings.PrinterName = impressora; if (!d.PrinterSettings.IsValid) throw new Exception("impressora nao encontrada: " + impressora);
    d.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0); if (!t.Folha) { try { d.DefaultPageSettings.PaperSize = new PaperSize("Fita", 315, (int)Math.Min(12800, Math.Ceiling((t.h + 24) / 0.72))); } catch (Exception) { } }
    string inf = ""; d.PrintPage += (s, e) => { e.Graphics.PageUnit = GraphicsUnit.Pixel; var v = e.Graphics.VisibleClipBounds; n++; if (n == 1) inf = Math.Round(v.Width / e.Graphics.DpiX * 25.4) + "x" + Math.Round(v.Height / e.Graphics.DpiY * 25.4) + "mm " + e.Graphics.DpiX + "dpi"; e.HasMorePages = t.Pagina(e.Graphics) && n < 40; };
    d.Print(); return "texto, " + n + " pagina(s), area " + inf;
  }
}
`;
const FITA_PS = "$ErrorActionPreference='Stop'\r\ntry { Add-Type -Path $args[0] -ReferencedAssemblies System.Drawing; [Console]::Out.Write([FitaTexto]::Imprimir($args[1], [IO.File]::ReadAllText($args[2], [Text.Encoding]::UTF8), 'Pichilau')) } catch { [Console]::Error.Write($_.Exception.ToString()); exit 1 }\r\n";
/** Texto que veio junto do PDF → linhas simples para o FitaTexto. Devolve '' se não veio. */
function textoDoPdf(buf) {
  const i = buf.lastIndexOf(MARCA); if (i < 0) return '';
  const j = JSON.parse(Buffer.from(buf.toString('latin1', i + MARCA.length).trim(), 'base64').toString('utf8')), n = v => { v = Number(v); if (!isFinite(v)) throw new Error('número inválido na fita'); return v.toFixed(3); }, s = t => String(t).replace(/[\t\r\n]/g, ' ');
  return ['P\t' + n(j.w) + '\t' + n(j.h) + '\t' + (j.folha ? 1 : 0)].concat((j.itens || []).map(a => ['T', n(a[1]), n(a[2]), n(a[3]), a[5] ? 1 : 0, n(a[6]), s(a[4]), s(a[0])].join('\t')), (j.linhas || []).map(a => ['L'].concat(a.slice(0, 5).map(n)).join('\t'))).join('\n');
}
async function imprimirTexto(txt, base, imp) {
  const cs = path.join(TMP, 'fita-' + VERSAO + '.cs'), ps = path.join(TMP, 'fita-' + VERSAO + '.ps1'), a = base + '.txt', b = base + '.imp';
  fs.writeFileSync(cs, '\uFEFF' + FITA_CS); fs.writeFileSync(ps, FITA_PS); fs.writeFileSync(a, txt, 'utf8'); fs.writeFileSync(b, imp || '', 'utf8');
  try { return await run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, cs, a, b], 90000); } finally { for (const f of [a, b]) try { fs.unlinkSync(f); } catch (e) { } }
}
async function imprimir(job) {
  const base = path.join(TMP, String(job.Id || ('L' + Date.now() + Math.random().toString(36).slice(2, 6))).replace(/[^\w-]/g, '')), html = base + '.html', pdf = base + '.pdf';
  let h = String(job.Html || '');
  if (h.indexOf('BUSCAR:') === 0 || job.pdf || job.png) {
    const arq = job.pdf || job.png ? { pdf: job.pdf, png: job.png } : await buscarArquivo(job);
    if (arq.pdf) {
      const bp = Buffer.from(arq.pdf, 'base64');
      if (CFG.textoDireto !== false) try { const tx = textoDoPdf(bp), im = job.Impressora || CFG.impressora || ''; if (tx) { log('Fita em texto:', await imprimirTexto(tx, base, im)); return im || padrao || 'padrão'; } } catch (e) { log('Fita em texto não saiu, vai pelo SumatraPDF:', e.message); }
      fs.writeFileSync(pdf, bp);
    }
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
  if (!SUMATRA) throw new Error('SumatraPDF não encontrado');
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
/** Documento vindo de outro computador: só texto, desenho e estilo. Sem programa e sem buscar nada na rede ou no disco. */
const CSP_DOC = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`;
function soDocumento(h) { return String(h).replace(/^\s*(<!doctype[^>]*>)?\s*/i, '<!doctype html><meta charset="utf-8">' + CSP_DOC); }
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
          if (!a || !a.ok || !(a.png || a.html)) throw new Error((a && a.erro) || 'arquivo não veio');
          const imp = it.impressora || (it.tipo === 'senha' ? banhoCfgImp.senha : (banhoCfgImp.fechamento || banhoCfgImp.senha)) || '';
          imprimindo = true;
          const onde = await imprimir(a.html ? { Id: 'B' + it.id, Titulo: a.titulo || it.ref, App: a.app || 'APP', Html: soDocumento(a.html), Formato: a.formato === 'A4' ? 'A4' : '80mm', AlturaMm: a.alturaMm, Impressora: it.impressora || '' }
            : { Id: 'B' + it.id, Titulo: it.tipo + ' ' + it.ref, App: 'BANHO', pdf: a.png, Formato: '80mm', Impressora: imp });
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
