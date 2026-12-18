import { restore } from '../engine/design.ts'
import { runTest } from '../engine/evaluate.ts'
import { SIZE_COSTS, SPECS, TIMING, sizeOf } from '../engine/pieces.ts'
import type { Design } from '../engine/types.ts'
import { SHEETS } from './levels.ts'
import type { GameLevel } from './levels.ts'

/**
 * Suba este número quando mudar o jeito de o simulador calcular (não os números das
 * peças nem das pranchas, que já entram na versão sozinhos): toda nota antiga deixa de valer.
 */
const ENGINE_VERSION = 1

/** FNV-1a de 32 bits, em hexadecimal: curto e estável, só pra saber se algo mudou. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * A versão de uma prancha: muda quando muda qualquer coisa que mexe na nota (tráfego,
 * quedas, requisitos, estoque, o preço ou a capacidade das peças). O placar só mostra
 * notas da versão atual, então mudar uma prancha recomeça o placar dela.
 */
export function levelVersion(level: GameLevel): string {
  return hash(JSON.stringify({ engine: ENGINE_VERSION, level, SPECS, SIZE_COSTS, TIMING }))
}

/** A versão atual de toda prancha e etapa. */
export function levelVersions(): Record<string, string> {
  return Object.fromEntries(SHEETS.map((l) => [l.id, levelVersion(l)]))
}

/**
 * A nota de uma solução, pro placar. É a mesma conta no navegador e no servidor: o
 * ensaio é determinístico (mesma prancha, mesmo desenho, mesmo resultado), então o
 * servidor não precisa acreditar no que o jogador mandou. Ele recebe só o desenho,
 * roda o ensaio de novo e calcula a nota sozinho.
 */

export interface Score {
  levelId: string
  /** A versão da prancha em que a nota foi calculada (`levelVersion`). */
  version: string
  passed: boolean
  /** Custo por mês: é o que decide quem foi mais eficiente. */
  cost: number
  /** Fração dos pedidos atendidos, de 0 a 1. */
  success: number
  /** Tempo de resposta (ms) que 95% dos pedidos atendidos não passaram. Sem pedido atendido, null. */
  p95: number | null
  pieces: number
  wires: number
  /** O desenho sem as posições: duas soluções com o mesmo fingerprint são a mesma solução. */
  fingerprint: string
}

/** As peças (com tamanho) e as ligações, em ordem estável. Mover peça não muda a solução. */
export function fingerprint(design: Design): string {
  const nodes = design.nodes.map((n) => `${n.id}:${n.kind}:${sizeOf(n)}`).sort()
  const wires = design.wires.map((w) => `${w.from}>${w.to}`).sort()
  return `${nodes.join(',')}|${wires.join(',')}`
}

function p95Of(times: number[]): number | null {
  if (!times.length) return null
  const sorted = [...times].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]
}

/**
 * Roda o ensaio de um desenho mandado de fora (do navegador, pela rede) e dá a nota.
 * Devolve null se a prancha não existe ou se o desenho não é válido pra ela: peça que
 * o estoque não tem, ligação proibida, tamanho que a prancha não deixa. Nesses casos
 * `restore` volta pro desenho original da prancha, e a diferença denuncia.
 */
export function scoreDesign(levelId: string, raw: unknown): Score | null {
  const level = SHEETS.find((l) => l.id === levelId)
  if (!level) return null
  const design = restore(raw, level)
  let claimed: string
  try {
    claimed = fingerprint(raw as Design)
  } catch {
    return null
  }
  if (claimed !== fingerprint(design)) return null

  const res = runTest(design, level)
  const served = res.reqs.filter((r) => r.ok)
  return {
    levelId,
    version: levelVersion(level),
    passed: res.verdict.passed,
    cost: res.verdict.cost,
    success: res.reqs.length ? served.length / res.reqs.length : 1,
    p95: p95Of(served.map((r) => r.t1 - r.t0)),
    pieces: design.nodes.length,
    wires: design.wires.length,
    fingerprint: fingerprint(design),
  }
}

/**
 * Ordem do placar de uma prancha: primeiro quem passou; depois quem gastou menos;
 * no empate, quem respondeu mais rápido; depois quem atendeu mais; por fim, o desenho
 * mais enxuto. Quem chegou primeiro no empate total fica na frente (isso é do servidor,
 * que sabe a hora de cada envio).
 */
export function compareScores(a: Score, b: Score): number {
  if (a.passed !== b.passed) return a.passed ? -1 : 1
  if (a.cost !== b.cost) return a.cost - b.cost
  const pa = a.p95 ?? Infinity
  const pb = b.p95 ?? Infinity
  if (pa !== pb) return pa - pb
  if (a.success !== b.success) return b.success - a.success
  return a.pieces + a.wires - (b.pieces + b.wires)
}

/**
 * Pontos de uma prancha pro ranking geral: 100 por passar, e até mais 100 pela
 * eficiência, comparando o custo com o mais barato que alguém já conseguiu. Igualar o
 * melhor vale 200; gastar o dobro dele vale 150.
 */
export function points(score: Score, bestCost: number): number {
  if (!score.passed) return 0
  return 100 + Math.round(100 * Math.min(1, bestCost / score.cost))
}
