import type { WireRefusal } from '../engine/design.ts'
import { chosen, costAt, machineOf, MACHINES, memoryOf, RESILIENCE, specOf, SPECS, SPEED, TIMING, usesMachine } from '../engine/pieces.ts'
import type { Cause, Design, PieceKind, PieceNode, SimEvent, Size } from '../engine/types.ts'
import { API_RETRY, INTERVIEW_SCALE } from '../game/levels.ts'
import type { AdvancedId, CaseId, LevelId, Tier } from '../game/levels.ts'
import type { Reach, Remedy, Scope } from '../game/scope.ts'
import { PROVIDER_NAME, aliasOf, masked, provider } from './provider.ts'
import { SLOT_MS, WORKER_TASK_MS, cap, count, createFormat, dataOf, helped, inTen, namer, pairKey, reliefFor, requirementValue, sharesReads, worth } from './shared.ts'
import type { AdvancedText, CaseText, LevelText, Messages, PieceRef, PieceText, SheetWords, Vocab } from './types.ts'

/**
 * Inglês. Mesma estrutura de `pt.ts`, seção por seção, pra dar pra comparar lado a lado.
 *
 * Vocabulário fixo, pra a tradução não variar de uma tela pra outra:
 *   prancha, folha → sheet      peça → part           ligar, fio → connect, wire
 *   ensaio → test               laudo → report        pedido → request
 *   consulta → lookup           compra → order        nota fiscal → invoice
 *   vaga → slot                 fila de espera → waiting line (a peça "Fila" é Queue)
 *   recusar → refuse            cair → go down        projeto (o desenho) → design
 *
 * A padaria ganha nome em inglês (PãoJá vira BreadNow); a dona continua sendo a Marta. A moeda vira "$".
 */

/** 1st, 2nd, 3rd, 4th… 11th, 12th, 13th, 21st. */
function ordinal(n: number): string {
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${suffix}`
}

const format = createFormat({ tag: 'en-US', money: (amount) => `$${amount}`, and: 'and', serialComma: true })
const { money, seconds, rate } = format

const { server, db, cache, queue, worker, lb, limiter, breaker, partner } = SPECS

/** 2500 → "2.5 seconds" · 1000 → "1 second" */
function secs(ms: number): string {
  const s = ms / 1000
  return `${format.number(s)} ${s === 1 ? 'second' : 'seconds'}`
}

// ───────────── peças ─────────────

const plain: Record<PieceKind, PieceText> = {
  client: {
    label: 'Users',
    name: 'Users',
    does: 'The ones making the requests. They only know one address.',
    facts: () => [`They give up if the reply takes longer than ${seconds(TIMING.patience)}`],
  },
  cdn: {
    label: 'CDN',
    name: 'CDN',
    does: 'Sits between the users and the system. Keeps a copy of the photos and passes everything else on to the origin.',
    facts: () => ['Answers a repeated photo without touching the servers', 'The first time a photo is asked for, it fetches it from the origin'],
  },
  lb: {
    label: 'Balancer',
    name: 'Load balancer',
    does: 'Takes the requests and rotates them among the servers connected to it.',
    facts: () => [`Takes ${seconds(TIMING.detect)} to notice a server went down`, 'After that, it stops sending requests to it'],
  },
  server: {
    label: 'Server',
    name: 'Server',
    does: "Takes the request, does its part and fetches the data from another part. It doesn't keep anything.",
    facts: (s) => [
      `Handles ${s.slots} requests at a time`,
      `${s.queue} more wait in line, the rest are refused`,
      'Its slot stays busy while it waits for the database',
    ],
  },
  cache: {
    label: 'Cache',
    name: 'Cache',
    does: 'Fast memory next to the server. Answers right away anything that was asked before.',
    facts: () => [`Keeps the ${cache.cap} most recent items`, 'Starts empty and fills up with use'],
  },
  db: {
    label: 'Database',
    name: 'Database',
    does: 'Keeps the data. Every read and every write ends up here.',
    facts: (s) => [`Handles ${s.slots} operations at a time`, `A read takes ${seconds(db.readMs)}, a write takes ${seconds(db.writeMs)}`],
  },
  replica: {
    label: 'Replica',
    name: 'Replica',
    does: 'A copy of the primary database. Shares the reads with it and takes over if it goes down.',
    facts: (s) => [
      'Only has the data if the primary database is connected to it',
      `Handles ${s.slots} reads at a time`,
      `Takes ${seconds(TIMING.failover)} to take over the writes`,
    ],
  },
  queue: {
    label: 'Queue',
    name: 'Queue',
    does: 'Holds tasks for later. The server drops the task off and lets the customer go right away.',
    facts: () => [`Holds up to ${queue.cap} tasks`, 'Only drains if a worker is pulling from it'],
  },
  worker: {
    label: 'Worker',
    name: 'Worker',
    does: 'Pulls tasks from the queue and processes them at its own pace. When done, it saves the result to the database.',
    facts: () => [`Processes ${worker.slots} tasks at a time`, `Each task takes about ${seconds(WORKER_TASK_MS)}, counting the write to the database`],
  },
  limiter: {
    label: 'Limiter',
    name: 'Rate limiter',
    does: 'Sits at the entrance and counts the requests from each address. Whoever sends too many gets an error right there, before reaching the servers.',
    facts: () => [`Lets ${limiter.cap} requests per second through from each address`, 'A real customer sends few and always gets through'],
  },
  breaker: {
    label: 'Breaker',
    name: 'Circuit breaker',
    does: "Sits between the server and an outside service. Like a fuse-box breaker, it trips when the service starts failing, so the server's slots are not held up.",
    facts: () => [],
    states: {
      closed: { name: 'Closed', does: `calls go through. It waits ${seconds(RESILIENCE.wait)} for each answer.` },
      open: { name: 'Open', does: `after ${breaker.cap} failures in a row, it trips: errors right away for ${seconds(RESILIENCE.open)}.` },
      half: { name: 'Half-open', does: 'then one request goes through as a test. If it works, it closes. If not, it opens again.' },
    },
    statesNote: 'As in electricity: a closed circuit lets current through, an open one cuts it.',
  },
  partner: {
    label: 'Partner',
    name: 'Partner',
    does: 'A service run by another company, which the server calls before saving the order. It is not yours: you can not remove it or resize it.',
    facts: () => [`Answers in ${seconds(partner.work)} when it is well`, `When it stalls, it takes ${seconds(RESILIENCE.stall)}`],
  },
}

/** Com uma máscara de provedor escolhida, o nome de cada peça é o do serviço (ver provider.ts). */
const pieces = masked(plain, 'en')

const name = namer(pieces)

// ───────────── nomes com artigo ─────────────

/** "Server A" dispensa artigo; peça sem marca leva: "the Queue". */
const the = (p: PieceRef) => {
  if (p.tag) return name(p)
  // Com a máscara, a palavra do jogo vai depois do nome do serviço: "the SQS queue".
  const alias = aliasOf(p.kind, 'en')
  return alias && !alias.whole ? `the ${name(p)} ${p.kind === 'cdn' ? plain.cdn.label : plain[p.kind].label.toLowerCase()}` : `the ${name(p)}`
}
/** "The Queue" */
const The = (p: PieceRef) => cap(the(p))
/** Só os usuários são plural. */
const many = (p: PieceRef) => p.kind === 'client'

// ───────────── por que duas peças não se ligam ─────────────

const NOT_DB = "Users don't reach the database directly. The server is the one that reads and writes."
const LB_ONLY = 'The load balancer only spreads requests across servers.'
const CDN_ONLY = 'The CDN only passes requests on to a server or a load balancer.'
const CACHE_ALONE = "The cache doesn't fetch from the database on its own. The server checks the cache and, if it isn't there, goes to the database."

/** Só os pares em que a explicação ensina alguma coisa. Os outros ganham a frase genérica. */
export const whyNot: Record<string, string> = {
  [pairKey('client', 'db')]: NOT_DB,
  [pairKey('client', 'replica')]: NOT_DB,
  [pairKey('client', 'cache')]: "Users don't check the cache directly. The server does.",
  [pairKey('client', 'queue')]: "Users don't write to the queue. The server takes the request and leaves the task there.",
  [pairKey('client', 'worker')]: "Users don't talk to the worker. It only pulls tasks from the queue.",
  [pairKey('lb', 'db')]: LB_ONLY,
  [pairKey('lb', 'replica')]: LB_ONLY,
  [pairKey('lb', 'cache')]: LB_ONLY,
  [pairKey('lb', 'queue')]: LB_ONLY,
  [pairKey('lb', 'worker')]: LB_ONLY,
  [pairKey('lb', 'lb')]: "One load balancer behind another doesn't help here.",
  [pairKey('cdn', 'db')]: CDN_ONLY,
  [pairKey('cdn', 'replica')]: CDN_ONLY,
  [pairKey('cdn', 'cache')]: CDN_ONLY,
  [pairKey('cdn', 'queue')]: CDN_ONLY,
  [pairKey('cdn', 'worker')]: CDN_ONLY,
  [pairKey('server', 'server')]: "Servers don't call each other. To split the requests, put a load balancer in front of them.",
  [pairKey('server', 'worker')]: "The server doesn't call the worker. It leaves the task in the queue and the worker pulls it from there.",
  [pairKey('cache', 'db')]: CACHE_ALONE,
  [pairKey('cache', 'replica')]: CACHE_ALONE,
  [pairKey('db', 'db')]: "Two primary databases don't share data. To have a copy, use a replica.",
  [pairKey('db', 'queue')]: 'The queue hands tasks to the workers. The worker is the one that writes to the database.',
  [pairKey('replica', 'replica')]: 'A replica copies from the primary database, not from another replica.',
  [pairKey('client', 'breaker')]: 'The breaker does not serve users. It sits between the server and the outside service.',
  [pairKey('client', 'partner')]: 'Users do not talk to the partner. The server is the one that calls it.',
  [pairKey('lb', 'breaker')]: LB_ONLY,
  [pairKey('lb', 'partner')]: LB_ONLY,
  [pairKey('breaker', 'db')]: 'The breaker protects the call to the outside service, not the database.',
}

function refusal(why: WireRefusal): string {
  switch (why.code) {
    case 'self':
      return "A part can't connect to itself."
    case 'missing':
      return 'Part not found.'
    case 'pair':
      return whyNot[pairKey(why.a, why.b)] ?? `${pieces[why.a].label} and ${pieces[why.b].label} don't connect.`
    case 'duplicate':
      return 'These parts are already connected.'
    case 'replica-fed':
      return 'This replica already copies from another database.'
    case 'worker-fed':
      return 'This worker already pulls tasks from another queue.'
  }
}

// ───────────── narração do ensaio ─────────────

function event(ev: SimEvent, design: Design, { phases, requests }: SheetWords): string {
  const at = (i: number) => design.nodes[i]
  switch (ev.code) {
    case 'phase':
      return phases[ev.index] ? `${phases[ev.index]}.` : ''
    case 'first-ok':
      return 'The first reply made it back to the users.'
    case 'crash':
      return `${The(at(ev.node))} went down.`
    case 'recover':
      return `${The(at(ev.node))} is back up.`
    case 'fault':
      return `${The(at(ev.node))} got a broken release: it stays up but answers with an error right away. Nobody noticed.`
    case 'fixed':
      return `${The(at(ev.node))} is back on the good release.`
    case 'slow':
      if (ev.factor) return `${The(at(ev.node))} got ${format.number(ev.factor)} times slower. It still answers, but each ${requests.read.one} takes long.`
      return `${The(at(ev.node))} got slow: it still answers, but takes ${seconds(RESILIENCE.stall)}.`
    case 'fast':
      return `${The(at(ev.node))} is answering at its normal speed again.`
    case 'tripped':
      return `${The(at(ev.node))} opened: ${the(at(ev.of))} is not answering in time, so it started refusing right away and the server slots stay free.`
    case 'reset':
      return `${The(at(ev.node))} closed again: the test request came back fine.`
    case 'limiting':
      return `${The(at(ev.node))} started cutting the bot's excess.`
    case 'lured':
      return `${The(at(ev.node))} is sending extra requests to ${the(at(ev.to))}: a server that returns errors right away has few requests in progress and looks like the freest one.`
    case 'resend':
      return 'With no answer, the app sent a request again. The old one is still in there.'
    case 'flood':
      return `Of the last ${ev.of} requests that reached ${the(at(ev.node))}, ${ev.again} were repeats.`
    case 'refill': {
      const expired = `A copy in ${the(at(ev.node))} expired`
      if (ev.how === 'all') return `${expired}, and ${ev.others + 1} requests went to the database for it.`
      return `${expired}. One request fetched a new one, ${ev.others === 1 ? 'another' : ev.others} ${ev.how === 'one' ? 'waited' : 'got the old one'}.`
    }
    case 'detected': {
      const node = at(ev.node)
      if (ev.by.length === 1) {
        return `${The(at(ev.by[0]))} noticed ${the(node)} was down and stopped sending requests there.`
      }
      return `Its neighbors noticed ${the(node)} was down and stopped sending requests there.`
    }
    case 'promoted':
      return `${The(at(ev.node))} took over from the primary database and started accepting ${requests.write.many}.`
    case 'cache-warm':
      return at(ev.node).kind === 'cdn'
        ? `${The(at(ev.node))} now holds the ${requests.static.many}: more than half of them never reach the servers.`
        : `${The(at(ev.node))} warmed up: more than half of the ${requests.read.many} never reach the database.`
    case 'backlog': {
      const node = at(ev.node)
      const hasWorker = design.wires.some((w) => w.from === node.id)
      return hasWorker
        ? `${The(node)} is holding the tasks while the workers get through them.`
        : `${The(node)} is piling up tasks and has no worker to pull them.`
    }
    case 'drained':
      return `${The(at(ev.node))} is empty: the workers got through everything.`
    case 'traffic-end':
      return 'The traffic is over. Waiting for the last replies.'
    case 'fail':
      return failure(ev, design)
  }
}

function failure(ev: Extract<SimEvent, { code: 'fail' }>, design: Design): string {
  const node = design.nodes[ev.node]
  const N = The(node)
  switch (ev.reason) {
    case 'no-entry':
      return "The requests have nowhere to go: the users aren't connected to anything."
    case 'no-db':
      return `${N} got the request but has no database to ask.`
    case 'overload':
      if (node.kind === 'server') {
        return `${N} is full: ${specOf(node).slots} slots busy and the waiting line full. It started refusing requests.`
      }
      return `${N} is full: more is coming in than it can answer. It started refusing.`
    case 'memory':
      return `${N} ran out of memory for one more request: the ones inside it take up the rest. It started refusing.`
    case 'fault':
      return `${N} is broken: it answers with an error right away.`
    case 'limited':
      return `${N} cut a request: too many came from the same address.`
    case 'breaker-open':
      return `${N} is open: it refuses right away, without calling the outside service.`
    case 'breaker-timeout':
      return `${N} gave up waiting for the outside service.`
    case 'no-partner':
      return node.kind === 'breaker' ? `${N} is not connected to any outside service.` : `${N} needs the outside service to save and is not connected to it.`
    case 'down':
      return `Requests are still arriving at ${the(node)}, which is down. Those are lost.`
    case 'db-down':
      return `${N} lost its database: the one it was connected to went down.`
    case 'lb-empty':
      return `${N} has no server connected to pass the requests on to.`
    case 'lb-no-healthy':
      return `${N} has no server left that is up.`
    case 'cdn-no-origin':
      return `${N} has nowhere to fetch from: it needs a connection to a server or a load balancer.`
    case 'replica-empty':
      return `${N} doesn't have the data: it gets no copy from any database.`
    case 'replica-readonly':
      return `${N} only accepts reads.`
    case 'queue-full':
      return `${N} filled up and started refusing tasks.`
    case 'timeout':
      return `A user gave up waiting. The longest wait was at ${the(node)}.`
    case 'no-answer':
      return `The app gave up on a request nobody answered in time. The longest wait was at ${the(node)}.`
    case 'worker-no-db':
      return `${N} finished a task and has no database to save the result to.`
    case 'no-handler':
    case 'job-stuck':
      return `${N} couldn't handle it.`
  }
}

// ───────────── laudo ─────────────

function cause(c: Cause, design: Design, words: Vocab): string {
  const node = design.nodes[c.node]
  const N = The(node)
  const one = c.count === 1
  const requests = count(c.count, 'request', 'requests')
  const invoices = count(c.count, words.job.one, words.job.many)
  switch (c.reason) {
    case 'no-entry':
      return `${requests} had nowhere to go: the users aren't connected to any part.`
    case 'no-db':
      return `${N} got ${requests} with no database to ask.`
    case 'overload': {
      // The app tried again: the part refused every attempt, and the line counts only the request
      // that was lost for good. Saying "refused N" here would make the number clash with the part's.
      if (c.tries !== undefined && c.tries > 1) {
        const lost = `${cap(requests)} ${one ? 'was' : 'were'} lost at ${the(node)}: the app tried again, and on the last attempt `
        if (node.kind !== 'server') return `${lost}more was still coming in than it could answer.`
        return c.behind === undefined ? `${lost}its slots were busy and the waiting line full.` : `${lost}its slots were held waiting for ${the(design.nodes[c.behind])}.`
      }
      if (node.kind === 'server') {
        return c.behind === undefined
          ? `${N} refused ${requests}: slots busy and the waiting line full.`
          : `${N} refused ${requests}: its slots were held waiting for ${the(design.nodes[c.behind])}.`
      }
      return `${N} refused ${count(c.count, 'operation', 'operations')}: more came in than it could answer.`
    }
    case 'memory':
      if (c.copyAt !== undefined) return `${N} refused ${requests}: its memory was taken by requests waiting for the new copy from ${the(design.nodes[c.copyAt])}.`
      return c.behind === undefined
        ? `${N} refused ${requests}: ${one ? 'it' : 'they'} did not fit in its memory.`
        : `${N} refused ${requests}: its memory was taken by requests waiting for ${the(design.nodes[c.behind])}.`
    case 'fault':
      return `${N} answered ${requests} with an error: it was on the broken release.`
    case 'limited':
      return `${N} cut ${requests}: too many came from the same address.`
    case 'breaker-open':
    case 'breaker-timeout': {
      const open = c.reason === 'breaker-open'
      // The app tried again: the breaker refused every attempt, and the line counts only what was lost for good.
      if (c.tries !== undefined && c.tries > 1) {
        const lost = `${cap(count(c.count, words.write.one, words.write.many))} ${one ? 'was' : 'were'} lost at ${the(node)}: the app tried again, and on the last attempt `
        return open ? `${lost}it was still open.` : `${lost}it gave up waiting for the outside service.`
      }
      return open ? `${N} refused ${requests} right away: it was open, protecting the servers.` : `${N} gave up waiting for the outside service on ${requests}.`
    }
    case 'no-partner':
      return `${N} had no way to call the outside service for ${requests}.`
    case 'down':
      return `${requests} ${one ? 'was' : 'were'} sent to ${the(node)} after it went down.`
    case 'db-down':
      return `${N} had no database for ${c.job ? invoices : requests}: the one it was connected to went down.`
    case 'lb-empty':
      return `${N} got ${requests} with no server to pass ${one ? 'it' : 'them'} on to.`
    case 'lb-no-healthy':
      return `${N} had no server up for ${requests}.`
    case 'cdn-no-origin':
      return `${N} had nowhere to fetch from for ${requests}: it needs a connection to a server or a load balancer.`
    case 'replica-empty':
      return `${N} answered ${count(c.count, words.read.one, words.read.many)} with an error: it gets no copy from any database.`
    case 'replica-readonly':
      return `${N} refused ${count(c.count, 'write', 'writes')}: it only accepts reads.`
    case 'queue-full':
      return `${N} refused ${count(c.count, 'task', 'tasks')} because it was full.`
    case 'timeout':
      return `${count(c.count, 'user', 'users')} gave up after ${seconds(c.after ?? TIMING.patience)}. The longest wait was at ${the(node)}.`
    case 'no-answer': {
      const { after = TIMING.patience, tries = 1 } = c
      const tried = tries === 1 ? `within ${seconds(after)}, and the app didn't try again` : `after ${tries} attempts`
      return `${requests} got no answer ${tried}. The longest wait was at ${the(node)}.`
    }
    case 'old':
      return `${N} served ${count(c.count, words.read.one, words.read.many)} from an expired copy.`
    case 'late': {
      const w = c.req.kinds?.length === 1 ? words[c.req.kinds[0]] : { one: 'reply', many: 'replies' }
      return `${count(c.count, w.one, w.many)} took more than ${seconds(c.req.max)}. The longest wait was at ${the(node)}.`
    }
    case 'worker-no-db':
      return `${N} processed ${invoices} and had no database to save the result to.`
    case 'job-stuck':
      return node.kind === 'queue'
        ? `${invoices} ${one ? 'was' : 'were'} left in ${the(node)}, never processed by the end.`
        : `${invoices} ${one ? 'was' : 'were'} still at ${the(node)} when the test ended.`
    case 'no-handler':
      return `${N} couldn't handle ${requests}.`
  }
}

function mark(c: Cause): string {
  switch (c.reason) {
    case 'no-entry':
      return 'not connected'
    case 'no-db':
      return 'no database'
    case 'overload':
      return c.tries !== undefined && c.tries > 1 ? `${c.count} lost here` : `refused ${c.count}`
    case 'memory':
      return `out of memory: ${c.count}`
    case 'fault':
      return `broken: ${c.count} errors`
    case 'limited':
      return `cut ${c.count}`
    case 'breaker-open':
      return c.tries !== undefined && c.tries > 1 ? `${c.count} lost here` : `open: refused ${c.count}`
    case 'breaker-timeout':
      return `${c.count} unanswered`
    case 'no-partner':
      return 'no outside service'
    case 'down':
      return `${c.count} lost while down`
    case 'db-down':
      return 'lost its database'
    case 'lb-empty':
      return 'no servers'
    case 'lb-no-healthy':
      return 'nobody up'
    case 'cdn-no-origin':
      return 'no origin'
    case 'replica-empty':
      return 'no copy of the data'
    case 'replica-readonly':
      return 'read-only'
    case 'queue-full':
      return `full: refused ${c.count}`
    case 'timeout':
      return `${c.count} gave up here`
    case 'no-answer':
      return `${c.count} got no answer`
    case 'old':
      return count(c.count, 'expired copy', 'expired copies')
    case 'late':
      return `${c.count} ${c.count === 1 ? 'was' : 'were'} slow here`
    case 'worker-no-db':
      return 'nowhere to save'
    case 'job-stuck':
      return `${c.count} stuck here`
    case 'no-handler':
      return "can't handle this"
  }
}

const beside = (c: Cause, design: Design) => (c.spare === undefined ? '' : ` Meanwhile, ${the(design.nodes[c.spare])} had a free core.`)

function repeated(c: Cause, design: Design): string {
  if (!c.waste) return ''
  const { kind, count: n, of } = c.waste
  const out = ` Of everything that reached ${the(design.nodes[c.node])} (${count(of, 'request', 'requests')}), `
  if (kind === 'again') return `${out}${count(n, 'was a repeated attempt', 'were repeated attempts')}: the app sends it again, and the one it gave up on is still in line.`
  return `${out}${n} asked for what another one was already fetching.`
}

/** The names of the cache choice, as shown on screen: the report quotes one of them. */
const REFILL_NAMES = { all: 'Everyone fetches it', one: 'One fetches it, the others wait', stale: 'One fetches it, the others get the old one' }

const awaitsCopy = (node: PieceNode) => node.kind === 'cache' && chosen(node, 'refill') !== 'all'
const AWAITING = ' They were held in the cache, waiting for the new copy one of them went to fetch from the database.'

function explain(c: Cause, design: Design, scope: Scope): string {
  const base = explainPiece(c, design, scope)
  if (c.behind === undefined) return base
  // Filled up waiting for another part: the explanation says who was holding.
  const other = design.nodes[c.behind]
  const slot = `a slot on ${the(design.nodes[c.node])}`
  if (other.kind === 'partner') return `${base} Meanwhile, ${the(other)} was slow, taking ${secs(RESILIENCE.stall)} to answer: each request that depends on it holds ${slot} all that time.`
  // Advanced mode: waiting for the database holds no server core, it holds memory.
  if (c.reason === 'memory') {
    return `${base} Meanwhile, ${the(other)} had every core busy and a line waiting: each request keeps taking memory on ${the(design.nodes[c.node])} until ${the(other)} answers.`
  }
  return `${base} Meanwhile, ${the(other)} had every slot busy: each request holds ${slot} until ${the(other)} answers.`
}

/**
 * Memory filled up with no line for a core: says what was taking it. Only the server waits for
 * another part; in the database, whatever is inside without waiting for a core is being handled.
 */
function heldNotQueued(c: Cause, node: PieceNode): string {
  // More arrives than the cores can handle: requests pile up until memory is full.
  if (c.cores === 'short') return ` At those moments more work was arriving than the cores of ${the(node)} can handle: requests piled up inside until no more fit.`
  // Waiting for the cache's copy: the wait lasts as long as the build, and whoever waits stays in memory.
  if (c.copyAt !== undefined) {
    return ` At those moments hardly anyone was waiting for a core: the requests filling the memory were waiting for the new copy one of them went to fetch from the database. Until it arrives, each one keeps taking up the memory of ${the(node)}.`
  }
  // With the part that was holding them identified, the sentence about it tells this.
  if (c.cores !== 'free' || c.behind !== undefined) return ''
  const held = node.kind === 'server' ? 'were already being handled, or were waiting for another part to answer' : 'were already being handled'
  return ` At those moments hardly anyone was waiting for a core: the requests filling the memory ${held}.`
}

/**
 * Where to find more memory: the next machine up in the same family and, without paying for
 * cores, one from another family with the same cores. Only says what the catalogue has for
 * this part's machine. Comes with its punctuation, to follow "needs more memory, not more cores".
 */
function roomier(node: PieceNode): string {
  const mine = machineOf(node)
  const others = Object.values(MACHINES).filter((m) => m.gb > mine.gb)
  const up = others.some((m) => m.family === mine.family) ? ['one size up'] : []
  const across = others.some((m) => m.vcpu === mine.vcpu) ? ['a machine from another family with the same cores and more memory'] : []
  const where = [...up, ...across].join(', or ')
  return where ? `: ${where}` : ', and this is already the machine with the most memory in the catalogue'
}

/** What happened at the part of the cause, without looking at its neighbors. */
function explainPiece(c: Cause, design: Design, scope: Scope): string {
  const node = design.nodes[c.node]
  switch (c.reason) {
    case 'no-entry':
      return 'Every request leaves the users through a wire. With no wire coming out of them, the request is lost before it reaches any part.'
    case 'no-db':
      return 'To read or save data, the server needs a database connected to it. Without one, it answers with an error right away.'
    case 'overload': {
      const spec = specOf(node)
      if (!Number.isFinite(spec.slots) || !spec.queue) return 'More came in than the part can handle at once. Anything over the limit is refused right away.'
      const what = node.kind === 'server' ? 'requests' : 'operations'
      return `${The(node)} handles ${spec.slots} ${what} at a time and keeps ${spec.queue} more in the waiting line. Anything that arrives with all of that taken is refused right away.`
    }
    case 'memory':
      return `${The(node)} has ${format.number(machineOf(node).gb)} GB of memory, and each request takes a piece of it while it is inside, waiting or being handled. When the next one doesn't fit, it is refused right away.${heldNotQueued(c, node)}${beside(c, design)}${repeated(c, design)}`
    case 'fault':
      return `A broken release was published on ${the(node)}: while it is there, everything that arrives comes back with an error right away. The part stays up and answers fast, so its neighbors notice nothing and keep sending requests.`
    case 'limited':
      return `The limiter counts the requests from each address: past ${SPECS.limiter.cap} per second, it cuts the rest right away. That is how it holds back a bot without getting in the way of people using the site normally.`
    case 'breaker-open':
      return `The breaker opens after ${SPECS.breaker.cap} failures in a row from the outside service. Open, it refuses right away without calling the service: the request fails, but fast, and the server isn't left stuck waiting. After ${secs(RESILIENCE.open)} it goes half-open: it lets a single request through, to test whether the service is back.`
    case 'breaker-timeout':
      return `The breaker waits ${secs(RESILIENCE.wait)} for the outside service and gives up. These are the requests it still let through: after ${SPECS.breaker.cap} in a row, it opens.`
    case 'no-partner':
      return node.kind === 'breaker'
        ? 'The breaker sits between the server and the outside service. With no wire to the service, it has nobody to pass the request on to.'
        : 'On this sheet, saving depends on an outside service. With no wire from the server to it (directly or through a breaker), the write comes back with an error.'
    case 'down':
      if (c.stranded) return `${The(node)} went down. While it was out, whoever sends the requests had no other server to send them to: they kept going to ${the(node)}, and were lost.`
      return `When a part goes down, whatever was inside it is lost. And its neighbors take ${secs(TIMING.detect)} to notice: until then, they keep sending requests to it.`
    case 'db-down': {
      const data = dataOf(design, node)
      // There is a replica to take over from the database, but this part isn't connected to it.
      const stranger = data.standby && !data.heir ? data.standby : null
      if (node.kind === 'worker') {
        if (!data.primary && data.copy) {
          return `The worker only finishes a task when it saves the result to the database, and ${the(node)} is connected to the replica alone. The replica only accepts writes after it takes over as the main database.`
        }
        const tries = `The worker only finishes a task when it saves the result to the database. With the database down, it tries ${TIMING.attempts} times and gives up.`
        return stranger ? `${tries} ${The(stranger)} takes over as the main database, but ${the(node)} isn't connected to it.` : tries
      }
      if (!data.primary) {
        return `Writes only go in through the main database, and ${the(node)} is connected to the replica alone. The replica answers reads, but it doesn't accept writes.`
      }
      if (data.heir) {
        return `Once ${the(node)} notices the database is down, reads go to the replica. Writes only come back when the replica takes over as the main database, ${secs(TIMING.failover)} after the crash. In that gap, every write comes back with an error.`
      }
      if (stranger) {
        return `When the database goes down, ${the(stranger)} takes over as the main one, and ${the(node)} isn't connected to it: it has nowhere to write.`
      }
      return `Once ${the(node)} notices the database is down, it has no other one to use: it answers with an error right away, until the database comes back.`
    }
    case 'lb-empty':
      return "The load balancer doesn't answer anything on its own: it only passes requests on to the servers connected to it. With no server, every request comes back with an error."
    case 'lb-no-healthy':
      return 'Every server connected to the load balancer was down at the same time. With none up, it refuses whatever arrives until one of them comes back.'
    case 'cdn-no-origin':
      return "The CDN only keeps files. Anything it hasn't kept yet, and every request that isn't a file, it fetches from the origin: a server or a load balancer connected to it. With no origin up, the request comes back with an error."
    case 'replica-empty':
      return 'The replica is a copy: the data arrives through the wire coming from the main database. Without that wire it is empty, and every read comes back with an error.'
    case 'replica-readonly':
      return 'The replica only answers reads. Writes belong to the main database, unless it goes down and the replica takes over.'
    case 'queue-full':
      return `The queue holds up to ${queue.cap} tasks. When they arrive faster than the workers pull them, the queue fills up and refuses the ones that follow.`
    case 'timeout':
    case 'no-answer': {
      const { after = TIMING.patience } = c
      const wait = c.reason === 'timeout' ? `Each user waits ${secs(after)} for the answer and gives up.` : `The app waits ${secs(after)} on each attempt.`
      const waited =
        c.after === undefined || c.tries === 1
          ? ' No part refused these requests: they were left waiting, and this is where they spent the most time.'
          : ' Nobody refused the last attempt: it was left waiting. Adding them all up, this is where the request spent the most time.'
      return `${wait}${c.waste ? '' : waited}${awaitsCopy(node) ? AWAITING : ''}${beside(c, design)}${repeated(c, design)}`
    }
    case 'old':
      return 'When the copy expires, one request goes to fetch the new one, and until it is ready the others get the old one. The longer the database takes to build it, the more people get an expired copy.'
    case 'late': {
      const out = `The requests were served, but the reply took longer than the ${seconds(c.req.max)} the sheet asks for, and this is where they spent the most time.`
      if (awaitsCopy(node)) return `${out}${AWAITING}`
      if (c.waste) return `${out}${beside(c, design)}${repeated(c, design)}`
      if (scope.machines && usesMachine(node.kind)) {
        const { vcpu } = machineOf(node)
        const busy = vcpu === 1 ? 'It is a single core, handling one request at a time: with it busy' : `There are ${vcpu} cores, each handling one request at a time: with all of them busy`
        return `${out} ${busy}, whatever arrives has to wait.${beside(c, design)}`
      }
      const { slots } = specOf(node)
      return Number.isFinite(slots) ? `${out} ${The(node)} handles ${slots} at a time: with the slots taken, whatever arrives has to wait.` : out
    }
    case 'worker-no-db':
      return `The worker only finishes a task when it saves the result to a database. With no database connected to it, it tries ${TIMING.attempts} times and gives up: the work is lost.`
    case 'job-stuck':
      if (node.kind !== 'queue') {
        return 'The task was accepted, but it was still being processed when the test ended. More work came in than could be finished in time.'
      }
      return design.wires.some((w) => w.from === node.id)
        ? `Tasks came into the queue faster than the workers could handle. ${scope.machines ? 'Each worker processes one task per core at a time' : `Each worker does ${worker.slots} at a time and takes about ${secs(WORKER_TASK_MS)} on each, counting the write to the database`}: whatever was left in the queue when the test ended was never processed.`
        : 'The queue only holds the tasks: the workers connected to it do the processing. With no worker, the tasks sit there until the end.'
    case 'no-handler':
      return "This part doesn't know what to do with this kind of request."
  }
}

function missing(items: Remedy[], scope: Scope): string {
  const kinds = (reach: Reach) => items.filter((item): item is PieceKind => item !== 'resize' && scope.has(item) === reach)
  const names = (list: PieceKind[]) => cap(format.list(list.map((kind) => the({ kind, tag: '' }))))
  const later = kinds('later')
  const never = kinds('never')
  const size = items.includes('resize') ? scope.has('resize') : 'here'
  const out: string[] = []
  if (later.length) {
    const one = later.length === 1
    out.push(`${names(later)} ${one ? "isn't" : "aren't"} on this sheet. Later in the game you'll find situations where you can use ${one ? 'this part' : 'these parts'}.`)
  }
  if (never.length) out.push(`${names(never)} ${never.length === 1 ? "isn't" : "aren't"} among this sheet's parts.`)
  if (size === 'later') out.push('Changing the machine size comes in later in the game.')
  if (size === 'never') out.push("On this sheet you can't change the machine size.")
  return out.join(' ')
}

const SHARE_LOAD = "This machine is already bought and can't be swapped. To avoid it, split its requests with more servers behind a load balancer, or with bigger ones."

/**
 * The server calls, with no breaker in between, an outside service that gets slow in the test, on a
 * sheet where the app tries again. The wait then spreads out: what was left for later comes back once
 * the service has recovered, and the per-request count of who was holding finds nobody. The drawing
 * shows what that count cannot see, and the advice names the part.
 */
function outsideDirectly(node: PieceNode, design: Design, scope: Scope): string {
  const direct = design.wires.some((w) => w.from === node.id && design.nodes.find((n) => n.id === w.to)?.kind === 'partner')
  if (scope.tries === undefined || !scope.stalls || !direct) return ''
  return ' And here the server calls the outside service directly, and it gets slow in the test: a breaker between the two gives up early and hands the slot back.'
}

function relieveServer(node: PieceNode, design: Design, scope: Scope): { fix: string; needs: Remedy[] } {
  const needs: Remedy[] = node.locked ? ['lb'] : ['resize', 'lb']
  const less: string[] = []
  const guard = outsideDirectly(node, design, scope)
  if (guard) needs.push('breaker')
  if (scope.sends('read') && worth('cache', node, design, scope)) {
    needs.push('cache')
    less.push('a cache answers repeated reads without going to the database')
  }
  if (scope.sends('static') && worth('cdn', node, design, scope)) {
    needs.push('cdn')
    less.push('a CDN delivers the files without going through the server')
  }
  if (scope.sends('job') && worth('queue', node, design, scope)) {
    needs.push('queue', 'worker')
    less.push('a queue with workers takes the heavy tasks out of it')
  }
  if (scope.flooded && worth('limiter', node, design, scope)) {
    needs.push('limiter')
    less.push('a limiter cuts the excess requests from a single address before they reach it')
  }
  // No bigger machine and every server in stock already drawn: "more slots" is not a way out.
  // What is left is taking work off the server.
  if (!node.locked && scope.has('resize') !== 'here' && !scope.room('server')) {
    const stuck = 'There is no way to add slots: every server on this sheet is already in the drawing.'
    // With nothing to take off it, what is left is finding out why the slots are not freed.
    const fix = less.length
      ? `${stuck} To avoid it, take work off the server: ${format.list(less)}.`
      : `${stuck} Look at what is holding its slots: a request waiting for another part to answer keeps the slot the whole time.`
    return { fix: `${fix}${guard}`, needs: needs.filter((n) => n !== 'resize' && n !== 'lb') }
  }
  const more = node.locked ? SHARE_LOAD : `To avoid it, give the server more ${scope.machines ? 'cores' : 'slots'}: a bigger machine, or more servers behind a load balancer.`
  return { fix: `${less.length ? `${more} Taking work off the server helps too: ${format.list(less)}.` : more}${guard}`, needs }
}

function fewerReads(node: PieceNode, design: Design, scope: Scope): { ways: string[]; needs: Remedy[] } {
  if (!scope.sends('read')) return { ways: [], needs: [] }
  const ways: [PieceKind, string][] = [
    ['cache', 'a cache answers repeated reads without reaching it'],
    ['replica', 'a replica shares the reads with the main database'],
  ]
  const useful = ways.filter(([kind]) => worth(kind, node, design, scope))
  // A replica already shares the reads, and the sheet has another one to place: one more shares again.
  if (helped(design, node, 'replica') && scope.room('replica')) useful.push(['replica', 'one more replica takes part of the reads'])
  return { ways: useful.map(([, way]) => way), needs: useful.map(([kind]) => kind) }
}

/** The full database, and the way out picked by what reached it the most: the share, and the part that takes it away. */
function relieveData(load: NonNullable<Cause['load']>, node: PieceNode, design: Design, scope: Scope): { fix: string; needs: Remedy[] } | null {
  const pick = reliefFor(load, node, design, scope)
  if (!pick) return null
  const tenth = inTen(pick.count, pick.of)
  const share = `Of what ${the(node)} received at that time, ${tenth === 10 ? 'nearly all requests' : `${tenth} in every 10 requests`}`
  const bigger = !node.locked && scope.has('resize') === 'here' ? ` A bigger machine for ${the(node)} also gives it more slots.` : ''
  const fresh = `${share} were new reads, which nobody had made before: a stored answer is no use for them.`
  switch (pick.remedy) {
    case 'limiter':
      return { fix: `${share} came from a bot. To avoid it, a limiter cuts the excess requests from a single address before they reach the servers.`, needs: ['limiter'] }
    case 'cache':
      return { fix: `${share} were reads someone had already made before. To avoid it, a cache keeps the answer and serves those reads without reaching ${the(node)}.${bigger}`, needs: ['cache'] }
    case 'replica':
      return { fix: `${fresh} To avoid it, a replica shares the reads with the main database.${bigger}`, needs: ['replica'] }
    case 'another-replica':
      return { fix: `${fresh} To avoid it, one more replica takes part of the reads.${bigger}`, needs: ['replica'] }
  }
}

function repeatLess({ kind, short }: NonNullable<Cause['waste']>, node: PieceNode, design: Design): string {
  const more = short ? " Even so, this part will need more cores: it couldn't keep up without the repeats either." : ''
  if (kind === 'again') return `To avoid it, the app has to retry less: click the users to choose what it does when it gets no answer.${more || ' More cores without that only serve more repeats.'}`
  return helped(design, node, 'cache')
    ? `To avoid it, only one request needs to go to the database: click the cache to choose who fetches the new copy when the old one expires.${more}`
    : `To avoid it, a cache keeps what the database built and hands the same copy to everyone, instead of building it again for each request.${more}`
}

/** The breaker cut on a sheet where the app can try again: then the loss has a way out, and which one depends on what the app is doing. */
function tryLater(design: Design, scope: Scope): string | null {
  if (!scope.tries) return null
  const how = chosen(design.nodes.find((n) => n.kind === 'client') ?? {}, 'retry')
  // The attempts left for later all come back at the same moment: whoever follows the advice needs to know.
  const wave = 'The postponed attempts come back together when the breaker closes: the servers need headroom for that wave.'
  if (how === 'never') return `The app showed the error and did not try again. To avoid it, click the users and choose to try again after a pause: one of the attempts may arrive with the breaker already closed. ${wave}`
  if (how === 'now') return `The app tried again right away, and the ${scope.tries} attempts ran out before the breaker closed again. To avoid it, click the users and choose to wait between one attempt and the next. ${wave}`
  return `It can't go to zero: even with the pauses, the ${scope.tries} attempts of these requests ran out before the breaker closed again.`
}

function advise(c: Cause, design: Design, scope: Scope): { fix: string; note: string } {
  const node = design.nodes[c.node]
  // Filled up waiting for another part: more slots here only lengthen the wait. The advice is the other
  // part's, without repeating why: the cause line and the explanation already say who was holding.
  if (c.behind !== undefined) {
    const other = advise({ reason: 'overload', node: c.behind, count: c.count, job: false, ...(c.load ? { load: c.load } : {}) }, design, scope)
    // Its memory can be too small for what arrives too, even with the other part answering in time.
    return c.reason === 'memory' ? { ...other, fix: `${other.fix} If the refusals go on after that, it is the memory of ${the(node)} that is too small for what arrives.` } : other
  }
  const say = (fix: string, needs: Remedy[] = []) => ({ fix, note: missing(needs, scope) })
  const unavoidable = "It can't go to zero: a crash always takes whatever was inside the part."
  if (c.waste) return say(repeatLess(c.waste, node, design), c.waste.kind === 'same' ? ['cache'] : [])
  if (c.spare !== undefined) {
    const split = 'To avoid it, use the room there already is before adding another machine: how much each server gets depends on how the load balancer splits the requests.'
    return say(node.locked ? split : `${split} If that isn't enough, this server needs more cores.`)
  }
  switch (c.reason) {
    case 'no-entry':
      return say('To avoid it, pull a wire from the users to the part that will take the requests.')
    case 'no-db':
      return say('To avoid it, pull a wire from the server to a database.', ['db'])
    case 'old':
      return say(
        'To reduce it, the new copy has to be ready sooner: with more cores, the database builds it without leaving it in line. The other way out is to click the cache and make the others wait: no answer comes from an expired copy, but the wait costs time and server memory.',
      )
    case 'overload':
    case 'timeout':
    case 'no-answer':
    case 'late': {
      if (awaitsCopy(node)) {
        const sooner = 'To avoid it, the new copy has to be ready sooner: with more cores, the database builds it without leaving it in line.'
        return say(chosen(node, 'refill') === 'stale' ? sooner : `${sooner} The other way out is to click the cache and let the others get the old one meanwhile.`)
      }
      if (c.reason === 'no-answer' && c.tries === 1 && node.kind === 'db') {
        return say("To avoid it, one attempt isn't enough: whoever arrives while the database is slow gets no answer. Click the users to choose what the app does then.")
      }
      if (node.kind === 'server') {
        const { fix, needs } = relieveServer(node, design, scope)
        return say(fix, needs)
      }
      if (node.kind === 'db' || node.kind === 'replica') {
        const relief = c.load && relieveData(c.load, node, design, scope)
        if (relief) return say(relief.fix, relief.needs)
        const { ways, needs } = fewerReads(node, design, scope)
        return say(`To avoid it, take load off the database: ${format.list([`a bigger machine has more ${scope.machines ? 'cores' : 'slots'}`, ...ways])}.`, ['resize', ...needs])
      }
      if (node.kind === 'partner') {
        return say(
          "The outside service isn't yours: you can't make it faster. A breaker between the server and it gives up early and, after a few failures, stops calling: the error comes fast and the servers stay free for everything else.",
          ['breaker'],
        )
      }
      return say(`To avoid it, this part of the design needs less waiting: more ${scope.machines ? 'cores' : 'slots'}, or fewer requests reaching it.`)
    }
    case 'memory': {
      const more = machineOf(node).family === 'memory' ? 'more memory (a bigger machine)' : 'more memory (a bigger machine, or one from the Memory family)'
      if (node.kind === 'server') {
        if (node.locked) return say(SHARE_LOAD, ['lb'])
        // Full with cores to spare: more cores take no request out of it.
        if (c.cores === 'free') {
          const fix = `To avoid it, the server needs more memory, not more cores${roomier(node)}.`
          // Waiting for the cache's copy: the other way out is nobody waiting, and then the bill moves.
          const swap = c.copyAt === undefined ? '' : ` Or click the cache and choose "${REFILL_NAMES.stale}": then nobody waits, and what you pay with is expired answers.`
          // With every server of the sheet already placed, sharing with one more is no way out.
          return scope.room('server') ? say(`${fix} More servers sharing the requests with it behind a load balancer help too.${swap}`, ['lb']) : say(`${fix}${swap}`)
        }
        return say(`To avoid it, the server needs ${more}, more cores, so that requests leave before it fills up, or more servers sharing the requests with it behind a load balancer.`, ['lb'])
      }
      const { ways, needs } = fewerReads(node, design, scope)
      const piece = the({ kind: node.kind, tag: '' }).toLowerCase()
      const fewer = ways.length ? ` Fewer reads reaching it help too: ${format.list(ways)}.` : ''
      if (c.cores === 'short') {
        return say(`To avoid it, ${piece} needs more cores, so that requests leave before memory fills up: a bigger machine brings both. More memory alone trades the refusals for waiting.${fewer}`, needs)
      }
      if (c.cores === 'free') {
        return say(`To avoid it, ${piece} needs more memory, not more cores${roomier(node)}.${fewer}`, needs)
      }
      return say(`To avoid it, ${piece} needs ${more} or a shorter wait inside it: ${format.list(['more cores answer faster', ...ways])}.`, needs)
    }
    case 'fault':
      return say(
        `It can't go to zero: while the fault lasts, whatever reaches ${the(node)} comes back with an error. Its share can get smaller: with more servers behind the load balancer, each one gets less. And the algorithm matters: on "least connections", a server that fails fast always looks free and ends up getting more.`,
        ['lb'],
      )
    case 'limited':
      return say('Here the cut is the fix itself: it is the limiter doing its job. It would only be a problem if it cut real people.')
    case 'breaker-open': {
      const later = tryLater(design, scope)
      if (later) return say(`While the outside service is slow, whatever depends on it fails: the breaker trades a long wait for a fast error. ${later}`)
      return say("It can't go to zero: while the outside service is slow, whatever depends on it fails. The breaker trades a long wait for a fast error, and that is what keeps the rest of the site standing.")
    }
    case 'breaker-timeout': {
      const later = tryLater(design, scope)
      if (later) return say(`These are the requests the breaker lets through to notice the slowness and, later, to test whether the service is back. ${later}`)
      return say("It can't go to zero: these are the requests the breaker has to let through to notice the slowness and, later, to test whether the service is back.")
    }
    case 'no-partner':
      return node.kind === 'breaker'
        ? say('To avoid it, pull a wire from the breaker to the outside service.', ['partner'])
        : say('To avoid it, connect the server to the outside service: directly, or through a breaker.', ['partner'])
    case 'down':
      // Nothing was inside it: what was lost was for want of another server, and that can go to zero.
      if (c.stranded) return say('To avoid it, put more servers behind a load balancer: when one goes down, the load balancer notices and sends the requests to the others.', ['lb'])
      if (node.kind === 'server') {
        return say(`${unavoidable} It can get smaller: with more servers behind a load balancer, each one carries fewer requests, and the others keep answering.`, ['lb'])
      }
      if (node.kind === 'db' && sharesReads(design, node)) {
        return say(
          `${unavoidable} The replica connected to the database and to the servers already shrinks the loss: reads are shared between the two, so fewer requests were in the main database when it went down.`,
        )
      }
      if (node.kind === 'db') {
        return say(
          `${unavoidable} It can get smaller: with a replica connected to the database and to the servers, reads are shared between the two, so fewer requests are in the main database when it goes down.`,
          ['replica'],
        )
      }
      return say(`${unavoidable} What shrinks the loss is another part of the same kind sharing the work with it.`)
    case 'db-down': {
      const data = dataOf(design, node)
      const stranger = data.standby && !data.heir ? data.standby : null
      if (node.kind === 'worker') {
        if (!data.primary && data.copy) return say(`To avoid it, connect ${the(node)} to the main database too: that is where the worker writes while it is up.`, ['db'])
        if (data.heir) return say("It can't go to zero with these parts: the switch takes that long. Connected to the replica, the worker writes again as soon as it takes over.")
        if (stranger) {
          return say(`To avoid it, connect ${the(node)} to ${the(stranger)} too: when the main database goes down, the replica takes over, and the worker starts writing to it.`)
        }
        return say(
          `To avoid it, the database needs something to take over: a replica connected to it (to copy the data) and to ${the(node)} (so it has somewhere to write after the crash).`,
          ['replica'],
        )
      }
      if (!data.primary) return say(`To avoid it, connect ${the(node)} to the main database too: writes go in through it.`, ['db'])
      if (data.heir) {
        return say("It can't go to zero with these parts: the switch takes that long. The replica connected to the database and to the server is what keeps the loss this small.")
      }
      if (stranger) return say(`To avoid it, connect ${the(node)} to ${the(stranger)} too: it is the one that takes over as the main database when it goes down.`)
      return say(
        `To avoid it, the database needs something to take over: a replica connected to it (to copy the data) and to ${the(node)} (so it has somewhere to turn). The replica answers reads and, ${secs(TIMING.failover)} after the crash, takes the writes too.`,
        ['replica'],
      )
    }
    case 'lb-empty':
      return say('To avoid it, pull a wire from the load balancer to each server that will answer.')
    case 'lb-no-healthy':
      return say('To avoid it, the load balancer needs more than one server: as long as one is up, requests keep being answered.')
    case 'cdn-no-origin':
      return say('To avoid it, pull a wire from the CDN to a server or a load balancer.')
    case 'replica-empty':
      return say('To avoid it, pull a wire from the main database to the replica: the copy arrives through it.', ['db'])
    case 'replica-readonly':
      return say('To avoid it, connect the server to the main database: writes go in through it.', ['db'])
    case 'queue-full':
      return say('To avoid it, the queue has to empty as fast as it fills: more workers pulling from it.', ['worker'])
    case 'worker-no-db':
      return say('To avoid it, pull a wire from the worker to the database.', ['db'])
    case 'job-stuck':
      if (node.kind === 'server') {
        return say('To avoid it, a queue with workers takes the heavy tasks out of the server: it writes the task down and frees the slot right away.', ['queue', 'worker'])
      }
      if (node.kind === 'queue' && !design.wires.some((w) => w.from === node.id)) return say('To avoid it, connect at least one worker to the queue.', ['worker'])
      if (scope.machines) {
        return say('To avoid it, put more workers on the same queue, or give them machines with more cores: each core processes one task at a time.', ['worker'])
      }
      return say(`To avoid it, put more workers on the same queue: each extra one processes ${worker.slots} tasks at a time.`, ['worker'])
    case 'no-handler':
      return say('')
  }
}

// ───────────── pranchas ─────────────

const levels: Record<LevelId, LevelText> = {
  'no-ar': {
    title: 'Going live',
    ask: 'Put the BreadNow website online.',
    story: [
      'BreadNow delivers warm bread early in the morning. Until yesterday, orders came in by phone. Now the owner, Marta, wants a website.',
      "There aren't many visitors yet. Every visit looks up the menu, which is kept in the database.",
    ],
    scenario: '15 seconds of quiet traffic: 2 lookups per second.',
    phases: ['Quiet traffic'],
    hints: [
      'Drag a Server and a Database from the parts list onto the sheet.',
      'Tap the dot, then the other part, or drag a wire between them. Select a wire and use × to disconnect.',
      'Users talk to the server, and the server looks things up in the database.',
    ],
    lesson: {
      title: 'Three tiers',
      body: "Almost every web system starts like this: someone asks, a server decides what to do, a database keeps the data. Notice that the server's slot stays busy while it waits for the database to answer. That will matter from here on.",
    },
  },
  'maquina-maior': {
    title: 'A bigger machine',
    ask: 'Handle three times the people.',
    story: [
      'It worked: in its first week, the BreadNow website filled up with orders. Now, at bread time, three times as many people show up.',
      `A server handles ${server.slots} requests at a time. With all ${server.slots} slots busy, the next ones wait in a short line. When the line fills up, the server refuses them.`,
      'There are two ways to grow: swap the server for a bigger machine, or add more servers with a load balancer in front. Both work; what changes is the price. Every part has a monthly cost, written on it, and everything on the sheet added together has to fit the budget.',
    ],
    scenario: 'Traffic climbs from 2 to 6 lookups per second.',
    phases: ['Early morning', 'Bread time'],
    hints: [
      `Watch Server A at the peak: all ${server.slots} slots fill up and it starts refusing requests.`,
      "Select the server on the sheet and look for “Machine size” in its details. Size L would handle it, but it doesn't fit the budget.",
      'More machines: users only know one address, so put a Load balancer in front, connect the servers to it, and each server to the database. Then compare the cost of the two options.',
    ],
    lesson: {
      title: 'Vertical or horizontal',
      body: `Both ways pass. Swapping for a bigger machine is vertical scaling: nothing changes in the drawing, and here the design costs ${money(costAt('server', 2) + db.cost)}. Adding servers behind a load balancer is horizontal scaling: ${money(lb.cost + 2 * server.cost + db.cost)}. At this size, vertical is cheaper because it skips the load balancer. But it has a ceiling: the L is the largest machine there is, and it costs more than four small ones. Horizontal has no ceiling, and if one server goes down the others keep going. The next sheet shows when each one pays off.`,
    },
  },
  'saiu-no-jornal': {
    title: 'Front-page news',
    ask: 'Handle the traffic after the newspaper story.',
    story: [
      "The local paper ran a story about BreadNow. Tomorrow morning there will be a lot more people on the site at the same time: twice last week's peak.",
      'Last time, you could choose between a bigger machine and more servers. This time, do the math first: the budget is still tight.',
    ],
    scenario: 'Traffic climbs from 3 to 12 lookups per second and stays there.',
    phases: ['Before the story', 'Everyone read the paper'],
    hints: [
      'Try Server A at size L and run it: notice what fills up first, and the cost.',
      'Users only know one address. A Load balancer takes the requests and rotates them among the servers connected to it, and every new server needs the database too.',
      "With the servers split up, the bottleneck moves to the database. It keeps the data, so you can't just have several identical ones: the way out is a bigger machine.",
    ],
    lesson: {
      title: 'Horizontal scaling',
      body: `Instead of one bigger machine, several identical ones behind a load balancer. Four S servers and a load balancer cost ${money(4 * server.cost + lb.cost)} and have the same ${4 * server.slots} slots as an L server, which costs ${money(costAt('server', 4))}. And there is no ceiling: if you need more, add one more. This works because servers don't keep anything. The database does, and that's why it grew the other way: vertically.`,
    },
  },
  'pane-as-seis': {
    title: 'Six a.m. outage',
    ask: 'Keep serving when a server goes down.',
    story: [
      "Last week a server froze at 6 a.m., right at bread time. Marta wants a guarantee that this won't take the site down again.",
      'Today the site runs on two servers: an M, which does most of the work, and an S. And the monthly bill is already at the budget limit.',
      `In the test, a server goes down in the middle of the traffic and doesn't come back. The load balancer checks the health of its servers, but takes ${secs(TIMING.detect)} to notice the failure.`,
    ],
    scenario: '6 lookups per second. At 10 s, the busiest server goes down.',
    phases: ['A normal morning', 'One server short'],
    hints: [
      'Which server is the busiest? That is the one that goes down. Can what is left handle 6 lookups per second?',
      "An S server handles about 3 lookups per second, and the M twice that. Adding one more S survives the crash, but it doesn't fit the budget.",
      'Swap the M server for an S and add one more S. Three equal ones cost less, and losing any of them leaves two standing.',
    ],
    lesson: {
      title: 'Room to fail',
      body: "Redundancy isn't having two of everything: it's having capacity left over after a part goes down. If you need N servers to keep up, run N+1. A bigger machine instead of an extra one doesn't work: the big one does most of the work, and when it goes down it takes most of the capacity with it. And notice the second when the load balancer didn't know about the failure yet: the requests sent to the dead server were lost.",
    },
  },
  cardapio: {
    title: 'The menu by heart',
    ask: 'Handle the line out the door without blowing the bill.',
    story: [
      'BreadNow grew, and almost everyone looks at the same items: French rolls, cheese bread, custard doughnuts.',
      'The system is being built again, from scratch, and this time you decide everything: the sheet starts with only the users, and the list has every part you already know plus a new one.',
    ],
    scenario: 'Traffic climbs to 14 lookups per second, almost all for the same items.',
    phases: ['Bakery opening', 'A line out the door'],
    hints: [
      'Start with what you already know how to build: load balancer, servers and database. Run the test and see where it gets tight.',
      `The S database handles ${db.slots} lookups at a time, and every request goes through it. More servers only send more lookups to the same database. And a bigger database would only cope with more servers, which doesn't fit the budget.`,
      'Almost everyone asks for the same items. Connect every server to a Cache: it answers what repeats, and then the S database can handle the rest.',
    ],
    lesson: {
      title: 'Cache',
      body: `Keep the answer to what gets asked the most in memory. It works because access is uneven: a few items get most of the lookups. At first the cache is empty and everything goes straight to the database, and it warms up as the requests repeat. Swapping in an M database would not be enough: without the cache, each lookup holds a server slot until the database answers, and you would still be one server short. The two together add ${money(costAt('db', 2) - db.cost + server.cost)} a month, against ${money(cache.cost)} for the cache, which takes load off the database and the servers at once.`,
    },
  },
  'nota-fiscal': {
    title: 'Invoices',
    ask: 'Issue invoices without freezing the site.',
    story: [
      `Every order now issues an invoice, and that is slow: ${secs(worker.jobMs)} of processing per invoice. At 7 a.m. the invoices arrive in a burst.`,
      "During the burst, the menu can't get slow for people who just want to look. And the customer doesn't need to wait for the invoice to be ready, only to know the order was received. But every invoice has to be issued.",
      'The sheet starts with only the users: build the whole system with the parts in the list.',
    ],
    scenario: '4 lookups per second the whole time. From 6 to 14 s, 2.5 invoices per second on top.',
    phases: ['Lookups only', 'Invoice burst', 'After the burst'],
    hints: [
      'Build what you already know and watch the servers during the burst: each invoice holds a slot for more than 3 seconds.',
      'More servers do serve everyone, but the menu gets slow. With a Queue connected, the server just writes the task down and lets the customer go right away.',
      "The queue needs Workers to pull the tasks, and each worker needs the database to save the result. One worker alone doesn't finish the invoices in time, and three don't fit the budget.",
    ],
    lesson: {
      title: 'Queues and asynchronous work',
      body: "Slow work doesn't have to happen while the customer waits. The server leaves a note in the queue and answers right away. The workers process at their own pace. The queue absorbs the burst: it fills up fast, drains slowly, and nobody gets refused. More servers would serve everyone too, but the menu would get slow during the burst and they would sit idle the rest of the day.",
    },
  },
  'foto-de-pao': {
    title: 'Bread photos in 4K',
    ask: 'Launch the menu with photos without blowing the bill.',
    story: [
      'The new menu has a big photo of every bread. Each visit loads several images, and they are always the same ten photos.',
      'The sheet starts with only the users, and the budget is tight: build the whole system with the parts in the list.',
    ],
    scenario: '4 lookups per second, and photos climb from 4 to 12 per second.',
    phases: ['New menu goes live', 'Everyone looking at photos'],
    hints: [
      "Build what you already know and see what keeps the servers busy: most of it is photo requests, which don't even go through the database.",
      'The Cache keeps answers from the database. A photo is a file: what keeps copies of files is the CDN, and it answers without bothering the servers.',
      'Users only know one address: connect them to the CDN, and the CDN to the load balancer (or straight to a server).',
    ],
    lesson: {
      title: 'CDN',
      body: "A file that doesn't change can be delivered by a network of copies close to the user. The first time someone asks for a photo, the CDN fetches it from the origin and keeps it. From the second time on, it answers by itself. Anything dynamic still passes through it to the servers. A cache and a CDN both keep copies, but of different things: the cache, of what the server asks the database; the CDN, of the whole file, before it ever reaches the server.",
    },
  },
  'banco-tropecou': {
    title: 'The database stumbled',
    ask: 'Hold the morning peak even with the primary database going down in the middle of it.',
    story: [
      "Last week the database went down at the busiest hour, and the site stayed off the air until someone restarted the machine. Marta doesn't want to go through that again.",
      `A replica keeps a copy of the primary database's data. It serves reads from the start and, ${secs(TIMING.failover)} after the primary goes down, takes over the orders too. That is, when it is connected properly.`,
      'The sheet starts with just the users: build the whole system. It has to hold the peak and keep serving after the crash, within the budget.',
    ],
    scenario: "Lookups climb from 5 to 12 per second, and orders from 1.5 to 2.5. At 14 s, in the middle of the peak, the primary database goes down and doesn't come back.",
    phases: ['A normal morning', 'Morning peak', 'No primary database'],
    hints: [
      'Start with the peak: 12 lookups per second do not fit in a single server, nor in two small ones, and the large machine blows the budget. And without a cache every lookup goes all the way to the database.',
      'A Replica only has the data if the primary database is connected to it. Without that wire, it gets lookups and has nothing to answer with.',
      'After the crash, every server needs a path to the replica: connect all of them to both databases. One that only knows the primary is left with no database.',
    ],
    lesson: {
      title: 'Replicas and failover',
      body: "A replica gets a copy of everything the primary writes. With both up, it shares the reads. When the primary goes down, it is promoted and starts accepting writes. That switch is called failover, and it isn't instant: for a few seconds, orders fail. Designing for failure means choosing how much of that window you can accept. And a replica that gets no copy from the primary is worse than none: it gives a false sense of safety and still answers the reads it gets with an error.",
    },
  },
  'dia-das-maes': {
    title: "Mother's Day",
    ask: 'The busiest day of the year, with everything at once.',
    story: [
      "Mother's Day Sunday: menu, photos, orders and invoices, all at the same time. And something always breaks at the worst moment.",
      'You start with just the basics and the budget is tight. Use what you learned on the other sheets.',
    ],
    scenario:
      'Traffic grows to 12 lookups, 10 photos and 1.5 orders per second. From 8 to 18 s, 2 invoices per second on top. At 18 s, a server goes down.',
    phases: ['Early Sunday', "Mother's Day breakfast", 'One server short'],
    hints: [
      'Run it once and see what breaks first. Fix one bottleneck at a time.',
      'Photos call for a CDN, repeated lookups call for a cache, invoices call for a queue and workers.',
      'A server will go down: keep capacity to spare after the crash, and let the load balancer route around it.',
    ],
    lesson: {
      title: 'The full design',
      body: 'No single part solves everything. Each one takes a kind of load off another: the CDN spares the servers, the cache spares the database, the queue spares whoever is waiting. Designing is finding the current bottleneck and knowing which part relieves it.',
    },
  },

  'robo-na-porta': {
    title: 'Bot at the door',
    ask: 'Keep serving customers while a bot scrapes the menu.',
    story: [
      "A competitor set up a bot to copy BreadNow's prices. It asks for the whole menu, item by item, without stopping, all from the same address. And it is going to start right at lunchtime.",
      'The cache does not help against it: the bot asks for exactly what nobody asks for. Each of its requests takes up a server and goes all the way to the database, and real customers are left without a slot.',
      'The sheet starts with just the users: build the system for the lunch rush. Growing to take the bot as well does not fit the budget. And it is not even a customer: its requests do not count toward what the design has to serve.',
    ],
    scenario: `Customer lookups climb from 5 to 10 per second, with 1 order per second. At 8 s the bot arrives: another 14 requests per second, from a single address.`,
    phases: ['A normal morning', 'Lunchtime', 'The bot arrived'],
    hints: [
      'First build what serves the customers at the peak: load balancer, servers, cache and database. Run it and watch the servers when the bot arrives: its requests are the ones with a little antenna.',
      `A Rate limiter counts the requests from each address and lets only ${limiter.cap} per second through. A real customer never gets there; the bot goes way over.`,
      'It has to sit at the entrance, before the load balancer: connect the users to it, and it to the load balancer. What is cut there never reaches the servers.',
    ],
    lesson: {
      title: 'Not every request deserves an answer',
      body: 'Capacity is for customers. When one address alone sends more than everyone else put together, the cheap answer is not to grow: it is to refuse at the door. The rate limiter counts by origin, which is why it does not get in the way of people really using the site. It also protects you from your own mistakes: a broken app that keeps asking without stopping looks like a bot, and gets the same treatment.',
    },
  },
  'parceiro-travou': {
    title: 'The partner stalled',
    ask: 'Keep the menu up when payments stop answering.',
    story: [
      'BreadNow now charges cards inside the site. A payment partner does the charging: the server calls the partner and, once it confirms, saves the order.',
      `Today, in the middle of the rush, the partner will be slow for a few seconds: instead of answering right away, it takes ${secs(RESILIENCE.stall)}. The server holds its slot while it waits, and the slots run out.`,
      'The sheet starts with the users and the partner, which belongs to someone else: build the rest. While the partner is slow, orders will fail, and there is no way around that. What must not happen is the menu going down with them.',
    ],
    scenario: 'Lookups climb from 4 to 9 per second, with 2 orders per second. From 10 to 16 s, the payment partner is slow.',
    phases: ['All normal', 'Traffic climbing', 'Partner slow', 'Partner back'],
    hints: [
      'Build the system for the peak and connect the servers to the partner. Run it and watch the slots when it gets slow: they fill up with orders waiting, and the lookups are left out.',
      `A Circuit breaker goes between the server and the partner. It waits only ${seconds(RESILIENCE.wait)} and, after ${breaker.cap} failures in a row, it opens: it starts refusing right away, without even calling.`,
      'Connect each server to the breaker, and the breaker to the partner, instead of connecting the servers straight to it. The order fails fast and the slot goes back to whoever wants to see the menu.',
    ],
    lesson: {
      title: 'Fail fast',
      body: 'A slow part takes down more than a dead one: something that is down answers with an error right away, something that stalls keeps everyone waiting. That is how the failure of an outside service becomes the whole site going down. The circuit breaker trades waiting for an error: it gives up early, opens (stops calling for a while) and, half-open, lets one request through to see if the service is back. You lose the orders of those seconds, most of them lost anyway, and save everything else.',
    },
  },

  // ───────────── interview: URL shortener ─────────────

  'encurtador-1': {
    title: 'The basics',
    ask: 'Design a URL shortener.',
    story: [
      'The question: design a service that turns a long address into a short one. Whoever opens the short one is sent to the original address.',
      "There are about 80 million new links a month, and each link is opened 10 times on average. Responses have to be fast and the service can't turn redirects away.",
    ],
    scenario: `Traffic climbs to 300 redirects and 30 new links per second. In the test, each request stands for ${INTERVIEW_SCALE} real ones: 300 redirects become 6.`,
    phases: ['Overnight', 'Business hours'],
    hints: [
      'Start with the path of a redirect: user, server, database.',
      "One S server isn't enough, and users only know one address: a load balancer in front of several servers.",
      "Servers don't keep anything, so it doesn't matter which one answers. The link lives in the database.",
    ],
    lesson: {
      title: 'Stateless servers',
      body: "The classic answer starts like this: a load balancer, a few identical servers and a database. Since servers don't keep anything, any of them can handle any redirect, and growing is just adding one more. Notice the ratio from the math: 10 reads for every write. The next questions dig into that.",
      vertical:
        "You passed with a single, bigger server. It holds here, but it has a ceiling: with twice the traffic only the L copes, and with three times not even that one does. And if the server goes down, the whole service goes down. In the interview, say so before they ask.",
    },
  },
  'encurtador-2': {
    title: 'A link went viral',
    ask: 'What if a link goes viral?',
    story: [
      'Follow-up: someone famous posted one of the links, and within seconds everyone is opening the same address.',
      'The drawing is the same as in the previous step. Does it hold up?',
    ],
    scenario: `Normal traffic continues, and a single link gets 350 more redirects per second (${350 / INTERVIEW_SCALE} in the test).`,
    phases: ['A normal day', 'The link went viral'],
    hints: [
      'Notice what fills up first: the servers or the database?',
      'Everyone is asking for the same link. Does it make sense to ask the database every time?',
      "A Cache connected to the servers keeps the most-opened links. A bigger database would not fix it alone: without the cache, the servers would be the ones filling up.",
    ],
    lesson: {
      title: 'Cache and hot keys',
      body: "When everyone asks for the same thing, keeping the answer in memory takes most of the load off the database. It works especially well for a URL shortener, because a link's address almost never changes: the cache doesn't go stale. In the interview, this is the hot key problem, and the cache is the expected answer.",
    },
  },
  'encurtador-3': {
    title: 'The database went down',
    ask: 'What if the database goes down?',
    story: [
      "Last question: the database goes down in the middle of the day and won't be back soon.",
      "People opening a link can't be left without an answer. People creating a new link can wait a few seconds, but not many.",
    ],
    scenario: "300 redirects and 30 new links per second. At 10 s, the database goes down and doesn't come back.",
    phases: ['Everything up', 'No primary database'],
    hints: [
      'Without a database, only what is in the cache keeps answering.',
      'A Replica keeps a copy of the data. It needs to be connected to the database and to every server.',
      'For a few seconds, until the replica takes over, new links fail. Redirects keep going, through the replica and the cache.',
    ],
    lesson: {
      title: 'Replicas and failover',
      body: "With a replica, redirects don't even notice the failure: it already had the data and starts answering on its own. Only new links fail for a few seconds, until it is promoted. For a read-heavy system that's a good trade: reads always up, writes with a short window of failure. In the interview, say out loud which side you protected and why.",
    },
  },
  'notificacoes-1': {
    title: 'The basics',
    ask: 'Design a notification system.',
    story: [
      "The question: design the system that sends alerts to people's phones (your order is out for delivery, someone commented on your photo). Other systems ask for the send, and the app looks up each person's alert inbox.",
      'There are about 5 million alerts a day. Sending one is slow: talking to the phone alert service takes a few seconds. Whoever asked for the send can not be left waiting, and opening the alert inbox has to be fast.',
    ],
    scenario: `Traffic climbs to 200 lookups and 60 alerts per second. In the test, each request stands for ${INTERVIEW_SCALE} real ones: 200 lookups become ${200 / INTERVIEW_SCALE}.`,
    phases: ['Small hours', 'Busy day'],
    hints: [
      'Start with the path of a lookup: user, server, database. Then watch what happens to the server when an alert comes in to be sent.',
      `Sending an alert holds a server slot for ${secs(worker.jobMs)}. Meanwhile, people who only want to look something up wait.`,
      'With a Queue, the server only writes the alert down and answers right away. The Workers send at their own pace: two keep up with normal traffic.',
    ],
    lesson: {
      title: 'Slow work goes to the queue',
      body: 'The classic answer for notifications is asynchronous: the server accepts the request, leaves a note in the queue and answers right away, and the workers do the sending at their own pace. That way slow work does not take up the slots of whoever is serving, and opening the alert inbox stays fast. In the interview, say what it costs: the alert goes out a few seconds later, and whoever asked for the send only knows it was accepted, not that it arrived.',
    },
  },
  'notificacoes-2': {
    title: 'The campaign',
    ask: 'What if marketing sends an alert to everyone?',
    story: [
      'Follow-up question: marketing fires off a campaign, and in a few seconds more alerts come in than in the whole minute.',
      'The campaign alerts do not have to go out right away, but almost all of them have to go out before the test ends. And opening the alert inbox can not get slow in the meantime.',
    ],
    scenario: `At 6 s the campaign comes in: 250 alerts per second for 5 seconds (${250 / INTERVIEW_SCALE} per second in the test), on top of normal traffic.`,
    phases: ['Normal day', 'The campaign', 'Draining the queue'],
    hints: [
      'Watch the queue during the campaign: it fills fast and drains slowly. That is the queue doing its job.',
      'What decides it is whether the queue drains in time. The campaign is about 20 alerts more than usual, and what drains them is the worker capacity left over afterwards.',
      'With two workers almost nothing is left over after the campaign; with three, there is enough. And the servers take the peak too: writing to the queue is quick, but that is a lot of requests at once.',
    ],
    lesson: {
      title: 'The queue absorbs the peak',
      body: 'Without a queue, the system would have to be the size of the peak all day long. With one, the peak becomes waiting: the queue fills in seconds and the workers drain it at their own pace. What you size stops being "how many alerts per second at the worst moment" and becomes "how long the queue may take to drain". In the interview, this is the moment to talk about deadlines: a campaign alert can be a minute late, a sign-in code can not.',
    },
  },
  'notificacoes-3': {
    title: 'A worker went down',
    ask: 'What if a worker goes down in the middle of the campaign?',
    story: [
      'Last question: in the middle of the campaign, one of the workers goes down and does not come back.',
      'No alert may be lost because of that, and the campaign still has to finish going out.',
    ],
    scenario: 'The same campaign as the previous step. At 9 s, the busiest worker goes down and does not come back.',
    phases: ['Normal day', 'The campaign', 'One worker down'],
    hints: [
      'Watch what happens to the alerts that were in the worker that went down: they go back to the queue.',
      'Nothing is lost, but now there is one worker fewer to drain the queue in time.',
      'Headroom is having a worker to spare after the crash: if three could handle the campaign, that makes four.',
    ],
    lesson: {
      title: 'The queue does not forget',
      body: 'An alert only leaves the queue when the worker is done. If the worker goes down halfway, the task goes back and another one picks it up: that is why losing a worker costs time, not alerts. What is left to solve is capacity, the usual math: the system has to keep up with one machine down. In the interview, mention the side effect: a task that goes back can be done twice, so sending has to survive repetition without delivering the same alert two times.',
    },
  },
  'video-1': {
    title: 'The basics',
    ask: 'Design a video site.',
    story: [
      "The question: design a site where people upload videos and watch other people's.",
      'There are about 40 million views and 1.3 million uploads a day. Every uploaded video has to be converted before it goes live, and that takes a while. Uploads come in waves: when a match ends, everyone sends theirs at the same time.',
    ],
    scenario: `Traffic climbs to 450 videos watched and 150 pages per second. At 12 s a wave of uploads comes in: 200 per second for 4 seconds. In the test, each request stands for ${INTERVIEW_SCALE} real ones: 450 videos become ${450 / INTERVIEW_SCALE}.`,
    phases: ['Small hours', 'Busy day', 'Wave of uploads', 'After the wave'],
    hints: [
      'These are two very different paths. Watching is delivering a file that does not change. Uploading is heavy work that nobody needs to wait for.',
      'The video is a static file: the CDN delivers it without taking up a server. Connect the users to it, and it to the load balancer.',
      'The conversion goes to a Queue, and the Workers pull from it. The wave is about 15 extra uploads: the queue holds them, and two workers drain it in time.',
    ],
    lesson: {
      title: 'Two paths',
      body: 'A video site is two systems in one. Watching is reading a file that does not change: it goes to the CDN, which delivers from close to the user and takes most of the views off the servers. Uploading is heavy work that comes in waves: it goes to the queue, and the workers convert at their own pace. In the interview, splitting the two right at the start shows you read the numbers: 30 views for every upload, and each upload is far more work.',
    },
  },
  'video-2': {
    title: 'A video went viral',
    ask: 'What if a video goes viral?',
    story: [
      'Follow-up question: a video takes off, and in a few seconds everyone is watching the same video and opening the same page.',
      'The drawing is the same as the previous step. Does it hold?',
    ],
    scenario: `Normal traffic continues, and one video alone reaches another 400 views and 250 pages per second (${400 / INTERVIEW_SCALE} and ${250 / INTERVIEW_SCALE} in the test).`,
    phases: ['Normal day', 'The video went viral'],
    hints: [
      'The video file is already handled by the CDN: after the first time, it does not even ask the servers.',
      'The video page is another story: title, author and view count come from the database, and everyone asks for the same one.',
      'A Cache connected to the servers keeps the most requested page. One more server would hold too, but it does not fit the budget.',
    ],
    lesson: {
      title: 'Each layer with its own memory',
      body: 'A viral video is two peaks. The file one, the CDN absorbs on its own: it is the same file for everyone. The page one lands on the servers and the database, and there the cache is what solves it, by keeping the answer ready. It is the same idea in two places: keep close to whoever asks the things many people ask for alike. In the interview, say what each one keeps and for how long: the file never changes, the view count changes all the time.',
    },
  },
  'video-3': {
    title: 'A server went down',
    ask: 'What if a server goes down while the video is hot?',
    story: [
      'Last question: with the viral video still going, the busiest server goes down and does not come back.',
      'The site may lose the requests that were on that server, but it has to keep serving.',
    ],
    scenario: 'The viral video is still going. At 10 s, the busiest server goes down and does not come back.',
    phases: ['Viral video going', 'One server down'],
    hints: [
      'The CDN and the cache stay up, but whatever they do not have stored still goes through the servers.',
      'With two servers, losing one is losing half. What is left has to keep up on its own.',
      'Headroom is having a server to spare after the crash: one or two more, behind the same load balancer.',
    ],
    lesson: {
      title: 'Room to lose one',
      body: 'The CDN and the cache reduce the load, but they do not replace the servers: whatever is not stored still needs someone to serve it. Redundancy is the usual math, done with one machine down. With two servers, a crash takes half the capacity; with four, a quarter. In the interview, this is the natural close: after showing the system is fast, show it stays up when a part fails.',
    },
  },
  'loja-1': {
    title: 'The basics',
    ask: 'Design an online store.',
    story: [
      'The question: design an online store. People open a product page, run searches, look at the photos and buy.',
      'There are about 20 million lookups a day. A payment partner, run by another company, charges the card: the server calls the partner and, once it confirms, saves the order. It is already on the sheet.',
    ],
    scenario: `Traffic climbs to 300 lookups, 300 photos and 40 orders per second. In the test, each request stands for ${INTERVIEW_SCALE} real ones: 300 photos become ${300 / INTERVIEW_SCALE}.`,
    phases: ['Morning', 'Busy store'],
    hints: [
      'There are three paths. A lookup reads from the database. A photo is a file that does not change. An order only closes after the payment partner confirms.',
      'A photo is a static file: the CDN delivers it without taking up a server. Connect the users to it, and it to the load balancer.',
      'To sell, every server needs two wires: one to the database and one to the partner. Without the second, no order goes through.',
    ],
    lesson: {
      title: 'Three requests, three paths',
      body: 'A store looks like one system, but each kind of request weighs on a different place. A photo is a file that does not change: the CDN keeps it and, from the second time on, delivers it without taking up a server. A lookup reads from the database. An order is the only one that depends on someone outside: the payment partner, which you do not control. In an interview, separating the paths right at the start already shows where each problem will appear when traffic climbs.',
    },
  },
  'loja-2': {
    title: 'The sale',
    ask: 'What about the day of the sale?',
    story: [
      'Follow-up question: the store announces a sale, and traffic doubles in a few seconds. Nearly everyone opens the pages of the same products.',
      'The same system issues the invoice for every sale, from the site and from the shops, and issuing an invoice takes a while. In the middle of the sale, a batch of invoices that was on hold comes in all at once. The design is the one from the previous stage. Does it hold?',
    ],
    scenario: `Traffic climbs to 575 lookups, 500 photos, 50 orders and 40 invoices per second. At 11 s the batch comes in: 175 invoices per second for 4 seconds (${175 / INTERVIEW_SCALE} in the test).`,
    phases: ['Before the sale', 'The sale opened', 'Batch of invoices', 'Sale under way'],
    hints: [
      'With twice the traffic, three servers are not enough: the sale needs five. And a product page repeats: a Cache keeps the ready answer and takes that weight off the servers and the database.',
      'An invoice is slow work, and the batch arrives all together. A Queue holds the invoices and the Workers issue them at their own pace, without holding a server slot.',
      'Connect every server to the cache and to the queue. A server left out of the queue keeps issuing the invoice itself, and its user waits for the invoice to be ready.',
    ],
    lesson: {
      title: 'What repeats and what takes long',
      body: 'Growing is not just adding servers. What repeats goes to the cache: the answer is ready and never reaches the database. What is slow and nobody needs to wait for goes to the queue: the server writes it down, answers, and the workers do it at their own pace. These are two different problems, and the part for one does not solve the other: a cache does not issue an invoice, a queue does not speed up a lookup. In an interview, show which request squeezes which part: that is what justifies every box in the design.',
    },
  },
  'loja-3': {
    title: 'All at once',
    ask: 'What if everything goes wrong on the same day?',
    story: [
      'Last question: it is the biggest day of the year. Traffic goes past the sale, and everyone is hunting for deals: searches grow, and each one is different from the next. On the same day, two things go wrong. A competitor sets up a bot to copy the prices: it runs searches without stopping, all from the same address. And the payment partner gets slow for a few seconds.',
      'The bot is not a customer: its requests do not count. While the partner is slow, orders will fail, and there is no way around that. What must not happen is the whole store going down with them.',
    ],
    scenario: `Traffic climbs to 750 lookups (250 of them searches), 500 photos, 60 orders and 60 invoices per second, with a batch of 200 invoices per second at 11 s. At 8 s the bot arrives: another 600 searches per second, from a single address (${600 / INTERVIEW_SCALE} in the test). From 13 to 18 s, the payment partner is slow.`,
    phases: ['The sale opens', 'The bot arrived', 'Partner slow', 'Partner back'],
    hints: [
      'Run the design from the previous stage and read the report: there are three problems at once. Start with the bigger traffic: it needs one more server and one more worker. And a search does not repeat, so the cache does not help: a Replica shares the reads with the database. Connect the database to it, and each server to both.',
      `The bot's requests are the ones with a little antenna. A Rate limiter lets only ${limiter.cap} per second through from each address. It sits between the CDN and the load balancer: connect the CDN to it, and it to the load balancer.`,
      `With the partner slow, every order holds a slot while it waits. A Circuit breaker waits only ${seconds(RESILIENCE.wait)} and gives up: connect each server to it, and it to the partner, in place of the direct wires.`,
    ],
    lesson: {
      title: 'Each defense answers one failure',
      body: 'A big system is not one idea: it is a stack of answers, each for one problem. The CDN and the cache keep what repeats. The replica shares the reads. The queue absorbs the burst. The limiter refuses whoever abuses. The breaker keeps slowness outside from becoming yours. Take any one away and the others do not cover the gap. In an interview, this is the close: say what each part of the design is for and what would happen without it.',
    },
  },
  'feed-1': {
    title: 'The basics',
    ask: 'Design the feed of a social network.',
    story: [
      'The question: design the feed of a social network. Each person opens their own timeline, with the posts of the people they follow, and now and then posts something.',
      "There are about 35 million reads a day. And each person's timeline is different from everyone else's: almost no request repeats.",
    ],
    scenario: `Traffic climbs to 400 reads and 100 posts per second. In the test, each request stands for ${INTERVIEW_SCALE} real ones: 400 reads become ${400 / INTERVIEW_SCALE}.`,
    phases: ['Quiet time', 'Rush hour'],
    hints: [
      'Nearly everything here is a read, and one server cannot keep up. Start with the usual: a Load Balancer and four servers, all connected to the database.',
      'With four servers, the database is the one refusing: every read ends up there. The Cache does not fix it, because it only keeps what repeats, and here each person reads a different timeline.',
      'What splits reads that do not repeat is the Replica, a copy of the database. Connect the database to it, and each server to both. With it, three servers are enough: the fourth can go.',
    ],
    lesson: {
      title: 'Reads that do not repeat',
      body: 'On a social network nearly every request is a read, and each person reads their own timeline. The cache only helps when many people ask for the same thing: here it almost never hits. What works is having more than one database answering: the replica is a copy that shares the reads with the primary, and posts still go in through the primary only. In an interview, it is worth asking early whether what people read is the same for everyone or belongs to each person. The answer decides between cache and replica.',
    },
  },
  'feed-2': {
    title: 'Someone famous posts',
    ask: 'What if someone famous posts?',
    story: [
      'Follow-up question: every post has to be delivered, that is, copied into the timeline of everyone who follows the author. It is slow work, and nobody waits for it. On a normal day there are few deliveries.',
      'Then an account with 800 thousand followers posts. Its delivery comes all at once, and within seconds everyone is opening the same post. The design is the one from the previous stage. Does it hold?',
    ],
    scenario: `The traffic from before goes on (400 reads and 100 posts per second), plus 25 deliveries per second. At 8 s the famous post goes out, and its reads climb to 250 per second (${250 / INTERVIEW_SCALE} in the test). At 10 s its delivery arrives: 200 per second for 4 seconds (${200 / INTERVIEW_SCALE} in the test).`,
    phases: ['Filling up', 'Famous post', 'After the delivery'],
    hints: [
      'There are two new problems. Delivery is slow work that arrives all at once. And the famous post is a single read, asked for by many people.',
      'Delivery is work for a Queue and Workers: the server writes the delivery down and answers right away, and the workers do it at their own pace. Connect every server to the queue, the queue to two workers, and each worker to the database.',
      'The famous post repeats, and now the Cache helps: connect every server to it. And, with more people reading, the servers go from three to five.',
    ],
    lesson: {
      title: 'Write once, deliver to many',
      body: 'On a social network, posting is not a single write: the post has to show up in the timeline of every follower. For someone with a hundred followers, that is little. For someone with a million, it is an avalanche. That is why delivery leaves the path of the request: the server saves the post, puts the delivery on the queue and answers. And the post everyone opens is a case for the cache: one answer, the same for many people. In an interview, this is the question that tells who knows the problem: what happens when the most followed account posts?',
    },
  },
  'feed-3': {
    title: 'The database goes down mid-delivery',
    ask: 'What if the database goes down mid-delivery?',
    story: [
      'Last question: the network has grown, and the famous account posts again. In the middle of the delivery, the primary database goes down and does not come back.',
      'A replica takes its place within seconds. In that gap some posts are lost, and nothing can be done about that. What cannot happen is the network no longer showing timelines, or the delivery being left half done.',
    ],
    scenario: 'Traffic climbs to 550 reads, 100 posts and 50 deliveries per second. The famous post goes out at 8 s and its delivery arrives at 10 s, as before. At 12 s, the primary database goes down and does not come back.',
    phases: ['Filling up', 'Famous post', 'Without the primary'],
    hints: [
      'Run the design from the previous stage and read the report. When the database goes down, the replica takes over the writes, but is left alone with every read. A second Replica shares that load: connect the database to it, and each server to it as well.',
      'Whoever writes needs to know where to go when the primary goes down. The servers already know the replicas. The workers write too: connect each worker to both replicas, or the delivery stops halfway.',
      'The network has grown: the traffic now asks for six servers, and the deliveries for three workers.',
    ],
    lesson: {
      title: 'Whoever writes must know the stand-in',
      body: 'The replica is not only there to share reads: it is what takes over when the primary goes down. But the switch only works for those who know the replica. A server connected to both databases keeps writing. A worker that only knows the primary has nowhere to write, and the delivery stops halfway. And after the switch there is one database fewer: if the numbers were already tight, the reads no longer fit. In an interview, this is the closing: for each part that can go down, say who takes over, who needs to know about it and how much slack is left afterwards.',
    },
  },
  'api-1': {
    title: 'The basics',
    ask: 'Design a public payments API.',
    story: [
      "The question: design a payments API. Stores run by other companies call your API to charge a card and, later, to look up whether the charge was approved. A person taps pay at the store, and the one that talks to you is the store's app.",
      'There are about 9 million charges a day. Each one is approved by the card network, which belongs to another company: the server calls the network and, once it answers, saves the charge. It is already on the sheet, under the name Partner.',
      "The API's contract promises a fast answer. And the app insists: when it gets no answer, it sends the request again. Click the users to see how it does that.",
    ],
    scenario: `Traffic climbs to 125 lookups and 100 charges per second. In the test, each request stands for ${INTERVIEW_SCALE} real ones: 100 charges become ${100 / INTERVIEW_SCALE}.`,
    phases: ['Small hours', 'Business hours'],
    hints: [
      'Start with the path of the two requests. A lookup: users, server, database. A charge goes through the card network first: connect the server to the Partner as well.',
      `A charge is the request that holds a server the longest: it waits for the network and then for the database, and the slot stays taken for ${seconds(SLOT_MS.charge)}, counting the trip there and back of each call. A lookup takes ${seconds(SLOT_MS.read)}. One server cannot keep up, and the users only know one address: a load balancer in front of several.`,
      'With two servers nothing is lost, because the app insists, but lookups go past 3 s. It takes three servers. And the Cache does not help here: nearly every lookup is for a different charge.',
    ],
    lesson: {
      title: "Other people's time is yours",
      body: "In an API that depends on someone outside, that someone's time goes on your bill: while the network has not answered, the server's slot stays taken. That is why a charge weighs more than twice a lookup, and it is what takes up the servers the most. And notice what happens when you are one server short: since the caller is a program that tries again, no request is lost. What shows up is delay. In an API, watch the response time, and not just the error rate.",
    },
  },
  'api-2': {
    title: 'A customer stuck in a loop',
    ask: "What if one store's system sends charges without stopping?",
    story: [
      "Follow-up question: the API has grown. Now the stores' app checks the same charge several times, until it is approved: lookups have started to repeat.",
      'And one of the stores has a bug in its system: it got stuck in a loop and sends the same charge without stopping, all from the same address. It is not an attack: it is a paying customer with a mistake in its program. But it turns into a bot. On its own, it sends five times the charges of all the other stores together.',
      `Each store's plan allows ${limiter.cap * INTERVIEW_SCALE} charges per second. Whatever the looping store sends beyond that may come back with an error, and its requests do not count. What must not happen is one customer's bug taking the others down. The design is the one from the previous stage. Does it hold?`,
    ],
    scenario: `Lookups climb to 175 per second, with the same 100 charges. At 9 s the looping store starts: another 500 charges per second, from a single address (${500 / INTERVIEW_SCALE} in the test).`,
    phases: ['API up', 'Store in a loop'],
    hints: [
      `The looping store's requests are the ones with a little antenna. A Rate limiter lets only ${limiter.cap} per second through from each address (${limiter.cap * INTERVIEW_SCALE} real ones): that is the plan's limit. It sits at the entrance: connect the users to it, and it to the load balancer.`,
      'What the limiter lets through is still a charge, and each one holds a slot while it waits for the network. With the limiter on the sheet, the three servers become four.',
      'Lookups repeat now: a Cache keeps the answer and takes that weight off the servers and the database. Connect every server to it. A cache does not keep a charge: each one has to go all the way to the network.',
    ],
    lesson: {
      title: 'A limit per customer',
      body: "In a public API, the limiter is not only a defense against an enemy: it is the rule of the contract. Each customer has its quota, and whatever goes past it comes back with an error at the door, without reaching the servers. That is what keeps one customer's bug from becoming everyone's outage. Growing to absorb the loop does not work: without the limiter, not even the six servers on this sheet hold. Notice two things. The cache and the limiter solve different problems: many people asking for the same thing is a case for the cache, and one caller asking too much is a case for the limiter. And the quota is not free: what the limiter lets through takes up a slot like any other request. The system is sized for each customer's quota, and not for the abuse.",
    },
  },
  'api-3': {
    title: 'The card network stalls',
    ask: 'What if the card network gets slow?',
    story: [
      `Last question: the looping store has not fixed its system yet, and traffic has grown a little more. In the middle of the test the card network gets slow for a few seconds: instead of answering right away, it takes ${secs(RESILIENCE.stall)}.`,
      'In a store, an order placed at that moment is lost. Here the caller is a program, and it can try again: the contract asks for 95% of the charges to go through anyway, and for lookups to stay fast.',
      "Click the users to choose what the stores' app does when it gets no answer: you are the one who writes the library it uses to call the API.",
    ],
    scenario: 'Charges climb to 115 per second, with the same 175 lookups and the looping store from 5 s on. From 12 to 16 s, the card network is slow.',
    phases: ['API up', 'Stall', 'Network back'],
    hints: [
      `Run the design from the previous stage and read the report. With the network slow, every charge holds a slot while it waits. A Circuit breaker waits only ${seconds(RESILIENCE.wait)} and gives up: connect each server to it, and it to the Partner, in place of the direct wires.`,
      `With the breaker, a charge fails fast. Now it still has to go through: click the users. Retrying right away, the ${API_RETRY.tries} attempts are spent in about 6 seconds, and the breaker has not closed again yet. Waiting longer each time (${seconds(API_RETRY.pause * 1000)}, then ${seconds(API_RETRY.pause * 2000)}), one of them arrives after it has.`,
      'The servers go from four to six, for two reasons. Traffic has grown, and with the breaker in the path every charge holds its slot a little longer: the fifth is already needed with the network running normally. The sixth is for the wave: when the breaker closes, the charges that were waiting come back together with the new ones.',
    ],
    lesson: {
      title: 'Fail fast and try later',
      body: 'The breaker trades a wait for an error: the charge fails fast and the slot goes back to the lookups. On its own, it only saves everything else. What saves the charge is the caller: if the app tries again after a pause, and each pause is twice the one before, one of the attempts arrives with the network back. Retrying right away recovers only part of them: the attempts run out with the breaker still open. And none of this is free: when the network comes back, the postponed charges arrive together with the new ones, and the system needs headroom for that wave. In a real API there is one more precaution: each charge carries its own number (the idempotency key), so that a second attempt does not charge twice.',
    },
  },

  // ───────────── advanced mode ─────────────

  laboratorio: {
    title: 'Photo lab',
    ask: "Develop everyone's photos for as little as possible.",
    story: [
      'Revela is an online photo lab. People send their photos, the system develops each one (fixes the color, crops, makes the sizes) and they show up in the gallery of whoever sent them.',
      'Photos arrive in albums, 4 at a time. Developing is heavy work, and nobody watches a photo being developed: it can take a while, as long as every one gets done. The gallery, though, has to open fast.',
      'Here the machines come from a catalogue, with cores and memory. The spec sheet says how much each one can handle: do the math before you choose.',
    ],
    scenario: 'Traffic climbs to 6 gallery visits and 1.5 photos sent per second. The photos arrive in albums of 4, all at once.',
    phases: ['Weekday', 'Weekend'],
    hints: [
      'Add up the MB per second of each kind of request and divide by the speed of each part: the result is how many cores it needs.',
      'Developing: 1.5 photos per second, 4 MB each, is 6 MB per second. A worker handles 1 MB per second per core, so that is 6 worker cores.',
      'Check the memory: each photo takes 600 MB while it is inside a machine, and an album is 4 at once. That is 2.4 GB in the server when the album arrives, and again in the database when the 4 are done together.',
    ],
    lesson: {
      title: 'Sizing by the numbers',
      body: 'Capacity is arithmetic: what arrives per second, divided by what one core can handle. Memory is the other half: what is inside at the same time, times what each request takes. The math gives the minimum, and the headroom is what holds the peak. And the machine family matters: work that only computes asks for cores, work that holds a lot at once asks for memory. And speed has a price: the gallery waits at the database, behind the photos being saved, and it is more cores there that open it faster. But here, where cost weighs more, they rarely pay for themselves.',
    },
  },
  embarque: {
    title: 'Boarding gate',
    ask: 'Answer fast when everyone checks their flight at once.',
    story: [
      'Sabiá is an airline. In the app, passengers look up their flight (gate, time, seat) and check in.',
      "When a flight is rescheduled, the alert reaches everyone's phone at the same moment and everyone opens the app together: lookups arrive in bursts of 10. A passenger whose gate is closing won't wait.",
      'Here the score rewards fast answers: time weighs more than cost. And in the middle of the rush a server goes down, as servers do.',
    ],
    scenario:
      'There are 3 lookups per second throughout. At 8 s a flight is rescheduled and 12 more per second come in, in bursts of 10. Check-ins run at 1.5 per second. At 14 s, a server goes down. It can be any of them: the design has to survive losing each one.',
    phases: ['Normal boarding', 'Flight rescheduled', 'One server down'],
    hints: [
      'A burst is 10 lookups at once, and each one holds a server core for 0.2 s (2 MB, at 10 MB per second). With 10 cores they all go through together; with 5, half of them wait for the other half.',
      'Count the cores without your biggest server: that is how the system spends most of the peak. Several smaller machines lose less when one goes down.',
      'The lookups are always for the same few flights. With a cache, almost none of them reach the database, which is left with the check-ins: each one holds one of its cores for 0.5 s.',
    ],
    lesson: {
      title: 'Headroom is response time',
      body: "When requests arrive together, the ones that don't find a free core wait, and that wait is the response time. Capacity on average isn't enough: what decides it is how many cores are free when the burst hits, counting one machine down. In a system where the fast answer is the product, headroom isn't waste. But there is a point where it stops paying off: once the whole burst fits at once, an extra core only costs.",
    },
  },
  matricula: {
    title: 'Enrollment day',
    ask: "Serve the enrollment rush even if the city's biggest machine goes down.",
    story: [
      'The city opens school enrollment today. Each family fills in its details on the portal, and the system builds the enrollment form as a PDF and saves the enrollment.',
      'The servers are the ones the city already bought, in different tenders: a big one and two small ones. None of them can be swapped. You can buy more, but it is public money.',
      'Last year the big server went down in the middle of the morning, and enrollment stopped until the next day. This year the city wants a system that stays up if that happens again.',
    ],
    scenario:
      'When enrollment opens, traffic climbs to 15 forms and 2 enrollments per second. At 15 s, a server goes down. It can be any of them: the design has to survive losing each one.',
    phases: ['Before opening', 'Enrollment open', 'One server down'],
    hints: [
      'Building a form holds a core for 0.6 s (6 MB, at 10 MB per second). At 15 per second, that is 9 cores busy. The three city servers have 12. Without the big one, 4 are left.',
      'The load balancer starts on plain round robin: one request to each server, whatever its size. With the three city servers, each one gets 5 forms per second, which need 3 cores. The small one only has 2: the wait grows until the memory runs out. Buying two more servers does not save the small one: when one goes down, each share still needs more than 2 cores. Click the load balancer to see the other ways to split.',
      'Weighted round robin splits by cores: a server with twice the cores gets twice the requests. With it you can mix sizes and buy only what is missing for the day without the big one.',
    ],
    lesson: {
      title: 'Do the math without your biggest machine',
      body: "Plain round robin counts requests, not capacity: with machines of different sizes it drowns the small one while the big one sits idle. Weighted gives each machine the share it can take, and that is what lets you mix sizes. Least connections looks clever, but it does not know anyone's size either: it evens out how many requests are in progress, and a small machine with the same number is under more pressure. But splitting well is not enough when most of the capacity lives in a single machine: the day it goes down, the others come up short. What you buy is the headroom for that day.",
    },
  },
  'ultimo-dia': {
    title: 'Deadline day',
    ask: 'Answer the estimates right away, in the middle of the last-minute returns.',
    story: [
      'It is the last day to file the income tax return, and the app is packed. Some people are estimating how much they will pay: a quick calculation. Others are filing their return: checking each one holds a server core for more than 2 seconds.',
      'People estimating want the answer right away, and that is the time the score measures. But the estimates arrive mixed in with the returns, and in the middle of the rush a server goes down.',
      'The load balancer starts on plain round robin. It splits the requests into equal shares, but one request is not the same as another.',
    ],
    scenario: 'Traffic climbs to 8 estimates and 1.5 returns per second. At 12 s, a server goes down. It can be any of them: the design has to survive losing each one.',
    phases: ['Morning', 'Last hour', 'One server down'],
    hints: [
      'Each return holds a core for 2.2 s: 0.2 s to receive it and 2 s to check it (2 MB, at 1 MB per second). At 1.5 per second, that is about 3.3 cores busy all the time. Do the math without your biggest server.',
      'With round robin, one server can get two returns in a row while its neighbor only gets estimates. On a 2-core machine, an estimate that lands there waits for a return to finish.',
      'Least connections sends each request to the server with the fewest requests in progress: a server stuck on returns stops getting more. With it, several small machines work like one big one.',
    ],
    lesson: {
      title: 'Requests are not all alike',
      body: 'Round robin splits the requests into equal shares, and that is only fair when the requests are equal. With light and heavy ones mixed, one server gets stuck on the heavy ones and the light ones that land there wait, even with the neighbor free. Least connections looks at what each server is doing right now, and steers around it. Bigger machines fix it too, because they pool the cores in one place, but the headroom to survive a crash costs more: a big spare server costs more than a small one.',
    },
  },
  deploy: {
    title: 'Friday deploy',
    ask: 'Keep selling when a server comes up broken.',
    story: [
      'Feirinha is an online market. Customers search for a product and check out, and checking out is heavy: it holds a server core for more than 2 seconds.',
      'Every Friday afternoon the team ships a new release, one server at a time. Today the release is broken: the server that gets it stays up but returns an error right away, until someone notices and rolls it back.',
      'The load balancer came set to least connections, which is what worked best with light and heavy requests. Run the test and watch what it does with the broken server.',
    ],
    scenario: 'Traffic climbs to 3 searches and 3 checkouts per second. At 10 s, one server gets the broken release and spends 8 s answering with errors. It can be any of them: the design has to survive the fault in each one.',
    phases: ['Friday afternoon', 'Traffic rising', 'Broken release', 'Release fixed'],
    hints: [
      'The broken server answers right away, so it almost never has a request in progress. To least connections, that is the freest server: it sends far more than its share there.',
      'With round robin, the broken server gets only its share. With 4 servers, a quarter of the requests in that stretch fail; with 6, a sixth.',
      'Without least connections, searches wait behind checkouts again. More servers fix both things: there are cores to spare, and the share of each one gets smaller.',
    ],
    lesson: {
      title: 'Fast is not healthy',
      body: 'Least connections measures how busy a server is, not how healthy. A server that returns errors right away never piles up requests, looks like the freest one and draws far more than its share: the load balancer becomes a funnel into the fault. Round robin looks at nothing, and here that protects you: it gives every server the same share, so the damage is the size of one server. The more servers, the smaller the share. In a real system, the lasting fix is for the load balancer to judge health by the answers, not just by the server being up.',
    },
  },
  resultado: {
    title: 'Results are out',
    ask: 'Let everyone see their grade, even when the database slows down.',
    story: [
      'The exam results come out today. At the set time, everyone opens the app and looks up their grade.',
      'Last year the database slowed down for a few seconds. The app got no answer within 3 s, took it for a failure and tried again, up to 4 times. The database went back to normal, but the system did not.',
      'Click the users to choose what the app does when it gets no answer. It is public money: here cost weighs more than time.',
    ],
    scenario: 'Traffic climbs to 10 pages and 5 lookups per second. The pages arrive in bursts of 5. At 8 s the database gets 10 times slower, for 6 s.',
    phases: ['Beforehand', 'Results out', 'Slow database', 'Database recovered'],
    hints: [
      'Opening a page holds a server core for 0.3 s, and a lookup for 0.2 s. With 10 pages and 5 lookups per second, that is 4 cores for normal traffic alone. When the database recovers, the repeated lookups come on top of that.',
      'An abandoned attempt does not leave the line at the database, and the new one goes to the back of the same line. An app that retries right away keeps the line full of requests nobody is waiting for anymore.',
      'With pauses that double (3 s, then 6 s), one of the attempts arrives after the database has recovered. But it needs spare cores to clear what piled up: in normal traffic the lookups already take 1.25 of its cores, and with 2 there is little to spare.',
    ],
    lesson: {
      title: 'Retrying is load too',
      body: 'Every extra attempt is an extra request, and it arrives just when the system can take the least. The database gets better and finds a line of requests nobody is waiting for anymore: that is a retry storm. Not retrying avoids the storm, but it lets down whoever arrived at the bad moment. The middle ground is retrying with pauses that double (exponential backoff): the database gets time to clear the line, and one of the next attempts finds it recovered. In a real system each pause also gets a little randomness (jitter), so that not everyone comes back in the same second.',
    },
  },
  placar: {
    title: 'Final score',
    ask: 'Show the score to everyone without taking the database down each time a copy expires.',
    story: [
      'A sports paper is covering the final live. The whole audience opens the same three screens (score, play by play and stats), and lots of people comment.',
      'Building a screen is hard work: the database reads 12 MB to deliver 1. With a cache you can build it once and serve it to everyone. But the match moves on, and each copy is only good for 7 s.',
      'When the copy expires, who fetches the new one? Click the cache to choose. The newsroom accepts showing an expired score now and then, but to no more than 1 in 5 people.',
    ],
    scenario: 'Traffic climbs to 15 screens and 4 comments per second. They are always the same 3 screens, and each copy in the cache is good for 7 s.',
    phases: ['Before the match', 'Ball in play'],
    hints: [
      'Building a screen holds a database core for 1.5 s, and 5 requests per second arrive for the same screen. If everyone who misses the copy goes to the database, that is 7 or 8 building the same thing at the same time, and only if the database delivers in 1.5 s. With its cores busy it takes longer, and the pile grows.',
      'If one fetches it and the others wait, each one waiting takes 200 MB of server memory. That is 15 requests per second, and the wait runs past 2 s: the server gets to around 7 GB.',
      'If the others get the old one, nobody waits. But while the database builds the new one, everyone gets an expired score. Each comment holds a database core for about 0.4 s: with few cores, the new screen is left in line behind them.',
    ],
    lesson: {
      title: 'The copy expires for everyone at once',
      body: 'While the copy is good, the cache holds back the traffic. The moment it expires, the requests go straight through and all land on the database, to build the same thing: that is a cache stampede. Letting only one fetch it takes care of the database, and then the bill moves somewhere else. If the others wait, you pay in memory and in response time. If they get the old copy, nobody waits, and you pay with an out-of-date score. Neither is always the right one: it depends on what the customer would rather have, a wait or something a little old.',
    },
  },
  rastreio: {
    title: "Where's my parcel",
    ask: 'Get through Christmas week within the budget.',
    story: [
      'A delivery company is heading into Christmas week. Each customer looks up their own parcel, and the sorting centers write an update at every step of the package.',
      'Last Christmas tracking got slow, and a lot of people gave up waiting. This year the budget is tight, and a database costs double the catalog price.',
      'A replica is a copy of the database, and it also costs double. It only answers lookups: the updates all stay on the main database, and the lookups are split between the two in proportion to the cores of each.',
    ],
    scenario: 'Traffic climbs to 14 lookups and 4 updates per second. The lookups arrive in batches of 5.',
    phases: ['Ordinary week', 'Christmas week'],
    hints: [
      'Do the math for each part at the peak. The server handles 11 MB per second: 1.1 cores, so 1 is not enough. On the database, each lookup makes it read 2.4 MB, and 14 per second is 33.6 MB per second: 4.2 cores. Each update writes 1 MB, and 4 per second is 1 core. Together, 5.2: that does not fit in 4, and the 8-core database costs $720.',
      'With a replica there are two sums to do. The database keeps all of the updates plus its share of the lookups; the replica, only its share. The share follows the cores: with both the same size, half of the lookups go to each. That is why the size of each one matters: a database that is too small cannot handle the updates plus its share, and a replica that is too small leaves too many lookups on the database.',
      'A 4-core database and a 2-core replica: 4 out of every 6 lookups stay on the database, 2.8 cores, plus 1 for the updates. That is 3.8 out of 4, and the replica ends up with 1.4 out of 2. The same two machines swapped cost the same and do not pass: the 2-core database would get 1.4 of the lookups and 1 of the updates. Memory is plentiful on this sheet: for each part, the cheapest machine with those cores is the one from the Compute family.',
    ],
    lesson: {
      title: 'A replica splits the reads, not the writes',
      body: 'When the database can no longer keep up, a bigger machine is the simple way out. But the catalog moves in doubles: from 4 cores you jump to 8 and pay for all 8, even if you need a little over 5. A read replica lets you buy less. In exchange, it only reads: every write stays on the main database. So there are two sums to do. The main database has to handle all of the writes plus its share of the reads; the replica, only its share. Here the share follows the cores, and that is why swapping the two does not work and why adding replicas does not relieve the writes. In a real system you choose the split yourself: you can send all of the reads to the replicas and leave the main database with only the writes. And the copy reaches the replica a little late (replication lag): someone who has just written may read the old data for a moment.',
    },
  },
  fechamento: {
    title: 'Month-end close',
    ask: 'Deliver the closing reports for as little as possible, even with one server down.',
    story: [
      'An online accounting system, used by accounting firms. All month the accountants post entries, and on the last business day everyone asks for the closing reports.',
      'Building a report is hard work for the database: it reads 8 MB to deliver 1. And a report takes up a lot: 1 GB of memory on each machine it goes through, while it is inside.',
      'At the last close the system refused reports all day. And today one server was down first thing in the morning: the whole close runs without it. Here cost weighs more than time.',
    ],
    scenario: 'Before traffic starts, one server goes down and does not come back. It can be any of them: the design has to survive each one going down. At the close, traffic climbs to 3 reports and 2 entries per second.',
    phases: ['Morning', 'Month-end close'],
    hints: [
      'During the test, watch the servers: the cores sit free most of the time, and memory fills up until one more report does not fit. Handling a report holds one core of the server for 0.1 s (1 MB, at 10 MB per second). The rest of the time the report waits for the database, and waiting takes no core: it takes memory. That is why a server with twice the cores and the same memory refuses the very same requests.',
      'The memory math: what arrives per second, times how long each one stays inside, times what each one takes. That is 3 reports per second, about 1.5 s inside the server (0.1 s being handled, 1 s for the database to build it, and the trip there and back over the wire) and 1 GB each: 4.5 GB, before any headroom for the peak. With one server down, whoever is left holds all of that. A 4 GB machine will not do.',
      'Three families have an 8 GB machine: compare the cores and the price of each. The database is a different case. It holds the reports too (3 per second, 1 s each: 3 GB, before headroom, and with 4 GB it refuses as well), but it works: 3 cores to build the reports and half a core more for the entries. It needs both.',
    ],
    lesson: {
      title: 'Cores work, memory holds',
      body: 'When a system refuses requests, the reflex is to buy cores. Here that does nothing: the server hardly works, it waits for the database, and each report waiting takes 1 GB. Doubling the cores does not take a single report out of memory. The memory math is a different one: what arrives per second, times the time inside, times what each request takes. And the machine family comes from the ratio between the two sums: compute has 1 GB per core, general has 2, memory has 4. Going up in size until you find the missing memory works, but it charges for cores that will sit idle: in the compute family it does not even fit the budget, and in the general one it fits, at a higher price. The server only holds, and comes out cheaper in the memory family. The database builds and holds at the same time, in the ratio of the general one. That is how machines are sold in the cloud: in general purpose, compute optimized and memory optimized families.',
    },
  },
  rotas: {
    title: 'Trucks leave at six',
    ask: 'Have every route ready before the trucks leave, for as little as possible.',
    story: [
      'A drinks distributor supplies hundreds of bars and grocery stores. Every day each depot sends in the delivery list for the next day, and the system works out the route for each truck. Working out a route is heavy work.',
      'Almost all the lists arrive together, in the last hour before the cutoff. But nobody needs the route right away: the trucks only leave at six in the morning. That is why the queue is already on the sheet: the server writes the list down, answers that it got it, and the route is left for later.',
      'The database, where each finished route is kept, is already there too. What is left to decide is who takes the routes off the queue, and how big each machine needs to be. The budget is tight: here cost weighs far more than time.',
    ],
    scenario:
      'In the late afternoon 1.5 routes arrive per second. At 4 s the last hour before the cutoff begins: 15 per second, until 7 s. After that nothing else arrives. The test runs on until 36 s, which is when the trucks leave: a route that is not ready by then was left out.',
    phases: ['Afternoon', 'Rush', 'Overnight'],
    hints: [
      'Sized for the peak it would be 30 worker cores: 15 routes per second, 2 MB each, at 1 MB per second per core. Not even the three largest machines add up to that. But the queue holds what arrives: the workers do not have to keep up with the peak, only finish before 36 s.',
      'The workers are sized for the deadline: add up all the work (51 routes of 2 MB) and divide it by the time from the start of the last hour, at 4 s, until the trucks leave, at 36 s. The result is how many MB per second the workers have to handle, and each core handles 1. Round up: each route also takes a little more than the math says, on its way from the queue to the worker, and falling short means it does not finish.',
      'The server is the opposite: whoever sends the list is waiting for the answer, so it is sized for the peak, the MB per second of the last hour divided by what one core of the server handles. One machine is enough: a load balancer in front adds 0.4 s to every answer, and here no server goes down. The database, though, only gets what the workers finish, not what the depots send: check whether it really needs the size it came with.',
    ],
    lesson: {
      title: 'Peak in front, deadline behind',
      body: 'The queue splits the system into two paces. In front of it someone is waiting for the answer: the server has to be the size of the peak. Behind it nobody is waiting, and the math changes: it is all the work, divided by the time you have. That is how 4 worker cores do what, sized for the peak, would take 30. It has a name: load leveling. The database sits on the back side too: it only sees what the workers finish, at a steady pace, so it can be small. Too many workers do not help: the smallest database writes 2 routes per second, and with it, from the sixth worker core on, they just wait. With the smallest database, 5 cores or 8 leave the last route ready at the same moment. What you pay for the savings is delay: with 4 cores, the last route is ready about 25 s after it arrives. It only works when whoever asked can wait, and when the queue holds everything that piles up: here 51 routes arrive, and it has room for 80.',
    },
  },
}

const advanced: Record<AdvancedId, AdvancedText> = {
  laboratorio: {
    requests: {
      read: { one: 'visit', many: 'visits' },
      job: { one: 'photo', many: 'photos' },
    },
  },
  embarque: {
    requests: {
      read: { one: 'lookup', many: 'lookups' },
      write: { one: 'check-in', many: 'check-ins' },
    },
  },
  matricula: {
    requests: {
      static: { one: 'form', many: 'forms' },
      write: { one: 'enrollment', many: 'enrollments' },
    },
  },
  'ultimo-dia': {
    requests: {
      static: { one: 'estimate', many: 'estimates' },
      job: { one: 'return', many: 'returns' },
    },
  },
  deploy: {
    requests: {
      static: { one: 'search', many: 'searches' },
      job: { one: 'checkout', many: 'checkouts' },
    },
  },
  resultado: {
    requests: {
      static: { one: 'page', many: 'pages' },
      read: { one: 'lookup', many: 'lookups' },
    },
  },
  placar: {
    requests: {
      read: { one: 'screen', many: 'screens' },
      write: { one: 'comment', many: 'comments' },
    },
  },
  rastreio: {
    requests: {
      read: { one: 'lookup', many: 'lookups' },
      write: { one: 'update', many: 'updates' },
    },
  },
  fechamento: {
    requests: {
      read: { one: 'report', many: 'reports' },
      write: { one: 'entry', many: 'entries' },
    },
  },
  rotas: {
    requests: {
      job: { one: 'route', many: 'routes' },
    },
  },
}

const cases: Record<CaseId, CaseText> = {
  encurtador: {
    title: 'URL shortener',
    about: 'Turn a long address into a short one, and send whoever opens the short one to the right place. Lots of reads, few writes.',
    requests: {
      read: { one: 'redirect', many: 'redirects' },
      write: { one: 'new link', many: 'new links' },
    },
    given: [
      ['80 million', 'new links per month'],
      ['10 visits', 'per link on average'],
      ['2.6 million', 'seconds per month'],
      ['1 billion', 'bytes in 1 GB'],
    ],
    estimates: {
      writes: {
        question: 'How many new links per second, on average?',
        unit: 'per second',
        how: 'New links per month ÷ seconds in a month (30 days × 86,400 seconds).',
        explain: '80 million a month ÷ (30 days × 86,400 seconds) is about 31 per second. Rounding to 30 is fine: what matters is the order of magnitude.',
      },
      reads: {
        question: 'And how many redirects per second?',
        unit: 'per second',
        how: 'New links per second × how many times each link is opened.',
        explain: "Each link is opened about 10 times, so it's 10 times the writes: about 300 per second. It's a read-heavy system, and that drives the design.",
      },
      storage: {
        question: 'How much space do 5 years of links take, counting about 500 bytes per link?',
        unit: 'GB',
        how: 'Links a month × 12 months × 5 years × bytes per link. At the end, turn bytes into GB.',
        explain: '80 million × 12 months × 5 years is 4.8 billion links. Times 500 bytes, about 2,400 GB (2.4 TB). It fits in one database: the problem here is traffic, not size.',
      },
    },
  },
  notificacoes: {
    title: 'Notifications',
    about: "Send alerts to millions of people's phones. Sending is slow, and now and then everything goes out at once.",
    requests: {
      read: { one: 'lookup', many: 'lookups' },
      job: { one: 'alert', many: 'alerts' },
    },
    given: [
      ['5 million', 'alerts per day'],
      ['86,400', 'seconds per day'],
      ['1 billion', 'bytes in 1 GB'],
    ],
    estimates: {
      sends: {
        question: 'How many alerts per second, on average?',
        unit: 'per second',
        how: 'Alerts a day ÷ seconds in a day.',
        explain: '5 million a day ÷ 86,400 seconds is about 58 per second. Rounding to 60 is fine: what matters is the order of magnitude.',
      },
      campaign: {
        question: 'How many per second for a campaign of 75,000 alerts in 5 minutes?',
        unit: 'per second',
        how: 'Alerts in the campaign ÷ how many seconds it lasts (5 minutes is 300 seconds).',
        explain: '75 thousand ÷ 300 seconds is 250 per second: more than four times the average. The system has to take that peak without being built for it all day long.',
      },
      storage: {
        question: 'How much space do 90 days of alerts take, counting about 200 bytes per alert?',
        unit: 'GB',
        how: 'Alerts a day × 90 days × bytes per alert. At the end, turn bytes into GB.',
        explain: '5 million × 90 days is 450 million alerts. Times 200 bytes, about 90 GB. It fits in one database: the problem here is the pace, not the size.',
      },
    },
  },
  video: {
    title: 'Video upload',
    about: 'A video site: lots of people watching, some uploading. Watching is delivering a file; uploading is heavy work.',
    requests: {
      static: { one: 'video', many: 'videos' },
      read: { one: 'page', many: 'pages' },
      job: { one: 'upload', many: 'uploads' },
    },
    given: [
      ['40 million', 'views per day'],
      ['1.3 million', 'uploads per day'],
      ['86,400', 'seconds per day'],
      ['1 million', 'MB in 1 TB'],
    ],
    estimates: {
      views: {
        question: 'How many views per second, on average?',
        unit: 'per second',
        how: 'Views a day ÷ seconds in a day.',
        explain: '40 million a day ÷ 86,400 seconds is about 460 per second. That is what the site lives on: delivering files.',
      },
      uploads: {
        question: 'And how many videos uploaded per second?',
        unit: 'per second',
        how: 'Uploads a day ÷ seconds in a day.',
        explain: '1.3 million a day ÷ 86,400 is about 15 per second. That is 30 views for every upload, but each upload is far more work.',
      },
      storage: {
        question: 'How much space do the videos of one day take, counting about 50 MB per video?',
        unit: 'TB',
        how: 'Uploads a day × MB per video. At the end, turn MB into TB.',
        explain: '1.3 million × 50 MB is 65 million MB: about 65 TB a day. That does not fit in a database: the files live in separate storage, and the database keeps only the data about each video.',
      },
    },
  },
  loja: {
    title: 'Store on sale day',
    about: 'An online store on the day of a big sale. Each kind of request takes its own path, and the last stage only works with every kind of part on the sheet.',
    requests: {},
    given: [
      ['20 million', 'lookups a day'],
      ['3 times', 'the normal traffic, on the biggest day of the year'],
      ['2 million', 'products, with 5 photos each'],
      ['0.4 MB', 'per photo'],
      ['86,400', 'seconds in a day'],
      ['1 million', 'MB in 1 TB'],
    ],
    estimates: {
      reads: {
        question: 'How many lookups per second on a normal day?',
        unit: 'per second',
        how: 'Lookups per day ÷ seconds in a day.',
        explain: '20 million a day ÷ 86,400 seconds comes to roughly 230 per second. That is an ordinary day, and nearly all of it is product pages and searches.',
      },
      peak: {
        question: 'And at the peak of the biggest day of the year?',
        unit: 'per second',
        how: 'The traffic of a normal day × 3.',
        explain: 'Roughly 230 per second × 3 comes to nearly 700 per second. That is the number the system is sized for, and not the daily average.',
      },
      photos: {
        question: 'How much space do the photos of every product take?',
        unit: 'TB',
        how: 'Products × photos per product × MB per photo. At the end, convert MB to TB.',
        explain: '2 million × 5 × 0.4 MB comes to 4 million MB: about 4 TB. Files like these do not live in the database or go through a server on every visit: the CDN delivers them.',
      },
    },
  },
  feed: {
    title: 'Social feed',
    about: 'The timeline of a social network. Each person reads their own, and a post by someone famous turns into an avalanche of deliveries.',
    requests: {
      read: { one: 'read', many: 'reads' },
      write: { one: 'post', many: 'posts' },
      job: { one: 'delivery', many: 'deliveries' },
    },
    given: [
      ['35 million', 'reads a day'],
      ['100', 'posts per second'],
      ['250', 'followers per person, on average'],
      ['800,000', 'followers on the famous account'],
      ['1,000', 'followers per delivery'],
      ['86,400', 'seconds in a day'],
    ],
    estimates: {
      reads: {
        question: 'How many timeline reads per second, on average?',
        unit: 'per second',
        how: 'Reads per day ÷ seconds in a day.',
        explain: "35 million a day ÷ 86,400 seconds comes to roughly 400 per second. And each one is different from the others: it is one person's timeline.",
      },
      fanout: {
        question: 'Each post shows up in the timeline of every follower of its author. How many timelines get a new post per second?',
        unit: 'per second',
        how: 'Posts per second × followers per person.',
        explain: '100 posts × 250 followers comes to 25 thousand timelines per second. Saving the post is one thing, but delivering it is 250 times more work. That is why delivery cannot sit in the path of the request.',
      },
      famous: {
        question: 'The famous account posts. How many deliveries does that create?',
        unit: 'deliveries',
        how: 'Followers of the account ÷ followers per delivery.',
        explain: '800 thousand ÷ 1,000 comes to 800 deliveries, all at once. On a normal day there are 25 per second: a single post is worth more than half a minute of normal traffic.',
      },
    },
  },
  api: {
    title: 'Public API',
    about: 'A payments API that stores run by other companies call. The caller is a program, and programs insist: a customer with a bug and a slow card network show what that changes.',
    requests: {
      read: { one: 'lookup', many: 'lookups' },
      write: { one: 'charge', many: 'charges' },
    },
    given: [
      ['9 million', 'charges a day'],
      ['86,400', 'seconds in a day'],
      ['0.002 s', 'between one charge and the next from the looping store'],
      ['4 s', 'with the card network slow'],
    ],
    estimates: {
      writes: {
        question: 'How many charges per second, on average?',
        unit: 'per second',
        how: 'Charges per day ÷ seconds in a day.',
        explain: '9 million a day ÷ 86,400 seconds comes to roughly 104 per second. Rounding to 100 is enough. And each one only closes after the card network answers.',
      },
      loop: {
        question: "One store's system gets stuck in a loop and sends a charge every 2 thousandths of a second. How many per second?",
        unit: 'per second',
        how: '1 second ÷ the gap between two charges, in seconds (2 thousandths of a second are 0.002 s).',
        explain: "1 ÷ 0.002 comes to 500 per second: nearly five times the charges of all the other stores together. To serve that, the system would have to handle nearly six times as many charges, because of a single customer's bug.",
      },
      backlog: {
        question: 'The card network gets slow for 4 seconds. How many charges arrive in that time?',
        unit: 'charges',
        how: 'Charges per second × seconds with the network slow.',
        explain: 'Roughly 104 per second × 4 seconds comes to about 420 charges. Those are the ones that arrive while the network is not answering right away: what happens to them depends on the design.',
      },
    },
  },
}

// ───────────── tudo junto ─────────────

// ───────────── tamanhos e níveis ─────────────

const SIZES_EN: Record<Size, { letter: string; name: string }> = {
  1: { letter: 'S', name: 'small' },
  2: { letter: 'M', name: 'medium' },
  4: { letter: 'L', name: 'large' },
}

const TIERS_EN: Record<Tier, { name: string; about: string }> = {
  tutorial: { name: 'Tutorial', about: 'Build, connect, run the test and change the machine size.' },
  junior: { name: 'Junior', about: 'Grow: several machines behind a load balancer, and room for one to fail.' },
  pleno: { name: 'Mid-level', about: 'Take load off the bottleneck: cache, queue and CDN.' },
  senior: { name: 'Senior', about: 'The database going down, the failures that come from outside and, last, the full design.' },
}

/** O nível dentro de uma frase: "junior level", "mid level" (não "mid-level level"). */
const TIER_PHRASE: Record<Tier, string> = { tutorial: 'tutorial', junior: 'junior level', pleno: 'mid level', senior: 'senior level' }

const REJECTED = 'Rejected. The red notes show where requests were lost.'

export const en: Messages = {
  locale: 'en',
  tag: 'en',
  language: 'English',
  meta: {
    title: 'Drawn to Scale',
    description: 'A system design game: build the architecture from parts, run a load test and see where it breaks.',
  },
  format,

  pieces,
  pieceName: name,
  requests: {
    read: { one: 'lookup', many: 'lookups' },
    write: { one: 'order', many: 'orders' },
    static: { one: 'photo', many: 'photos' },
    job: { one: 'invoice', many: 'invoices' },
  },
  sizes: SIZES_EN,
  tiers: TIERS_EN,

  requirement: {
    label(req, requests) {
      switch (req.type) {
        case 'success':
          return `${rate(req.min)} of ${req.kinds?.length ? req.kinds.map((k) => requests[k].many).join(' and ') : 'requests'} served`
        case 'p95':
          return req.kinds?.length === 1 ? `95% of ${requests[req.kinds[0]].many} answered within ${seconds(req.max)}` : `95% of replies within ${seconds(req.max)}`
        case 'fresh':
          return `${rate(req.min)} of ${requests.read.many} up to date`
        case 'jobs':
          return req.min >= 1 ? `Every ${requests.job.one} done by the end` : `${rate(req.min)} of ${requests.job.many} done`
        case 'partner':
          return `Every ${requests.write.one} goes through the ${pieces.partner.name}`
        case 'budget':
          return `Cost at most ${money(req.max)} a month`
      }
    },
    note: (req) =>
      req.type === 'budget'
        ? 'cost of all parts on the sheet'
        : req.type === 'fresh'
          ? 'the rest can be expired copies'
          : req.type === 'partner'
            ? 'over a direct wire or through a circuit breaker'
            : null,
    value: (type, value) => requirementValue(format, type, value),
    summary: ({ type, value }) => (type === 'success' ? `${rate(value)} served` : type === 'fresh' ? `${rate(value)} up to date` : requirementValue(format, type, value)),
  },

  event,
  cause,
  mark,
  explain,
  advise,
  same(others) {
    if (others.length > 3) return `The same at ${others.length} other parts like it: ${others.reduce((sum, o) => sum + o.count, 0)} more in all.`
    return `The same for ${format.list(others.map((o) => `${the(o.piece)} (${o.count})`))}.`
  },
  idle: (nodes) => `${cap(format.list(nodes.map(the)))} didn't get a single request.`,
  unhelpful(item, design) {
    const N = The(design.nodes[item.node])
    switch (item.why) {
      case 'no-cut':
        return `${N} let all ${item.passed} requests through: in this test there was nobody to cut.`
      case 'no-hit':
        return `${N} only had the answer stored for ${item.hits} of ${item.of} requests: almost nothing repeats here.`
      case 'never-open':
        return `${N} never opened: the outside service didn't stall in this test.`
      case 'spare': {
        const served = item.ok === item.with ? `the same ${item.ok} of ${item.total} requests` : `${item.ok} of ${item.total} requests, against ${item.with} with it on the sheet`
        return `${N} wasn't needed: run again without that part, the test served ${served}.`
      }
    }
  },
  notice(n) {
    switch (n.type) {
      case 'wire-refused':
        return refusal(n.why)
      case 'wire-moved':
        return `Users only know one address: the wire left ${n.from ? the(n.from) : 'another part'} and went to ${the(n.to)}.`
      case 'none-left':
        return `No ${pieces[n.kind].name} left on this sheet.`
      case 'fixed':
        return many(n.piece)
          ? `${The(n.piece)} were already part of the design: you can move and rewire them, but not remove them.`
          : `${The(n.piece)} was already part of the design: you can move and rewire it, but not remove it.`
      case 'resized': {
        const spec = specOf({ kind: n.piece.kind, size: n.size })
        return `${The(n.piece)} is now a ${SIZES_EN[n.size].name} machine: ${spec.slots} slots, ${money(spec.cost)} a month.`
      }
      case 'size-limit':
        return n.max ? `${The(n.piece)} is already the largest size there is.` : `${The(n.piece)} is already the smallest size.`
      case 'no-size':
        return 'Only servers, databases and replicas come in sizes.'
      case 'bad-link':
        return "This link doesn't lead to any sheet. The game opened as usual."
      case 'path-swapped':
        // What changed comes first: the voice line cuts the end of the sentence when it does not fit.
        return n.count > 1
          ? `The servers now ${n.direct ? 'call the outside service directly' : 'go through the breaker'}: the ${n.direct ? 'wires to the breaker' : 'direct wires'} are gone. A server uses one path only.`
          : `${cap(the(n.piece))} now ${n.direct ? 'calls the outside service directly' : 'goes through the breaker'}: the ${n.direct ? 'wire to the breaker' : 'direct wire'} is gone. A server uses one path only.`
    }
  },

  levels,
  cases,
  advanced,

  bench: {
    region: 'Load test',
    run: 'Run test',
    pause: 'Pause',
    resume: 'Resume',
    again: 'Watch again',
    spaceKey: 'Space',
    playback: 'Test playback',
    prevEvent: 'Previous event',
    prevEventHint: 'Previous event (left arrow)',
    nextEvent: 'Next event',
    nextEventHint: 'Next event (right arrow)',
    speed: 'Speed',
    skip: 'Skip to report',
    back: 'Back to drawing',
    crash: 'crash',
    fault: 'fault',
    slow: 'stall',
    bot: 'bot',
    repeat: 'repeated attempt',
    old: 'expired copy',
    legend: 'Request legend',
    request: 'request',
    reply: 'reply',
    error: 'error',
  },

  voice: {
    passed: 'Approved. The design met everything it needed to.',
    failed: REJECTED,
    failedCost: (cost, max) => `Rejected. The site held up, but the design costs ${cost} and the budget is ${max}.`,
    failedTime: 'Rejected. The red notes show where requests were left waiting.',
    failedOld: 'Rejected. Too many answers came from an expired copy: the red note shows where.',
    started: 'The test has started.',
    watched: (piece, passed) => `With trouble on ${the(piece)}, the design ${passed ? 'held up' : 'did not hold up'}.`,
    untouched: 'Build the system and test it under load.',
    passedKeepGoing: 'Approved. You can keep tweaking it to spend less.',
    ready: 'When the drawing is ready, run the test.',
  },

  board: {
    region: 'Drawing sheet',
    tools: 'Drawing tools',
    undo: 'Undo',
    undoHint: 'Undo (Ctrl+Z)',
    redo: 'Redo',
    redoHint: 'Redo (Ctrl+Shift+Z)',
    reset: 'Start over',
    resetHint: "Go back to this sheet's original drawing",
    names: 'Names',
    namesHint: 'Show the parts under the name each service has on AWS, Google Cloud or Azure. Only the name changes.',
    namesPlain: 'Default',
    namesTitle: 'Part names',
    serverExample: plain.server.label,
    alias(kind) {
      const chosen = provider.get()
      if (!chosen || !aliasOf(kind, 'en')) return null
      return `The game's ${plain[kind].name}, under its ${PROVIDER_NAME[chosen]} name.`
    },
    drawingOnly: 'Drawing only',
    drawingOnlyHint: 'Hide the names under the parts. They show up when you hover over or pick a part.',
    wire: (from, to) => `Connection from ${from} to ${to}`,
    cut: (from, to) => `Disconnect ${from} from ${to}`,
    linkRest: (count, kind) => {
      const [one, many] = kind === 'worker' ? ['worker', 'workers'] : ['server', 'servers']
      return count === 1 ? `Connect the other ${one} too` : `Connect the other ${count} ${many} too`
    },
    cutSimilar: (others) => (others === 1 ? 'Remove this wire and the other one like it' : `Remove this wire and the other ${others} like it`),
    linkHint: 'Tap the dot or drag a wire to another part.',
    choose: (name, count) => `${name} · ${count} ${count === 1 ? 'option' : 'options'}`,
    several: (key) => `Hold ${key} to pick several`,
    markedSeveral: (count, key) => `${count} picked: release ${key} to connect`,
    noTarget: (name) => `${name} · No connections available`,
    cancelLink: 'Cancel',
    keyboard: 'L to connect, arrows to choose, Enter to confirm and Esc to cancel.',
    candidate: (name) => `Connect to ${name}`,
    empty: ['Pick a part or drag it onto the sheet.', 'Tap the dot and then another part, or drag a wire.'],
  },

  notes: {
    brief: 'Request and hints',
    report: 'View report',
    detail: (name) => `Details for ${name}`,
    region: 'Sheet notes',
    sheet: (number, total, tier) => `Sheet ${number} of ${total}, ${TIER_PHRASE[tier]}`,
    needs: 'The design needs',
    met: 'met',
    unmet: 'not met',
    stampWord: (passed) => (passed ? 'APPROVED' : 'REJECTED'),
    revision: (n) => `revision ${n}`,
    stamp: (passed, n) => `Design ${passed ? 'approved' : 'rejected'} at revision ${n}.`,
    stage: (number, total) => `Interview, step ${number} of ${total}`,
    advanced: (number, total) => `Advanced mode, sheet ${number} of ${total}`,
  },

  brief: {
    estimates: 'The math',
    estimatesOpen: 'Do the math',
    estimatesReview: 'Review the math',
    estimatesOptional: 'Optional, ungraded practice',
    estimatesProgress: (n, total) => `${n} of ${total} checked`,
    estimatesLead: 'Use the figures to estimate the size of the system. This is ungraded practice.',
    estimatesGiven: 'Figures',
    estimateHow: 'How do I work this out?',
    estimateMargin: 'Anything from half to twice the reference value counts.',
    estimateInvalid: 'Enter a number.',
    check: 'Check',
    estimateDone: 'Back to the drawing',
    estimateOk: (answer) => `In range · ≈ ${answer}`,
    estimateOff: (answer) => `Out of range · ≈ ${answer}`,
    scenario: 'In the test',
    hints: 'Hints',
    askHint: 'Ask for a hint',
    askAnother: 'Ask for another hint',
    revisions: 'Revisions',
    approved: 'approved',
    rejected: 'rejected',
    best: 'best',
    bestRow: 'Best',
    onSheet: 'on the sheet',
    points: (points) => `score ${points}`,
    seeRevision: (n) => (n === null ? 'Open the drawing of your best approval on the sheet' : `Open the drawing of revision ${n} on the sheet`),
  },

  detail: {
    close: 'Close piece details',
    stock: (cost, left) => `${cost} a month each. ${left > 0 ? `${left} available on this sheet.` : 'None left on this sheet.'}`,
    made: 'Requests made',
    received: 'Received',
    refused: 'Refused',
    lost: 'Lost while down',
    answered: 'Answered without going further',
    resent: 'Sent again',
    again: 'Were repeated attempts',
    same: 'Asked for what another was fetching',
    old: 'Served from an expired copy',
    longestLine: 'Longest waiting line',
    fixed: 'Already part of the design: can be moved and rewired, but not removed.',
    remove: 'Remove part',
    size: 'Machine size',
    sizeSlots: (slots) => `${slots} slots`,
    sizeNote: 'A bigger machine handles more at once, without changing the drawing. But the price grows faster than the slots.',
    sizes: (entries) => `Sizes: ${format.list(entries)}.`,
  },

  diary: {
    title: 'Test log',
    watch: (piece) => `Failure on ${the(piece)}`,
    seek: 'Jump to this moment',
  },

  report: {
    title: 'What happened',
    allServed: (total) => `No requests were lost: all ${total} were served.`,
    overBudget: (cost, max) => `But the design costs ${cost} a month, and the budget is ${max}. What is left is finding what can be removed or made smaller without losing requests.`,
    lost: (lost, total) => `${lost} of ${total} requests ${lost === 1 ? 'was' : 'were'} lost.`,
    unfinished: 'Every request was accepted, but not everything got done.',
    slow: (loss) =>
      ({
        none: 'But some of the replies took longer than the sheet allows.',
        tolerated: "The sheet allows that. What it doesn't allow is how long the replies took.",
        failed: 'And some of the replies took longer than the sheet allows.',
      })[loss],
    old: (loss) =>
      ({
        none: 'But more replies came from an expired copy than the sheet allows.',
        tolerated: "The sheet allows that. What it doesn't allow is so many expired copies.",
        failed: 'And more replies came from an expired copy than the sheet allows.',
      })[loss],
    tolerated: 'That is within what the sheet allows: the design passed.',
    toleratedCase: 'That is within what the sheet allows: the design held up in this test.',
    sameWay: 'The way out is the same as above.',
    cases: (fault) => (fault ? 'The fault hits one server at a time, and the worst case counts.' : 'The test takes down one server at a time, and the worst case counts.'),
    pick: 'Pick one to watch.',
    caseResult: (passed) => (passed ? 'held up' : 'did not hold up'),
    worst: 'worst',
    watch: 'Watch this test',
    openSheet: (number) => `Open sheet ${number}`,
    nextStage: (number) => `Go to step ${number}`,
    caseDone: 'Interview complete. This design answers the questions that usually come with this case.',
    bestScore: (points, n) => (n === null ? `Your best score on this sheet is ${points}.` : `Your best score on this sheet is ${points}, in revision ${n}.`),
    isBestScore: 'This is your best score on this sheet.',
    bestResult: (medal, cost, n) => {
      const won = { gold: 'gold medal', silver: 'silver medal', bronze: 'bronze medal' }
      return `Your best result on this sheet: ${medal ? `${won[medal]}, ` : ''}at ${cost}${n === null ? '' : `, in revision ${n}`}.`
    },
    seeBest: 'See that drawing',
    promoted: (from, to) => `${cap(TIER_PHRASE[from])} complete. You've moved up to ${TIER_PHRASE[to]}.`,
    end: 'That was the last sheet. The BreadNow design is delivered.',
  },

  review: {
    title: (n) => (n === null ? 'Drawing of your best approval' : `Drawing of revision ${n}`),
    back: 'Back to my drawing',
    keep: 'Continue from this one',
  },

  parts: {
    title: 'Parts',
    none: 'No new parts on this sheet. You can change the size of the ones already on it.',
    left: (left, total) => `${left} of ${total}`,
    describe: (piece, left, total, cost) => `${piece}: ${left} of ${total} available, ${cost} each. Add to the sheet.`,
  },

  piece: {
    down: 'down',
    faulty: 'broken',
    slow: 'slow',
    breaker: { closed: 'closed', open: 'open', testing: 'half-open' },
    cut: (n) => `cut ${n}`,
    load: (busy, slots, waiting) => `${busy} of ${slots} slots busy, ${waiting} waiting`,
    primary: 'primary',
    empty: 'empty',
    hits: (percent) => `${percent}% hits`,
    held: (n) => `${n} waiting`,
    queued: (n) => `${n} queued`,
    customers: 'customers',
    outside: 'outside',
    describe: (piece, down, size) => `${piece}${size > 1 ? `, ${SIZES_EN[size].name} machine` : ''}${down ? ', down' : ''}`,
  },

  block: {
    region: 'Title block',
    project: 'Project',
    projectName: 'BreadNow, bread delivery',
    sheet: 'Sheet',
    of: (a, b) => `${a} of ${b}`,
    approved: 'Approved',
    nav: 'Sheets',
    previous: 'Previous sheet',
    next: 'Next sheet',
    nextLocked: 'Get this sheet approved to open the next one',
    all: 'Sheets',
    allHint: 'See every sheet in the project',
    language: 'Language',
    github: "The game's code on GitHub",
    linkedin: 'Gustavo Aragão on LinkedIn',
    install: 'Install',
    installHint: 'Install the game as an app: it opens from your home screen and plays offline.',
    installIos: {
      title: 'To install it on iPhone or iPad:',
      steps: ['In Safari, tap Share (the square with an arrow pointing up).', 'Choose "Add to Home Screen".', 'Tap "Add".'],
    },
    interview: 'Interview',
    stage: 'Step',
  },

  machines: {
    family: { general: 'General', compute: 'Compute', memory: 'Memory' },
    spec: (vcpu, gb) => `${count(vcpu, 'core', 'cores')} and ${gb} GB of memory`,
    short: (vcpu, gb) => `${vcpu} · ${gb} GB`,
    pick: 'Machine',
    pickKey: 'cores · memory',
    pickNote: 'More cores process more packets at the same time. More memory holds more packets inside the machine.',
    from: (cost) => `from ${cost}`,
    stock: (cost, left) => `From ${cost} a month, depending on the machine. ${left > 0 ? `${left} available on this sheet.` : 'None left on this sheet.'}`,
    facts(kind, m, packets) {
      const cores = count(m.vcpu, 'core', 'cores')
      const mbps = (speed: number) => `${format.number(speed * m.vcpu)} MB per second`
      const memory = `It has ${m.gb} GB of memory.`
      switch (kind) {
        case 'server':
          return [
            `Handles ${mbps(SPEED.handle)}: ${SPEED.handle} per core, with ${cores}.`,
            `${memory} Each request takes up its share while it is in here, including while waiting for the database.`,
          ]
        case 'db':
          return [`Reads ${mbps(SPEED.read)} and writes ${format.number(SPEED.write * m.vcpu)}: ${SPEED.read} and ${SPEED.write} per core, with ${cores}.`, memory]
        case 'replica':
          return [
            `Reads ${mbps(SPEED.read)}: ${SPEED.read} per core, with ${cores}. It does not write: it only takes over the writes if the main database goes down.`,
            'Shares the reads with the database in proportion to the cores of each.',
            memory,
          ]
        case 'worker':
          return [
            `Processes ${mbps(SPEED.job)} of tasks: ${SPEED.job} per core, with ${cores}.`,
            `${memory} Each task takes up its share until the result is saved to the database.`,
          ]
        case 'cache':
          return packets.read
            ? [`Keeps up to ${format.number(Math.floor(memoryOf(m) / packets.read.mb))} answers: ${m.gb} GB of memory, ${format.number(packets.read.mb)} MB per answer.`]
            : [memory]
        default:
          return []
      }
    },
    load: (busy, cores, memory) => `${busy} of ${count(cores, 'core', 'cores')} busy, memory at ${memory}%`,
    peakMemory: 'Peak memory',
    memoryOf: (used, total) => `${format.number(used / 1000)} GB of ${format.number(total / 1000)} GB`,
    mb: (value) => `${format.number(value)} MB`,
    sheet: {
      open: 'Spec sheet',
      title: 'Spec sheet',
      lead: 'In advanced mode you can do the math before testing. There are two sums, one for cores and one for memory.',
      rules: [
        'Cores: each core handles one packet at a time. Add up the MB per second coming in and divide by the speed of one core: the result is how many cores the part needs.',
        'Memory: every packet inside the machine takes up memory, whether it is being processed, waiting for a core or waiting for the database to answer. With no free memory, the machine refuses.',
        'Waiting for the database takes no core, only memory. That is why a slow database fills up the server memory.',
        'The math gives the minimum. At the peak, whatever is at its limit builds up a wait: leave headroom.',
      ],
      catalog: 'Machines',
      columns: { machine: 'Machine', cores: 'Cores', memory: 'Memory', cost: 'Per month' },
      managed: 'A database or a replica costs double on the same machine. The CDN, the load balancer and the queue have a fixed price. In the sums, 1 GB is 1,000 MB.',
      speeds: 'What one core can handle',
      speed: {
        handle: 'Server, handling a request',
        read: 'Database or replica, on a read',
        write: 'Database, on a write',
        job: 'Worker (or a server with no queue), on a heavy task',
        lookup: 'Cache, on a lookup',
      },
      perSecond: (mb) => `${format.number(mb)} MB/s`,
      close: 'Close',
    },
    packets: {
      title: 'The packets',
      columns: { kind: 'Request', size: 'Size', memory: 'Memory', scan: 'Database reads' },
      note: 'Size is what takes up a core. Memory is what the packet takes up while it is inside a machine.',
      scan: 'To build the answer, the database reads more than the answer weighs. That reading is what takes up its cores.',
    },
    locked: 'This machine is already bought: it cannot be swapped.',
  },

  balance: {
    pick: 'How it splits the requests',
    names: { round: 'Round robin', weighted: 'Weighted round robin', least: 'Least connections' },
    short: { round: 'round robin', weighted: 'weighted', least: 'least connections' },
    does: {
      round: 'One request to each server, in order, whatever its size.',
      weighted: 'Each server gets a share in proportion to the cores of its machine.',
      least: 'Each request goes to the server with the fewest requests in progress.',
    },
    note: 'Switching costs nothing. Every new load balancer starts on round robin.',
    sheet: 'The load balancer',
  },

  retry: {
    pick: 'When the app gets no answer',
    names: { now: 'Retry right away', never: "Don't retry", wait: 'Wait longer each time' },
    short: { now: 'retries right away', never: "doesn't retry", wait: 'waits longer' },
    does: {
      now: 'No answer, or an error: it sends the request again that same instant.',
      never: 'It shows the error on the screen, and the person gets no answer.',
      wait: 'It pauses before sending again. Each pause is twice the one before.',
    },
    note: 'Switching costs nothing. The app starts out retrying right away.',
    sheet: "The users' app",
    facts: ({ retry }) =>
      retry
        ? [
            `The app waits ${seconds(retry.answer * 1000)} for an answer`,
            `It makes up to ${retry.tries} attempts in all`,
            `The first pause, if any, is ${seconds(retry.pause * 1000)}`,
            `The person gives up after ${seconds(retry.patience * 1000)}`,
          ]
        : [],
  },

  refill: {
    pick: 'When the copy expires',
    names: REFILL_NAMES,
    short: { all: 'all fetch', one: 'one fetches', stale: 'uses old copy' },
    does: {
      all: 'Any request that finds no current copy goes to the database, even if another one already went.',
      one: 'Only the first goes to the database. The others wait for the new copy to arrive.',
      stale: 'Only the first goes to the database. Meanwhile, the others get the expired copy.',
    },
    note: 'Switching costs nothing. Every new cache starts with everyone fetching.',
    sheet: 'The cache',
    facts: ({ expires }) => (expires ? [`Each copy is good for ${seconds(expires * 1000)}`] : []),
  },

  score: {
    name: 'Score',
    value: (points) => `${format.number(points)} ${points === 1 ? 'point' : 'points'}`,
    time: 'Time',
    cost: 'Cost',
    part: (value, limit, points, weight) => `${value} of ${limit}: ${format.number(points)} points, weighted ${format.number(weight * 100)}%`,
    brief: (time, cost, timeLimit, costLimit) =>
      `Here an approved design gets a score: response time weighs ${format.number(time * 100)}% and cost ${format.number(cost * 100)}%. Each part is worth 0 to 100 points, counted from the limit (${timeLimit} and ${costLimit}): at the limit it is worth 0, at half of it 50.`,
  },

  rank: {
    title: 'Standings',
    place: (position, total) => `${ordinal(position)} of ${total}`,
    standing: (place) => `You are ${place}.`,
    medalNote: {
      gold: 'Among the top 10% of scores.',
      silver: 'Among the top 35% of scores.',
      bronze: 'Approved. Raise your score to move up.',
    },
    dropped: (was) => `You had the ${was.toLowerCase()}: someone sent a better solution.`,
    reference: (points) => `The game's reference solution scores ${points}. It doesn't compete.`,
    referenceName: "The game's reference",
    empty: 'Nobody has sent a solution yet. The first score could be yours.',
    signIn: 'Sign in and run the test to put your score in the standings.',
    notYet: 'Get this sheet approved to put your score in the standings.',
    you: 'you',
    hidden: 'Drawings stay private here: only the scores show.',
    columns: { place: 'Place', who: 'Who', points: 'Score', time: 'Time', cost: 'Cost' },
  },

  profile: {
    title: 'Your solutions',
    open: 'See your solutions',
    lead: 'The best solution you sent for each sheet, and where it stands today.',
    advanced: 'Advanced mode',
    sheets: 'Sheets',
    cases: 'Interviews',
    empty: "You haven't sent a solution yet. Get a sheet approved and it shows up here.",
    stale: 'The sheet changed afterwards. Run the test again for it to count.',
    go: 'Open the sheet',
    loading: 'Loading your solutions…',
    failed: "Couldn't load your solutions right now.",
  },

  medals: {
    name: { gold: 'Gold medal', silver: 'Silver medal', bronze: 'Bronze medal' },
    goal: (success, cost) => (success ? `${success} of requests served at ${cost} or less` : `a cost of ${cost} or less`),
    note: (medal, goal) =>
      medal === 'gold'
        ? `Gold takes ${goal}: the best we've found for this sheet.`
        : medal === 'silver'
          ? `Gold takes ${goal}. You're close.`
          : `Gold takes ${goal}. Can you get close?`,
  },

  share: {
    button: 'Share',
    hint: 'Share the game',
    title: 'Share',
    copy: 'Copy link',
    copied: 'Copied!',
    linkedinNote: 'LinkedIn opens with the post written: just publish. If it comes up empty, paste: the text is copied.',
    pasteOnLinkedin: 'If the post comes up empty, paste: the text is already copied.',
    game: 'Drawn to Scale: a system design game in the browser. Build the architecture from pieces and watch the requests flow through it.',
    result: ({ sheet, medal, success, cost, points }) => {
      if (points) return `I scored ${points} points on "${sheet}" in Drawn to Scale, a system design game. Can you beat it?`
      const how = `${success} of requests served for ${cost} a month`
      return medal
        ? `I got a ${medal} medal on "${sheet}" in Drawn to Scale, a system design game: ${how}. Can you beat it?`
        : `I passed "${sheet}" in Drawn to Scale, a system design game: ${how}. Can you beat it?`
    },
    card: {
      served: (rate) => `${rate} of requests served`,
      perMonth: (money) => `${money} a month`,
      title: (sheet) => `${sheet}: passed in Drawn to Scale`,
      description: 'A system design game in the browser: build the architecture from parts and see if it holds. Can you beat it?',
    },
  },

  support: {
    title: 'Support the project',
    lead: "Enjoying it? The game is open source and free. If you'd like to send something to whoever made it, feel free.",
    pix: 'Pix (Brazil):',
    copy: 'Copy key',
    copied: 'Copied',
    scan: 'In Brazil? Scan the QR code with your bank app, or copy the Pix code and paste it there.',
    copyCode: 'Copy Pix code',
    codeCopied: 'Code copied',
    card: 'Prefer a card? The payment page opens in a new tab.',
    link: 'Support by card',
    cardHere: 'Prefer a card? You can pay right here, without leaving the game.',
  },

  donate: {
    title: 'Support by card',
    lead: "Pick an amount. Stripe handles the payment: the game never sees or stores your card details.",
    currency: 'Currency',
    currencies: { brl: 'Brazilian real', usd: 'US dollar' },
    amounts: 'Amount',
    other: 'Other amount',
    range: (min, max) => `From ${min} to ${max}, whole amounts only.`,
    next: (amount) => `Continue with ${amount}`,
    paying: (amount) => `Support of ${amount}`,
    change: 'Change the amount',
    opening: 'Opening the payment form…',
    doneTitle: 'Thank you!',
    done: 'The payment went through. Your support made the day of whoever made this game.',
    checking: 'Checking the payment…',
    unpaid: "The payment doesn't show as completed. You can try again if you like.",
    retry: 'Try again',
    close: 'Close',
    elsewhere: 'Open the payment page in a new tab',
    errors: {
      off: 'Support by card is turned off at the moment.',
      'too-many': 'Too many attempts in a short time. Wait a minute and try again.',
      blocked: "Stripe's form didn't load. An ad blocker may be stopping it: allow this site and try again.",
      failed: "Couldn't open the payment form right now. Try again in a moment.",
    },
  },

  guide: {
    intro: 'In the first two sheets, you’ll launch a bakery website and learn to handle three times the traffic.',
    how: 'How to play',
    start: 'Start tutorial',
    skip: 'Skip tutorial',
    replay: 'Replay tutorial',
    practice: 'Practice on a copy without changing your project.',
    leave: 'Return to project',
    finish: 'Finish tutorial',
    part: (n) => `Tutorial · Sheet ${n}/2`,
    removeInPanel: 'Try “Remove part” at the bottom of the details. You’ll bring the server back next.',
    text: {
      server: 'Choose the Server from the parts tray. It will handle requests from your users.',
      move: 'Drag Server A by its center to move it. You can also use the arrow keys.',
      remove: 'Drag Server A to the trash that appears on the sheet. With a keyboard, select the part and press Delete.',
      undoPart: 'Use the Undo arrow at the top of the sheet to bring the server back.',
      database: 'Add the Database from the tray. The server will look up the menu there.',
      clientWire: 'Tap the dot on Users, then Server A. With the keyboard, focus a part, press L, use the arrows and press Enter.',
      choose: 'Choose a part outlined in green to finish the wire. Tap the background or press Esc to cancel.',
      noTarget: 'No available part accepts this connection. Cancel and try another wire.',
      selectWire: 'Select the wire to see how to disconnect two parts.',
      cut: 'Use the × in the middle of the wire to disconnect it. Both parts stay on the sheet.',
      undoWire: 'Use Undo to reconnect the wire. It also undoes moves and size changes.',
      dbWire: 'Now drag from the dot on Server A to the Database. Two taps work here too.',
      run: 'The path is complete. Choose “Run test” to try out the site.',
      watch: 'Follow the dots. Solid dots are requests and hollow dots are replies. Check the report at the end.',
      report: 'The report shows where requests were lost. Return to the drawing to fix the path.',
      next: 'The site is live! Traffic triples on the next sheet. Can your server keep up?',
      testLoad: 'Run a test with the small machine. Watch Server A during the peak.',
      peak: 'Watch the slots on Server A. Once the queue fills up too, new requests get rejected.',
      budget: 'The site met the service target but went over budget. Return to the drawing and compare machine prices.',
      smallDb: 'The Database can handle this load at size S. Select it and switch to S to save money for the server.',
      bottleneck: 'Server A rejected requests at the peak. Return to the drawing and look for the red mark.',
      inspect: 'Select Server A on the sheet to compare machine sizes.',
      resize: 'Choose M under “Machine size”. It gives you 6 slots instead of 3 and fits the budget.',
      retry: 'Run the test again and compare the share of requests served with the target.',
      tryDesign: 'You changed the design. Run a test to check capacity and cost.',
      adjust: 'Check the report and budget. Adjust the wires or machine sizes and test again.',
      done: 'Project approved! You can now build, test and fix a system. The next sheets are yours to solve.',
    },
    close: 'Close the details with the × in the corner to continue on the sheet.',
  },

  invite: {
    locked: "You haven't unlocked this sheet yet, but the link works as an invitation.",
    about: 'You can play just this one now. The others still open in order.',
    play: 'Play this one now',
    start: 'Start from the beginning',
    resume: 'Pick up where I left off',
  },

  welcome: {
    hello: 'Hi! Welcome to',
    lead: "A system design game. Each sheet brings a client's request: you build the architecture from parts, run a load test and find out where it breaks.",
    steps: [
      'Read the client’s request and the design requirements.',
      'Pick parts from the list or drag them onto the sheet. Tap the dot and then another part, or drag a wire.',
      'Run the test. Requests travel through the drawing, and the reviewer marks in red pencil where they were lost or kept waiting.',
    ],
    path: 'Eleven sheets in four tiers, from tutorial to senior, plus classic interview cases. Stuck? Ask for a hint.',
    saved: 'Your progress is saved in this browser.',
    signIn: 'Signing in with GitHub is optional: it lets you see how others solved each sheet and keeps your progress in your account.',
    source: 'The game is free and open source.',
    brands: 'AWS, Google Cloud and Azure are trademarks of their owners: the game is not affiliated with any of them.',
    github: 'See it on GitHub',
    start: 'Start',
    again: 'What is Drawn to Scale?',
  },

  intro: { skip: 'Click or press any key to skip', skipTouch: 'Tap to skip' },

  online: {
    title: 'Solutions',
    open: 'See solutions',
    signInLead: 'Sign in to see how others solved each sheet and keep your progress in your account. Without signing in, the game is the same.',
    github: 'Sign in with GitHub',
    sending: 'Sending your solution to the gallery…',
    saved: 'Your solution is in the gallery.',
    kept: 'The gallery already has a solution of yours that costs the same or less.',
    failed: "Couldn't send it to the gallery right now. Your approval still counts here.",
    tooMany: 'Too many submissions in a short time. Wait a minute and run it again.',
    costs: 'What it cost',
    costsLead: (players, common) => `${count(players, 'person has', 'people have')} solved this sheet. The most common cost is ${common}.`,
    share: (percent) => `Your solution is among the cheapest ${percent}%.`,
    costsEmpty: 'Nobody has solved this sheet yet. The first solution could be yours.',
    you: 'you',
    gallery: 'How they solved it',
    galleryOut: 'Sign in and solve this sheet to see how others did it.',
    galleryLocked: 'Solve this sheet to see how others did it.',
    galleryEmpty: "For now, there's only your solution.",
    people: (n) => count(n, 'person', 'people'),
    yours: 'yours',
    signedAs: (name) => `Signed in as ${name}`,
    synced: 'Your progress is saved to your account and carries over to any device.',
    signOut: 'Sign out',
    loading: 'Loading solutions…',
    loadFailed: "Couldn't load the solutions right now.",
    retry: 'Try again',
    drafter: 'Drawn by',
    why: 'Sign in to save your progress and see how others solved it.',
  },

  index: {
    close: 'Close',
    tracks: 'Tracks',
    project: 'BreadNow',
    interviews: 'Interviews',
    advanced: 'Advanced mode',
    advancedTab: 'Advanced',
    advancedAbout: 'Build the system with machines from the catalogue. Your score combines cost and response time.',
    advancedLocked: (total, left) => {
      const rule = `Get all ${total} BreadNow sheets approved to unlock advanced mode.`
      return left === total ? rule : `${rule} ${left} to go.`
    },
    challenges: (n) => `${n} ${n === 1 ? 'challenge' : 'challenges'}`,
    progress: (n, total, stages) => `${n} of ${total} ${stages ? 'stages ' : ''}approved`,
    current: 'Current',
    locked: 'Locked. Show how to unlock',
    lockedUntil: (title) => `Get “${title}” approved first.`,
    approved: 'Approved',
    pending: 'Pending',
    search: 'Search',
    scope: 'Search all three tracks',
    placeholder: 'Name or topic',
    cancel: 'Cancel',
    examples: 'Try a search',
    results: (n) => `${n} ${n === 1 ? 'result' : 'results'}`,
    noResults: 'No sheets found. Try another name or topic.',
    filters: { all: 'All', started: 'In progress', new: 'Not started', complete: 'Completed' },
    filter: 'Filter by progress',
    previous: 'Previous page',
    next: 'Next page',
    more: 'More options',
    unlock: 'Unlock every sheet',
    relock: 'Go back to playing in order',
  },
}
