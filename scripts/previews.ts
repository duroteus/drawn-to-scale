import type { Plugin } from 'vite'
import { ADDRESSED, pathOf } from '../src/game/paths.ts'
import type { GameLevel } from '../src/game/levels.ts'
import { pt } from '../src/i18n/pt.ts'
import { SITE } from '../src/links.ts'

/**
 * Uma cópia da página por prancha, em /p/<prancha>, igual à principal menos na prévia do
 * link. WhatsApp e LinkedIn não rodam o jogo pra montar a prévia: só leem o HTML.
 */
export function previews(): Plugin {
  return {
    name: 'drawn-previews',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const page = bundle['index.html']
        if (page?.type !== 'asset') throw new Error('o index.html não está no pacote')
        const html = String(typeof page.source === 'string' ? page.source : new TextDecoder().decode(page.source))
        for (const level of ADDRESSED) {
          this.emitFile({ type: 'asset', fileName: `${pathOf(level).slice(1)}/index.html`, source: previewOf(html, level) })
        }
      },
    },
  }
}

export function previewOf(html: string, level: GameLevel): string {
  const words = level.kind === 'case' ? { title: pt.cases[level.case].title, ask: pt.levels[level.id].ask } : pt.levels[level.id]
  const tags = {
    'og:title': `${words.title}: um desafio do Drawn to Scale`,
    'og:description': `${words.ask} Monte a arquitetura com peças e veja se ela aguenta. De graça, no navegador.`,
    'og:url': SITE + pathOf(level),
  }
  return Object.entries(tags).reduce((page, [name, value]) => {
    const tag = new RegExp(`(<meta property="${name}" content=")[^"]*(")`)
    if (!tag.test(page)) throw new Error(`falta a etiqueta ${name} no index.html`)
    return page.replace(tag, (_, before: string, after: string) => before + escape(value) + after)
  }, html)
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
