import { describe, expect, it } from 'vitest'
import { SHEETS } from '../src/game/levels.ts'
import { card, cardSvg, resultPage } from './card.ts'
import { readResult } from '../src/share/result.ts'

const SITE = 'https://www.drawntoscale.dev'
const get = (path: string) => card(new Request(SITE + path), new URL(SITE + path).pathname)
const feed = readResult('feed-3', new URLSearchParams('l=pt&c=1490&s=967&v=1'))!

describe('a imagem do resultado', () => {
  it('sai em PNG, com cache longo', async () => {
    const res = (await get('/api/card?id=feed-3&l=pt&c=1490&s=967&v=1'))!
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('cache-control')).toContain('immutable')
    const png = new Uint8Array(await res.arrayBuffer())
    expect([...png.slice(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG')
  })

  it('não desenha resultado impossível', async () => {
    expect((await get('/api/card?id=feed-3&l=pt&c=99999&s=967&v=1'))!.status).toBe(404)
  })

  it('tem as duas marcas, o carimbo e os números, no idioma do link', () => {
    const svg = cardSvg(feed)
    expect(svg).toContain('drawntoscale.dev')
    expect(svg).toContain('Feed de rede social')
    expect(svg).toContain('APROVADO')
    expect(svg).toContain('96,7% dos pedidos atendidos')
    expect(svg).toContain('R$ 1.490 por mês')
    const english = cardSvg({ ...feed, locale: 'en' })
    expect(english).toContain('Social feed')
    expect(english).toContain('96.7% of requests served')
  })

  it('não mostra o desenho: só a peça que a prancha ensina', () => {
    // Uma peça só, desenhada uma vez.
    expect(cardSvg(feed).match(/viewBox="0 0 64 64"/g)).toHaveLength(1)
  })

  it('sai em toda prancha, nos dois idiomas, sem texto faltando', () => {
    for (const level of SHEETS) {
      for (const l of ['pt', 'en']) {
        const n = level.kind === 'advanced' ? '&n=300' : ''
        const result = readResult(level.id, new URLSearchParams(`l=${l}&c=0&s=1000&v=1${n}`))
        expect(result, level.id).not.toBeNull()
        expect(cardSvg(result!), `${level.id} ${l}`).not.toMatch(/undefined|NaN|null|\[object/)
      }
    }
  })
})

describe('a página do link', () => {
  it('dá ao cartão a imagem do resultado, e leva quem abre pra prancha do zero', async () => {
    const res = (await get('/api/result?id=feed-3&l=pt&c=1490&s=967&v=1'))!
    const html = await res.text()
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(html).toContain('<meta property="og:image" content="https://www.drawntoscale.dev/api/card?')
    expect(html).toContain('id=feed-3')
    expect(html).toContain('location.replace("https://www.drawntoscale.dev/p/feed")')
    // Sem link canônico nem redirecionamento no cabeçalho: o robô ficaria com o cartão da prancha.
    expect(html).not.toMatch(/rel="canonical"|http-equiv="refresh"/)
  })

  it('responde também pelo endereço do link, que é o que a Vercel entrega depois da reescrita', async () => {
    const html = await (await get('/r/feed-3?l=pt&c=1490&s=967&v=1'))!.text()
    expect(html).toContain('<meta property="og:image" content="https://www.drawntoscale.dev/api/card?')
    expect((await get('/r/nao-existe?l=pt&c=1&s=1&v=1'))!.status).toBe(302)
  })

  it('link quebrado vai pro jogo', async () => {
    const res = (await get('/api/result?id=nao-existe&l=pt&c=1&s=1&v=1'))!
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(`${SITE}/`)
  })

  it('não é das rotas dela', async () => {
    expect(await get('/api/level?id=feed-1')).toBeNull()
  })

  it('o título muda com o idioma', () => {
    expect(resultPage({ ...feed, locale: 'en' })).toContain('<title>Social feed: passed in Drawn to Scale</title>')
  })
})
