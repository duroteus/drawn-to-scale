import { join } from 'node:path'
import { ADVANCED, CASES, LEVELS } from '../src/game/levels.ts'
import { pathOf } from '../src/game/paths.ts'
import { en } from '../src/i18n/en.ts'
import { pt } from '../src/i18n/pt.ts'
import type { Messages } from '../src/i18n/types.ts'
import { SITE } from '../src/links.ts'
import { CARD_ART } from '../src/share/cardArt.ts'
import { MODELS_SVG } from '../src/share/models.gen.ts'
import { RESULT_ROOT, medalIn, readResult, resultPath } from '../src/share/result.ts'
import type { SharedResult } from '../src/share/result.ts'

/**
 * A imagem do resultado compartilhado e a página do link que mostra ela.
 *
 * - GET /r/<prancha>?l=…&c=…&s=…&v=… (reescrito pra /api/result): a página que o LinkedIn e o
 *   WhatsApp leem pra montar o cartão. Quem abre de verdade vai pra prancha, do zero.
 * - GET /api/card?id=<prancha>&l=…: a imagem do cartão, 1200×630.
 *
 * A imagem não mostra o desenho: só a peça que a prancha ensina, o carimbo, a medalha, os
 * números e as duas marcas d'água (o endereço do jogo e o nome da prancha).
 */

const MESSAGES: Record<SharedResult['locale'], Messages> = { pt, en }

/** As cores da folha (ver src/styles/tokens.css), já resolvidas: o desenhista de SVG não lê variáveis. */
const C = {
  paper: '#eceef6',
  ink: '#272b8c',
  ink2: '#5357a6',
  ok: '#17694b',
  pencil: '#c4261f',
  top: '#fcfcff',
  left: '#dde0f3',
  right: '#b1b6e1',
  accent: '#22a077',
  medal: { gold: ['#b8891c', '#f3e3b0'], silver: ['#7d8296', '#e4e6ee'], bronze: ['#9a5b2e', '#efd3bd'] },
} as const

/** Os estilos da arte das peças (ver src/styles/art.css), com as cores no lugar das variáveis. */
const ART_CSS = `
.model__shadow{fill:${C.ink};fill-opacity:.16}
.m-body{fill:url(#luz);stroke:${C.ink};stroke-width:1.4;stroke-linejoin:round}
.m-top{fill:${C.top}}
ellipse.m-top,circle.m-top,polygon{stroke:${C.ink};stroke-width:1.4;stroke-linejoin:round}
.m-left{fill:${C.left}}
.m-right{fill:${C.right}}
.m-outline{fill:none;stroke:${C.ink};stroke-width:1.4}
.m-shade{fill:${C.right};opacity:.85}
.m-ink{fill:none;stroke:${C.ink};stroke-width:1.15;stroke-linecap:round;stroke-linejoin:round}
.m-ink--bold{stroke-width:1.5}
.m-fill{fill:${C.ink}}
.m-led{fill:${C.accent}}
.m-ghost{fill:none;stroke:${C.ink};stroke-width:1.2;stroke-dasharray:2.6 2.3;opacity:.65}`

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** O que a imagem e a página dizem de um resultado, no idioma dele. */
export function wordsOf(result: SharedResult) {
  const t = MESSAGES[result.locale]
  const { level } = result
  const place =
    level.kind === 'case'
      ? t.notes.stage(level.number, CASES[level.case].length)
      : level.kind === 'advanced'
        ? t.notes.advanced(level.number, ADVANCED.length)
        : t.notes.sheet(level.number, LEVELS.length, level.tier)
  const sheet = level.kind === 'case' ? t.cases[level.case].title : t.levels[level.id].title
  const step = level.kind === 'case' ? t.levels[level.id].title : null
  const medal = medalIn(result)
  return {
    t,
    place,
    sheet,
    step,
    medal,
    // Na linha da medalha: o nome dela, ou a nota no modo avançado.
    badge: result.points !== null ? `${t.score.name}: ${t.format.number(result.points)}` : medal ? t.medals.name[medal] : null,
    lines: [t.share.card.served(t.format.rate(result.success)), t.share.card.perMonth(t.format.money(result.cost))],
  }
}

/** A medalha desenhada à mão (ver src/ui/Medal.tsx), no metal dela. */
function medalSvg(medal: keyof typeof C.medal): string {
  const [line, fill] = C.medal[medal]
  const marks = [medal !== 'bronze' ? 'M8.3 4.2l1.6-.3' : '', medal === 'gold' ? 'M14.2 3.9l1.6.3' : '', 'M11.2 2.9h1.7'].filter(Boolean)
  return `<g transform="scale(2.2)" fill="none" stroke="${line}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
<path d="M7.4 2.6c1 2.6 2 4.6 3.2 6.6M16.7 2.5c-1 2.7-2 4.7-3.3 6.7"/>
<path d="M12.1 9.3c3.4-.1 5.6 2.4 5.5 5.6-.1 3.3-2.6 5.7-5.7 5.6-3.2-.1-5.5-2.5-5.4-5.7.1-3.1 2.4-5.4 5.6-5.5Z" fill="${fill}"/>
<path d="M12 12.1l.9 1.9 2 .2-1.5 1.3.5 2-1.9-1.1-1.8 1.1.4-2-1.5-1.3 2-.2Z"/>
${marks.map((d) => `<path d="${d}"/>`).join('')}
</g>`
}

/** A imagem do cartão, em SVG. As letras são as de server/fonts, pelo nome de família. */
export function cardSvg(result: SharedResult): string {
  const { t, place, sheet, step, medal, badge, lines } = wordsOf(result)
  const grid: string[] = []
  for (let x = 0; x <= 1200; x += 25) grid.push(`<path d="M${x} 0V630" stroke="${C.ink}" stroke-opacity="${x % 100 ? 0.06 : 0.12}"/>`)
  for (let y = 0; y <= 630; y += 25) grid.push(`<path d="M0 ${y}H1200" stroke="${C.ink}" stroke-opacity="${y % 100 ? 0.06 : 0.12}"/>`)
  // Sem a etapa embaixo do nome (pranchas que não são de entrevista), o carimbo e os números sobem.
  const lift = step ? 0 : 40
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
<linearGradient id="luz" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${C.top}"/><stop offset=".42" stop-color="${C.left}"/><stop offset="1" stop-color="${C.right}"/></linearGradient>
<filter id="wear"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="3" seed="7" result="noise"/><feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 4.2" result="holes"/><feComposite in="SourceGraphic" in2="holes" operator="in"/></filter>
<style>${ART_CSS}</style>
</defs>
<rect width="1200" height="630" fill="${C.paper}"/>
${grid.join('')}
<path d="M40 64V40H64M1136 40H1160V64M1160 566V590H1136M64 590H40V566" fill="none" stroke="${C.ink}" stroke-width="2"/>
<svg x="90" y="105" width="380" height="380" viewBox="0 0 64 64" overflow="visible">${MODELS_SVG[CARD_ART[result.level.id]]}</svg>
<g font-family="Recursive Sans" fill="${C.ink}">
<text x="600" y="118" font-size="24" font-weight="600" fill="${C.ink2}">${esc(place)}</text>
<text x="600" y="176" font-size="${sheet.length > 22 ? 44 : 54}" font-weight="800">${esc(sheet)}</text>
${step ? `<text x="600" y="220" font-size="${step.length > 32 ? 26 : 30}" font-weight="600">${esc(step)}</text>` : ''}
</g>
<g transform="translate(604 ${258 - lift}) rotate(-4 140 50) scale(0.86)" filter="url(#wear)">
<rect x="3" y="3" width="314" height="112" rx="10" fill="none" stroke="${C.ok}" stroke-width="6"/>
<rect x="13" y="13" width="294" height="92" rx="6" fill="none" stroke="${C.ok}" stroke-width="2"/>
<text x="160" y="70" text-anchor="middle" font-family="Recursive Sans" font-weight="900" font-size="44" letter-spacing="2.4" fill="${C.ok}">${esc(t.notes.stampWord(true))}</text>
<text x="160" y="96" text-anchor="middle" font-family="Recursive Sans" font-weight="600" font-size="17" fill="${C.ok}">${esc(t.notes.revision(result.revision))}</text>
</g>
<g transform="translate(600 ${392 - lift})" font-family="Recursive Sans" fill="${C.ink}">
${medal ? medalSvg(medal) : ''}
${badge ? `<text x="${medal ? 66 : 0}" y="38" font-weight="800" font-size="32">${esc(badge)}</text>` : ''}
${lines.map((line, i) => `<text x="0" y="${86 + i * 36}" font-weight="600" font-size="26">${esc(line)}</text>`).join('')}
</g>
<text x="72" y="566" font-family="Recursive Pencil" font-size="28" fill="${C.pencil}">${esc(SITE.replace(/^https:\/\/(www\.)?/, ''))}</text>
<text x="1128" y="566" text-anchor="end" font-family="Recursive Pencil" font-size="22" fill="${C.pencil}">${esc(sheet)}</text>
</svg>`
}

const FONTS = ['recursive-pencil', 'recursive-sans-600', 'recursive-sans-800', 'recursive-sans-900'].map((name) => join(process.cwd(), 'server', 'fonts', `${name}.ttf`))

/** A imagem do cartão, em PNG. O desenhista só é carregado aqui: o resto da API não precisa dele. */
export async function cardPng(result: SharedResult): Promise<Uint8Array> {
  const { Resvg } = await import('@resvg/resvg-js')
  const resvg = new Resvg(cardSvg(result), { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'Recursive Sans' } })
  return resvg.render().asPng()
}

/**
 * A página do link: o cartão pros robôs do LinkedIn e do WhatsApp, e a prancha pra quem abre.
 * Quem leva pra prancha é o script, que os robôs não rodam. Sem link canônico e sem
 * redirecionamento no cabeçalho: com eles, o robô poderia ir pra página da prancha e
 * mostrar a imagem de lá.
 */
export function resultPage(result: SharedResult): string {
  const { t, sheet } = wordsOf(result)
  const image = `${SITE}/api/card?${new URL(resultPath(result), SITE).searchParams}&id=${encodeURIComponent(result.level.id)}`
  const target = SITE + pathOf(result.level)
  const meta = {
    'og:type': 'website',
    'og:site_name': 'Drawn to Scale',
    'og:title': t.share.card.title(sheet),
    'og:description': t.share.card.description,
    'og:url': SITE + resultPath(result),
    'og:image': image,
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:locale': result.locale === 'pt' ? 'pt_BR' : 'en_US',
  }
  return `<!doctype html>
<html lang="${result.locale === 'pt' ? 'pt-BR' : 'en'}">
<head>
<meta charset="utf-8">
<title>${esc(t.share.card.title(sheet))}</title>
${Object.entries(meta)
  .map(([key, value]) => `<meta property="${key}" content="${esc(value)}">`)
  .join('\n')}
<meta name="twitter:card" content="summary_large_image">
</head>
<body>
<a href="${esc(target)}">${esc(sheet)}</a>
<script>location.replace(${JSON.stringify(target)})</script>
</body>
</html>`
}

/** Cache longo: o mesmo link dá sempre a mesma imagem. */
const CACHED = 'public, max-age=86400, s-maxage=31536000, immutable'

/**
 * As duas rotas. `null` se o caminho não é delas. A página chega de dois jeitos: pelo endereço
 * do link (/r/feed-3), que é o que a função da Vercel recebe mesmo depois da reescrita, ou
 * por /api/result?id=feed-3.
 */
export async function card(req: Request, path: string): Promise<Response | null> {
  const page = path === '/api/result' || path.startsWith(RESULT_ROOT)
  if (path !== '/api/card' && !page) return null
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 })
  const query = new URL(req.url).searchParams
  const id = path.startsWith(RESULT_ROOT) ? decodeURIComponent(path.slice(RESULT_ROOT.length)) : (query.get('id') ?? '')
  const result = readResult(id, query)
  if (!result) return page ? Response.redirect(SITE, 302) : new Response('not found', { status: 404 })
  if (page) return new Response(resultPage(result), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': CACHED } })
  return new Response(await cardPng(result), { headers: { 'content-type': 'image/png', 'cache-control': CACHED } })
}
