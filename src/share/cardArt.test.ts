import { writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KIND_ORDER } from '../game/catalog.ts'
import { SHEETS } from '../game/levels.ts'
import { solve } from '../game/solutions.ts'
import { Model } from '../ui/art.tsx'
import { CARD_ART } from './cardArt.ts'
import { MODELS_SVG } from './models.gen.ts'

/** O miolo do SVG de uma peça, como o jogo desenha. */
const inner = (markup: string) => markup.slice(markup.indexOf('>') + 1, markup.lastIndexOf('</svg>'))

describe('a arte da imagem do resultado', () => {
  it('é a mesma arte das peças do jogo', () => {
    const now = Object.fromEntries(KIND_ORDER.map((kind) => [kind, inner(renderToStaticMarkup(createElement(Model, { kind, size: 64 })))]))
    // Rode `CARD_ART=1 npx vitest run src/share/cardArt.test.ts` pra gerar de novo.
    if (process.env.CARD_ART) {
      const body = KIND_ORDER.map((kind) => `  ${kind}: ${JSON.stringify(now[kind])},`).join('\n')
      const head = readHead()
      writeFileSync(new URL('./models.gen.ts', import.meta.url), `${head}export const MODELS_SVG: Record<PieceKind, string> = {\n${body}\n}\n`)
      return
    }
    expect(MODELS_SVG, 'a arte do jogo mudou: rode CARD_ART=1 npx vitest run src/share/cardArt.test.ts').toEqual(now)
  })

  it('toda prancha tem uma peça, e é uma peça que a resposta dela usa', () => {
    for (const level of SHEETS) {
      const kind = CARD_ART[level.id]
      expect(kind, level.id).toBeDefined()
      expect(solve(level).nodes.some((n) => n.kind === kind), `${level.id}: ${kind}`).toBe(true)
    }
  })
})

/** O cabeçalho do arquivo gerado, guardado como está. */
function readHead(): string {
  return `import type { PieceKind } from '../engine/types.ts'

/**
 * A arte de cada peça (o \`Model\` de ui/art.tsx) já desenhada em SVG, pro servidor montar a
 * imagem do resultado sem React. Gerado: \`cardArt.test.ts\` confere que bate com a arte do
 * jogo e diz como gerar de novo quando ela muda. Não edite à mão.
 */
`
}
