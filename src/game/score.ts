import { restore } from '../engine/design.ts'
import { runTest } from '../engine/evaluate.ts'
import { CHOICE_IDS, CLASSIC_KINDS, MACHINES, RESILIENCE, SIZE_COSTS, SPECS, SPEED, TIMING, sizeOf } from '../engine/pieces.ts'
import type { Design, SimRun } from '../engine/types.ts'
import { SHEETS } from './levels.ts'
import type { GameLevel } from './levels.ts'
import { compareApproved } from './medals.ts'
import type { LevelId } from './levels.ts'
import { pointsOf } from './points.ts'

/**
 * Suba este número quando mudar o jeito de o simulador calcular (não os números das
 * peças nem das pranchas, que já entram na versão sozinhos): toda nota antiga deixa de valer.
 */
const ENGINE_VERSION = 1

/** As peças que entraram depois: só contam na versão das pranchas que usam alguma. */
const SENIOR_KINDS = (Object.keys(SPECS) as (keyof typeof SPECS)[]).filter((kind) => !CLASSIC_KINDS.includes(kind))

/** FNV-1a de 32 bits, em hexadecimal: curto e estável, só pra saber se algo mudou. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Folha que mudou de lugar na ordem sem mudar em mais nada: a versão dela continua a do
 * número com que foi publicada, pra galeria não recomeçar só por causa da ordem.
 */
const PUBLISHED_AS: Record<string, number> = { 'dia-das-maes': 9 }

/**
 * A versão de uma prancha: muda quando muda qualquer coisa que mexe na nota (tráfego,
 * quedas, requisitos, estoque, o preço ou a capacidade das peças). A galeria só mostra
 * soluções da versão atual, então mudar uma prancha recomeça a galeria dela.
 */
export function levelVersion(level: GameLevel): string {
  const published = PUBLISHED_AS[level.id]
  if (published !== undefined) level = { ...level, number: published }
  // O catálogo de máquinas só entra na versão das pranchas que usam ele (modo avançado).
  const catalog = level.packets ? { MACHINES, SPEED } : {}
  // As peças do fim do sênior também: a prancha que não usa nenhuma fica com os números
  // das peças de sempre, na mesma ordem, e a versão dela não muda quando entra peça nova.
  const classic = Object.fromEntries(CLASSIC_KINDS.map((kind) => [kind, SPECS[kind]]))
  const extra = SENIOR_KINDS.filter((kind) => level.inventory[kind] || level.preset.nodes.some((n) => n.kind === kind))
  const senior = extra.length ? { SENIOR: Object.fromEntries(extra.map((kind) => [kind, SPECS[kind]])), RESILIENCE } : {}
  return hash(JSON.stringify({ engine: ENGINE_VERSION, level, SPECS: classic, SIZE_COSTS, TIMING, ...catalog, ...senior }))
}

/** A versão atual de toda prancha e etapa. */
export function levelVersions(): Record<string, string> {
  return Object.fromEntries(SHEETS.map((l) => [l.id, levelVersion(l)]))
}

/**
 * A nota de uma solução, pra galeria. É a mesma conta no navegador e no servidor: o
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
  /** Só no modo avançado: a nota, de 0 a 100 com uma casa. Nas outras pranchas, null. */
  points: number | null
}

/** As peças (com tamanho, máquina e escolhas) e as ligações, em ordem estável. Mover peça não muda a solução. */
export function fingerprint(design: Design): string {
  const nodes = design.nodes.map((n) => [n.id, n.kind, sizeOf(n), n.machine, ...CHOICE_IDS.map((id) => n[id])].filter(Boolean).join(':')).sort()
  const wires = design.wires.map((w) => `${w.from}>${w.to}`).sort()
  return `${nodes.join(',')}|${wires.join(',')}`
}

function p95Of(times: number[]): number | null {
  if (!times.length) return null
  const sorted = [...times].sort((a, b) => a - b)
  // Em milissegundos inteiros: no modo avançado o tempo de um pedido pode ter fração.
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)])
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
  const served = res.reqs.filter((r) => !r.bot && r.ok)
  return {
    levelId,
    version: levelVersion(level),
    passed: res.verdict.passed,
    cost: res.verdict.cost,
    success: successOf(res),
    p95: p95Of(served.map((r) => r.t1 - r.t0)),
    pieces: design.nodes.length,
    wires: design.wires.length,
    fingerprint: fingerprint(design),
    points: level.kind === 'advanced' ? (pointsOf(level, res.verdict)?.total ?? null) : null,
  }
}

/** A fração dos pedidos dos clientes que foi atendida. Os pedidos de robô ficam fora da conta. */
export function successOf(run: SimRun): number {
  let asked = 0
  let served = 0
  for (const r of run.reqs) {
    if (r.bot) continue
    asked++
    if (r.ok) served++
  }
  return asked ? served / asked : 1
}

/**
 * Qual de duas soluções é melhor: primeiro a que passou; no modo avançado, a de maior
 * nota; nas outras, a de medalha melhor (`compareApproved`); depois a que gastou menos; no empate, a que respondeu mais rápido; depois a que
 * atendeu mais; por fim, o desenho mais enxuto. A função `submit` usa isso pra guardar só
 * a melhor de cada jogador.
 */
export function compareScores(a: Score, b: Score): number {
  if (a.passed !== b.passed) return a.passed ? -1 : 1
  if (a.points !== null && b.points !== null && a.points !== b.points) return b.points - a.points
  if (a.passed && b.passed && a.levelId === b.levelId) {
    const byMedal = compareApproved(a.levelId as LevelId, a, b)
    if (byMedal) return byMedal
  }
  if (a.cost !== b.cost) return a.cost - b.cost
  const pa = a.p95 ?? Infinity
  const pb = b.p95 ?? Infinity
  if (pa !== pb) return pa - pb
  if (a.success !== b.success) return b.success - a.success
  return a.pieces + a.wires - (b.pieces + b.wires)
}
