/* Agente impressor único – Postos Pichilau (v1.0.0)
 * Roda oculto no PC do posto. Pergunta ao servidor (Comanda - Servidor) se há impressões do posto e imprime:
 * HTML -> PDF (Edge headless) -> impressora (SumatraPDF, silencioso). Sem pacotes extras (Node 18+).
 * Configuração: config.json ao lado deste arquivo (criado pelo INSTALAR-AGENTE.bat). */
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process');
const VERSAO = '1.0.0';
const DIR = __dirname, CFG = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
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
async function imprimir(job) {
  if (!EDGE) throw new Error('Edge/Chrome não encontrado');
  if (!SUMATRA) throw new Error('SumatraPDF não encontrado');
  const base = path.join(TMP, job.Id), html = base + '.html', pdf = base + '.pdf';
  let h = String(job.Html || '');
  const pagina = job.Formato === 'A4' ? '@page{size:A4;margin:12mm}' : `@page{size:80mm ${Math.max(60, +job.AlturaMm || 200)}mm;margin:0}`;
  h = h.includes('</head>') ? h.replace('</head>', `<style>${pagina}</style></head>`) : `<style>${pagina}</style>` + h;
  fs.writeFileSync(html, h, 'utf8');
  await run(EDGE, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', '--run-all-compositor-stages-before-draw', '--print-to-pdf=' + pdf, 'file:///' + html.replace(/\\/g, '/')], 60000);
  if (!fs.existsSync(pdf)) throw new Error('PDF não foi gerado');
  const imp = job.Impressora || CFG.impressora || '';
  const args = imp ? ['-print-to', imp] : ['-print-to-default'];
  await run(SUMATRA, args.concat(['-print-settings', job.Formato === 'A4' ? 'fit' : 'noscale', '-silent', pdf]), 90000);
  setTimeout(() => { for (const f of [html, pdf]) try { fs.unlinkSync(f); } catch (e) { } }, 60000);
  return imp || padrao || 'padrão';
}
let falhas = 0;
async function ciclo() {
  try {
    await lerImpressoras();
    const r = await api({ acao: 'agenteProximo', chave: CFG.chave, posto: CFG.posto, agente: CFG.nome, impressoras, padrao, versao: VERSAO, computador: os.hostname() });
    if (r.erro) { log('Servidor:', r.erro); falhas++; return; }
    falhas = 0;
    for (const job of r.jobs || []) {
      try { const onde = await imprimir(job); log('Impresso:', job.App, job.Titulo, '->', onde); await api({ acao: 'agenteConcluir', chave: CFG.chave, id: job.Id, ok: true }); }
      catch (e) { log('ERRO ao imprimir', job.Titulo + ':', e.message); await api({ acao: 'agenteConcluir', chave: CFG.chave, id: job.Id, ok: false, erro: e.message }).catch(() => { }); }
    }
  } catch (e) { falhas++; if (falhas < 5 || falhas % 60 === 0) log('Sem conexão:', e.message); }
}
log('Agente', VERSAO, 'iniciado –', CFG.nome, '/', CFG.posto, '– Edge:', EDGE ? 'ok' : 'NÃO', '– Sumatra:', SUMATRA ? 'ok' : 'NÃO');
(async function laco() { await ciclo(); setTimeout(laco, Math.max(3, +CFG.intervaloSeg || 4) * 1000 * (falhas > 5 ? 5 : 1)); })();
