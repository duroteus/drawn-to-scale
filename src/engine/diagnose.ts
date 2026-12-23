import { RESILIENCE, specOf } from './pieces.ts'
import type { Blame, Cause, Design, Level, Load, PieceNode, ReqRec, Root, SimRun } from './types.ts'

/**
 * O diagnóstico: por que cada perda aconteceu, e não só em que peça. O laudo conta as perdas
 * pela peça onde o pedido morreu, que é o sintoma. A causa pode estar em outro lugar: um
 * servidor que recusa porque as vagas dele estão presas esperando o banco não precisa de mais
 * servidores, e sim de um banco aliviado.
 */

/**
 * O que `node` conhece dos bancos: se está ligado no principal (`primary`), em alguma réplica
 * (`copy`) e na réplica que assume o lugar do principal quando ele cai (`heir`). Quem assume é
 * a primeira réplica que o banco copia (`standby`), como no motor: com duas réplicas, estar
 * ligado só na outra serve pra ler, mas não pra gravar depois da queda.
 */
export function dataOf(design: Design, node: PieceNode): { primary: boolean; copy: boolean; heir: boolean; standby: PieceNode | undefined } {
  const kindOf = (id: string) => design.nodes.find((n) => n.id === id)?.kind
  const outs = design.wires.filter((w) => w.from === node.id).map((w) => w.to)
  const copy = design.wires.find((w) => kindOf(w.from) === 'db' && kindOf(w.to) === 'replica')
  const standby = copy && design.nodes.find((n) => n.id === copy.to)
  return { primary: outs.some((id) => kindOf(id) === 'db'), copy: outs.some((id) => kindOf(id) === 'replica'), heir: !!standby && outs.includes(standby.id), standby }
}

/**
 * Em que fatia do tempo dos pedidos a peça chamada precisa ter estado cheia pra valer dizer
 * que era ela quem segurava. Medido nas pranchas: quando é o banco que segura, fica de 76%
 * pra cima; quando faltam servidores, de 45% pra baixo.
 */
const HELD = 2 / 3

/**
 * E em que fatia do intervalo todo, do primeiro destes pedidos ao último, ela precisa ter
 * estado cheia. Um banco que enche e esvazia segura por instantes: aí mais vagas na peça da
 * frente dão lugar pra esperar ele desocupar, e o conselho dela continua valendo. Só com o
 * banco cheio quase sem folga é que mais vagas na frente não adiantam. Medido nas pranchas:
 * de 97% pra cima quando só aliviar o banco resolve; de 83% pra baixo quando mais um
 * servidor também resolve.
 */
const STEADY = 0.9

/**
 * Em cada quadro, o serviço de fora `i` estava segurando? Lento, ou lento até há pouco: uma
 * chamada feita no fim da lentidão ainda prende a vaga de quem chamou pelo tempo que ela leva.
 */
function stalling(frames: SimRun['frames'], i: number): (frame: number) => boolean {
  const tail = Math.ceil(RESILIENCE.stall / frames.dt)
  const held = new Uint8Array(frames.count)
  let since = -Infinity
  for (let f = 0; f < frames.count; f++) {
    if (frames.up[f * frames.n + i] === 3) since = f
    if (f - since <= tail) held[f] = 1
  }
  return (frame) => held[frame] === 1
}

/**
 * A peça que segurava os pedidos de `node`, se havia uma, enquanto eles esperavam ou eram
 * recusados: um banco ou uma réplica que ele chama e que estava com todas as vagas ocupadas,
 * ou o serviço de fora que ele chama direto e que estava lento. O serviço de fora não tem
 * vagas: aceita tudo e demora, e é a demora que prende a vaga de quem chamou. Só o servidor
 * chama mais de um tipo de peça: nas outras, lotar é falta de força delas mesmas.
 */
export function heldBy(run: SimRun, design: Design, level: Level, node: number, reqs: ReqRec[]): number | undefined {
  if (level.packets || design.nodes[node].kind !== 'server' || !reqs.length) return undefined
  const { frames } = run
  const called = design.wires.flatMap((w): { i: number; holds: (frame: number) => boolean; share: number }[] => {
    if (w.from !== design.nodes[node].id) return []
    const i = design.nodes.findIndex((n) => n.id === w.to)
    const kind = design.nodes[i].kind
    if (kind === 'partner') return [{ i, holds: stalling(frames, i), share: 0 }]
    if (kind !== 'db' && kind !== 'replica') return []
    const { slots } = specOf(design.nodes[i], level.packets)
    const full = (frame: number) => frames.up[frame * frames.n + i] !== 0 && frames.busy[frame * frames.n + i] >= slots
    return [{ i, holds: full, share: 0 }]
  })
  const span = (from: number, to: number): [first: number, last: number] => [Math.max(0, Math.floor(from / frames.dt)), Math.min(frames.count - 1, Math.floor(to / frames.dt))]
  const held = (piece: (typeof called)[number], first: number, last: number): number => {
    let frames = 0
    for (let f = first; f <= last; f++) if (piece.holds(f)) frames++
    return frames / (last - first + 1)
  }
  for (const r of reqs) {
    const [first, last] = span(r.t0, r.t1)
    if (last < first) continue
    for (const piece of called) piece.share += held(piece, first, last)
  }
  const most = called.reduce<(typeof called)[number] | null>((best, piece) => (!best || piece.share > best.share ? piece : best), null)
  if (!most || most.share < reqs.length * HELD) return undefined
  const [first, last] = span(Math.min(...reqs.map((r) => r.t0)), Math.max(...reqs.map((r) => r.t1)))
  return held(most, first, last) >= STEADY ? most.i : undefined
}

/**
 * O que chegou na peça `piece` enquanto ela segurava os pedidos `reqs`: do primeiro deles que
 * entrou ao último que saiu. Conta todo pedido do ensaio que foi até ela nesse intervalo, o
 * dos robôs também: é ele que ocupa as vagas, mesmo sem contar como perda.
 *
 * Leitura repetida é a que pede o que outra leitura já tinha pedido antes no ensaio: um cache
 * na frente teria a resposta guardada. Com o cache já ligado, quase nenhuma chega aqui, e a
 * medida mostra sozinha que o que sobrou é leitura nova.
 */
export function loadOf(run: SimRun, piece: number, reqs: ReqRec[]): NonNullable<Blame['load']> | undefined {
  if (!reqs.length) return undefined
  let from = Infinity
  let to = -Infinity
  for (const r of reqs) {
    from = Math.min(from, r.t0)
    to = Math.max(to, r.t1 < 0 ? run.end : r.t1)
  }
  const seen = new Set<number>()
  const counts: Record<Load, number> = { bot: 0, repeat: 0, unique: 0, write: 0 }
  let of = 0
  for (const r of run.reqs) {
    const again = r.kind === 'read' && seen.has(r.key)
    if (r.kind === 'read') seen.add(r.key)
    if (r.where !== piece || r.t0 > to || (r.t1 >= 0 && r.t1 < from)) continue
    of++
    counts[r.bot ? 'bot' : r.kind !== 'read' ? 'write' : again ? 'repeat' : 'unique']++
  }
  if (!of) return undefined
  const parts = (Object.keys(counts) as Load[]).filter((kind) => counts[kind] > 0).map((kind) => ({ kind, count: counts[kind] }))
  return { of, parts: parts.sort((a, b) => b.count - a.count) }
}

/** A classe da causa: sai do motivo, da peça e de como ela está ligada. */
export function rootOf(cause: Cause, design: Design): Root {
  const node = design.nodes[cause.node]
  switch (cause.reason) {
    case 'no-entry':
    case 'no-db':
    case 'no-partner':
    case 'lb-empty':
    case 'cdn-no-origin':
    case 'replica-empty':
    case 'replica-readonly':
    case 'worker-no-db':
    case 'no-handler':
      return 'wiring'
    case 'down':
    case 'fault':
    case 'lb-no-healthy':
      return 'crash'
    case 'db-down': {
      // O banco caiu. Se havia pra onde ir e esta peça não estava ligada lá, o que faltou foi o fio.
      const data = dataOf(design, node)
      if (!data.primary && data.copy) return 'wiring'
      return data.standby && !data.heir ? 'wiring' : 'crash'
    }
    case 'limited':
    case 'breaker-open':
    case 'breaker-timeout':
      return 'guard'
    case 'job-stuck':
      // Fila sem nenhum worker ligado: as tarefas não tinham quem puxasse.
      return node.kind === 'queue' && !design.wires.some((w) => w.from === node.id) ? 'wiring' : 'capacity'
    default:
      return cause.behind === undefined ? 'capacity' : 'waiting'
  }
}
