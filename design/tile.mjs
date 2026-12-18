// Gera a amostra do design (design/amostra.html): uma página pequena, sem dependências,
// com a identidade, a família de miniaturas e os movimentos principais pra experimentar.
// As ilustrações saem dos mesmos componentes do protótipo, renderizados aqui pra SVG puro.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer, isRunnableDevEnvironment } from 'vite'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')

// O Vite transforma os componentes (TSX) e os carrega aqui no Node, sem empacotar nada.
const server = await createServer({ configFile: join(here, 'vite.config.ts'), server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { ssr } = server.environments
if (!isRunnableDevEnvironment(ssr)) throw new Error('o ambiente de servidor do Vite não roda módulos neste processo')
const art = await ssr.runner.import('/ui/art.tsx')
// A amostra é um documento de design, em português: os nomes saem dos textos do jogo.
const { pt } = await ssr.runner.import(join(root, 'src/i18n/pt.ts'))
const svg = (component, props) => renderToStaticMarkup(h(component, props))

const KINDS = ['client', 'cdn', 'lb', 'server', 'cache', 'db', 'replica', 'queue', 'worker']
const family = KINDS.map((kind) => `<li class="s-piece">${svg(art.Model, { kind, size: 64 })}<span>${pt.pieces[kind].label}</span></li>`).join('')
const defs = svg(art.ArtDefs)
const hero = svg(art.Hero, { width: 300 })
const server_ = svg(art.Model, { kind: 'server', size: 68 })
const db = svg(art.Model, { kind: 'db', size: 68 })
await server.close()

const font = readFileSync(join(root, 'node_modules/@fontsource-variable/recursive/files/recursive-latin-full-normal.woff2')).toString('base64')
const brandFont = readFileSync(join(root, 'node_modules/@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2')).toString('base64')
const artCss = readFileSync(join(here, 'proto/styles/art.css'), 'utf8')

const chip = (name, hex, note, extra = '') => `<li><i style="background:${hex}"${extra}></i><b>${name}</b><span>${note}</span></li>`

const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Drawn to Scale: amostra do design</title>
<style>
@font-face {
  font-family: 'Recursive Variable';
  font-style: oblique 0deg 15deg;
  font-weight: 300 1000;
  font-display: swap;
  src: url(data:font/woff2;base64,${font}) format('woff2-variations');
}
@font-face {
  font-family: 'Bagel Fat One';
  font-display: block;
  src: url(data:font/woff2;base64,${brandFont}) format('woff2');
}

/* Tudo que é da marca fica dentro das caixas de papel. Fora delas, a página não pinta nada. */
.s {
  --paper: #eceef6; --paper-hi: #f6f7fc; --paper-deep: #e1e4f1;
  --ink: #272b8c; --ink-2: #5357a6; --ink-hi: #353baa; --ink-lo: #20247a;
  --rule: rgb(39 43 140 / .5); --rule-soft: rgb(39 43 140 / .2);
  --pencil: #c4261f; --stamp-ok: #17694b; --read: #1668d8; --write: #c46a00; --job: #a435b8;
  --m-top: #fcfcff; --m-left: #dde0f3; --m-right: #b1b6e1; --m-line: var(--ink); --m-accent: #22a077;
  --shade: 39 43 140;
  --ease-out: cubic-bezier(.22, 1, .36, 1); --spring: cubic-bezier(.34, 1.5, .64, 1);
  --casl: 0; --slnt: 0; --crsv: .5;
  display: grid; gap: 10px;
  color: var(--ink);
  color-scheme: light; /* as caixas são de papel claro, qualquer que seja o tema em volta */
  font: 420 14px/1.45 'Recursive Variable', ui-sans-serif, system-ui, sans-serif;
}
.s, .s * { box-sizing: border-box; font-variation-settings: 'MONO' 0, 'CASL' var(--casl), 'slnt' var(--slnt), 'CRSV' var(--crsv); }
.s p, .s h2, .s ul { margin: 0; padding: 0; list-style: none; }

.s-box {
  padding: 16px;
  border-radius: var(--radius, 8px);
  background: linear-gradient(160deg, var(--paper-hi), var(--paper) 45%, #e6e8f3);
  box-shadow: inset 0 0 0 1.5px var(--ink);
}
.s h2 { margin-bottom: 10px; font-size: 13px; font-weight: 750; }

/* identidade */
.s-id { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 300px); gap: 6px 18px; align-items: center; }
.s-brand { display: grid; justify-items: start; font-family: 'Bagel Fat One', sans-serif; font-size: 36px; font-weight: 400; line-height: .9; text-transform: uppercase; }
.s-brand span:nth-child(2) { font-size: .66em; line-height: 1.1; }
.s-line { margin-top: 8px !important; max-width: 34ch; font-size: 15px; font-weight: 560; line-height: 1.35; }
.s-voice { --casl: 1; --slnt: -11; --crsv: 1; margin-top: 8px !important; color: var(--pencil); font-size: 15px; font-weight: 620; }
.s-hero { grid-row: 1 / 3; grid-column: 2; }
.s-hero .hero { width: 100%; }
.s-palette { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; grid-column: 1 / -1; margin-top: 8px !important; }
.s-palette li { display: grid; gap: 1px; font-size: 12px; }
.s-palette i { height: 30px; margin-bottom: 4px; box-shadow: inset 0 0 0 1px var(--rule-soft); }
.s-palette b { font-weight: 720; }
.s-palette span { color: var(--ink-2); font-size: 11.5px; }

/* família */
.s-family { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 10px 4px; }
.s-piece { display: grid; justify-items: center; font-size: 12.5px; font-weight: 720; text-align: center; }
.model__body { transform-origin: 32px 52px; transition: transform 160ms var(--ease-out); }
.model__shadow { transform-box: fill-box; transform-origin: center; transition: transform 160ms var(--ease-out), opacity 160ms ease; }
.s-piece:hover .model__body { transform: translateY(-6px) scale(1.06); }
.s-piece:hover .model__shadow { opacity: .5; transform: scale(1.3); }

/* movimento */
.s-stage {
  position: relative; display: flex; align-items: flex-start; justify-content: center; gap: 0;
  height: 142px; padding-top: 12px;
  background-image: linear-gradient(rgb(39 43 140 / .1) 1px, transparent 1px), linear-gradient(90deg, rgb(39 43 140 / .1) 1px, transparent 1px);
  background-size: 20px 20px;
}
.s-token { display: grid; justify-items: center; flex: none; width: 96px; font-size: 13px; font-weight: 760; }
.s-token span { margin-top: -2px; }
.s-run { position: relative; flex: 0 1 220px; height: 68px; }
.s-run .s-track { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.s-wire { fill: none; stroke: var(--ink); stroke-width: 1.5; stroke-linecap: round; stroke-dasharray: 1; }
.s-arrow { position: absolute; top: 28px; right: -1px; width: 9px; height: 10px; overflow: visible; }
.s-arrow path { fill: none; stroke: var(--ink); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.s-packet { position: absolute; top: 33px; left: 0; width: 11px; height: 11px; margin: -5.5px; border: 1.4px solid var(--paper-hi); border-radius: 50%; background: var(--read); opacity: 0; }
.s-stamp { position: absolute; right: 10px; bottom: 4px; width: 124px; color: var(--stamp-ok); opacity: .92; transform: rotate(-6deg); }
.s-stamp svg { display: block; width: 100%; overflow: visible; }
.s-stamp text { fill: currentColor; font-weight: 900; font-size: 25px; letter-spacing: .055em; }

.s-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.s-btn {
  padding: 6px 12px; border: 1px solid var(--rule); border-radius: 3px; background: var(--paper-hi); color: var(--ink);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .9), 0 1px 0 rgb(var(--shade) / .16), 0 2px 5px rgb(var(--shade) / .1);
  font: inherit; font-weight: 620; cursor: pointer;
  transition: transform 160ms var(--ease-out), opacity 160ms ease, box-shadow 160ms ease;
}
.s-btn:active { opacity: .88; transform: scale(.965); }
.s-btn--main {
  height: 38px; padding: 0 16px; border-color: var(--ink-lo); color: #fff; font-size: 15px; font-weight: 680;
  background: linear-gradient(180deg, var(--ink-hi), var(--ink) 56%, var(--ink-lo));
  box-shadow: inset 0 1px 0 rgb(255 255 255 / .26), inset 0 -1px 0 rgb(0 0 0 / .2), 0 1px 2px rgb(var(--shade) / .35), 0 5px 12px rgb(var(--shade) / .26);
}
.s-btn--main:active { opacity: 1; transform: scale(.97) translateY(1px); box-shadow: inset 0 1px 2px rgb(0 0 0 / .3), 0 1px 1px rgb(var(--shade) / .3); }
.s-btn:focus-visible, .s-switch input:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.s-switch { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font-size: 12.5px; font-weight: 580; cursor: pointer; }
.s-switch input { width: 15px; height: 15px; margin: 0; accent-color: var(--ink); }

/* os quatro movimentos: partem de um estado inicial e chegam no normal do elemento */
@keyframes s-land { from { opacity: 0; transform: translateY(-14px) scale(1.1); } }
@keyframes s-draw { from { stroke-dashoffset: 1; } }
@keyframes s-fade { from { opacity: 0; } }
@keyframes s-thump { from { opacity: 0; transform: rotate(-6deg) scale(1.9); } }
@keyframes s-go { 0% { left: 0; opacity: 1; } 92% { opacity: 1; } 100% { left: 100%; opacity: 0; } }
.s-token.is-on { animation: s-land 300ms var(--spring) backwards; }
.s-run.is-on .s-wire { animation: s-draw 320ms var(--ease-out) backwards; }
.s-run.is-on .s-arrow { animation: s-fade 140ms 240ms backwards; }
.s-stamp.is-on { animation: s-thump 300ms cubic-bezier(.2, 1.5, .4, 1) backwards; }
.s-run.is-live .s-packet { animation: s-go 900ms linear both; }
.s-run.is-live .s-packet + .s-packet { animation-delay: 260ms; }
.s-run.is-live .s-packet + .s-packet + .s-packet { animation-delay: 520ms; }

.s.reduce-motion *, .s.reduce-motion *::before { animation: none !important; transition: none !important; }
.s.reduce-motion .s-btn:active { transform: none !important; }
@media (prefers-reduced-motion: reduce) { .s * { animation: none !important; transition: none !important; } }

@media (max-width: 520px) {
  .s-id { grid-template-columns: minmax(0, 1fr); }
  .s-hero { grid-row: auto; grid-column: 1; max-width: 300px; }
  .s-brand { font-size: 30px; }
  .s-stage { height: 156px; }
  .s-stamp { width: 104px; right: 6px; bottom: 2px; }
  .s-switch { margin-left: 0; }
}

${artCss}
</style>
</head>
<body>
<div class="s" id="amostra">
  ${defs}

  <section class="s-box s-id">
    <div>
      <p class="s-brand"><span>Drawn</span> <span>to</span> <span>Scale</span></p>
      <p class="s-line">Maquete branca sobre a prancha. O desenho é plano; só o que dá pra pegar tem volume.</p>
      <p class="s-voice">A letra do revisor, a lápis vermelho.</p>
    </div>
    <div class="s-hero">${hero}</div>
    <ul class="s-palette">
      ${chip('Papel', '#eceef6', '#ECEEF6')}
      ${chip('Tinta', '#272b8c', '#272B8C')}
      ${chip('Mesa', 'linear-gradient(160deg,#e2e5f2,#ccd1e8)', '#CCD1E8')}
      ${chip('Maquete', 'linear-gradient(90deg,#fcfcff 0 34%,#dde0f3 34% 67%,#b1b6e1 67%)', 'três tons')}
      ${chip('Lápis', '#c4261f', '#C4261F')}
      ${chip('Carimbo', '#17694b', '#17694B')}
    </ul>
  </section>

  <section class="s-box">
    <h2>As peças</h2>
    <ul class="s-family">${family}</ul>
  </section>

  <section class="s-box">
    <h2>O movimento</h2>
    <div class="s-stage">
      <div class="s-token" id="s-token">${server_}<span>${pt.pieceName({ kind: 'server', tag: 'A' })}</span></div>
      <div class="s-run" id="s-run">
        <svg class="s-track" viewBox="0 0 100 68" preserveAspectRatio="none" aria-hidden="true"><path class="s-wire" d="M0 33H100" pathLength="1"/></svg>
        <svg class="s-arrow" viewBox="0 0 9 10" aria-hidden="true"><path d="M1 1l7 4-7 4"/></svg>
        <i class="s-packet"></i><i class="s-packet"></i><i class="s-packet"></i>
      </div>
      <div class="s-token">${db}<span>${pt.pieceName({ kind: 'db', tag: '' })}</span></div>
      <div class="s-stamp" id="s-stamp" aria-hidden="true">
        <svg viewBox="0 0 190 76">
          <rect x="3" y="3" width="184" height="70" rx="7" fill="none" stroke="currentColor" stroke-width="4"/>
          <rect x="9.5" y="9.5" width="171" height="57" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <text x="95" y="47" text-anchor="middle">APROVADO</text>
        </svg>
      </div>
    </div>
    <div class="s-actions">
      <button type="button" class="s-btn s-btn--main" data-go="live">Rodar ensaio</button>
      <button type="button" class="s-btn" data-go="token">Pousar peça</button>
      <button type="button" class="s-btn" data-go="wire">Ligar fio</button>
      <button type="button" class="s-btn" data-go="stamp">Bater carimbo</button>
      <label class="s-switch"><input type="checkbox" id="s-reduce"> Reduzir movimento</label>
    </div>
  </section>
</div>
<script>
(() => {
  const el = (id) => document.getElementById(id)
  // Tira e põe a classe de novo, pra a animação recomeçar do início.
  const replay = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls) }
  const go = {
    token: () => replay(el('s-token'), 'is-on'),
    wire: () => replay(el('s-run'), 'is-on'),
    stamp: () => replay(el('s-stamp'), 'is-on'),
    live: () => replay(el('s-run'), 'is-live'),
  }
  for (const button of document.querySelectorAll('[data-go]')) button.addEventListener('click', () => go[button.dataset.go]())
  el('s-reduce').addEventListener('change', (e) => el('amostra').classList.toggle('reduce-motion', e.target.checked))
})()
</script>
</body>
</html>
`

const out = join(here, 'amostra.html')
writeFileSync(out, html)
console.log(`${out} (${Math.round(html.length / 1024)} KB)`)
