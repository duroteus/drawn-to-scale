import { RESILIENCE, SPEED, TIMING, balanceOf, chosen, cpuMs, hopMs, insistsNow, machineOf, memoryOf, sizeOf, specOf, usesMachine, workMs } from './pieces.ts'
import type { PieceSpec } from './pieces.ts'
import { mulberry32, zipfSampler } from './rng.ts'
import type {
  CrashTarget,
  Design,
  FailReason,
  Frames,
  Fx,
  FxType,
  Hop,
  Level,
  NodeStats,
  PieceKind,
  PieceNode,
  ReqKind,
  ReqRec,
  RetryRules,
  SimEvent,
  SimEventBody,
  SimRun,
} from './types.ts'

/**
 * Simulação por eventos discretos. Dado um desenho e uma prancha, calcula de uma vez
 * tudo o que acontece no ensaio: cada viagem de cada pedido, o estado das peças ao longo
 * do tempo e o que deu errado. A interface só reproduz esse registro (dá pra pausar,
 * voltar e acelerar porque nada é calculado durante a animação).
 *
 * Regras gerais do mundo:
 * - Um fio A→B quer dizer "A chama B". A resposta volta pelo mesmo fio.
 * - Toda chamada recebe exatamente uma resposta (boa ou de erro).
 * - Peças com vagas (servidor, banco, cache) atendem `slots` pedidos por vez, seguram
 *   `queue` na espera e recusam o resto. Máquina maior tem mais das duas (`specOf`).
 * - Quem reveza entre vizinhos (balanceador, leituras) dá a cada um uma parte do
 *   movimento proporcional ao tamanho dele. No modo avançado o balanceador segue o
 *   algoritmo que o jogador escolheu (`Balance`).
 * - O servidor fica com a vaga presa enquanto espera o banco: banco lento trava servidor.
 * - Quando uma peça cai, os vizinhos levam `TIMING.detect` pra perceber.
 * - Ninguém cancela nada: quando o usuário (ou o aplicativo dele) desiste, o pedido que já
 *   entrou continua ocupando as peças até o fim, e a resposta volta pra ninguém.
 */

type Reply = { ok: true; hit?: boolean } | { ok: false; reason: FailReason; at: number }
type Msg = 'req' | 'get' | 'read' | 'write' | 'enqueue' | 'pay'

const OK: Reply = { ok: true }
const noop = () => {}

/** O diário avisa que as repetições tomaram conta do banco quando elas são `again` dos últimos `of` pedidos. */
const FLOOD = { again: 10, of: 20 } as const

interface Out {
  to: Rt
  wire: number
  /** Balanceador: quantos pedidos mandados por este fio ainda não voltaram. */
  open: number
}

/**
 * O pedido como as peças veem. Quando o aplicativo tenta de novo, cada tentativa é uma cópia
 * do pedido, com o mesmo número: pra quem atende, é outro pedido.
 */
interface Asked extends ReqRec {
  /** Não é a primeira tentativa. */
  again?: true
  /** Até quando o aplicativo espera esta tentativa. */
  until?: number
  /** O aplicativo já largou esta tentativa: o tempo que ela ainda gastar não é espera de ninguém. */
  gone?: true
}

/** Uma chamada em andamento: quem pediu espera `cb`. */
interface Ctx {
  req: Asked
  msg: Msg
  from: Rt
  to: Rt
  wire: number
  cb: (r: Reply) => void
  /** A peça que estava atendendo caiu: o que ela ainda fizer não vale mais. */
  dead: boolean
  replied: boolean
  /** Está com uma vaga (vCPU) da peça que atende. */
  cpu: boolean
  /** Modo avançado: memória que ocupa na peça que atende, em MB. */
  mem: number
}

interface JobMsg {
  req: ReqRec
  attempts: number
  queue: Rt
}

/** Estado de uma peça durante o ensaio. */
interface Rt {
  i: number
  node: PieceNode
  kind: PieceKind
  spec: PieceSpec
  out: Out[]
  inn: Rt[]
  up: boolean
  /** O que os vizinhos enxergam (atrasado em relação a `up`). */
  visibleUp: boolean
  /** No ar, mas com defeito: responde tudo com erro na hora. Os vizinhos não percebem. */
  faulty: boolean
  /** Balanceador no menos conexões: quantos pedidos já mandou pra um servidor com defeito. */
  lured: number
  /** Serviço de fora, ou banco: está lento (responde certo, mas demora). */
  slow: boolean
  /** Banco lento: quantas vezes mais cada consulta demora. */
  drag: number
  /** Disjuntor: 0 fechado (deixa passar), 1 aberto (recusa na hora), 2 testando com um pedido. */
  trip: 0 | 1 | 2
  /** Disjuntor: falhas seguidas, e até quando fica aberto. */
  fails: number
  openUntil: number
  /** Limitador: fichas do robô (quantos pedidos ainda passam) e quando foram contadas. */
  tokens: number
  refilled: number
  epoch: number
  busy: number
  /** Modo avançado: memória ocupada e memória total, em MB (sem limite no modo básico). */
  mem: number
  memCap: number
  waiting: { ctx: Ctx; run: () => void }[]
  active: Set<Ctx>
  rr: number
  rrRead: number
  /** Cache e CDN: itens guardados, do mais antigo pro mais recente, e quando cada cópia vence. */
  store: Map<number, number>
  /** Cache que manda um só buscar: o que já foi alguém buscar, e quem está esperando chegar. */
  fetching: Map<number, Ctx[]>
  /** Banco: quantos dos últimos pedidos que chegaram eram outra tentativa. */
  lately: boolean[]
  /** Fila: mensagens esperando. */
  msgs: JobMsg[]
  /** Worker: tarefas em processamento. */
  jobs: Set<JobMsg>
  /** Réplica: recebe replicação de um banco principal. */
  linked: boolean
  /** Réplica: assumiu como principal. */
  promoted: boolean
  stats: NodeStats
}

interface Ev {
  t: number
  seq: number
  fn: () => void
}

/** Agenda de eventos: fila de prioridade por tempo; empates saem na ordem em que entraram. */
class Agenda {
  now = 0
  heap: Ev[] = []
  seq = 0

  at(t: number, fn: () => void): void {
    const ev: Ev = { t: t < this.now ? this.now : t, seq: this.seq++, fn }
    const h = this.heap
    let i = h.length
    h.push(ev)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (before(h[p], ev)) break
      h[i] = h[p]
      i = p
    }
    h[i] = ev
  }

  after(ms: number, fn: () => void): void {
    this.at(this.now + ms, fn)
  }

  run(until: number): void {
    const h = this.heap
    while (h.length && h[0].t <= until) {
      const top = h[0]
      const last = h.pop()!
      if (h.length) {
        let i = 0
        for (;;) {
          let c = 2 * i + 1
          if (c >= h.length) break
          if (c + 1 < h.length && before(h[c + 1], h[c])) c++
          if (before(last, h[c])) break
          h[i] = h[c]
          i = c
        }
        h[i] = last
      }
      this.now = top.t
      top.fn()
    }
    this.now = until
  }
}

function before(a: Ev, b: Ev): boolean {
  return a.t < b.t || (a.t === b.t && a.seq < b.seq)
}

export interface Arrival {
  t: number
  client: string
  kind: ReqKind
  key: number
  /** Pedido de robô. */
  bot?: boolean
}

export function rateAt(points: [number, number][], s: number): number {
  if (!points.length) return 0
  if (s <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [t1, r1] = points[i]
    if (s <= t1) {
      const [t0, r0] = points[i - 1]
      return t1 === t0 ? r1 : r0 + ((r1 - r0) * (s - t0)) / (t1 - t0)
    }
  }
  return points[points.length - 1][1]
}

/**
 * Gera os pedidos da prancha. Depende só da prancha (nunca do desenho), então todo
 * projeto enfrenta exatamente o mesmo tráfego. Os intervalos têm um pouco de
 * irregularidade, mas sem rajadas aleatórias: os limites ficam nítidos. Rajada, só
 * quando a prancha pede (`burst`), e sempre do mesmo tamanho.
 */
export function arrivals(level: Level): Arrival[] {
  const rng = mulberry32(level.seed)
  const out: Arrival[] = []
  const step = 10
  for (const client of Object.keys(level.traffic).sort()) {
    for (const s of level.traffic[client]) {
      const pick = s.keys ? zipfSampler(s.keys.count, s.keys.skew) : null
      // Em rajada, a conta é em lotes: cada lote solta `burst` pedidos no mesmo instante.
      const burst = s.burst ?? 1
      let acc = 0
      let next = 0.3 + rng() * 0.7
      for (let t = 0; t < level.duration * 1000; t += step) {
        acc += (rateAt(s.rate, t / 1000) * step) / 1000 / burst
        while (acc >= next) {
          for (let i = 0; i < burst; i++) out.push({ t, client, kind: s.kind, key: pick ? pick(rng) : 0, ...(s.bot ? { bot: true } : {}) })
          next += 0.6 + rng() * 0.8
        }
      }
    }
  }
  out.sort((a, b) => a.t - b.t)
  return out
}

function emptyStats(): NodeStats {
  return { received: 0, done: 0, rejected: 0, lost: 0, hits: 0, misses: 0, peakQueue: 0, peakMem: 0 }
}

export function simulate(design: Design, level: Level): SimRun {
  const ag = new Agenda()
  const trafficEnd = level.duration * 1000
  /** Quanto o usuário espera. O aplicativo que tenta de novo segura ele por mais tempo. */
  const patience = level.retry ? level.retry.patience * 1000 : TIMING.patience
  const end = trafficEnd + Math.max(level.drain * 1000, patience + 500)
  const n = design.nodes.length

  /**
   * Modo avançado: a prancha traz o peso dos pacotes, e as máquinas contam CPU e memória
   * (ver o catálogo em `pieces.ts`). Sem isso, valem as vagas e os tempos fixos de sempre.
   */
  const packets = level.packets
  const mbOf = (req: ReqRec): number => packets?.[req.kind]?.mb ?? 0
  const memOf = (req: ReqRec): number => packets?.[req.kind]?.mem ?? 0
  /** O peso de uma peça no rodízio: os núcleos da máquina, ou o tamanho dela. */
  const weightOf = (r: Rt): number => (packets && usesMachine(r.kind) ? machineOf(r.node).vcpu : sizeOf(r.node))

  const hops: Hop[] = []
  const fx: Fx[] = []
  const events: SimEvent[] = []
  const reqs: ReqRec[] = []
  const noted = new Set<string>()

  const rts: Rt[] = design.nodes.map((node, i) => ({
    i,
    node,
    kind: node.kind,
    spec: specOf(node, packets),
    out: [],
    inn: [],
    up: true,
    visibleUp: true,
    faulty: false,
    lured: 0,
    slow: false,
    drag: 1,
    trip: 0,
    fails: 0,
    openUntil: 0,
    tokens: specOf(node, packets).cap,
    refilled: 0,
    epoch: 0,
    busy: 0,
    mem: 0,
    // A memória do cache é das respostas guardadas, não dos pedidos de passagem.
    memCap: packets && usesMachine(node.kind) && node.kind !== 'cache' ? memoryOf(machineOf(node)) : Infinity,
    waiting: [],
    active: new Set(),
    rr: 0,
    rrRead: 0,
    store: new Map(),
    fetching: new Map(),
    lately: [],
    msgs: [],
    jobs: new Set(),
    linked: false,
    promoted: false,
    stats: emptyStats(),
  }))
  const byId = new Map<string, Rt>()
  for (const r of rts) byId.set(r.node.id, r)
  design.wires.forEach((w, wire) => {
    const a = byId.get(w.from)
    const b = byId.get(w.to)
    if (!a || !b || a === b) return
    a.out.push({ to: b, wire, open: 0 })
    b.inn.push(a)
  })
  for (const r of rts) r.linked = r.kind === 'replica' && r.inn.some((p) => p.kind === 'db')

  // ───────────── narração ─────────────

  function emit(tone: SimEvent['tone'], body: SimEventBody): void {
    events.push({ t: ag.now, tone, ...body })
  }

  /** Narra só a primeira vez que algo acontece (senão vira ruído). */
  function once(key: string, tone: SimEvent['tone'], body: SimEventBody): void {
    if (noted.has(key)) return
    noted.add(key)
    emit(tone, body)
  }

  // ───────────── transporte ─────────────

  /** As marcas que os trechos de viagem de um pedido levam, pra animação desenhar diferente: robô, repetição, cópia velha. */
  const marks = (req: Asked): Pick<Hop, 'bot' | 'again' | 'until' | 'old'> => ({
    ...(req.bot ? { bot: true } : {}),
    ...(req.again ? { again: true } : {}),
    ...(req.until !== undefined ? { until: req.until } : {}),
    ...(req.old ? { old: true } : {}),
  })

  function call(from: Rt, o: Out, msg: Msg, req: Asked, cb: (r: Reply) => void): void {
    const d = hopMs(from.kind, o.to.kind)
    hops.push({ wire: o.wire, dir: 1, t0: ag.now, t1: ag.now + d, req: req.id, kind: req.kind, shape: msg === 'req' ? 'req' : 'sub', ...marks(req) })
    leave(req)
    const ctx: Ctx = { req, msg, from, to: o.to, wire: o.wire, cb, dead: false, replied: false, cpu: false, mem: 0 }
    ag.after(d, () => receive(ctx))
  }

  // Onde cada pedido passou o tempo. O tempo de viagem não é de peça nenhuma, e enquanto uma
  // peça espera a resposta de outra, quem está segurando o pedido é a outra.
  const stays = new Map<number, { at: number | null; since: number; spent: Map<number, number> }>()

  function leave(req: Asked): void {
    const stay = stays.get(req.id)
    if (!stay || stay.at === null || req.gone) return
    stay.spent.set(stay.at, (stay.spent.get(stay.at) ?? 0) + ag.now - stay.since)
    stay.at = null
  }

  function enter(req: Asked, node: Rt): void {
    if (req.gone) return
    leave(req)
    const stay = stays.get(req.id)
    if (stay) Object.assign(stay, { at: node.i, since: ag.now })
    else stays.set(req.id, { at: node.i, since: ag.now, spent: new Map() })
  }

  /**
   * A peça que mais segurou o pedido. Quando a resposta demora ou o usuário desiste, a culpa
   * é dela, e não da peça em que o pedido estava naquele instante: ele pode ter esperado cinco
   * segundos no servidor e acabado de chegar num banco folgado.
   */
  function heldAt(req: ReqRec): number {
    leave(req)
    let at = req.where
    let most = 0
    for (const [node, ms] of stays.get(req.id)?.spent ?? []) {
      // A pausa entre duas tentativas fica nos usuários, mas o motivo dela é de outra peça.
      if (ms > most && rts[node].kind !== 'client') [at, most] = [node, ms]
    }
    return at
  }

  function reply(ctx: Ctx, r: Reply): void {
    if (ctx.replied) return
    ctx.replied = true
    const d = hopMs(ctx.from.kind, ctx.to.kind)
    const shape = !r.ok ? 'err' : ctx.msg === 'get' && !r.hit ? 'miss' : 'ok'
    hops.push({ wire: ctx.wire, dir: -1, t0: ag.now, t1: ag.now + d, req: ctx.req.id, kind: ctx.req.kind, shape, ...marks(ctx.req) })
    leave(ctx.req)
    ag.after(d, () => {
      enter(ctx.req, ctx.from)
      ctx.cb(r)
    })
  }

  /** Aviso de mão única: não espera resposta (gravar no cache, replicar pro banco reserva). */
  function send(from: Rt, o: Out, req: Asked, onArrive: () => void): void {
    const d = hopMs(from.kind, o.to.kind)
    hops.push({ wire: o.wire, dir: 1, t0: ag.now, t1: ag.now + d, req: req.id, kind: req.kind, shape: 'aux', ...marks(req) })
    ag.after(d, onArrive)
  }

  /** Registra que `node` não conseguiu atender, e devolve o erro pra quem chamou. */
  function fail(node: Rt, reason: FailReason, type: FxType = 'reject'): Reply {
    fx.push({ t: ag.now, node: node.i, type })
    once(`fail:${reason}:${node.i}`, 'bad', { code: 'fail', reason, node: node.i })
    return { ok: false, reason, at: node.i }
  }

  function refuse(ctx: Ctx, reason: FailReason, type: FxType = 'reject'): void {
    reply(ctx, fail(ctx.to, reason, type))
  }

  function receive(ctx: Ctx): void {
    const node = ctx.to
    ctx.req.where = node.i
    enter(ctx.req, node)
    if (!node.up) {
      node.stats.lost++
      return refuse(ctx, 'down', 'lost')
    }
    node.stats.received++
    if (ctx.req.again) node.stats.again = (node.stats.again ?? 0) + 1
    if (node.faulty) {
      // Versão com defeito: devolve erro na hora, sem nem tentar atender.
      node.stats.rejected++
      fx.push({ t: ag.now, node: node.i, type: 'reject' })
      return reply(ctx, { ok: false, reason: 'fault', at: node.i })
    }
    switch (node.kind) {
      case 'lb':
        return lbRecv(node, ctx)
      case 'cdn':
        return cdnRecv(node, ctx)
      case 'server':
        return admit(node, ctx, () => serverRun(node, ctx))
      case 'cache':
        return admit(node, ctx, () => cacheRun(node, ctx))
      case 'db':
      case 'replica':
        return dbRecv(node, ctx)
      case 'queue':
        return queueRecv(node, ctx)
      case 'limiter':
        return limiterRecv(node, ctx)
      case 'breaker':
        return breakerRecv(node, ctx)
      case 'partner':
        return partnerRecv(node, ctx)
      default:
        return refuse(ctx, 'no-handler')
    }
  }

  // ───────────── vagas e sala de espera ─────────────

  function admit(node: Rt, ctx: Ctx, run: () => void): void {
    if (packets) {
      // Antes de tudo o pedido precisa caber na memória: é ela que limita quantos esperam.
      const need = node.memCap === Infinity ? 0 : memOf(ctx.req)
      if (node.mem + need > node.memCap) {
        node.stats.rejected++
        return refuse(ctx, 'memory')
      }
      node.mem += need
      ctx.mem = need
      if (node.mem > node.stats.peakMem) node.stats.peakMem = node.mem
    }
    if (node.busy < node.spec.slots) {
      node.busy++
      ctx.cpu = true
      node.active.add(ctx)
      run()
    } else if (node.waiting.length < node.spec.queue) {
      node.waiting.push({ ctx, run })
      if (node.waiting.length > node.stats.peakQueue) node.stats.peakQueue = node.waiting.length
    } else {
      node.stats.rejected++
      refuse(ctx, 'overload')
    }
  }

  function finish(node: Rt, ctx: Ctx, r: Reply): void {
    if (ctx.dead) return
    node.active.delete(ctx)
    node.mem -= ctx.mem
    ctx.mem = 0
    // No modo avançado a vaga pode já ter sido devolvida, enquanto o pedido esperava o banco.
    const held = ctx.cpu
    if (held) {
      ctx.cpu = false
      node.busy--
    }
    node.stats.done++
    reply(ctx, r)
    if (held) startNext(node)
  }

  /** Uma vaga ficou livre: entra o próximo da espera. */
  function startNext(node: Rt): void {
    const next = node.waiting.shift()
    if (next) {
      node.busy++
      next.ctx.cpu = true
      node.active.add(next.ctx)
      next.run()
    }
  }

  /**
   * Modo avançado: esperar a resposta de outra peça não gasta CPU. O pedido devolve a
   * vCPU (e o próximo da espera entra), mas continua ocupando memória até sair.
   */
  function yieldCpu(node: Rt, ctx: Ctx): void {
    if (!packets || !ctx.cpu) return
    ctx.cpu = false
    node.busy--
    startNext(node)
  }

  // ───────────── escolha de vizinhos ─────────────

  function pick(node: Rt, kind: PieceKind): Out | undefined {
    return node.out.find((o) => o.to.kind === kind && o.to.visibleUp)
  }

  /**
   * A ordem do rodízio: cada vizinho entra tantas vezes quanto o tamanho dele, intercalado
   * (P, M → P, M, M). Com todos do mesmo tamanho é a própria lista, na ordem dos fios.
   */
  function rotation(outs: Out[]): Out[] {
    let most = 1
    for (const o of outs) most = Math.max(most, weightOf(o.to))
    if (most === 1) return outs
    const order: Out[] = []
    for (let k = 0; k < most; k++) for (const o of outs) if (weightOf(o.to) > k) order.push(o)
    return order
  }

  function isData(o: Out): boolean {
    return o.to.kind === 'db' || o.to.kind === 'replica'
  }

  /** Leituras se revezam entre o banco principal e as réplicas. */
  function pickRead(node: Rt): Out | undefined {
    const c = rotation(node.out.filter((o) => isData(o) && o.to.visibleUp))
    return c.length ? c[node.rrRead++ % c.length] : undefined
  }

  /** Escritas vão só pro principal (ou pra réplica que assumiu o lugar dele). */
  function pickPrimary(node: Rt): Out | undefined {
    return pick(node, 'db') ?? node.out.find((o) => o.to.kind === 'replica' && o.to.promoted && o.to.visibleUp)
  }

  function noData(node: Rt): Reply {
    return fail(node, node.out.some(isData) ? 'db-down' : node.kind === 'worker' ? 'worker-no-db' : 'no-db')
  }

  // ───────────── servidor ─────────────

  function serverRun(node: Rt, ctx: Ctx): void {
    const req = ctx.req
    ag.after(packets ? workMs(node.kind, req.kind, packets) : node.spec.work, () => {
      if (ctx.dead) return
      if (req.kind === 'static') {
        // No modo avançado, entregar o arquivo é o próprio trabalho de tratar o pedido.
        if (packets) finish(node, ctx, OK)
        else ag.after(node.spec.staticMs, () => finish(node, ctx, OK))
      } else if (req.kind === 'read') {
        yieldCpu(node, ctx)
        readData(node, ctx, (r) => finish(node, ctx, r))
      } else if (req.kind === 'write') {
        yieldCpu(node, ctx)
        if (!outside) return writeData(node, req, (r) => finish(node, ctx, r))
        // Com um serviço de fora na prancha, a gravação depende dele: primeiro ele, depois o banco.
        // Se houver disjuntor ligado, a chamada passa por ele.
        const via = pick(node, 'breaker') ?? pick(node, 'partner')
        if (!via) return finish(node, ctx, fail(node, 'no-partner'))
        call(node, via, 'pay', req, (r) => {
          if (ctx.dead) return
          if (!r.ok) return finish(node, ctx, r)
          writeData(node, req, (w) => finish(node, ctx, w))
        })
      } else {
        const q = pick(node, 'queue')
        if (q) {
          // Com fila: anota a tarefa e libera o usuário na hora.
          yieldCpu(node, ctx)
          call(node, q, 'enqueue', req, (r) => finish(node, ctx, r))
        } else {
          // Sem fila: processa ali mesmo, com a vaga presa o tempo todo.
          ag.after(packets ? cpuMs(mbOf(req), SPEED.job) : node.spec.jobMs, () => {
            if (ctx.dead) return
            yieldCpu(node, ctx)
            writeData(node, req, (r) => {
              if (r.ok && !ctx.dead) req.jobDone = ag.now
              finish(node, ctx, r)
            })
          })
        }
      }
    })
  }

  function readData(node: Rt, ctx: Ctx, done: (r: Reply) => void): void {
    const req = ctx.req
    const cache = pick(node, 'cache')
    const fromDb = (fill: Out | undefined): void => {
      const src = pickRead(node)
      if (!src) {
        if (fill) surrender(fill.to, req.key)
        return done(noData(node))
      }
      if (level.expires) twin(src.to, req.key)
      call(node, src, 'read', req, (r) => {
        if (level.expires) searches.set(req.key, searches.get(req.key)! - 1)
        // Quem foi buscar caiu no caminho, ou voltou de mãos vazias: outro tem que ir no lugar dele.
        if (fill && (ctx.dead || !r.ok)) surrender(fill.to, req.key)
        if (ctx.dead) return
        if (r.ok && fill && fill.to.up) send(node, fill, req, () => put(fill.to, req.key))
        done(r)
      })
    }
    if (!cache) return fromDb(undefined)
    call(node, cache, 'get', req, (r) => {
      if (r.ok && !r.hit && ctx.dead) surrender(cache.to, req.key)
      if (ctx.dead) return
      if (r.ok && r.hit) return done(r)
      fromDb(r.ok ? cache : undefined)
    })
  }

  /** Quantas buscas de cada item estão em andamento no banco, nas pranchas em que a cópia vence. */
  const searches = new Map<number, number>()

  /** Mais uma busca deste item. Se já havia outra em andamento, o banco vai fazer o mesmo trabalho duas vezes. */
  function twin(db: Rt, key: number): void {
    const others = searches.get(key) ?? 0
    if (others) db.stats.same = (db.stats.same ?? 0) + 1
    searches.set(key, others + 1)
  }

  function writeData(node: Rt, req: Asked, done: (r: Reply) => void): void {
    const primary = pickPrimary(node)
    if (!primary) return done(noData(node))
    call(node, primary, 'write', req, done)
  }

  // ───────────── limitador, serviço de fora e disjuntor ─────────────

  /** Há um serviço de fora no desenho: as gravações dependem dele. */
  const outside = rts.some((r) => r.kind === 'partner')

  /**
   * O limitador conta os pedidos por endereço de origem. Cada cliente de verdade manda
   * pouco e passa sempre. O robô é um endereço só mandando sem parar: passam `cap` por
   * segundo, e o resto volta com erro dali mesmo, sem chegar aos servidores.
   */
  function limiterRecv(node: Rt, ctx: Ctx): void {
    const origin = node.out.find((o) => (o.to.kind === 'lb' || o.to.kind === 'server') && o.to.visibleUp)
    ag.after(node.spec.work, () => {
      if (ctx.req.bot) {
        const cap = node.spec.cap
        node.tokens = Math.min(cap, node.tokens + ((ag.now - node.refilled) / 1000) * cap)
        node.refilled = ag.now
        if (node.tokens < 1) {
          node.stats.rejected++
          fx.push({ t: ag.now, node: node.i, type: 'reject' })
          once(`limiting:${node.i}`, 'good', { code: 'limiting', node: node.i })
          return reply(ctx, { ok: false, reason: 'limited', at: node.i })
        }
        node.tokens -= 1
      }
      if (!origin) return refuse(ctx, 'cdn-no-origin')
      node.active.add(ctx)
      call(node, origin, 'req', ctx.req, (r) => {
        node.active.delete(ctx)
        node.stats.done++
        reply(ctx, r)
      })
    })
  }

  /** O serviço de fora responde sempre certo. Quando está lento, demora `RESILIENCE.stall`. */
  function partnerRecv(node: Rt, ctx: Ctx): void {
    node.active.add(ctx)
    ag.after(node.slow ? RESILIENCE.stall : node.spec.work, () => {
      node.active.delete(ctx)
      node.stats.done++
      reply(ctx, OK)
    })
  }

  /**
   * O disjuntor repassa a chamada pro serviço de fora, mas não espera pra sempre: passado
   * `RESILIENCE.wait`, devolve erro e conta uma falha. Com `cap` falhas seguidas ele abre:
   * recusa na hora, sem nem chamar, por `RESILIENCE.open`. Depois deixa um pedido só passar
   * pra testar: se voltar bem, fecha; se não, abre de novo.
   */
  function breakerRecv(node: Rt, ctx: Ctx): void {
    const partner = node.out.find((o) => o.to.kind === 'partner')
    if (!partner) return refuse(ctx, 'no-partner')
    if (node.trip === 1 && ag.now >= node.openUntil) node.trip = 2
    else if (node.trip !== 0) {
      // Aberto, ou já testando com outro pedido: este volta na hora.
      node.stats.rejected++
      fx.push({ t: ag.now, node: node.i, type: 'reject' })
      return reply(ctx, { ok: false, reason: 'breaker-open', at: node.i })
    }
    const probing = node.trip === 2
    let settled = false
    const failed = (): void => {
      node.fails++
      if (probing || node.fails >= node.spec.cap) {
        const first = node.trip !== 1 && !probing
        node.trip = 1
        node.openUntil = ag.now + RESILIENCE.open
        if (first) {
          fx.push({ t: ag.now, node: node.i, type: 'trip' })
          emit('warn', { code: 'tripped', node: node.i, of: partner.to.i })
        }
      }
    }
    node.active.add(ctx)
    ag.after(RESILIENCE.wait, () => {
      if (settled) return
      settled = true
      node.active.delete(ctx)
      node.stats.rejected++
      failed()
      fx.push({ t: ag.now, node: node.i, type: 'reject' })
      reply(ctx, { ok: false, reason: 'breaker-timeout', at: node.i })
    })
    call(node, partner, 'pay', ctx.req, (r) => {
      if (settled) return
      settled = true
      node.active.delete(ctx)
      if (r.ok) {
        node.fails = 0
        node.stats.done++
        if (probing) {
          node.trip = 0
          fx.push({ t: ag.now, node: node.i, type: 'recover' })
          emit('good', { code: 'reset', node: node.i })
        }
      } else failed()
      reply(ctx, r)
    })
  }

  // ───────────── banco e réplica ─────────────

  function dbRecv(node: Rt, ctx: Ctx): void {
    const write = ctx.msg === 'write'
    if (node.kind === 'replica' && !node.promoted) {
      if (write) return refuse(ctx, 'replica-readonly')
      if (!node.linked) return refuse(ctx, 'replica-empty')
    }
    if (level.retry && insistsNow(design)) flooded(node, ctx)
    admit(node, ctx, () => {
      const own = packets ? workMs(node.kind, ctx.req.kind, packets) : write ? node.spec.writeMs : node.spec.readMs
      ag.after(own * node.drag, () => {
        if (ctx.dead) return
        if (write) {
          for (const o of node.out) if (o.to.kind === 'replica' && o.to.up) send(node, o, ctx.req, noop)
        }
        finish(node, ctx, OK)
      })
    })
  }

  /** Avisa, uma vez, quando as repetições tomam conta do banco. */
  function flooded(node: Rt, ctx: Ctx): void {
    const { lately } = node
    lately.push(ctx.req.again === true)
    if (lately.length > FLOOD.of) lately.shift()
    const again = lately.filter(Boolean).length
    if (lately.length === FLOOD.of && again >= FLOOD.again) once(`flood:${node.i}`, 'bad', { code: 'flood', node: node.i, again, of: FLOOD.of })
  }

  // ───────────── cache e CDN ─────────────

  /** Até quando vale uma cópia guardada agora. Só a do cache vence, e só se a prancha diz. */
  const lifeOf = (node: Rt): number => (level.expires && node.kind === 'cache' ? ag.now + level.expires * 1000 : Infinity)

  function put(node: Rt, key: number): void {
    if (!node.up) return
    node.store.delete(key)
    node.store.set(key, lifeOf(node))
    if (node.store.size > node.spec.cap) node.store.delete(node.store.keys().next().value!)
    renewed(node, key)
    const waiting = node.fetching.get(key)
    node.fetching.delete(key)
    for (const ctx of waiting ?? []) {
      node.stats.hits++
      finish(node, ctx, { ok: true, hit: true })
    }
  }

  /** Quem ia buscar a cópia nova caiu, ou não trouxe nada: o próximo da espera vai no lugar dele. */
  function surrender(node: Rt, key: number): void {
    const waiting = node.fetching.get(key)
    if (!waiting) return
    const next = waiting.shift()
    if (!next) {
      node.fetching.delete(key)
      return
    }
    node.stats.misses++
    finish(node, next, { ok: true, hit: false })
  }

  function lookup(node: Rt, key: number): boolean {
    const until = node.store.get(key)
    const hit = until !== undefined && until > ag.now
    if (hit) {
      node.store.delete(key)
      node.store.set(key, until)
      node.stats.hits++
    } else {
      node.stats.misses++
    }
    const total = node.stats.hits + node.stats.misses
    if (total >= 20 && node.stats.hits / total >= 0.5) once(`warm:${node.i}`, 'good', { code: 'cache-warm', node: node.i })
    return hit
  }

  function cacheRun(node: Rt, ctx: Ctx): void {
    ag.after(packets ? cpuMs(mbOf(ctx.req), SPEED.lookup) : node.spec.work, () => {
      if (ctx.dead) return
      const { req } = ctx
      const until = node.store.get(req.key)
      if (!level.expires || (until !== undefined && until > ag.now)) return finish(node, ctx, { ok: true, hit: lookup(node, req.key) })
      const how = chosen(node.node, 'refill')
      const waiting = node.fetching.get(req.key)
      // O primeiro a não achar cópia em dia vai buscar. Se cada um busca a sua, todos são o primeiro.
      if (how === 'all' || !waiting) {
        if (how !== 'all') node.fetching.set(req.key, [])
        if (until !== undefined) wanted(node, req.key)
        return finish(node, ctx, { ok: true, hit: lookup(node, req.key) })
      }
      if (until !== undefined) wanted(node, req.key)
      if (how === 'stale' && until !== undefined) {
        req.old = true
        node.stats.hits++
        node.stats.old = (node.stats.old ?? 0) + 1
        return finish(node, ctx, { ok: true, hit: true })
      }
      waiting.push(ctx)
      node.stats.peakQueue = Math.max(node.stats.peakQueue, waiting.length)
      yieldCpu(node, ctx)
    })
  }

  /** Quantos pedidos vieram atrás de cada cópia vencida, até a nova ficar pronta. */
  const crowd = new Map<string, number>()

  function wanted(node: Rt, key: number): void {
    const id = `${node.i}:${key}`
    crowd.set(id, (crowd.get(id) ?? 0) + 1)
  }

  /** Chegou a cópia nova. Narra a primeira vez em que tinha mais de um atrás da mesma coisa. */
  function renewed(node: Rt, key: number): void {
    const id = `${node.i}:${key}`
    const count = crowd.get(id) ?? 0
    crowd.delete(id)
    if (count > 1) once(`refill:${node.i}`, 'info', { code: 'refill', node: node.i, how: chosen(node.node, 'refill'), others: count - 1 })
  }

  function cdnRecv(node: Rt, ctx: Ctx): void {
    const req = ctx.req
    node.active.add(ctx)
    const done = (r: Reply): void => {
      if (ctx.dead) return
      node.active.delete(ctx)
      node.stats.done++
      reply(ctx, r)
    }
    const relay = (keep: boolean): void => {
      // A origem pode estar atrás do limitador: o que a CDN não tem guardado passa por ele.
      const origin = node.out.find((o) => (o.to.kind === 'lb' || o.to.kind === 'server' || o.to.kind === 'limiter') && o.to.visibleUp)
      if (!origin) return done(fail(node, 'cdn-no-origin'))
      call(node, origin, 'req', req, (r) => {
        if (ctx.dead) return
        if (r.ok && keep) put(node, req.key)
        done(r)
      })
    }
    // Só arquivo estático fica guardado na CDN. O resto ela só repassa pra origem.
    if (req.kind !== 'static') return relay(false)
    ag.after(node.spec.work, () => {
      if (ctx.dead) return
      if (lookup(node, req.key)) done({ ok: true, hit: true })
      else relay(true)
    })
  }

  // ───────────── balanceador ─────────────

  function lbRecv(node: Rt, ctx: Ctx): void {
    const servers = node.out.filter((o) => o.to.kind === 'server')
    const alive = servers.filter((o) => o.to.visibleUp)
    if (!alive.length) return refuse(ctx, servers.length ? 'lb-no-healthy' : 'lb-empty')
    node.active.add(ctx)
    const o = choose(node, alive)
    o.open++
    // Quem erra na hora fica com poucos pedidos em andamento, e o menos conexões lê isso como folga.
    // Sozinho atrás do balanceador ele recebe tudo de qualquer jeito: não tem vizinho pra comparar.
    if (o.to.faulty && alive.length > 1 && packets && balanceOf(node.node) === 'least' && ++node.lured === 5) {
      emit('warn', { code: 'lured', node: node.i, to: o.to.i })
    }
    call(node, o, 'req', ctx.req, (r) => {
      o.open--
      if (ctx.dead) return
      node.active.delete(ctx)
      node.stats.done++
      reply(ctx, r)
    })
  }

  /**
   * Qual servidor recebe o próximo pedido. No modo básico é sempre o rodízio ponderado
   * pelo tamanho da máquina. No avançado vale o algoritmo escolhido no balanceador.
   */
  function choose(node: Rt, alive: Out[]): Out {
    const how = packets ? balanceOf(node.node) : 'weighted'
    if (how === 'least') {
      // Menos conexões: o servidor com menos pedidos deste balanceador em andamento. No
      // empate vai o seguinte ao último escolhido, pra não cair sempre no mesmo.
      const start = node.rr % alive.length
      let best = alive[start]
      let at = start
      for (let k = 1; k < alive.length; k++) {
        const i = (start + k) % alive.length
        if (alive[i].open < best.open) {
          best = alive[i]
          at = i
        }
      }
      node.rr = at + 1
      return best
    }
    const order = how === 'round' ? alive : rotation(alive)
    return order[node.rr++ % order.length]
  }

  // ───────────── fila e workers ─────────────

  function queueRecv(node: Rt, ctx: Ctx): void {
    if (node.msgs.length >= node.spec.cap) {
      node.stats.rejected++
      return refuse(ctx, 'queue-full')
    }
    node.msgs.push({ req: ctx.req, attempts: 0, queue: node })
    ctx.req.jobAt = node.i
    if (node.msgs.length > node.stats.peakQueue) node.stats.peakQueue = node.msgs.length
    if (node.msgs.length >= 6) once(`backlog:${node.i}`, 'info', { code: 'backlog', node: node.i, depth: node.msgs.length })
    node.stats.done++
    reply(ctx, OK)
    pump(node)
  }

  /** Entrega mensagens pros workers que têm vaga, revezando entre eles. */
  function pump(q: Rt): void {
    if (!q.up) return
    const workers = q.out.filter((o) => o.to.kind === 'worker')
    let moved = workers.length > 0
    while (q.msgs.length && moved) {
      moved = false
      for (let k = 0; k < workers.length; k++) {
        const o = workers[(q.rr + k) % workers.length]
        // Modo avançado: além de uma vCPU livre, a tarefa tem que caber na memória do worker.
        const need = memOf(q.msgs[0].req)
        if (o.to.up && o.to.busy < o.to.spec.slots && o.to.mem + need <= o.to.memCap) {
          q.rr = (q.rr + k + 1) % workers.length
          o.to.busy++
          o.to.mem += need
          if (o.to.mem > o.to.stats.peakMem) o.to.stats.peakMem = o.to.mem
          deliver(q, o, q.msgs.shift()!)
          moved = true
          break
        }
      }
    }
  }

  function requeue(m: JobMsg): void {
    m.req.jobAt = m.queue.i
    m.queue.msgs.unshift(m)
    pump(m.queue)
  }

  function deliver(q: Rt, o: Out, m: JobMsg): void {
    const w = o.to
    const epoch = w.epoch
    const d = hopMs(q.kind, w.kind)
    hops.push({ wire: o.wire, dir: 1, t0: ag.now, t1: ag.now + d, req: m.req.id, kind: m.req.kind, shape: 'req' })
    ag.after(d, () => {
      // Se o worker caiu no caminho, a vaga reservada já foi zerada: a tarefa volta pra fila.
      if (w.epoch !== epoch) return requeue(m)
      m.req.jobAt = w.i
      w.jobs.add(m)
      w.stats.received++
      const need = memOf(m.req)
      let cpu = true
      const settle = (r: Reply): void => {
        if (w.epoch !== epoch || !w.jobs.has(m)) return
        w.jobs.delete(m)
        if (cpu) w.busy--
        w.mem -= need
        if (r.ok) {
          m.req.jobDone = ag.now
          w.stats.done++
          hops.push({ wire: o.wire, dir: -1, t0: ag.now, t1: ag.now + d, req: m.req.id, kind: m.req.kind, shape: 'ok' })
          const idle = q.out.every((x) => x.to.kind !== 'worker' || (x.to.busy === 0 && (!packets || x.to.jobs.size === 0)))
          if (!q.msgs.length && idle && noted.has(`backlog:${q.i}`)) once(`drained:${q.i}`, 'good', { code: 'drained', node: q.i })
        } else if (++m.attempts >= TIMING.attempts) {
          m.req.jobFail = r.reason
          m.req.jobAt = r.at
          w.stats.rejected++
        } else {
          ag.after(TIMING.retry, () => requeue(m))
        }
        pump(q)
      }
      ag.after(packets ? cpuMs(mbOf(m.req), SPEED.job) : w.spec.jobMs, () => {
        if (w.epoch !== epoch || !w.jobs.has(m)) return
        if (packets) {
          // Gravar o resultado é esperar o banco: a vCPU fica livre pra próxima tarefa.
          cpu = false
          w.busy--
          pump(q)
        }
        // A tarefa só termina quando o resultado é gravado no banco.
        const primary = pickPrimary(w)
        if (!primary) return settle(noData(w))
        call(w, primary, 'write', m.req, settle)
      })
    })
  }

  // ───────────── quedas ─────────────

  function crash(node: Rt): void {
    if (!node.up) return
    node.up = false
    const epoch = ++node.epoch
    fx.push({ t: ag.now, node: node.i, type: 'crash' })
    emit('bad', { code: 'crash', node: node.i })
    const dropped = [...node.active, ...node.waiting.map((w) => w.ctx)]
    node.active.clear()
    node.waiting = []
    node.busy = 0
    node.mem = 0
    node.store.clear()
    node.fetching.clear()
    node.stats.lost += dropped.length
    for (const ctx of dropped) {
      ctx.dead = true
      reply(ctx, { ok: false, reason: 'down', at: node.i })
    }
    const orphans = [...node.jobs]
    node.jobs.clear()
    for (const m of orphans) requeue(m)

    ag.after(TIMING.detect, () => {
      if (node.epoch !== epoch) return
      node.visibleUp = false
      const by = node.inn.filter((p) => p.kind !== 'client' && p.kind !== 'db').map((p) => p.i)
      if (by.length) emit('info', { code: 'detected', node: node.i, by })
    })
    if (node.kind === 'db') {
      const heir = node.out.map((o) => o.to).find((r) => r.kind === 'replica' && r.up)
      if (heir) {
        ag.after(TIMING.failover, () => {
          if (node.up || !heir.up) return
          heir.promoted = true
          emit('good', { code: 'promoted', node: heir.i, from: node.i })
        })
      }
    }
  }

  function recover(node: Rt): void {
    if (node.up) return
    node.up = true
    const epoch = ++node.epoch
    fx.push({ t: ag.now, node: node.i, type: 'recover' })
    emit('good', { code: 'recover', node: node.i })
    ag.after(TIMING.detect, () => {
      if (node.epoch === epoch) node.visibleUp = true
    })
    if (node.kind === 'worker') for (const p of node.inn) if (p.kind === 'queue') pump(p)
  }

  /** Sobe uma versão com defeito: a peça segue no ar, respondendo erro. Ninguém é avisado. */
  function fault(node: Rt): void {
    if (!node.up || node.faulty) return
    node.faulty = true
    fx.push({ t: ag.now, node: node.i, type: 'fault' })
    emit('bad', { code: 'fault', node: node.i })
  }

  function mend(node: Rt): void {
    if (!node.faulty) return
    node.faulty = false
    fx.push({ t: ag.now, node: node.i, type: 'recover' })
    emit('good', { code: 'fixed', node: node.i })
  }

  /** O serviço de fora trava, ou o banco fica `factor` vezes mais lento: continua respondendo certo, mas demora. */
  function stall(node: Rt, factor: number | undefined): void {
    if (node.slow) return
    node.slow = true
    node.drag = factor ?? 1
    fx.push({ t: ag.now, node: node.i, type: 'fault' })
    emit('bad', { code: 'slow', node: node.i, ...(factor ? { factor } : {}) })
  }

  function unstall(node: Rt): void {
    if (!node.slow) return
    node.slow = false
    node.drag = 1
    fx.push({ t: ag.now, node: node.i, type: 'recover' })
    emit('good', { code: 'fast', node: node.i })
  }

  function resolve(target: CrashTarget): Rt | undefined {
    if ('id' in target) return byId.get(target.id)
    const c = rts.filter((r) => r.kind === target.kind && r.up)
    if (!c.length) return undefined
    if (target.pick === 'first') return c[0]
    // `each` chega aqui já trocado por uma peça (ver `runTest`). Sem a troca, vale a mais ocupada.
    return c.reduce((a, b) => (b.stats.received > a.stats.received ? b : a))
  }

  // ───────────── usuários ─────────────

  function settle(req: ReqRec, r: Reply): void {
    req.t1 = ag.now
    req.held = heldAt(req)
    if (r.ok) {
      req.ok = true
      once('first-ok', 'good', { code: 'first-ok' })
    } else {
      req.reason = r.reason
      req.at = r.at
    }
  }

  function fire(a: Arrival): void {
    const client = byId.get(a.client)
    if (!client) return
    const req: ReqRec = { id: reqs.length, kind: a.kind, client: client.i, key: a.key, t0: ag.now, t1: -1, ok: false, where: client.i, held: client.i, ...(a.bot ? { bot: true } : {}) }
    reqs.push(req)
    client.stats.received++
    const entry = client.out[0]
    if (!entry) return settle(req, fail(client, 'no-entry'))
    ag.after(patience, () => {
      if (req.t1 < 0) quit(client, req, 'timeout')
    })
    if (level.retry) return attempt(client, entry, req, level.retry, 1)
    call(client, entry, 'req', req, (r) => {
      if (req.t1 < 0) settle(req, r)
    })
  }

  /** O erro que a última tentativa de um pedido trouxe, enquanto o aplicativo faz a pausa antes da próxima. */
  const refused = new Map<number, Reply>()

  /** Acabou sem resposta: o usuário cansou (`timeout`), ou o aplicativo não vai mais tentar (`no-answer`). */
  function quit(client: Rt, req: ReqRec, reason: 'timeout' | 'no-answer'): void {
    fx.push({ t: ag.now, node: client.i, type: 'timeout' })
    // Cansou no meio de uma pausa: o que deixou ele sem resposta foi a recusa, e não a espera.
    const error = refused.get(req.id)
    if (error) return settle(req, error)
    const at = heldAt(req)
    once(`fail:${reason}:${at}`, 'bad', { code: 'fail', reason, node: at })
    settle(req, { ok: false, reason, at })
  }

  /**
   * A tentativa número `n` de um pedido. O aplicativo espera `rules.answer` pela resposta. Sem
   * ela, ou com erro, faz o que o jogador escolheu: mostra o erro, manda de novo na hora, ou
   * manda de novo depois de uma pausa que dobra a cada vez.
   */
  function attempt(client: Rt, entry: Out, req: ReqRec, rules: RetryRules, n: number): void {
    const how = chosen(client.node, 'retry')
    const last = how === 'never' || n >= rules.tries
    const mine: Asked = { ...req, until: ag.now + rules.answer * 1000, ...(n > 1 ? { again: true } : {}) }
    req.tries = n
    const erred = refused.delete(req.id)
    if (n > 1) {
      client.stats.again = (client.stats.again ?? 0) + 1
      // Quem voltou com erro não deixou nada pra trás. A narração fala de quem ficou sem resposta.
      if (!erred) once(`resend:${client.i}`, 'warn', { code: 'resend', node: client.i })
    }
    let over = false
    const close = (): boolean => {
      if (over || req.t1 >= 0) return false
      over = true
      req.where = mine.where
      if (mine.old) req.old = true
      return true
    }
    const again = (): void => {
      ag.after(how === 'wait' ? rules.pause * 1000 * 2 ** (n - 1) : 0, () => {
        if (req.t1 < 0) attempt(client, entry, req, rules, n + 1)
      })
    }
    ag.after(rules.answer * 1000, () => {
      if (!close()) return
      leave(mine)
      mine.gone = true
      if (last) quit(client, req, 'no-answer')
      else again()
    })
    call(client, entry, 'req', mine, (r) => {
      if (!close()) return
      // O servidor que não tem como chamar o serviço de fora devolve um erro definitivo: não é
      // lotação nem lentidão, que passam. O aplicativo não insiste num erro desses.
      if (r.ok || last || r.reason === 'no-partner') return settle(req, r)
      refused.set(req.id, r)
      // A pausa que vem agora é por conta da peça que recusou por estar lotada: o tempo dela conta
      // lá, e não na peça que por acaso atender a tentativa seguinte. Só nas pranchas de vagas
      // contadas: nas de máquina, quem lota é a memória, e o laudo delas já conta de outro jeito.
      if (!packets && r.reason === 'overload') enter(mine, rts[r.at])
      again()
    })
  }

  // ───────────── amostragem ─────────────

  const count = Math.floor(end / TIMING.sample) + 1
  const frames: Frames = {
    dt: TIMING.sample,
    count,
    n,
    busy: new Uint16Array(count * n),
    queue: new Uint16Array(count * n),
    up: new Uint8Array(count * n),
    aux: new Float32Array(count * n),
    mem: new Uint16Array(count * n),
  }

  /** Quem espera no cache pela cópia que outro foi buscar. */
  const held = (r: Rt): number => [...r.fetching.values()].reduce((sum, waiting) => sum + waiting.length, 0)

  function sample(f: number): void {
    for (const r of rts) {
      const k = f * n + r.i
      frames.busy[k] = r.busy
      frames.queue[k] = r.kind === 'queue' ? r.msgs.length : r.waiting.length + held(r)
      frames.up[k] = r.up ? (r.faulty ? 2 : r.slow ? 3 : 1) : 0
      frames.mem[k] = Math.min(65535, Math.round(r.mem))
      const looked = r.stats.hits + r.stats.misses
      if (r.kind === 'breaker') frames.aux[k] = r.trip === 1 ? 1 : r.trip === 2 ? 0.5 : 0
      else if (r.kind === 'limiter') frames.aux[k] = r.stats.rejected
      else frames.aux[k] = r.kind === 'replica' ? (r.promoted ? 1 : 0) : looked ? r.stats.hits / looked : -1
    }
  }

  // ───────────── roteiro do ensaio ─────────────

  level.phases.forEach((p, index) => {
    ag.at(p.from * 1000, () => emit(p.tone === 'calm' ? 'info' : 'warn', { code: 'phase', index }))
  })
  for (const ev of level.events) {
    ag.at(ev.at * 1000, () => {
      const target = resolve(ev.target)
      if (!target) return
      if (ev.type === 'fault') {
        fault(target)
        if (ev.recoverAfter != null) ag.after(ev.recoverAfter * 1000, () => mend(target))
        return
      }
      if (ev.type === 'slow') {
        stall(target, ev.factor)
        if (ev.recoverAfter != null) ag.after(ev.recoverAfter * 1000, () => unstall(target))
        return
      }
      crash(target)
      if (ev.recoverAfter != null) ag.after(ev.recoverAfter * 1000, () => recover(target))
    })
  }
  ag.at(trafficEnd, () => emit('info', { code: 'traffic-end' }))
  for (const a of arrivals(level)) ag.at(a.t, () => fire(a))
  // Amostra depois de processar o que acontece naquele mesmo instante.
  for (let f = 0; f < count; f++) ag.at(f * TIMING.sample, () => ag.after(0, () => sample(f)))

  ag.run(end)

  for (const req of reqs) {
    if (req.t1 < 0) settle(req, { ok: false, reason: 'timeout', at: heldAt(req) })
    if (req.kind === 'job' && req.ok && req.jobDone == null && !req.jobFail) req.jobFail = 'job-stuck'
  }

  let maxHop = 0
  let quiet = trafficEnd
  for (const h of hops) {
    if (h.t1 - h.t0 > maxHop) maxHop = h.t1 - h.t0
    if (h.t1 > quiet) quiet = h.t1
  }
  for (const req of reqs) if (req.t1 > quiet) quiet = req.t1
  quiet = Math.min(quiet, end)

  return { end, trafficEnd, quiet, hops, maxHop, fx, events, reqs, stats: rts.map((r) => r.stats), frames }
}
