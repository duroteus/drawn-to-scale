import { describe, expect, it } from 'vitest'
import { grouped, runTest, unhelpful } from '../engine/evaluate.ts'
import { CAN_CALL, SIZABLE, SIZES, specOf } from '../engine/pieces.ts'
import type { Cause, Design, FailReason, Load, Loss, PieceKind, PieceNode, Refill, ReqKind, Requirement, SimEvent } from '../engine/types.ts'
import { KIND_ORDER } from '../game/catalog.ts'
import { ADVANCED, CASES, CASE_IDS, ESTIMATES, LEVELS, SHEETS, TIERS, levelById } from '../game/levels.ts'
import { scopeOf } from '../game/scope.ts'
import type { Reach, Scope } from '../game/scope.ts'
import { solve } from '../game/solutions.ts'
import { LOCALES } from './detect.ts'
import type { Locale } from './detect.ts'
import { en, whyNot as whyNotEn } from './en.ts'
import { pt, whyNot as whyNotPt } from './pt.ts'
import { wordsOf } from './index.ts'
import { PIECE_STATES, SLOT_MS, pairKey, parseEstimate } from './shared.ts'
import type { Messages, Notice } from './types.ts'

/**
 * O compilador já garante que os dois idiomas têm as mesmas chaves. Estes testes
 * cuidam do que ele não vê: texto vazio, texto esquecido sem traduzir, lista com
 * tamanho diferente, e frase que sai quebrada com os dados de um ensaio de verdade.
 */

const ALL: Record<Locale, Messages> = { pt, en }

describe('estimativas das entrevistas', () => {
  it('lê os milhares e as casas decimais no idioma da folha', () => {
    expect(parseEstimate('2.400,5', 'pt')).toBe(2400.5)
    expect(parseEstimate('2,400.5', 'en')).toBe(2400.5)
    expect(parseEstimate('2.400', 'pt')).toBe(2400)
    expect(parseEstimate('2.400', 'en')).toBe(2.4)
  })

  it('aceita a tecla decimal de outro idioma sem multiplicar a resposta por dez', () => {
    expect(parseEstimate('30.5', 'pt')).toBe(30.5)
    expect(parseEstimate('30,5', 'en')).toBe(30.5)
  })

  it('não corrige um campo vazio ou um número malformado', () => {
    for (const text of ['', ' ', '1..2', '1,,2', '2 GB', '0x50']) {
      for (const locale of LOCALES) expect(parseEstimate(text, locale)).toBeNaN()
    }
  })
})

const piece = (kind: PieceKind, tag = ''): PieceNode => ({ id: `${kind}-${tag || 1}`, kind, tag, x: 0, y: 0 })

/** Uma folha com uma peça de cada tipo, na ordem de KIND_ORDER, e a fila ligada num worker. */
const everything: Design = {
  nodes: KIND_ORDER.map((kind) => piece(kind, kind === 'server' || kind === 'worker' ? 'A' : '')),
  wires: [{ id: 'queue-1>worker-A', from: 'queue-1', to: 'worker-A' }],
}
const at = (kind: PieceKind) => KIND_ORDER.indexOf(kind)

/** Uma prancha de mentira: tudo no mesmo lugar (`reach`), mandando os tipos de pedido dados. */
const scope = (reach: Reach, ...sent: string[]): Scope => ({ has: () => reach, sends: (kind) => sent.includes(kind), machines: false, flooded: false, room: () => true })
/** A mesma coisa numa prancha do modo avançado. */
const machines = (reach: Reach, ...sent: string[]): Scope => ({ ...scope(reach, ...sent), machines: true })
const SCOPES: Scope[] = [
  scope('here', 'read', 'write', 'static', 'job'),
  scope('later', 'read', 'write', 'static', 'job'),
  scope('never'),
  scope('later'),
  machines('here', 'read', 'write', 'static', 'job'),
  { ...scope('later', 'read'), flooded: true },
]

/** Um servidor médio com banco, réplica, fila e worker, pra ver a dica mudar conforme as ligações. */
const hinted = (() => {
  const server: PieceNode = { ...piece('server', 'A'), size: 2 }
  const [db, replica, queue, worker] = [piece('db'), piece('replica'), piece('queue'), piece('worker', 'A')]
  const nodes = [piece('client'), server, db, replica, queue, worker]
  const wire = (from: PieceNode, to: PieceNode) => ({ id: `${from.id}>${to.id}`, from: from.id, to: to.id })
  const sheet = (...wires: [PieceNode, PieceNode][]): Design => ({ nodes, wires: wires.map(([a, b]) => wire(a, b)) })
  return {
    alone: sheet([server, db]),
    failover: sheet([server, db], [server, replica], [db, replica]),
    onlyReplica: sheet([server, replica], [db, replica]),
    pulled: sheet([queue, worker]),
    // O worker ligado só na réplica: antes de ela assumir, ele não tem onde gravar.
    replicaOnly: sheet([server, db], [server, replica], [db, replica], [queue, worker], [worker, replica]),
    // O banco tem réplica pra assumir, mas nem o servidor nem o worker estão ligados nela.
    strangers: sheet([server, db], [db, replica], [queue, worker], [worker, db]),
    // O worker ligado no banco e na réplica que assume.
    backed: sheet([server, db], [server, replica], [db, replica], [queue, worker], [worker, db], [worker, replica]),
  }
})()

/** O que chegou num banco cheio: quantos pedidos de cada tipo, do maior pro menor, como o motor entrega. */
const loaded = (...parts: [Load, number][]): NonNullable<Cause['load']> => ({ of: parts.reduce((sum, [, count]) => sum + count, 0), parts: parts.map(([kind, count]) => ({ kind, count })) })

/** Todos os textos soltos de um idioma, com o caminho de cada um. Funções ficam de fora. */
function* strings(value: unknown, path = ''): Generator<[string, string]> {
  if (typeof value === 'string') yield [path, value]
  else if (Array.isArray(value)) for (const [i, item] of value.entries()) yield* strings(item, `${path}[${i}]`)
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) yield* strings(item, path ? `${path}.${key}` : key)
  }
}

/**
 * O formato de um valor: tipos e tamanhos, sem o conteúdo. O gênero dos pedidos (`female`)
 * só existe em português, então fica de fora da comparação.
 */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (k === 'female' ? [] : [[k, shape(v)]])))
  }
  return typeof value
}

/** Uma frase pronta pra aparecer na tela: tem conteúdo e nenhum dado faltando no meio. */
function sound(text: string, where: string): void {
  expect(text.trim(), where).not.toBe('')
  expect(text, where).not.toMatch(/undefined|NaN|null|\[object/)
  expect(text, where).not.toMatch(/\s{2,}|^\s|\s$/)
}

// Listas completas: se o motor ganhar um motivo de falha ou um evento novo, o compilador reclama aqui.
const REASONS: Record<FailReason, true> = {
  'no-entry': true,
  down: true,
  overload: true,
  memory: true,
  fault: true,
  limited: true,
  'breaker-open': true,
  'breaker-timeout': true,
  'no-partner': true,
  'no-db': true,
  'db-down': true,
  'lb-empty': true,
  'lb-no-healthy': true,
  'cdn-no-origin': true,
  'replica-empty': true,
  'replica-readonly': true,
  'queue-full': true,
  'no-handler': true,
  timeout: true,
  'no-answer': true,
  'worker-no-db': true,
  'job-stuck': true,
}
const reasons = Object.keys(REASONS) as FailReason[]

/** Respostas que passaram do tempo, na peça que mais segurou elas. */
const late = (node: number, count: number, ...kinds: ReqKind[]): Cause => ({ reason: 'late', node, count, job: false, req: { type: 'p95', max: 2500, ...(kinds.length ? { kinds } : {}) } })

/** Respostas que saíram de cópia vencida. */
const expired = (node: number, count: number): Cause => ({ reason: 'old', node, count, job: false })

/** Tudo o que o laudo pode contar sobre uma peça. */
const causesAt = (node: number, count: number): Cause[] => [
  ...reasons.map((reason): Cause => ({ reason, node, count, job: reason === 'job-stuck' })),
  late(node, count),
  late(node, count, 'read'),
  { ...late(node, count), spare: at('server') },
  // Onde o aplicativo tenta de novo, o laudo diz quanto se esperou, e em quantas tentativas.
  { reason: 'timeout', node, count, job: false, after: 20_000 },
  ...[1, 4].map((tries): Cause => ({ reason: 'no-answer', node, count, job: false, after: 3000, tries })),
  expired(node, count),
  ...(['again', 'same'] as const).flatMap((kind) => [1, 12].flatMap((n) => [{}, { short: true as const }].map((more): Cause => ({ ...late(node, count), waste: { kind, count: n, of: 12, ...more } })))),
]

const EVENTS: Record<SimEvent['code'], SimEvent[]> = {
  phase: [{ t: 0, tone: 'info', code: 'phase', index: 0 }],
  'first-ok': [{ t: 600, tone: 'good', code: 'first-ok' }],
  fail: reasons.flatMap((reason) => KIND_ORDER.map((_, node): SimEvent => ({ t: 1000, tone: 'bad', code: 'fail', reason, node }))),
  crash: [{ t: 10_000, tone: 'bad', code: 'crash', node: at('server') }],
  recover: [{ t: 12_000, tone: 'good', code: 'recover', node: at('server') }],
  fault: [{ t: 12_000, tone: 'bad', code: 'fault', node: at('server') }],
  fixed: [{ t: 18_000, tone: 'good', code: 'fixed', node: at('server') }],
  lured: [{ t: 13_000, tone: 'warn', code: 'lured', node: at('lb'), to: at('server') }],
  slow: [
    { t: 10_000, tone: 'bad', code: 'slow', node: at('partner') },
    { t: 8000, tone: 'bad', code: 'slow', node: at('db'), factor: 10 },
  ],
  fast: [{ t: 18_000, tone: 'good', code: 'fast', node: at('partner') }],
  tripped: [{ t: 12_000, tone: 'warn', code: 'tripped', node: at('breaker'), of: at('partner') }],
  reset: [{ t: 19_000, tone: 'good', code: 'reset', node: at('breaker') }],
  limiting: [{ t: 9000, tone: 'good', code: 'limiting', node: at('limiter') }],
  resend: [{ t: 13_000, tone: 'warn', code: 'resend', node: at('client') }],
  flood: [{ t: 16_000, tone: 'bad', code: 'flood', node: at('db'), again: 10, of: 20 }],
  refill: (['all', 'one', 'stale'] as const).flatMap((how) => [1, 5].map((others): SimEvent => ({ t: 12_000, tone: 'info', code: 'refill', node: at('cache'), how, others }))),
  detected: [
    { t: 11_000, tone: 'info', code: 'detected', node: at('server'), by: [at('lb')] },
    { t: 11_000, tone: 'info', code: 'detected', node: at('db'), by: [at('server'), at('worker')] },
  ],
  promoted: [{ t: 14_500, tone: 'good', code: 'promoted', node: at('replica'), from: at('db') }],
  'cache-warm': [
    { t: 8000, tone: 'good', code: 'cache-warm', node: at('cache') },
    { t: 8000, tone: 'good', code: 'cache-warm', node: at('cdn') },
  ],
  backlog: [{ t: 9000, tone: 'warn', code: 'backlog', node: at('queue'), depth: 12 }],
  drained: [{ t: 20_000, tone: 'good', code: 'drained', node: at('queue') }],
  'traffic-end': [{ t: 26_000, tone: 'info', code: 'traffic-end' }],
}

describe('os dois idiomas', () => {
  it('têm a mesma forma: mesmas chaves, mesmos tipos, listas do mesmo tamanho', () => {
    expect(shape(en)).toEqual(shape(pt))
  })

  it('não têm texto vazio', () => {
    for (const code of LOCALES) for (const [path, text] of strings(ALL[code])) sound(text, `${code}: ${path}`)
  })

  it('descrevem toda peça em todo tamanho, com os números certos', () => {
    for (const code of LOCALES) {
      for (const kind of KIND_ORDER) {
        const base = ALL[code].pieces[kind].facts(specOf({ kind }))
        expect(base.length, `${code}: ${kind}`).toBe(pt.pieces[kind].facts(specOf({ kind })).length)
        for (const size of SIZES) for (const fact of ALL[code].pieces[kind].facts(specOf({ kind, size }))) sound(fact, `${code}: ${kind}`)
      }
    }
    expect(pt.pieces.server.facts(specOf({ kind: 'server', size: 4 }))[0]).toBe('Atende 12 pedidos por vez')
    expect(en.pieces.db.facts(specOf({ kind: 'db', size: 2 }))[0]).toBe('Handles 6 operations at a time')
  })

  it('descrevem as regras das escolhas com os números da prancha, só onde elas existem', () => {
    for (const level of ADVANCED) {
      for (const choice of ['retry', 'refill'] as const) {
        const [mine, theirs] = [pt[choice].facts!(level), en[choice].facts!(level)]
        expect(mine.length > 0, `${level.id}: ${choice}`).toBe(choice === 'retry' ? level.retry !== undefined : level.expires !== undefined)
        expect(theirs.length, `${level.id}: ${choice}`).toBe(mine.length)
        for (const fact of [...mine, ...theirs]) sound(fact, `${level.id}: ${choice}`)
      }
    }
    expect(pt.retry.facts!(levelById('resultado'))).toEqual([
      'O aplicativo espera 3 s pela resposta',
      'São até 4 tentativas ao todo',
      'A primeira pausa, se tiver, é de 3 s',
      'A pessoa desiste depois de 20 s',
    ])
    expect(en.retry.facts!(levelById('resultado'))).toEqual([
      'The app waits 3 s for an answer',
      'It makes up to 4 attempts in all',
      'The first pause, if any, is 3 s',
      'The person gives up after 20 s',
    ])
    expect(pt.refill.facts!(levelById('placar'))).toEqual(['Cada cópia vale por 7 s'])
    expect(en.refill.facts!(levelById('placar'))).toEqual(['Each copy is good for 7 s'])
  })

  it('narram o que se repete em frases que cabem na linha de voz, sem depender do diário', () => {
    for (const code of LOCALES) {
      for (const [id, kinds] of [['resultado', ['slow', 'resend', 'flood']], ['placar', ['refill']]] as const) {
        for (const ev of kinds.flatMap((kind) => EVENTS[kind])) {
          // O serviço de fora, que também fica lento, é de outra prancha.
          if (ev.code === 'slow' && !ev.factor) continue
          const text = ALL[code].event(ev, everything, wordsOf(ALL[code], levelById(id)))
          expect(text.length, `${code}: ${text}`).toBeLessThanOrEqual(85)
        }
      }
    }
  })

  it('têm nomes de escolha que cabem embaixo da peça, ao lado da máquina quando ela tem uma', () => {
    for (const code of LOCALES) {
      const { balance, retry, refill } = ALL[code]
      for (const name of [...Object.values(balance.short), ...Object.values(retry.short)]) expect(name.length, `${code}: ${name}`).toBeLessThanOrEqual(18)
      for (const name of Object.values(refill.short)) expect(name.length, `${code}: ${name}`).toBeLessThanOrEqual(13)
    }
  })

  it('explicam os três estados do disjuntor com os mesmos nomes que aparecem embaixo da peça', () => {
    for (const code of LOCALES) {
      const { states } = ALL[code].pieces.breaker
      const shown = ALL[code].piece.breaker
      // O jogador lê "meio aberto" embaixo da peça no ensaio e acha a mesma palavra na explicação.
      expect(PIECE_STATES.map((id) => states?.[id].name.toLowerCase()), code).toEqual([shown.closed, shown.open, shown.testing])
    }
    expect(pt.pieces.breaker.states?.open.does).toBe('com 3 falhas seguidas, desarma e devolve erro na hora por 3 s.')
    expect(pt.piece.breaker.testing).toBe('meio aberto')
    expect(en.piece.breaker.testing).toBe('half-open')
  })

  it('as contas das entrevistas trazem os dados do enunciado e o caminho de cada conta', () => {
    for (const id of CASE_IDS) {
      for (const code of LOCALES) {
        const text = ALL[code].cases[id]
        expect(text.given.length, `${code}: ${id}`).toBe(pt.cases[id].given.length)
        expect(text.given.length, `${code}: ${id}`).toBeGreaterThanOrEqual(3)
        for (const [figure, description] of text.given) {
          sound(figure, `${code}: ${id}.given`)
          sound(description, `${code}: ${id}.given`)
        }
        for (const est of ESTIMATES[id]) {
          const { how, explain, unit } = text.estimates[est.id]
          sound(how, `${code}: ${id}.${est.id}`)
          // O caminho não entrega o resultado ("90 GB"): ele só aparece depois de conferir, na explicação.
          const answer = ALL[code].format.number(est.answer >= 10 ? Math.round(est.answer) : est.answer)
          expect(how, `${code}: ${id}.${est.id}`).not.toContain(`${answer} ${unit}`)
          expect(how, `${code}: ${id}.${est.id}`).not.toMatch(/=|\bdá\b|\bis about\b/)
          expect(explain.length, `${code}: ${id}.${est.id}`).toBeGreaterThan(how.length)
        }
      }
      // O rodapé aceita de metade até o dobro: vale enquanto toda conta aceitar esse intervalo.
      for (const est of ESTIMATES[id]) expect(est.tolerance, `${id}.${est.id}`).toBe(2)
    }
    expect(pt.cases.notificacoes.given[0].join(' ')).toBe('5 milhões de avisos por dia')
    expect(pt.cases.notificacoes.estimates.sends.how).toBe('Avisos por dia ÷ segundos de um dia.')
  })

  it('não têm texto esquecido sem traduzir', () => {
    const english = new Map(strings(en))
    const same = [...strings(pt)].filter(([path, text]) => english.get(path) === text).map(([path]) => path)
    // O nome do jogo e as palavras que são iguais nas duas línguas.
    expect(same.sort()).toEqual(
      [
        'meta.title',
        'pieces.cdn.label',
        'pieces.cdn.name',
        'pieces.cache.label',
        'pieces.cache.name',
        'pieces.worker.label',
        'pieces.worker.name',
        'levels.cardapio.lesson.title',
        'levels.foto-de-pao.lesson.title',
        'sizes.2.letter',
        'cases.encurtador.estimates.storage.unit',
        // GB e TB são a mesma sigla nas duas.
        'cases.notificacoes.estimates.storage.unit',
        'cases.video.estimates.storage.unit',
        'cases.loja.estimates.photos.unit',
        // Números sem ponto nem vírgula se escrevem igual nas duas.
        'cases.feed.given[1][0]',
        'cases.feed.given[2][0]',
        'cases.api.given[3][0]',
        'tiers.tutorial.name',
        // "Check-in" é check-in nas duas.
        'advanced.embarque.requests.write.one',
        'advanced.embarque.requests.write.many',
      ].sort(),
    )
  })

  it('se apresentam com o próprio código e o próprio nome', () => {
    expect([pt.locale, pt.tag, pt.language]).toEqual(['pt', 'pt-BR', 'Português'])
    expect([en.locale, en.tag, en.language]).toEqual(['en', 'en', 'English'])
  })
})

describe('texto das pranchas', () => {
  for (const level of SHEETS) {
    it(`${level.id}: um rótulo por fase, e o mesmo tanto de dicas e parágrafos nos dois idiomas`, () => {
      for (const code of LOCALES) {
        const text = ALL[code].levels[level.id]
        expect(text.phases.length, code).toBe(level.phases.length)
        expect(text.hints.length, code).toBe(3)
        expect(text.story.length, code).toBe(pt.levels[level.id].story.length)
      }
    })
  }
})

describe('por que duas peças não se ligam', () => {
  const pairs = KIND_ORDER.flatMap((a) => KIND_ORDER.map((b): [PieceKind, PieceKind] => [a, b]))
  const blocked = pairs.filter(([a, b]) => !CAN_CALL[a].includes(b) && !CAN_CALL[b].includes(a))

  it('os dois idiomas explicam os mesmos pares', () => {
    expect(Object.keys(whyNotEn).sort()).toEqual(Object.keys(whyNotPt).sort())
  })

  it('só há explicação pra par que de fato não se liga', () => {
    const real = new Set(blocked.map(([a, b]) => pairKey(a, b)))
    for (const key of Object.keys(whyNotPt)) expect(real.has(key), key).toBe(true)
  })

  it('todo par recusado tem uma frase, explicada ou genérica', () => {
    for (const code of LOCALES) {
      for (const [a, b] of blocked) {
        const text = ALL[code].notice({ type: 'wire-refused', why: { code: 'pair', a, b } })
        sound(text, `${code}: ${a} × ${b}`)
        // Onde há explicação, ela é a mesma não importa de qual peça o jogador arrasta.
        if (pairKey(a, b) in whyNotPt) {
          expect(ALL[code].notice({ type: 'wire-refused', why: { code: 'pair', a: b, b: a } })).toBe(text)
        }
      }
    }
    expect(pt.notice({ type: 'wire-refused', why: { code: 'pair', a: 'queue', b: 'cache' } })).toBe('Fila e Cache não se ligam.')
    expect(en.notice({ type: 'wire-refused', why: { code: 'pair', a: 'queue', b: 'cache' } })).toBe("Queue and Cache don't connect.")
  })
})

describe('avisos da linha de voz', () => {
  const notices: Notice[] = [
    { type: 'wire-refused', why: { code: 'self' } },
    { type: 'wire-refused', why: { code: 'missing' } },
    { type: 'wire-refused', why: { code: 'duplicate' } },
    { type: 'wire-refused', why: { code: 'replica-fed' } },
    { type: 'wire-refused', why: { code: 'worker-fed' } },
    { type: 'wire-moved', from: piece('server', 'A'), to: piece('lb') },
    { type: 'wire-moved', from: null, to: piece('cdn') },
    ...KIND_ORDER.map((kind): Notice => ({ type: 'none-left', kind })),
    ...KIND_ORDER.map((kind): Notice => ({ type: 'fixed', piece: piece(kind) })),
  ]

  it('todo aviso tem frase nos dois idiomas', () => {
    for (const code of LOCALES) for (const n of notices) sound(ALL[code].notice(n), `${code}: ${JSON.stringify(n)}`)
  })

  it('dizem de onde o fio saiu e pra onde foi', () => {
    const moved: Notice = { type: 'wire-moved', from: piece('server', 'A'), to: piece('lb') }
    expect(pt.notice(moved)).toBe('Os usuários só conhecem um endereço: o fio saiu de Servidor A e foi pra Balanceador.')
    expect(en.notice(moved)).toBe('Users only know one address: the wire left Server A and went to the Balancer.')
  })

  it('em inglês, os usuários são plural', () => {
    expect(en.notice({ type: 'fixed', piece: piece('client') })).toBe(
      'The Users were already part of the design: you can move and rewire them, but not remove them.',
    )
    expect(en.notice({ type: 'fixed', piece: piece('server', 'A') })).toBe(
      'Server A was already part of the design: you can move and rewire it, but not remove it.',
    )
  })
})

describe('tamanho de máquina e níveis', () => {
  it('toda troca de tamanho tem aviso, nos dois idiomas', () => {
    for (const code of LOCALES) {
      const t = ALL[code]
      for (const kind of SIZABLE) {
        for (const tag of ['', 'A']) {
          for (const size of SIZES) sound(t.notice({ type: 'resized', piece: { kind, tag }, size }), `${code}: ${kind} ${size}`)
          for (const max of [true, false]) sound(t.notice({ type: 'size-limit', piece: { kind, tag }, max }), `${code}: limite ${kind}`)
        }
      }
      sound(t.notice({ type: 'no-size', kind: 'lb' }), `${code}: sem tamanho`)
      for (const size of SIZES) {
        sound(t.piece.describe(t.pieceName({ kind: 'server', tag: 'A' }), true, size), `${code}: descrição ${size}`)
        sound(t.detail.sizeSlots(size * 3), `${code}: vagas ${size}`)
      }
    }
  })

  it('todo nível tem frase de cabeçalho e de promoção', () => {
    for (const code of LOCALES) {
      TIERS.forEach((tier, i) => {
        sound(ALL[code].notes.sheet(1, 9, tier), `${code}: ${tier}`)
        if (TIERS[i + 1]) sound(ALL[code].report.promoted(tier, TIERS[i + 1]), `${code}: promoção ${tier}`)
      })
    }
  })

  it('toda prancha pertence a um nível, e os níveis vêm em ordem', () => {
    const order = LEVELS.map((l) => TIERS.indexOf(l.tier))
    expect(order.every((t, i) => t >= 0 && (i === 0 || t >= order[i - 1]))).toBe(true)
    // Todo nível tem pelo menos duas pranchas.
    for (const tier of TIERS) expect(LEVELS.filter((l) => l.tier === tier).length, tier).toBeGreaterThanOrEqual(2)
  })

  it('em português', () => {
    expect(pt.notice({ type: 'resized', piece: { kind: 'server', tag: 'A' }, size: 2 })).toBe('O Servidor A agora é uma máquina média: 6 vagas, R$ 220 por mês.')
    expect(pt.notice({ type: 'resized', piece: { kind: 'db', tag: '' }, size: 4 })).toBe('O Banco agora é uma máquina grande: 12 vagas, R$ 1.000 por mês.')
    expect(pt.notice({ type: 'size-limit', piece: { kind: 'server', tag: 'A' }, max: true })).toBe('O Servidor A já é do maior tamanho que existe.')
    expect(pt.notice({ type: 'size-limit', piece: { kind: 'replica', tag: '' }, max: false })).toBe('A Réplica já é do menor tamanho.')
    expect(pt.piece.describe('Servidor A', false, 2)).toBe('Servidor A, máquina média')
    expect(pt.piece.describe('Servidor A', true, 1)).toBe('Servidor A, fora do ar')
    expect(pt.notes.sheet(3, 9, 'junior')).toBe('Prancha 3 de 9, nível júnior')
    expect(pt.report.promoted('junior', 'pleno')).toBe('Nível júnior concluído. Você subiu pro nível pleno.')
    expect(pt.detail.sizes(['P R$ 100', 'M R$ 220', 'G R$ 500'])).toBe('Tamanhos: P R$ 100, M R$ 220 e G R$ 500.')
  })

  it('em inglês', () => {
    expect(en.notice({ type: 'resized', piece: { kind: 'server', tag: 'A' }, size: 2 })).toBe('Server A is now a medium machine: 6 slots, $220 a month.')
    expect(en.notice({ type: 'resized', piece: { kind: 'db', tag: '' }, size: 4 })).toBe('The Database is now a large machine: 12 slots, $1,000 a month.')
    expect(en.piece.describe('Server A', true, 4)).toBe('Server A, large machine, down')
    expect(en.notes.sheet(5, 9, 'pleno')).toBe('Sheet 5 of 9, mid level')
    expect(en.report.promoted('tutorial', 'junior')).toBe("Tutorial complete. You've moved up to junior level.")
    expect(en.report.promoted('junior', 'pleno')).toBe("Junior level complete. You've moved up to mid level.")
  })

  it('as lições de escala citam os preços que o jogo cobra', () => {
    // Quatro servidores pequenos e um balanceador contra um servidor grande.
    expect(pt.levels['saiu-no-jornal'].lesson.body).toContain('custam R$ 440 e têm as mesmas 12 vagas de um servidor G, que custa R$ 500')
    // "Failover" aparecia só no título da lição: o corpo diz o que a palavra quer dizer.
    expect(pt.levels['banco-tropecou'].lesson.title).toBe('Réplica e failover')
    expect(pt.levels['banco-tropecou'].lesson.body).toContain('ela é promovida e passa a aceitar gravações. Essa troca se chama failover, e não é instantânea: por alguns segundos as compras falham.')
    expect(en.levels['banco-tropecou'].lesson.body).toContain("it is promoted and starts accepting writes. That switch is called failover, and it isn't instant: for a few seconds, orders fail.")
    expect(en.levels['banco-tropecou'].hints[0]).toContain('do not fit in a single server, nor in two small ones, and the large machine blows the budget')
    // "Réplica mal ligada é pior que nenhuma" só valia pra um dos dois fios: a lição diz qual.
    expect(pt.levels['banco-tropecou'].lesson.body).toContain('E uma réplica que não recebe a cópia do principal é pior que nenhuma: dá a impressão de segurança e ainda responde erro nas leituras que recebe.')
    expect(en.levels['banco-tropecou'].lesson.body).toContain('And a replica that gets no copy from the primary is worse than none: it gives a false sense of safety and still answers the reads it gets with an error.')
    expect(en.levels['saiu-no-jornal'].lesson.body).toContain('cost $440 and have the same 12 slots as an L server, which costs $500')
    expect(pt.levels['maquina-maior'].lesson.body).toContain('o projeto fica em R$ 420')
    expect(pt.levels['maquina-maior'].lesson.body).toContain('escala horizontal: R$ 440')
  })
})

describe('entrevistas', () => {
  it('toda conta tem pergunta, unidade e explicação nos dois idiomas', () => {
    for (const code of LOCALES) {
      for (const id of CASE_IDS) {
        const text = ALL[code].cases[id]
        expect(Object.keys(text.estimates).sort(), `${code}: ${id}`).toEqual(ESTIMATES[id].map((e) => e.id).sort())
        for (const e of Object.values(text.estimates)) for (const part of Object.values(e)) sound(part, `${code}: ${id}`)
      }
    }
  })

  it('as contas do encurtador dão o que o texto explica', () => {
    const [writes, reads, storage] = ESTIMATES.encurtador
    expect(Math.round(writes.answer)).toBe(31)
    expect(Math.round(reads.answer)).toBe(309)
    expect(storage.answer).toBe(2400)
  })

  it('o número em destaque dos dados das contas cabe na coluna: é número, com no máximo uma palavra curta', () => {
    // A faixa de dados divide a largura em até seis colunas. Uma palavra comprida em destaque
    // ("seguidores") passa por cima da divisória: o nome da coisa vai na linha de baixo.
    for (const [lang, t] of [['pt', pt], ['en', en]] as const) {
      for (const id of CASE_IDS) {
        for (const [figure] of t.cases[id].given) {
          const longest = Math.max(...figure.split(' ').map((word) => word.length))
          expect(longest, `${lang}, ${id}: "${figure}"`).toBeLessThanOrEqual(7)
        }
      }
    }
  })

  it('as etapas vêm numeradas em ordem e dividem o mesmo começo', () => {
    for (const id of CASE_IDS) {
      expect(CASES[id].map((s) => s.number)).toEqual(CASES[id].map((_, i) => i + 1))
      for (const stage of CASES[id]) {
        expect(stage.preset).toBe(CASES[id][0].preset)
        expect(stage.inventory).toEqual(CASES[id][0].inventory)
      }
    }
  })

  it('os pedidos levam o nome do sistema, com a concordância certa', () => {
    const stage = CASES.encurtador[2]
    const ptWords = wordsOf(pt, stage).requests
    const enWords = wordsOf(en, stage).requests
    expect(pt.requirement.label({ type: 'success', min: 0.95, kinds: ['read'] }, ptWords)).toBe('95% dos acessos atendidos')
    expect(pt.requirement.label({ type: 'success', min: 0.75, kinds: ['write'] }, ptWords)).toBe('75% dos links novos atendidos')
    expect(en.requirement.label({ type: 'success', min: 0.95, kinds: ['read'] }, enWords)).toBe('95% of redirects served')
    // Nas pranchas da padaria, continua tudo como antes.
    expect(wordsOf(pt, LEVELS[0]).requests).toBe(pt.requests)
  })
})

describe('narração e laudo', () => {
  it('todo evento do motor tem frase, em qualquer peça', () => {
    for (const code of LOCALES) {
      for (const ev of Object.values(EVENTS).flat()) {
        sound(ALL[code].event(ev, everything, { phases: ['Fase'], requests: ALL[code].requests }), `${code}: ${JSON.stringify(ev)}`)
      }
    }
  })

  it('todo motivo de falha tem linha no laudo e recado a lápis, no singular e no plural', () => {
    for (const code of LOCALES) {
      for (const node of KIND_ORDER.keys()) {
        for (const count of [1, 2, 37]) {
          for (const cause of causesAt(node, count)) {
            const { reason } = cause
            sound(ALL[code].cause(cause, everything, ALL[code].requests), `${code}: ${reason} em ${KIND_ORDER[node]} × ${count}`)
            sound(ALL[code].mark(cause), `${code}: marca ${reason}`)
            for (const where of SCOPES) {
              sound(ALL[code].explain(cause, everything, where), `${code}: dica ${reason} em ${KIND_ORDER[node]}`)
              const { fix, note } = ALL[code].advise(cause, everything, where)
              // Só "a peça não sabe atender isso" fica sem conselho: não é coisa que o desenho conserte.
              if (reason === 'no-handler') expect(fix, `${code}: conselho ${reason}`).toBe('')
              else sound(fix, `${code}: conselho ${reason} em ${KIND_ORDER[node]}`)
              if (note) sound(note, `${code}: aviso ${reason} em ${KIND_ORDER[node]}`)
            }
          }
        }
      }
    }
  })

  it('o recado a lápis é curto o bastante pra caber ao lado da peça', () => {
    for (const code of LOCALES) {
      for (const cause of causesAt(0, 128)) expect(ALL[code].mark(cause).length, `${code}: ${cause.reason}`).toBeLessThanOrEqual(22)
    }
  })

  for (const level of SHEETS) {
    it(`${level.id}: o ensaio de verdade é narrado inteiro nos dois idiomas`, () => {
      for (const design of [level.preset, solve(level)]) {
        const res = runTest(design, level)
        const useless = unhelpful(res, design, level)
        const idle = useless.flatMap((u) => (u.why === 'idle' ? [design.nodes[u.node]] : []))
        for (const code of LOCALES) {
          const t = ALL[code]
          const words = wordsOf(t, level)
          const { phases } = words
          for (const ev of res.events) sound(t.event(ev, design, words), `${code}: ${ev.code}`)
          for (const cause of res.verdict.causes) {
            sound(t.cause(cause, design, words.requests), `${code}: ${cause.reason}`)
            sound(t.mark(cause), `${code}: marca ${cause.reason}`)
            const where = scopeOf(level, design)
            sound(t.explain(cause, design, where), `${code}: dica ${cause.reason}`)
            const { fix, note } = t.advise(cause, design, where)
            sound(fix, `${code}: conselho ${cause.reason}`)
            if (note) sound(note, `${code}: aviso ${cause.reason}`)
          }
          if (idle.length) sound(t.idle(idle), `${code}: peças paradas`)
          for (const u of useless) if (u.why !== 'idle') sound(t.unhelpful(u, design), `${code}: peça que não ajudou`)
          for (const { members } of grouped(res.verdict.causes, design)) {
            if (members.length > 1) sound(t.same(members.slice(1).map((c) => ({ piece: design.nodes[c.node], count: c.count }))), `${code}: peças iguais`)
          }
          for (const check of res.verdict.checks) {
            sound(t.requirement.label(check.req, words.requests), `${code}: requisito`)
            sound(t.requirement.value(check.req.type, check.value), `${code}: valor`)
          }
          // A narração abre com o rótulo da primeira fase.
          expect(t.event(res.events[0], design, words)).toBe(`${phases[0]}.`)
        }
      }
    })
  }
})

describe('português', () => {
  const server = piece('server', 'A')
  const queue = piece('queue')
  const design: Design = { nodes: [piece('client'), server, queue], wires: [] }
  const cause = (reason: FailReason, node: number, count: number, job = false): Cause => ({ reason, node, count, job })
  const { money, seconds, clockTime, rate, number, list } = pt.format

  it('usa vírgula decimal e unidade', () => {
    expect(money(540)).toBe('R$ 540')
    expect(seconds(2500)).toBe('2,5 s')
    expect(seconds(450)).toBe('0,45 s')
    expect(clockTime(18_090)).toBe('18,0 s')
    expect(clockTime(0)).toBe('0,0 s')
    expect(number(0.5)).toBe('0,5')
    expect(number(4)).toBe('4')
  })

  it('nunca arredonda uma taxa pra cima do mínimo exigido', () => {
    // 96,96% ao lado de um requisito de 97% reprovado não pode aparecer como "97%".
    expect(rate(0.9696)).toBe('96,9%')
    expect(rate(0.97)).toBe('97%')
    expect(rate(1)).toBe('100%')
    expect(rate(NaN)).toBe('—')
  })

  it('nunca arredonda um tempo pra baixo do máximo permitido', () => {
    expect(pt.requirement.value('p95', 2501)).toBe('2,6 s')
    expect(pt.requirement.value('p95', 2500)).toBe('2,5 s')
    expect(pt.requirement.value('success', NaN)).toBe('—')
  })

  it('descreve cada requisito em linguagem de gente', () => {
    const label = (req: Requirement) => pt.requirement.label(req, pt.requests)
    expect(label({ type: 'success', min: 0.97 })).toBe('97% dos pedidos atendidos')
    expect(label({ type: 'success', min: 0.9, kinds: ['read'] })).toBe('90% das consultas atendidas')
    expect(label({ type: 'p95', max: 2500 })).toBe('95% das respostas em até 2,5 s')
    expect(label({ type: 'jobs', min: 1 })).toBe('Todas as notas fiscais prontas até o fim')
    expect(label({ type: 'jobs', min: 0.9 })).toBe('90% das notas fiscais prontas')
    expect(label({ type: 'budget', max: 560 })).toBe('Custar até R$ 560 por mês')
  })

  it('explica o que é o custo, que sobe a cada peça posta na folha', () => {
    expect(pt.requirement.note({ type: 'budget', max: 560 })).toBe('soma do custo das peças na folha')
    expect(en.requirement.note({ type: 'budget', max: 560 })).toBe('cost of all parts on the sheet')
    // Os outros requisitos já se explicam pelo rótulo.
    expect(pt.requirement.note({ type: 'success', min: 0.97 })).toBe(null)
    expect(en.requirement.note({ type: 'p95', max: 2500 })).toBe(null)
  })

  it('resume uma revisão', () => {
    expect(pt.requirement.summary({ type: 'success', value: 0.9696 })).toBe('96,9% atendidos')
    expect(pt.requirement.summary({ type: 'budget', value: 540 })).toBe('R$ 540')
  })

  it('monta o nome da peça com a marca', () => {
    expect(pt.pieceName(server)).toBe('Servidor A')
    expect(pt.pieceName(queue)).toBe('Fila')
    expect(pt.pieceName({ kind: 'db', tag: '2' })).toBe('Banco 2')
  })

  it('concorda em gênero', () => {
    const lb = piece('lb')
    const all: Design = { nodes: [lb, server, queue, piece('replica')], wires: [] }
    expect(pt.event({ t: 0, tone: 'bad', code: 'crash', node: 1 }, all, { phases: [], requests: pt.requests })).toBe('O Servidor A caiu.')
    expect(pt.event({ t: 0, tone: 'bad', code: 'crash', node: 2 }, all, { phases: [], requests: pt.requests })).toBe('A Fila caiu.')
    expect(pt.event({ t: 0, tone: 'info', code: 'detected', node: 1, by: [0] }, all, { phases: [], requests: pt.requests })).toBe(
      'O Balanceador percebeu a queda do Servidor A e parou de mandar pedidos pra lá.',
    )
    expect(pt.event({ t: 0, tone: 'info', code: 'detected', node: 3, by: [1, 2] }, all, { phases: [], requests: pt.requests })).toBe(
      'Os vizinhos perceberam a queda da Réplica e pararam de mandar pedidos pra lá.',
    )
    expect(pt.event({ t: 0, tone: 'bad', code: 'fail', reason: 'down', node: 2 }, all, { phases: [], requests: pt.requests })).toBe(
      'Ainda chegam pedidos na Fila, que está fora do ar. Esses se perdem.',
    )
  })

  it('lista com vírgulas e "e"', () => {
    expect(list(['a'])).toBe('a')
    expect(list(['a', 'b'])).toBe('a e b')
    expect(list(['a', 'b', 'c'])).toBe('a, b e c')
    expect(pt.idle([server])).toBe('O Servidor A não recebeu nenhum pedido.')
    expect(pt.idle([server, queue])).toBe('O Servidor A e a Fila não receberam nenhum pedido.')
    // A mesma causa em outras peças iguais fecha a linha da primeira: com poucas, pelo nome.
    const twin = (tag: string, count: number) => ({ piece: piece('server', tag), count })
    expect(pt.same([twin('C', 3)])).toBe('O mesmo com o Servidor C (3).')
    expect(pt.same([twin('C', 3), twin('B', 2)])).toBe('O mesmo com o Servidor C (3) e o Servidor B (2).')
    expect(pt.same([twin('B', 9), twin('C', 8), twin('D', 5), twin('E', 4)])).toBe('O mesmo em outras 4 peças iguais: mais 26 ao todo.')
    // A peça que recebeu pedidos e não ajudou: o que ela deixou de fazer.
    expect(pt.unhelpful({ node: at('limiter'), why: 'no-cut', passed: 378 }, everything)).toBe('O Limitador deixou passar todos os 378 pedidos: neste ensaio não veio ninguém pra cortar.')
    expect(pt.unhelpful({ node: at('cache'), why: 'no-hit', hits: 6, of: 164 }, everything)).toBe('O Cache só tinha a resposta guardada em 6 de 164 pedidos: aqui quase nada se repete.')
    expect(pt.unhelpful({ node: at('breaker'), why: 'never-open' }, everything)).toBe('O Disjuntor não abriu nenhuma vez: o serviço de fora não travou neste ensaio.')
    expect(pt.unhelpful({ node: at('replica'), why: 'spare', ok: 544, with: 544, total: 545 }, everything)).toBe('A Réplica não fez falta: o ensaio refeito sem essa peça atendeu os mesmos 544 de 545 pedidos.')
    expect(pt.unhelpful({ node: at('replica'), why: 'spare', ok: 540, with: 537, total: 545 }, everything)).toBe('A Réplica não fez falta: o ensaio refeito sem essa peça atendeu 540 de 545 pedidos, contra 537 com ela na folha.')
  })

  it('conta o que aconteceu, onde e quantas vezes', () => {
    expect(pt.cause(cause('overload', 1, 76), design, pt.requests)).toBe('O Servidor A recusou 76 pedidos: vagas ocupadas e fila de espera cheia.')
    expect(pt.cause(cause('down', 1, 1), design, pt.requests)).toBe('1 pedido foi mandado pro Servidor A depois da queda.')
    expect(pt.cause(cause('down', 2, 4), design, pt.requests)).toBe('4 pedidos foram mandados pra Fila depois da queda.')
    expect(pt.cause(cause('job-stuck', 2, 5, true), design, pt.requests)).toBe('5 notas fiscais ficaram na Fila sem ser processadas até o fim.')
    expect(pt.cause(cause('job-stuck', 2, 1, true), design, pt.requests)).toBe('1 nota fiscal ficou na Fila sem ser processada até o fim.')
    expect(pt.cause(cause('no-entry', 0, 29), design, pt.requests)).toBe('29 pedidos sem ter pra onde ir: os usuários não estão ligados a nenhuma peça.')
  })

  it('conta quem foi atendido tarde demais, com o nome que o pedido tem na prancha', () => {
    const line = (c: Cause) => pt.cause(c, design, pt.requests)
    expect(line(late(1, 52))).toBe('52 respostas demoraram mais de 2,5 s. A espera mais longa foi no Servidor A.')
    expect(line(late(1, 1))).toBe('1 resposta demorou mais de 2,5 s. A espera mais longa foi no Servidor A.')
    expect(line(late(2, 9, 'read'))).toBe('9 consultas demoraram mais de 2,5 s. A espera mais longa foi na Fila.')
    expect(line(late(1, 9, 'read', 'write'))).toMatch(/^9 respostas demoraram/)
    expect(pt.mark(late(1, 52))).toBe('52 demoraram aqui')
    expect(pt.mark(late(1, 1))).toBe('1 demorou aqui')
  })

  it('reprovado pela demora, o laudo e a narração não falam só de pedido perdido', () => {
    expect(pt.report.slow('none')).toBe('Mas parte das respostas demorou mais do que a prancha pede.')
    expect(pt.report.slow('tolerated')).toBe('Isso a prancha tolera. O que ela não aceita é a demora das respostas.')
    expect(pt.report.slow('failed')).toBe('E parte das respostas demorou mais do que a prancha pede.')
    expect(pt.voice.failedTime).toBe('Reprovado. As anotações em vermelho mostram onde os pedidos ficaram esperando.')
  })

  it('tem um recado curto pra cada motivo', () => {
    expect(pt.mark(cause('overload', 1, 76))).toBe('recusou 76')
    expect(pt.mark(cause('no-db', 1, 3))).toBe('sem banco')
  })

  it('explica o caso na dica, com os números do motor e conforme as ligações', () => {
    const { alone, failover, onlyReplica, pulled } = hinted
    expect(pt.explain(cause('overload', 1, 9), alone, scope('here'))).toBe(
      'O Servidor A atende 6 pedidos de cada vez e deixa mais 6 na espera. O que chega com tudo isso ocupado é recusado na hora.',
    )
    expect(pt.explain(cause('overload', 2, 9), alone, scope('here'))).toContain('O Banco atende 3 operações de cada vez')
    // O diário fala da mesma máquina: já disse "3 vagas" de um servidor maior, que tem 6.
    const full = { t: 0, tone: 'bad', code: 'fail', reason: 'overload', node: 1 } as const
    expect(pt.event(full, alone, { phases: [], requests: pt.requests })).toContain('6 vagas ocupadas')
    expect(en.event(full, alone, { phases: [], requests: en.requests })).toContain('6 slots busy')
    expect(pt.explain(cause('down', 2, 5), alone, scope('here'))).toContain('levam 1 segundo pra perceber a queda')
    expect(pt.explain(cause('timeout', 1, 4), alone, scope('here'))).toContain('espera 6 segundos pela resposta')
    expect(pt.explain(cause('db-down', 1, 2), alone, scope('here'))).toBe(
      'Depois que o Servidor A percebe a queda do banco, não tem outro pra usar: responde com erro na hora, até o banco voltar.',
    )
    expect(pt.explain(cause('db-down', 1, 2), failover, scope('here'))).toContain('2,5 segundos depois da queda')
    expect(pt.explain(cause('db-down', 1, 2), onlyReplica, scope('here'))).toContain('o Servidor A está ligado só na réplica')
    expect(pt.explain(cause('db-down', 5, 2), alone, scope('here'))).toContain('tenta 3 vezes e desiste')
    // Há réplica pra assumir, e a peça não conhece ela: o texto diz quem assume e quem ficou de fora.
    expect(pt.explain(cause('db-down', 5, 2, true), hinted.strangers, scope('here'))).toBe(
      'O worker só termina uma tarefa quando grava o resultado no banco. Com o banco fora do ar, ele tenta 3 vezes e desiste. A Réplica assume o lugar do banco, mas o Worker A não está ligado nela.',
    )
    expect(pt.explain(cause('db-down', 5, 2, true), hinted.backed, scope('here'))).not.toContain('não está ligado nela')
    expect(pt.explain(cause('db-down', 1, 2), hinted.strangers, scope('here'))).toBe(
      'Quando o banco cai, quem assume o lugar dele é a Réplica, e o Servidor A não está ligado nela: fica sem ter onde gravar.',
    )
    expect(pt.cause(cause('db-down', 5, 2, true), hinted.strangers, { ...pt.requests, job: { one: 'entrega', many: 'entregas', female: true } })).toBe(
      'O Worker A ficou sem banco em 2 entregas: o que estava ligado caiu.',
    )
    expect(pt.explain(cause('job-stuck', 4, 3, true), alone, scope('here'))).toContain('Sem nenhum worker')
    expect(pt.explain(cause('job-stuck', 4, 3, true), pulled, scope('here'))).toContain('Cada worker faz 2 de cada vez e leva uns 3,5 segundos em cada uma, contando a gravação no banco')
    expect(pt.explain(cause('job-stuck', 5, 1, true), pulled, scope('here'))).toContain('ainda estava sendo processada')
    expect(pt.explain(cause('queue-full', 4, 8), pulled, scope('here'))).toContain('guarda até 80 tarefas')
  })

  it('nas pranchas com robô ou serviço de fora, a dica aponta a peça que resolve', () => {
    const { alone } = hinted
    const partner: PieceNode = piece('partner')
    const outside: Design = { nodes: [...alone.nodes, partner], wires: alone.wires }
    const flood: Scope = { ...scope('here', 'read'), flooded: true }
    expect(pt.advise(cause('overload', 1, 9), alone, flood).fix).toContain('um limitador corta o excesso de pedidos de um mesmo endereço')
    expect(pt.advise(cause('overload', 1, 9), alone, scope('here', 'read')).fix).not.toContain('limitador')
    // Espera longa no serviço de fora: a saída é o disjuntor, e a dica avisa se ele ainda não apareceu.
    const later = pt.advise(cause('timeout', outside.nodes.length - 1, 4), outside, scope('later', 'write'))
    expect(later.fix).toMatch(/^O serviço de fora não é seu/)
    expect(later.note).toBe('O Disjuntor não está nesta prancha. Mais adiante no jogo aparecem situações em que você vai poder usar essa peça.')
    expect(pt.explain(cause('breaker-open', 1, 5), alone, scope('here'))).toContain('abre depois de 3 falhas seguidas')
    expect(pt.explain(cause('breaker-timeout', 1, 5), alone, scope('here'))).toContain('por 1,2 segundos e desiste')
    expect(pt.explain(cause('limited', 1, 5), alone, scope('here'))).toContain('passou de 2 por segundo')
  })

  it('onde o aplicativo pode tentar de novo, o corte do disjuntor tem saída, e ela depende do que ele está fazendo', () => {
    const { alone } = hinted
    const how = (retry?: 'never' | 'wait'): Design => ({ ...alone, nodes: alone.nodes.map((n) => (n.kind === 'client' && retry ? { ...n, retry } : n)) })
    const insists: Scope = { ...scope('here', 'read', 'write'), tries: 3 }
    for (const reason of ['breaker-open', 'breaker-timeout'] as const) {
      const fix = (t: Messages, design: Design, where: Scope) => t.advise(cause(reason, 1, 5), design, where).fix
      // Sem a escolha na prancha, continua não tendo o que fazer.
      expect(fix(pt, how(), scope('here', 'read', 'write'))).toMatch(/^Não dá pra zerar/)
      expect(fix(en, how(), scope('here', 'read', 'write'))).toMatch(/^It can't go to zero/)
      // Tentando na hora (a opção de toda prancha): as tentativas acabam cedo demais.
      expect(fix(pt, how(), insists)).toContain('as 3 tentativas acabaram antes de o disjuntor fechar de novo. Pra evitar, clique nos usuários e escolha esperar entre uma tentativa e outra.')
      expect(fix(en, how(), insists)).toContain('the 3 attempts ran out before the breaker closed again. To avoid it, click the users and choose to wait between one attempt and the next.')
      // E o que ficou pra depois volta junto: o conselho avisa do preço dele.
      expect(fix(pt, how(), insists)).toMatch(/As tentativas adiadas voltam juntas quando o disjuntor fecha: os servidores precisam de folga pra essa onda\.$/)
      expect(fix(en, how(), insists)).toMatch(/The postponed attempts come back together when the breaker closes: the servers need headroom for that wave\.$/)
      // Sem tentar de novo: a saída é tentar depois.
      expect(fix(pt, how('never'), insists)).toContain('não tentou de novo. Pra evitar, clique nos usuários e escolha tentar de novo depois de uma pausa')
      expect(fix(en, how('never'), insists)).toContain('did not try again. To avoid it, click the users and choose to try again after a pause')
      // Já esperando entre as tentativas: aí sim não há mais o que mudar.
      expect(fix(pt, how('wait'), insists)).toContain('Não dá pra zerar: mesmo com as pausas, as 3 tentativas destes pedidos acabaram antes de o disjuntor fechar de novo.')
      expect(fix(en, how('wait'), insists)).toContain("It can't go to zero: even with the pauses, the 3 attempts of these requests ran out before the breaker closed again.")
      expect(fix(pt, how('wait'), insists)).not.toContain('clique nos usuários')
    }
    expect(pt.advise(cause('breaker-open', 1, 5), how(), insists).fix).toMatch(/^Enquanto o serviço de fora estiver lento, o que depende dele falha: o disjuntor troca uma espera longa por um erro rápido\./)
    expect(pt.advise(cause('breaker-timeout', 1, 5), how(), insists).fix).toMatch(/^São os pedidos que o disjuntor deixa passar pra perceber a lentidão/)
  })

  it('onde o aplicativo tenta de novo, a recusa por lotação conta o pedido perdido, e o servidor que chama direto um serviço que fica lento ganha o conselho do disjuntor', () => {
    const { alone } = hinted
    const again: Loss = { reason: 'overload', node: 1, count: 4, job: false, tries: 3 }
    expect(pt.cause(again, alone, pt.requests)).toBe('4 pedidos se perderam no Servidor A: o aplicativo tentou de novo, e na última tentativa as vagas estavam ocupadas e a fila de espera cheia.')
    expect(en.cause(again, alone, en.requests)).toBe('4 requests were lost at Server A: the app tried again, and on the last attempt its slots were busy and the waiting line full.')
    expect(pt.cause({ ...again, count: 1 }, alone, pt.requests)).toMatch(/^1 pedido se perdeu no Servidor A: /)
    expect(en.cause({ ...again, count: 1 }, alone, en.requests)).toMatch(/^1 request was lost at Server A: /)
    expect(pt.cause({ ...again, node: 2 }, alone, pt.requests)).toBe('4 pedidos se perderam no Banco: o aplicativo tentou de novo, e na última tentativa ainda chegava mais do que dava pra responder.')
    expect(en.cause({ ...again, node: 2 }, alone, en.requests)).toBe('4 requests were lost at the Database: the app tried again, and on the last attempt more was still coming in than it could answer.')
    expect([pt.mark(again), en.mark(again), pt.mark({ ...again, count: 1 })]).toEqual(['4 perdidos aqui', '4 lost here', '1 perdido aqui'])
    // Uma tentativa só: a linha é a de sempre.
    expect(pt.cause({ ...again, tries: 1 }, alone, pt.requests)).toBe('O Servidor A recusou 4 pedidos: vagas ocupadas e fila de espera cheia.')
    expect(pt.mark(cause('overload', 1, 4))).toBe('recusou 4')

    const partner: PieceNode = piece('partner')
    const server = alone.nodes[1]
    const direct: Design = { nodes: [...alone.nodes, partner], wires: [...alone.wires, { id: `${server.id}>${partner.id}`, from: server.id, to: partner.id }] }
    const stalls: Scope = { ...scope('here', 'read', 'write'), tries: 3, stalls: true }
    const fix = (t: Messages, design: Design, where: Scope) => t.advise(cause('timeout', 1, 4), design, where).fix
    expect(fix(pt, direct, stalls)).toMatch(/ E aqui o servidor chama direto o serviço de fora, que fica lento no ensaio: um disjuntor entre os dois desiste cedo e devolve a vaga\.$/)
    expect(fix(en, direct, stalls)).toMatch(/ And here the server calls the outside service directly, and it gets slow in the test: a breaker between the two gives up early and hands the slot back\.$/)

    // O disjuntor também recusa cada tentativa: a linha dele conta o que se perdeu de vez, com o nome do pedido.
    const cut: Loss = { reason: 'breaker-open', node: 1, count: 7, job: false, tries: 3 }
    const words = (t: Messages) => ({ ...t.requests, ...t.cases.api.requests })
    expect(pt.cause(cut, alone, words(pt))).toBe('7 cobranças se perderam no Servidor A: o aplicativo tentou de novo, e na última tentativa ele ainda estava aberto.')
    expect(en.cause(cut, alone, words(en))).toBe('7 charges were lost at Server A: the app tried again, and on the last attempt it was still open.')
    expect(pt.cause({ ...cut, reason: 'breaker-timeout', count: 1 }, alone, words(pt))).toBe('1 cobrança se perdeu no Servidor A: o aplicativo tentou de novo, e na última tentativa ele desistiu de esperar o serviço de fora.')
    expect(en.cause({ ...cut, reason: 'breaker-timeout', count: 1 }, alone, words(en))).toBe('1 charge was lost at Server A: the app tried again, and on the last attempt it gave up waiting for the outside service.')
    expect([pt.mark(cut), en.mark(cut)]).toEqual(['7 perdidos aqui', '7 lost here'])
    expect(pt.cause({ ...cut, tries: 1 }, alone, words(pt))).toBe('O Servidor A recusou 7 pedidos na hora: estava aberto, protegendo os servidores.')
    expect(pt.advise(cause('timeout', 1, 4), direct, stalls).note).toBe('')
    // Só onde as três coisas se juntam: o aplicativo tenta de novo, o serviço fica lento, e o fio é direto.
    for (const where of [{ ...stalls, tries: undefined }, { ...stalls, stalls: false }]) expect(fix(pt, direct, where)).not.toContain('disjuntor')
    expect(fix(pt, alone, stalls)).not.toContain('disjuntor')
  })

  it('a API pública cita o tempo que cada pedido prende a vaga, tirado dos números das peças', () => {
    // Cobrança: 0,15 s do servidor, 0,9 s de ida, espera e volta da operadora, 0,85 s do banco.
    expect(SLOT_MS).toEqual({ read: 850, charge: 1900 })
    expect(pt.levels['api-1'].hints[1]).toContain('a vaga fica presa por 1,9 s, contando a ida e a volta de cada chamada. Uma consulta ocupa 0,85 s.')
    expect(en.levels['api-1'].hints[1]).toContain('the slot stays taken for 1.9 s, counting the trip there and back of each call. A lookup takes 0.85 s.')
    expect(pt.levels['api-3'].hints[1]).toContain('as 3 tentativas se gastam em uns 6 segundos, e o disjuntor ainda não fechou de novo. Esperando cada vez mais (2 s, depois 4 s)')
    expect(pt.levels['api-2'].story[2]).toContain('O plano de cada loja dá direito a 100 cobranças por segundo.')
    expect(pt.requirement.label({ type: 'success', min: 0.95, kinds: ['write'] }, wordsOf(pt, CASES.api[2]).requests)).toBe('95% das cobranças atendidas')
    expect(en.requirement.label({ type: 'p95', max: 3000, kinds: ['read'] }, wordsOf(en, CASES.api[2]).requests)).toBe('95% of lookups answered within 3 s')
  })

  it('no modo avançado fala de núcleos, não de vagas contadas', () => {
    const { alone, pulled } = hinted
    const lab = machines('here', 'read', 'job')
    expect(pt.explain(cause('job-stuck', 4, 3, true), pulled, lab)).toContain('Cada worker processa uma tarefa por núcleo de cada vez')
    expect(pt.advise(cause('job-stuck', 4, 3, true), pulled, lab).fix).toContain('máquinas com mais núcleos')
    expect(pt.advise(cause('timeout', 1, 2), alone, lab).fix).toContain('dá pra dar mais núcleos ao servidor')
    expect(pt.advise(cause('timeout', 2, 2), alone, lab).fix).toContain('uma máquina maior tem mais núcleos')
    expect(pt.explain(cause('memory', 1, 6), alone, lab)).toContain('GB de memória')
    expect(pt.advise(cause('memory', 1, 6), alone, lab).fix).toContain('família Memória')
    // A memória também enche porque falta núcleo, e num banco porque chega leitura demais.
    expect(pt.advise(cause('memory', 1, 6), alone, lab).fix).toContain('de mais núcleos, pra que os pedidos saiam antes de encher')
    expect(pt.advise(cause('memory', 2, 6), alone, lab).fix).toBe(
      'Pra evitar, o banco precisa de mais memória (uma máquina maior, ou da família Memória) ou de menos espera lá dentro: mais núcleos atendem mais rápido, um cache responde as leituras repetidas sem chegar nele e uma réplica divide as leituras com o banco principal.',
    )
    expect(pt.advise(cause('memory', 2, 6), alone, machines('here', 'write')).fix).not.toMatch(/cache|réplica/)
    expect(pt.advise(cause('fault', 1, 6), alone, lab).fix).toMatch(/^Não dá pra zerar: enquanto o defeito durar/)
  })

  it('na demora, explica a espera e aponta o vizinho que tinha folga', () => {
    const { alone } = hinted
    const lab = machines('here', 'read')
    const two: Design = { ...alone, nodes: alone.nodes.map((n) => (n.kind === 'server' ? { ...n, machine: 'C2' } : n)) }
    expect(pt.explain(late(1, 9), alone, lab)).toBe(
      'Os pedidos foram atendidos, mas a resposta passou dos 2,5 s que a prancha pede, e foi aqui que eles ficaram mais tempo. É um núcleo só, que cuida de um pedido por vez: com ele ocupado, quem chega espera.',
    )
    expect(pt.explain(late(1, 9), two, lab)).toContain('São 2 núcleos, e cada um cuida de um pedido por vez: com todos ocupados, quem chega espera.')
    expect(pt.explain(late(1, 9), alone, scope('here', 'read'))).toContain('O Servidor A atende 6 de cada vez: com as vagas ocupadas, quem chega espera.')
    // Sem folga em ninguém, a saída é a de sempre. Com folga, é dividir melhor antes de comprar.
    expect(pt.advise(late(1, 9), two, lab)).toEqual(pt.advise(cause('timeout', 1, 9), two, lab))
    const spare = { ...late(1, 9), spare: 5 }
    expect(pt.explain(spare, two, lab)).toMatch(/ Enquanto isso, o Worker A tinha núcleo livre\.$/)
    expect(pt.advise(spare, two, lab).fix).toBe(
      'Pra evitar, dá pra usar a folga que já existe antes de pôr mais máquina: o quanto cada servidor recebe depende de como o balanceador distribui os pedidos. Se não bastar, este servidor precisa de mais núcleos.',
    )
  })

  it('não manda trocar a máquina que já veio comprada', () => {
    const { alone } = hinted
    const bought: Design = { ...alone, nodes: alone.nodes.map((n) => (n.kind === 'server' ? { ...n, machine: 'C2', locked: true } : n)) }
    const lab = machines('here')
    const fix = 'Esta máquina já está comprada, e não dá pra trocar. Pra evitar, divida os pedidos dela com mais servidores atrás de um balanceador, ou com servidores maiores.'
    for (const c of [late(1, 9), cause('timeout', 1, 9), cause('overload', 1, 9), cause('memory', 1, 9)]) expect(pt.advise(c, bought, lab).fix, c.reason).toBe(fix)
    expect(pt.advise({ ...late(1, 9), spare: 5 }, bought, lab).fix).not.toContain('mais núcleos')
  })

  it('diz o que evitaria, só com o que serve no ensaio', () => {
    const { alone, failover, pulled } = hinted
    const reads = scope('here', 'read')
    expect(pt.advise(cause('overload', 1, 9), alone, reads)).toEqual({
      fix: 'Pra evitar, dá pra dar mais vagas ao servidor: uma máquina maior, ou mais servidores atrás de um balanceador. Também ajuda tirar trabalho dele: um cache responde as leituras repetidas sem ir ao banco.',
      note: '',
    })
    // Sem tarefa pesada no ensaio, não sugere fila; com tarefa, sugere.
    expect(pt.advise(cause('timeout', 1, 2), alone, reads).fix).not.toContain('fila')
    expect(pt.advise(cause('timeout', 1, 2), alone, scope('here', 'read', 'job')).fix).toContain('uma fila com workers tira as tarefas pesadas')
    expect(pt.advise(cause('overload', 2, 4), alone, reads).fix).toBe(
      'Pra evitar, dá pra aliviar o banco: uma máquina maior tem mais vagas, um cache responde as leituras repetidas sem chegar nele e uma réplica divide as leituras com o banco principal.',
    )
    expect(pt.advise(cause('job-stuck', 4, 3, true), alone, reads).fix).toBe('Pra evitar, ligue pelo menos um worker na fila.')
    expect(pt.advise(cause('job-stuck', 4, 3, true), pulled, reads).fix).toContain('cada um a mais processa 2 tarefas de cada vez')
    expect(pt.advise(cause('db-down', 1, 2), alone, reads).fix).toContain('2,5 segundos depois da queda, assume as gravações')
    // Com a réplica já ligada direito, a verdade é que não dá pra zerar.
    expect(pt.advise(cause('db-down', 1, 2), failover, reads).fix).toMatch(/^Não dá pra zerar com estas peças/)
    // O worker também grava: sem fio pra réplica que assume, o conselho é ligar nela.
    expect(pt.advise(cause('db-down', 5, 2, true), hinted.strangers, reads).fix).toBe(
      'Pra evitar, ligue o Worker A também na Réplica: quando o banco principal cai, é ela que assume, e o worker passa a gravar nela.',
    )
    expect(pt.advise(cause('db-down', 1, 2), hinted.strangers, reads).fix).toBe('Pra evitar, ligue o Servidor A também na Réplica: é ela que assume o lugar do banco principal quando ele cai.')
    expect(pt.advise(cause('db-down', 5, 2, true), hinted.backed, reads).fix).toMatch(/^Não dá pra zerar com estas peças.*o worker volta a gravar assim que ela assume/)
    expect(pt.advise(cause('db-down', 5, 2, true), alone, reads).fix).toContain('uma réplica ligada nele (pra copiar os dados) e no Worker A')
    // Ligado só na réplica, o que falta ao worker é o banco principal.
    expect(pt.advise(cause('db-down', 5, 2, true), hinted.replicaOnly, reads).fix).toBe('Pra evitar, ligue o Worker A também no banco principal: é nele que o worker grava enquanto ele está no ar.')
    expect(pt.explain(cause('db-down', 5, 2, true), hinted.replicaOnly, scope('here'))).toContain('o Worker A está ligado só na réplica')
    expect(pt.advise(cause('down', 2, 5), failover, reads).fix).toMatch(/^Não dá pra zerar: a queda sempre leva/)
    // Réplica já dividindo as leituras: a dica reconhece, em vez de sugerir o que está feito.
    expect(pt.advise(cause('down', 2, 5), failover, reads).fix).toContain('já diminui a perda')
    expect(pt.advise(cause('down', 2, 5), alone, reads).fix).toContain('Dá pra diminuir: com uma réplica ligada no banco e nos servidores')
  })

  it('com todos os servidores já na folha e sem máquina maior, manda tirar trabalho, e não pôr mais servidores', () => {
    const { alone } = hinted
    const full: Scope = { has: (item) => (item === 'resize' ? 'never' : 'here'), sends: (kind) => kind === 'read', machines: false, flooded: false, room: (kind) => kind !== 'server' }
    for (const [lang, start] of [[pt, 'Não há como dar mais vagas: todos os servidores desta prancha já estão na folha.'], [en, 'There is no way to add slots: every server on this sheet is already in the drawing.']] as const) {
      const tip = lang.advise(cause('overload', 1, 9), alone, full)
      expect(tip.fix.startsWith(start)).toBe(true)
      expect(tip.fix).not.toMatch(/mais servidores|more servers|máquina maior|bigger machine/)
      expect(tip.fix).toMatch(/cache/)
      // Não sobra aviso sobre balanceador nem tamanho: isso não é mais o conselho.
      expect(tip.note ?? '').toBe('')
    }
    // Com servidor sobrando no estoque, o conselho de sempre continua.
    expect(pt.advise(cause('overload', 1, 9), alone, { ...full, room: () => true }).fix).toMatch(/^Pra evitar, dá pra dar mais vagas ao servidor/)
  })

  it('avisa quando a saída é uma peça que a prancha não tem', () => {
    const { alone } = hinted
    const only = (...here: string[]): Scope => ({ has: (item) => (here.includes(item) ? 'here' : 'later'), sends: (kind) => kind === 'read', machines: false, flooded: false, room: () => true })
    expect(pt.advise(cause('overload', 1, 9), alone, only('resize', 'lb')).note).toBe(
      'O Cache não está nesta prancha. Mais adiante no jogo aparecem situações em que você vai poder usar essa peça.',
    )
    expect(pt.advise(cause('overload', 1, 9), alone, only()).note).toBe(
      'O Balanceador e o Cache não estão nesta prancha. Mais adiante no jogo aparecem situações em que você vai poder usar essas peças. Trocar o tamanho da máquina é algo que entra mais adiante no jogo.',
    )
    expect(pt.advise(cause('db-down', 1, 2), alone, scope('never')).note).toBe('A Réplica não está entre as peças desta prancha.')
    expect(pt.advise(cause('db-down', 1, 2), alone, scope('here')).note).toBe('')
  })

  it('não sugere uma peça que já está ligada, nem no projeto da padaria', () => {
    const [server, twin, db, cache, cdn, limiter, queue, client] = [piece('server', 'A'), piece('server', 'B'), piece('db'), piece('cache'), piece('cdn'), piece('limiter'), piece('queue'), piece('client')]
    const nodes = [client, server, twin, db, cache, cdn, limiter, queue]
    const sheet = (...wires: [PieceNode, PieceNode][]): Design => ({ nodes, wires: wires.map(([a, b]) => ({ id: `${a.id}>${b.id}`, from: a.id, to: b.id })) })
    const everywhere: Scope = { ...scope('here', 'read', 'static', 'job'), flooded: true }
    const fix = (reason: 'overload' | 'timeout', node: number, d: Design) => pt.advise(cause(reason, node, 9), d, everywhere).fix
    const base: [PieceNode, PieceNode][] = [[server, db], [twin, db]]
    // Solta na folha não ajuda ninguém. Ligada, a dica já não fala dela.
    expect(fix('overload', 1, sheet(...base))).toMatch(/um cache.*uma CDN.*uma fila com workers.*um limitador/)
    expect(fix('overload', 1, sheet(...base, [server, cache]))).not.toContain('cache')
    expect(fix('overload', 1, sheet(...base, [server, queue]))).not.toContain('fila')
    expect(fix('timeout', 1, sheet(...base, [client, cdn]))).not.toContain('CDN')
    expect(fix('timeout', 1, sheet(...base, [client, limiter]))).not.toContain('limitador')
    // Quem está sem o cache é o outro servidor: pra ele, e pro banco dos dois, ainda serve.
    expect(fix('overload', 2, sheet(...base, [server, cache]))).toContain('um cache')
    expect(fix('overload', 3, sheet(...base, [server, cache]))).toContain('um cache')
    expect(fix('overload', 3, sheet(...base, [server, cache], [twin, cache]))).not.toContain('cache')
    // Réplica que já divide as leituras com o banco também não volta como conselho. Só quando a
    // prancha tem outra réplica pra pôr: aí o conselho é mais uma.
    const used = { ...everywhere, room: () => false }
    expect(pt.advise(cause('overload', 2, 9), hinted.failover, used).fix).not.toContain('réplica')
    expect(pt.advise(cause('overload', 2, 9), hinted.failover, everywhere).fix).toContain('mais uma réplica recebe parte das leituras')
    expect(pt.advise(cause('overload', 2, 9), hinted.alone, everywhere).fix).toContain('uma réplica divide as leituras')
    expect(pt.advise(cause('overload', 2, 9), hinted.alone, everywhere).fix).not.toContain('mais uma réplica')
  })

  it('com o banco cheio, a saída é a do que mais chegou nele, e o conselho diz a fatia', () => {
    const here: Scope = { ...scope('here', 'read', 'write'), flooded: true }
    const fixed: Scope = { ...here, has: (item) => (item === 'resize' ? 'never' : 'here') }
    const full = (load: NonNullable<Cause['load']>, design = hinted.alone, sheet = fixed) => pt.advise({ ...cause('overload', 2, 9), load }, design, sheet).fix
    const share = 'Do que o Banco recebeu nessa hora,'
    // Robô pede limitador, leitura repetida pede cache, leitura nova pede réplica.
    expect(full(loaded(['bot', 6], ['repeat', 3], ['write', 1]))).toBe(
      `${share} 6 de cada 10 pedidos vinham de robô. Pra evitar, um limitador corta o excesso de pedidos de um mesmo endereço antes de chegarem nos servidores.`,
    )
    expect(full(loaded(['repeat', 8], ['unique', 2]))).toBe(
      `${share} 8 de cada 10 pedidos eram leituras que alguém já tinha feito antes. Pra evitar, um cache guarda a resposta e entrega essas leituras sem chegar no Banco.`,
    )
    const fresh = full(loaded(['unique', 5], ['repeat', 3], ['write', 2]))
    expect(fresh).toBe(
      `${share} 5 de cada 10 pedidos eram leituras novas, que ninguém tinha feito antes: resposta guardada não serve pra elas. Pra evitar, uma réplica divide as leituras com o banco principal.`,
    )
    // Quem lê "um cache" põe um cache: no conselho da réplica essas palavras não podem aparecer.
    expect(fresh).not.toContain('um cache')
    expect(full(loaded(['unique', 7], ['write', 3]), hinted.failover)).toContain('Pra evitar, mais uma réplica recebe parte das leituras.')
    expect(full(loaded(['repeat', 199], ['write', 1]))).toContain(`${share} quase todos os pedidos eram leituras`)
    // Onde dá pra trocar a máquina, ela entra como segunda saída. Menos contra o robô: máquina pra atender robô é desperdício.
    expect(full(loaded(['repeat', 8], ['unique', 2]), hinted.alone, here)).toMatch(/sem chegar no Banco\. Uma máquina maior no Banco também dá mais vagas\.$/)
    expect(full(loaded(['bot', 8], ['unique', 2]), hinted.alone, here)).not.toContain('máquina maior')
    // A saída da maior fatia não serve aqui (o cache já está todo na folha): vale a da seguinte, se ela não for pequena.
    const cached: Scope = { ...fixed, room: (kind) => kind !== 'cache' }
    expect(full(loaded(['repeat', 6], ['unique', 4]), hinted.alone, cached)).toContain('4 de cada 10 pedidos eram leituras novas')
    expect(full(loaded(['repeat', 8], ['unique', 2]), hinted.alone, cached)).toMatch(/^Pra evitar, dá pra aliviar o banco/)
    // Gravação só o banco faz: nenhuma peça tira dele, e fica o conselho geral.
    expect(full(loaded(['write', 9], ['unique', 1]))).toMatch(/^Pra evitar, dá pra aliviar o banco/)
    // O servidor que lotou esperando o banco recebe o conselho do banco: a linha da causa já diz quem segurava.
    const held = { ...cause('overload', 1, 9), behind: 2, load: loaded(['unique', 5], ['repeat', 3], ['write', 2]) }
    expect(pt.advise(held, hinted.alone, fixed).fix).toBe(fresh)
    expect(pt.cause(held, hinted.alone, pt.requests)).toBe('O Servidor A recusou 9 pedidos: as vagas estavam presas esperando o Banco.')
    expect(pt.explain(held, hinted.alone, fixed)).toMatch(/Enquanto isso, o Banco estava com todas as vagas ocupadas: cada pedido segura a vaga do Servidor A até o Banco responder\.$/)
    // Quem segura também pode ser o serviço de fora, lento: a saída é a dele, o disjuntor.
    const outside: Design = { nodes: [...hinted.alone.nodes, piece('partner')], wires: hinted.alone.wires }
    const stalled = { ...cause('overload', 1, 9), behind: outside.nodes.length - 1 }
    expect(pt.cause(stalled, outside, pt.requests)).toBe('O Servidor A recusou 9 pedidos: as vagas estavam presas esperando o Parceiro.')
    expect(pt.explain(stalled, outside, fixed)).toMatch(/Enquanto isso, o Parceiro estava lento, levando 5 segundos pra responder: cada pedido que depende dele segura a vaga do Servidor A esse tempo todo\.$/)
    expect(pt.advise(stalled, outside, fixed).fix).toMatch(/^O serviço de fora não é seu.*Um disjuntor/)
  })

  it('no modo avançado, só sugere peça que a prancha tem', () => {
    const { alone } = hinted
    const only = (...here: string[]): Scope => ({ ...machines('never', 'read', 'static'), has: (item) => (here.includes(item) ? 'here' : 'never') })
    expect(pt.advise(cause('timeout', 2, 9), alone, only('resize'))).toEqual({ fix: 'Pra evitar, dá pra aliviar o banco: uma máquina maior tem mais núcleos.', note: '' })
    expect(pt.advise(cause('timeout', 2, 9), alone, only('resize', 'cache')).fix).toMatch(/um cache responde as leituras repetidas sem chegar nele\.$/)
    expect(pt.advise(cause('timeout', 1, 9), alone, only('resize', 'lb'))).toEqual({ fix: 'Pra evitar, dá pra dar mais núcleos ao servidor: uma máquina maior, ou mais servidores atrás de um balanceador.', note: '' })
  })

  describe('o aplicativo que tenta de novo', () => {
    const level = levelById('resultado')
    const words = wordsOf(pt, level).requests
    const { alone } = hinted
    const lab = machines('here', 'read')
    const silent = (tries: number, count = 43): Cause => ({ reason: 'no-answer', node: 2, count, job: false, after: 3000, tries })
    const waste = (short?: true): Cause => ({ ...silent(4), waste: { kind: 'again', count: 61, of: 90, ...(short ? { short } : {}) } })

    it('diz quem ficou sem resposta, em quanto tempo e em quantas tentativas', () => {
      expect(pt.cause(silent(1), alone, words)).toBe('43 pedidos ficaram sem resposta em 3 s, e o aplicativo não tentou de novo. A espera mais longa foi no Banco.')
      expect(pt.cause(silent(4), alone, words)).toBe('43 pedidos ficaram sem resposta depois de 4 tentativas. A espera mais longa foi no Banco.')
      expect(pt.cause(silent(4, 1), alone, words)).toBe('1 pedido ficou sem resposta depois de 4 tentativas. A espera mais longa foi no Banco.')
      expect(pt.cause({ reason: 'timeout', node: 2, count: 73, job: false, after: 20_000 }, alone, words)).toBe('73 usuários desistiram depois de 20 s. A espera mais longa foi no Banco.')
      expect(pt.mark(silent(4, 9))).toBe('9 sem resposta')
    })

    it('explica a espera, e não garante que ninguém recusou quando houve mais de uma tentativa', () => {
      expect(pt.explain(silent(1), alone, lab)).toBe('O aplicativo espera cada tentativa por 3 segundos. Nenhuma peça recusou esses pedidos: eles ficaram na espera, e foi aqui que passaram mais tempo.')
      expect(pt.explain(silent(4), alone, lab)).toBe('O aplicativo espera cada tentativa por 3 segundos. Ninguém recusou a última tentativa: ela ficou na espera. Somando todas, foi aqui que o pedido passou mais tempo.')
      // Quando é repetição, ela explica a espera, e onde foi a mais longa a linha do laudo já disse.
      expect(pt.explain(waste(), alone, lab)).toBe(
        'O aplicativo espera cada tentativa por 3 segundos. De tudo o que chegou no Banco (90 pedidos), 61 eram tentativas repetidas: o aplicativo manda de novo, e a que ele largou continua na fila.',
      )
    })

    it('manda insistir menos antes de comprar, e avisa quando a compra também falta', () => {
      expect(pt.advise(waste(), alone, lab)).toEqual({
        fix: 'Pra evitar, o aplicativo precisa insistir menos: clique nos usuários pra escolher o que ele faz quando fica sem resposta. Mais núcleos sem isso só atendem mais repetição.',
        note: '',
      })
      expect(pt.advise(waste(true), alone, lab).fix).toBe(
        'Pra evitar, o aplicativo precisa insistir menos: clique nos usuários pra escolher o que ele faz quando fica sem resposta. Mesmo assim esta peça vai precisar de mais núcleos: nem sem as repetições ela daria conta.',
      )
      // Uma tentativa só: a saída é tentar outra vez, não comprar banco.
      expect(pt.advise(silent(1), alone, lab).fix).toBe(
        'Pra evitar, uma tentativa só não basta: quem chega com o banco lento fica sem resposta. Clique nos usuários pra escolher o que o aplicativo faz nessa hora.',
      )
      expect(pt.advise(silent(4), alone, lab).fix).toContain('uma máquina maior tem mais núcleos')
    })
  })

  describe('a cópia que venceu', () => {
    const level = levelById('placar')
    const words = wordsOf(pt, level).requests
    const lab = machines('here', 'read', 'write')
    const design = (refill?: Refill): Design => {
      const nodes = [piece('client'), piece('server', 'A'), piece('db'), { ...piece('cache'), ...(refill ? { refill } : {}) }]
      return { nodes, wires: [[0, 1], [1, 2], [1, 3]].map(([a, b]) => ({ id: `${a}>${b}`, from: nodes[a].id, to: nodes[b].id })) }
    }
    const [DB, CACHE] = [2, 3]
    const same: Cause = { ...cause('memory', DB, 114), waste: { kind: 'same', count: 215, of: 377 } }

    it('a escolha "um busca" não diz onde os outros esperam: quem espera ocupa a memória do servidor, não a do cache', () => {
      // Dizia "ficam parados no cache": lido ao pé da letra, a memória a comprar seria a do cache.
      expect(pt.refill.does.one).toBe('Só o primeiro vai ao banco. Os outros esperam a cópia nova chegar.')
      expect(en.refill.does.one).toBe('Only the first goes to the database. The others wait for the new copy to arrive.')
      expect(pt.refill.does.one).not.toContain('no cache')
      expect(en.refill.does.one).not.toContain('in the cache')
    })

    it('o requisito fala das telas em dia, e a nota diz o que é o resto', () => {
      const fresh: Requirement = { type: 'fresh', min: 0.8 }
      expect(pt.requirement.label(fresh, words)).toBe('80% das telas em dia')
      expect(pt.requirement.note(fresh)).toBe('o resto pode ser cópia vencida do cache')
      expect(pt.requirement.value('fresh', 0.7737)).toBe('77,3%')
      expect(pt.requirement.summary({ type: 'fresh', value: 0.7737 })).toBe('77,3% em dia')
      expect(pt.requirement.value('fresh', NaN)).toBe('—')
    })

    it('conta as cópias vencidas, no laudo e a lápis', () => {
      expect(pt.cause(expired(CACHE, 79), design('stale'), words)).toBe('O Cache entregou 79 telas de uma cópia vencida.')
      expect(pt.cause(expired(CACHE, 1), design('stale'), words)).toBe('O Cache entregou 1 tela de uma cópia vencida.')
      expect([pt.mark(expired(CACHE, 9)), pt.mark(expired(CACHE, 1))]).toEqual(['9 cópias vencidas', '1 cópia vencida'])
      expect(pt.report.old('none')).toBe('Mas saiu mais cópia vencida do que a prancha aceita.')
      expect(pt.report.old('tolerated')).toBe('Isso a prancha tolera. O que ela não aceita é tanta cópia vencida.')
      expect(pt.report.old('failed')).toBe('E saiu mais cópia vencida do que a prancha aceita.')
      expect(pt.voice.failedOld).toBe('Reprovado. Saiu cópia vencida demais: a anotação em vermelho mostra de onde.')
    })

    it('todos buscando a mesma coisa: aponta o cache que já existe, ou sugere um', () => {
      expect(pt.explain(same, design('all'), lab)).toMatch(/ De tudo o que chegou no Banco \(377 pedidos\), 215 pediam o que outro já estava buscando\.$/)
      expect(pt.explain({ ...late(DB, 90, 'read'), waste: same.waste }, design('all'), lab)).toBe(
        'Os pedidos foram atendidos, mas a resposta passou dos 2,5 s que a prancha pede, e foi aqui que eles ficaram mais tempo. De tudo o que chegou no Banco (377 pedidos), 215 pediam o que outro já estava buscando.',
      )
      expect(pt.advise(same, design('all'), lab).fix).toBe('Pra evitar, só um pedido precisa ir ao banco: clique no cache pra escolher quem busca a cópia nova quando a antiga vence.')
      const bare = design()
      const without: Design = { nodes: bare.nodes.slice(0, CACHE), wires: bare.wires.slice(0, 2) }
      expect(pt.advise(same, without, lab).fix).toBe('Pra evitar, um cache guarda o que o banco montou e entrega a mesma cópia pra todo mundo, em vez de montar de novo a cada pedido.')
    })

    it('quem espera no cache está esperando o banco: a dica fala dele, e da outra escolha', () => {
      const waiting = cause('timeout', CACHE, 9)
      expect(pt.explain(waiting, design('one'), lab)).toContain('Estavam parados no cache, esperando a cópia nova que um deles foi buscar no banco.')
      expect(pt.explain(waiting, design('all'), lab)).not.toContain('parados no cache')
      const [one, stale] = [pt.advise(waiting, design('one'), lab).fix, pt.advise(waiting, design('stale'), lab).fix]
      expect(one).toBe('Pra evitar, a cópia nova precisa ficar pronta antes: com mais núcleos, o banco monta ela sem deixar na fila. Outra saída é clicar no cache e deixar os outros receberem a antiga enquanto isso.')
      // Com os outros já recebendo a antiga, só espera quem chega antes da primeira cópia.
      expect(stale).toBe('Pra evitar, a cópia nova precisa ficar pronta antes: com mais núcleos, o banco monta ela sem deixar na fila.')
    })
  })

  it('narra o começo de cada fase com o rótulo dela', () => {
    const phases = pt.levels['pane-as-seis'].phases
    expect(pt.event({ t: 10_000, tone: 'warn', code: 'phase', index: 1 }, design, { phases, requests: pt.requests })).toBe('Um servidor a menos.')
  })
})

describe('inglês', () => {
  const server = piece('server', 'A')
  const queue = piece('queue')
  const design: Design = { nodes: [piece('client'), server, queue], wires: [] }
  const cause = (reason: FailReason, node: number, count: number, job = false): Cause => ({ reason, node, count, job })
  const { money, seconds, clockTime, rate, number, list } = en.format

  it('usa ponto decimal e cifrão', () => {
    expect(money(540)).toBe('$540')
    expect(seconds(2500)).toBe('2.5 s')
    expect(seconds(450)).toBe('0.45 s')
    expect(clockTime(18_090)).toBe('18.0 s')
    expect(number(0.5)).toBe('0.5')
    expect(rate(0.9696)).toBe('96.9%')
    expect(rate(1)).toBe('100%')
    expect(en.requirement.value('p95', 2501)).toBe('2.6 s')
  })

  it('descreve cada requisito', () => {
    const label = (req: Requirement) => en.requirement.label(req, en.requests)
    expect(label({ type: 'success', min: 0.97 })).toBe('97% of requests served')
    expect(label({ type: 'success', min: 0.9, kinds: ['read'] })).toBe('90% of lookups served')
    expect(label({ type: 'p95', max: 2500 })).toBe('95% of replies within 2.5 s')
    expect(label({ type: 'jobs', min: 1 })).toBe('Every invoice done by the end')
    expect(label({ type: 'jobs', min: 0.9 })).toBe('90% of invoices done')
    expect(label({ type: 'budget', max: 560 })).toBe('Cost at most $560 a month')
    expect(en.requirement.summary({ type: 'success', value: 0.9696 })).toBe('96.9% served')
  })

  it('peça com marca dispensa artigo; sem marca, leva "the"', () => {
    const lb = piece('lb')
    const all: Design = { nodes: [lb, server, queue, piece('replica')], wires: [] }
    expect(en.pieceName(server)).toBe('Server A')
    expect(en.pieceName({ kind: 'db', tag: '2' })).toBe('Database 2')
    expect(en.event({ t: 0, tone: 'bad', code: 'crash', node: 1 }, all, { phases: [], requests: en.requests })).toBe('Server A went down.')
    expect(en.event({ t: 0, tone: 'bad', code: 'crash', node: 2 }, all, { phases: [], requests: en.requests })).toBe('The Queue went down.')
    expect(en.event({ t: 0, tone: 'info', code: 'detected', node: 1, by: [0] }, all, { phases: [], requests: en.requests })).toBe(
      'The Balancer noticed Server A was down and stopped sending requests there.',
    )
    expect(en.event({ t: 0, tone: 'bad', code: 'fail', reason: 'down', node: 2 }, all, { phases: [], requests: en.requests })).toBe(
      'Requests are still arriving at the Queue, which is down. Those are lost.',
    )
  })

  it('lista com vírgula antes do "and" a partir de três', () => {
    expect(list(['a'])).toBe('a')
    expect(list(['a', 'b'])).toBe('a and b')
    expect(list(['a', 'b', 'c'])).toBe('a, b, and c')
    expect(en.idle([server])).toBe("Server A didn't get a single request.")
    expect(en.idle([queue, server])).toBe("The Queue and Server A didn't get a single request.")
    const twin = (tag: string, count: number) => ({ piece: piece('server', tag), count })
    expect(en.same([twin('C', 3), twin('B', 2)])).toBe('The same for Server C (3) and Server B (2).')
    expect(en.same([twin('B', 9), twin('C', 8), twin('D', 5), twin('E', 4)])).toBe('The same at 4 other parts like it: 26 more in all.')
    expect(en.unhelpful({ node: at('limiter'), why: 'no-cut', passed: 378 }, everything)).toBe('The Limiter let all 378 requests through: in this test there was nobody to cut.')
    expect(en.unhelpful({ node: at('cache'), why: 'no-hit', hits: 6, of: 164 }, everything)).toBe('The Cache only had the answer stored for 6 of 164 requests: almost nothing repeats here.')
    expect(en.unhelpful({ node: at('breaker'), why: 'never-open' }, everything)).toBe("The Breaker never opened: the outside service didn't stall in this test.")
    expect(en.unhelpful({ node: at('replica'), why: 'spare', ok: 544, with: 544, total: 545 }, everything)).toBe("The Replica wasn't needed: run again without that part, the test served the same 544 of 545 requests.")
  })

  it('concorda em número', () => {
    expect(en.cause(cause('overload', 1, 76), design, en.requests)).toBe('Server A refused 76 requests: slots busy and the waiting line full.')
    expect(en.cause(cause('down', 1, 1), design, en.requests)).toBe('1 request was sent to Server A after it went down.')
    expect(en.cause(cause('down', 2, 4), design, en.requests)).toBe('4 requests were sent to the Queue after it went down.')
    expect(en.cause(cause('job-stuck', 2, 5, true), design, en.requests)).toBe('5 invoices were left in the Queue, never processed by the end.')
    expect(en.cause(cause('job-stuck', 2, 1, true), design, en.requests)).toBe('1 invoice was left in the Queue, never processed by the end.')
    expect(en.cause(cause('timeout', 1, 1), design, en.requests)).toBe('1 user gave up after 6 s. The longest wait was at Server A.')
    expect(en.cause(cause('timeout', 1, 3), design, en.requests)).toBe('3 users gave up after 6 s. The longest wait was at Server A.')
    expect(en.report.lost(1, 30)).toBe('1 of 30 requests was lost.')
    expect(en.report.lost(5, 30)).toBe('5 of 30 requests were lost.')
  })

  it('tells who was answered too late, with the name requests have on the sheet', () => {
    const line = (c: Cause) => en.cause(c, design, en.requests)
    expect(line(late(1, 52))).toBe('52 replies took more than 2.5 s. The longest wait was at Server A.')
    expect(line(late(1, 1))).toBe('1 reply took more than 2.5 s. The longest wait was at Server A.')
    expect(line(late(2, 9, 'read'))).toBe('9 lookups took more than 2.5 s. The longest wait was at the Queue.')
    expect(en.mark(late(1, 52))).toBe('52 were slow here')
    expect(en.mark(late(1, 1))).toBe('1 was slow here')
    expect(en.report.slow('none')).toBe('But some of the replies took longer than the sheet allows.')
    expect(en.report.slow('tolerated')).toBe("The sheet allows that. What it doesn't allow is how long the replies took.")
    expect(en.report.slow('failed')).toBe('And some of the replies took longer than the sheet allows.')
    expect(en.voice.failedTime).toBe('Rejected. The red notes show where requests were left waiting.')
  })

  it('explains the case in the hint, with the engine numbers and following the wiring', () => {
    const { alone, failover, onlyReplica, pulled } = hinted
    expect(en.explain(cause('overload', 1, 9), alone, scope('here'))).toBe(
      'Server A handles 6 requests at a time and keeps 6 more in the waiting line. Anything that arrives with all of that taken is refused right away.',
    )
    expect(en.explain(cause('overload', 2, 9), alone, scope('here'))).toContain('The Database handles 3 operations at a time')
    expect(en.explain(cause('down', 2, 5), alone, scope('here'))).toContain('take 1 second to notice')
    expect(en.explain(cause('timeout', 1, 4), alone, scope('here'))).toContain('waits 6 seconds for the answer')
    expect(en.explain(cause('db-down', 1, 2), alone, scope('here'))).toBe(
      'Once Server A notices the database is down, it has no other one to use: it answers with an error right away, until the database comes back.',
    )
    expect(en.explain(cause('db-down', 1, 2), failover, scope('here'))).toContain('2.5 seconds after the crash')
    expect(en.explain(cause('db-down', 1, 2), onlyReplica, scope('here'))).toContain('Server A is connected to the replica alone')
    expect(en.explain(cause('db-down', 5, 2), alone, scope('here'))).toContain('tries 3 times and gives up')
    expect(en.explain(cause('db-down', 5, 2, true), hinted.strangers, scope('here'))).toContain("The Replica takes over as the main database, but Worker A isn't connected to it.")
    expect(en.explain(cause('db-down', 1, 2), hinted.strangers, scope('here'))).toBe(
      "When the database goes down, the Replica takes over as the main one, and Server A isn't connected to it: it has nowhere to write.",
    )
    expect(en.explain(cause('job-stuck', 4, 3, true), alone, scope('here'))).toContain('With no worker')
    expect(en.explain(cause('job-stuck', 4, 3, true), pulled, scope('here'))).toContain('Each worker does 2 at a time and takes about 3.5 seconds on each, counting the write to the database')
    expect(en.explain(cause('job-stuck', 5, 1, true), pulled, scope('here'))).toContain('still being processed')
    expect(en.explain(cause('queue-full', 4, 8), pulled, scope('here'))).toContain('holds up to 80 tasks')
  })

  it('with a full database, the way out is picked by what reached it the most', () => {
    const fixed: Scope = { ...scope('here', 'read', 'write'), flooded: true, has: (item) => (item === 'resize' ? 'never' : 'here') }
    const full = (load: NonNullable<Cause['load']>, design = hinted.alone) => en.advise({ ...cause('overload', 2, 9), load }, design, fixed).fix
    const share = 'Of what the Database received at that time,'
    expect(full(loaded(['bot', 6], ['repeat', 4]))).toBe(`${share} 6 in every 10 requests came from a bot. To avoid it, a limiter cuts the excess requests from a single address before they reach the servers.`)
    expect(full(loaded(['repeat', 8], ['unique', 2]))).toBe(`${share} 8 in every 10 requests were reads someone had already made before. To avoid it, a cache keeps the answer and serves those reads without reaching the Database.`)
    const fresh = full(loaded(['unique', 5], ['repeat', 3], ['write', 2]))
    expect(fresh).toBe(`${share} 5 in every 10 requests were new reads, which nobody had made before: a stored answer is no use for them. To avoid it, a replica shares the reads with the main database.`)
    expect(full(loaded(['unique', 7], ['write', 3]), hinted.failover)).toContain('To avoid it, one more replica takes part of the reads.')
    expect(full(loaded(['repeat', 199], ['write', 1]))).toContain(`${share} nearly all requests were reads`)
    expect(full(loaded(['write', 9], ['unique', 1]))).toMatch(/^To avoid it, take load off the database/)
    const held = { ...cause('overload', 1, 9), behind: 2, load: loaded(['unique', 5], ['repeat', 3], ['write', 2]) }
    expect(en.advise(held, hinted.alone, fixed).fix).toBe(fresh)
    const outside: Design = { nodes: [...hinted.alone.nodes, piece('partner')], wires: hinted.alone.wires }
    const stalled = { ...cause('overload', 1, 9), behind: outside.nodes.length - 1 }
    expect(en.cause(stalled, outside, en.requests)).toBe('Server A refused 9 requests: its slots were held waiting for the Partner.')
    expect(en.explain(stalled, outside, fixed)).toMatch(/Meanwhile, the Partner was slow, taking 5 seconds to answer: each request that depends on it holds a slot on Server A all that time\.$/)
    expect(en.advise(stalled, outside, fixed).fix).toMatch(/^The outside service isn't yours/)
  })

  it('on sheets with a bot or an outside service, the hint points to the part that fixes it', () => {
    const { alone } = hinted
    const partner: PieceNode = piece('partner')
    const outside: Design = { nodes: [...alone.nodes, partner], wires: alone.wires }
    const flood: Scope = { ...scope('here', 'read'), flooded: true }
    expect(en.advise(cause('overload', 1, 9), alone, flood).fix).toContain('a limiter cuts the excess requests from a single address')
    expect(en.advise(cause('overload', 1, 9), alone, scope('here', 'read')).fix).not.toContain('limiter')
    const later = en.advise(cause('timeout', outside.nodes.length - 1, 4), outside, scope('later', 'write'))
    expect(later.fix).toMatch(/^The outside service isn't yours/)
    expect(later.note).toBe("The Breaker isn't on this sheet. Later in the game you'll find situations where you can use this part.")
    expect(en.explain(cause('breaker-open', 1, 5), alone, scope('here'))).toContain('opens after 3 failures in a row')
    expect(en.explain(cause('breaker-timeout', 1, 5), alone, scope('here'))).toContain('waits 1.2 seconds for the outside service')
    expect(en.explain(cause('limited', 1, 5), alone, scope('here'))).toContain('past 2 per second')
  })

  it('in advanced mode it talks about cores, not counted slots', () => {
    const { alone, pulled } = hinted
    const lab = machines('here', 'read', 'job')
    expect(en.explain(cause('job-stuck', 4, 3, true), pulled, lab)).toContain('Each worker processes one task per core at a time')
    expect(en.advise(cause('job-stuck', 4, 3, true), pulled, lab).fix).toContain('machines with more cores')
    expect(en.advise(cause('timeout', 1, 2), alone, lab).fix).toContain('give the server more cores')
    expect(en.advise(cause('timeout', 2, 2), alone, lab).fix).toContain('a bigger machine has more cores')
    expect(en.explain(cause('memory', 1, 6), alone, lab)).toContain('GB of memory')
    expect(en.advise(cause('memory', 1, 6), alone, lab).fix).toContain('Memory family')
    expect(en.advise(cause('memory', 1, 6), alone, lab).fix).toContain('more cores, so that requests leave before it fills up')
    expect(en.advise(cause('memory', 2, 6), alone, lab).fix).toBe(
      'To avoid it, the database needs more memory (a bigger machine, or one from the Memory family) or a shorter wait inside it: more cores answer faster, a cache answers repeated reads without reaching it, and a replica shares the reads with the main database.',
    )
    expect(en.advise(cause('memory', 2, 6), alone, machines('here', 'write')).fix).not.toMatch(/cache|replica/)
    expect(en.advise(cause('fault', 1, 6), alone, lab).fix).toMatch(/^It can't go to zero: while the fault lasts/)
  })

  it('on slow replies, explains the wait and points to the neighbor with room to spare', () => {
    const { alone } = hinted
    const lab = machines('here', 'read')
    const two: Design = { ...alone, nodes: alone.nodes.map((n) => (n.kind === 'server' ? { ...n, machine: 'C2' } : n)) }
    expect(en.explain(late(1, 9), alone, lab)).toBe(
      'The requests were served, but the reply took longer than the 2.5 s the sheet asks for, and this is where they spent the most time. It is a single core, handling one request at a time: with it busy, whatever arrives has to wait.',
    )
    expect(en.explain(late(1, 9), two, lab)).toContain('There are 2 cores, each handling one request at a time: with all of them busy, whatever arrives has to wait.')
    expect(en.explain(late(1, 9), alone, scope('here', 'read'))).toContain('Server A handles 6 at a time: with the slots taken, whatever arrives has to wait.')
    expect(en.advise(late(1, 9), two, lab)).toEqual(en.advise(cause('timeout', 1, 9), two, lab))
    const spare = { ...late(1, 9), spare: 5 }
    expect(en.explain(spare, two, lab)).toMatch(/ Meanwhile, Worker A had a free core\.$/)
    expect(en.advise(spare, two, lab).fix).toBe(
      "To avoid it, use the room there already is before adding another machine: how much each server gets depends on how the load balancer splits the requests. If that isn't enough, this server needs more cores.",
    )
  })

  it('does not suggest swapping a machine that came already bought', () => {
    const { alone } = hinted
    const bought: Design = { ...alone, nodes: alone.nodes.map((n) => (n.kind === 'server' ? { ...n, machine: 'C2', locked: true } : n)) }
    const lab = machines('here')
    const fix = "This machine is already bought and can't be swapped. To avoid it, split its requests with more servers behind a load balancer, or with bigger ones."
    for (const c of [late(1, 9), cause('timeout', 1, 9), cause('overload', 1, 9), cause('memory', 1, 9)]) expect(en.advise(c, bought, lab).fix, c.reason).toBe(fix)
    expect(en.advise({ ...late(1, 9), spare: 5 }, bought, lab).fix).not.toContain('more cores')
  })

  it('says what would avoid it, using only what fits the test', () => {
    const { alone, failover, pulled } = hinted
    const reads = scope('here', 'read')
    expect(en.advise(cause('overload', 1, 9), alone, reads)).toEqual({
      fix: 'To avoid it, give the server more slots: a bigger machine, or more servers behind a load balancer. Taking work off the server helps too: a cache answers repeated reads without going to the database.',
      note: '',
    })
    expect(en.advise(cause('timeout', 1, 2), alone, reads).fix).not.toContain('queue')
    expect(en.advise(cause('timeout', 1, 2), alone, scope('here', 'read', 'job')).fix).toContain('a queue with workers takes the heavy tasks out of it')
    expect(en.advise(cause('overload', 2, 4), alone, reads).fix).toBe(
      'To avoid it, take load off the database: a bigger machine has more slots, a cache answers repeated reads without reaching it, and a replica shares the reads with the main database.',
    )
    expect(en.advise(cause('job-stuck', 4, 3, true), alone, reads).fix).toBe('To avoid it, connect at least one worker to the queue.')
    expect(en.advise(cause('job-stuck', 4, 3, true), pulled, reads).fix).toContain('each extra one processes 2 tasks at a time')
    expect(en.advise(cause('db-down', 1, 2), alone, reads).fix).toContain('2.5 seconds after the crash, takes the writes too')
    expect(en.advise(cause('db-down', 1, 2), failover, reads).fix).toMatch(/^It can't go to zero with these parts/)
    // The worker writes too: with no wire to the replica that takes over, the advice is to connect it.
    expect(en.advise(cause('db-down', 5, 2, true), hinted.strangers, reads).fix).toBe(
      'To avoid it, connect Worker A to the Replica too: when the main database goes down, the replica takes over, and the worker starts writing to it.',
    )
    expect(en.advise(cause('db-down', 1, 2), hinted.strangers, reads).fix).toBe('To avoid it, connect Server A to the Replica too: it is the one that takes over as the main database when it goes down.')
    expect(en.advise(cause('db-down', 5, 2, true), hinted.backed, reads).fix).toMatch(/^It can't go to zero with these parts.*the worker writes again as soon as it takes over/)
    expect(en.advise(cause('db-down', 5, 2, true), hinted.replicaOnly, reads).fix).toBe('To avoid it, connect Worker A to the main database too: that is where the worker writes while it is up.')
    expect(en.explain(cause('db-down', 5, 2, true), hinted.replicaOnly, scope('here'))).toContain('Worker A is connected to the replica alone')
    expect(en.cause(cause('db-down', 5, 2, true), hinted.strangers, { ...en.requests, job: { one: 'delivery', many: 'deliveries' } })).toBe(
      'Worker A had no database for 2 deliveries: the one it was connected to went down.',
    )
    expect(en.advise(cause('down', 2, 5), failover, reads).fix).toMatch(/^It can't go to zero: a crash always takes/)
    expect(en.advise(cause('down', 2, 5), failover, reads).fix).toContain('already shrinks the loss')
    expect(en.advise(cause('down', 2, 5), alone, reads).fix).toContain('It can get smaller: with a replica connected to the database and to the servers')
  })

  it('says so when the way out is a part the sheet does not have', () => {
    const { alone } = hinted
    const only = (...here: string[]): Scope => ({ has: (item) => (here.includes(item) ? 'here' : 'later'), sends: (kind) => kind === 'read', machines: false, flooded: false, room: () => true })
    expect(en.advise(cause('overload', 1, 9), alone, only('resize', 'lb')).note).toBe(
      "The Cache isn't on this sheet. Later in the game you'll find situations where you can use this part.",
    )
    expect(en.advise(cause('overload', 1, 9), alone, only()).note).toBe(
      "The Balancer and the Cache aren't on this sheet. Later in the game you'll find situations where you can use these parts. Changing the machine size comes in later in the game.",
    )
    expect(en.advise(cause('db-down', 1, 2), alone, scope('never')).note).toBe("The Replica isn't among this sheet's parts.")
    expect(en.advise(cause('db-down', 1, 2), alone, scope('here')).note).toBe('')
  })

  it('on the sheet where the app tries again, says how long it waited, how many times, and what was repeated', () => {
    const { alone } = hinted
    const [words, lab] = [wordsOf(en, levelById('resultado')).requests, machines('here', 'read')]
    const silent = (tries: number): Cause => ({ reason: 'no-answer', node: 2, count: 43, job: false, after: 3000, tries })
    const waste: Cause = { ...silent(4), waste: { kind: 'again', count: 61, of: 90 } }
    expect(en.cause(silent(1), alone, words)).toBe("43 requests got no answer within 3 s, and the app didn't try again. The longest wait was at the Database.")
    expect(en.cause(silent(4), alone, words)).toBe('43 requests got no answer after 4 attempts. The longest wait was at the Database.')
    expect(en.mark(silent(4))).toBe('43 got no answer')
    expect(en.explain(waste, alone, lab)).toBe(
      'The app waits 3 seconds on each attempt. Of everything that reached the Database (90 requests), 61 were repeated attempts: the app sends it again, and the one it gave up on is still in line.',
    )
    expect(en.advise(waste, alone, lab).fix).toBe('To avoid it, the app has to retry less: click the users to choose what it does when it gets no answer. More cores without that only serve more repeats.')
    expect(en.advise({ ...waste, waste: { ...waste.waste!, short: true } }, alone, lab).fix).toMatch(/this part will need more cores: it couldn't keep up without the repeats either\.$/)
    expect(en.advise(silent(1), alone, lab).fix).toContain("one attempt isn't enough")
  })

  it('on the sheet where the copy expires, talks about screens up to date and points to the cache', () => {
    const [words, lab] = [wordsOf(en, levelById('placar')).requests, machines('here', 'read')]
    const nodes = [piece('client'), piece('server', 'A'), piece('db'), { ...piece('cache'), refill: 'one' as const }]
    const sheet: Design = { nodes, wires: [[0, 1], [1, 2], [1, 3]].map(([a, b]) => ({ id: `${a}>${b}`, from: nodes[a].id, to: nodes[b].id })) }
    expect(en.requirement.label({ type: 'fresh', min: 0.8 }, words)).toBe('80% of screens up to date')
    expect(en.requirement.summary({ type: 'fresh', value: 0.7737 })).toBe('77.3% up to date')
    expect(en.cause(expired(3, 79), sheet, words)).toBe('The Cache served 79 screens from an expired copy.')
    expect([en.mark(expired(3, 9)), en.mark(expired(3, 1))]).toEqual(['9 expired copies', '1 expired copy'])
    expect(en.advise({ ...cause('memory', 2, 114), waste: { kind: 'same', count: 215, of: 377 } }, sheet, lab).fix).toBe(
      'To avoid it, only one request needs to go to the database: click the cache to choose who fetches the new copy when the old one expires.',
    )
    expect(en.advise(cause('timeout', 3, 9), sheet, lab).fix).toContain('click the cache and let the others get the old one meanwhile')
    expect(en.report.old('none')).toBe('But more replies came from an expired copy than the sheet allows.')
    expect(en.voice.failedOld).toBe('Rejected. Too many answers came from an expired copy: the red note shows where.')
  })

  it('does not suggest a part that is already wired, nor one an advanced sheet does not have', () => {
    const { alone, failover } = hinted
    const reads = scope('here', 'read')
    expect(en.advise(cause('overload', 2, 9), failover, { ...reads, room: () => false }).fix).not.toContain('replica')
    // The sheet still has a replica to place: one more is the advice.
    expect(en.advise(cause('overload', 2, 9), failover, reads).fix).toContain('one more replica takes part of the reads')
    expect(en.advise(cause('overload', 2, 9), alone, reads).fix).toContain('a replica shares the reads')
    expect(en.advise(cause('timeout', 2, 9), alone, { ...machines('never', 'read'), has: (item) => (item === 'resize' ? 'here' : 'never') })).toEqual({
      fix: 'To avoid it, take load off the database: a bigger machine has more cores.',
      note: '',
    })
  })

  it('narra o começo de cada fase com o rótulo dela', () => {
    const phases = en.levels['pane-as-seis'].phases
    expect(en.event({ t: 10_000, tone: 'warn', code: 'phase', index: 1 }, design, { phases, requests: en.requests })).toBe('One server short.')
  })
})
