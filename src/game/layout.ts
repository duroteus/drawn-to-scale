import type { Design, Level, PieceKind } from '../engine/types.ts'
import { HOME } from './catalog.ts'

/**
 * O arranjo estreito. Em tela de celular a folha inteira não cabe num tamanho legível,
 * então ela rola; pra não começar com metade do desenho fora da tela, o que já vem na
 * prancha (e o lugar onde cada peça pousa) fica concentrado numa faixa à esquerda, da
 * largura da tela. O resto da folha continua lá, pra quem precisar de espaço.
 *
 * Isto muda só onde as peças começam. O desenho é o mesmo (as posições não entram na
 * conta do ensaio nem na comparação entre soluções), e o jogador move tudo como quiser.
 */
export const NARROW = { w: 540 } as const

/** Só o que o arranjo precisa saber de uma prancha: o que já vem nela e o que dá pra acrescentar. */
type Sheet = Pick<Level, 'preset' | 'inventory'>

/**
 * As colunas da faixa, na ordem em que o pedido anda: quem pede, quem distribui, quem
 * atende, quem guarda. Prancha sem balanceador não tem a segunda, e as três que sobram
 * se espalham por igual.
 */
const COLUMN: Record<PieceKind, 0 | 1 | 2 | 3> = {
  client: 0,
  cdn: 0,
  lb: 1,
  server: 2,
  queue: 2,
  cache: 3,
  db: 3,
  replica: 3,
  worker: 3,
  limiter: 0,
  breaker: 2,
  partner: 3,
}

const WITH_LB = [0, 140, 280, 420] as const
const WITHOUT_LB = [0, 100, 200, 400] as const

function columnsOf(sheet: Sheet): readonly number[] {
  const hasLb = (sheet.inventory.lb ?? 0) > 0 || sheet.preset.nodes.some((n) => n.kind === 'lb')
  return hasLb ? WITH_LB : WITHOUT_LB
}

/** A altura em que cada peça pousa na faixa estreita quando o jogador só clica pra acrescentar. */
const NARROW_Y: Record<PieceKind, number> = {
  client: 300,
  cdn: 140,
  lb: 300,
  server: 300,
  cache: 60,
  db: 300,
  replica: 420,
  queue: 460,
  worker: 460,
  limiter: 460,
  breaker: 140,
  partner: 180,
}

/** Onde uma peça pousa quando o jogador só clica pra acrescentar (e onde aparece o fantasma dela). */
export function homeOf(kind: PieceKind, sheet: Sheet, narrow: boolean): { x: number; y: number } {
  return narrow ? { x: columnsOf(sheet)[COLUMN[kind]], y: NARROW_Y[kind] } : HOME[kind]
}

/** O que já vem desenhado na prancha, no arranjo que cabe na tela. */
export function presetOf(sheet: Sheet, narrow: boolean): Design {
  const design = structuredClone(sheet.preset)
  if (narrow) {
    const columns = columnsOf(sheet)
    for (const node of design.nodes) node.x = columns[COLUMN[node.kind]]
  }
  return design
}

/** Os dois desenhos têm as mesmas peças nos mesmos lugares, com as mesmas ligações? */
function sameDrawing(a: Design, b: Design): boolean {
  if (a.nodes.length !== b.nodes.length || a.wires.length !== b.wires.length) return false
  const places = new Map(b.nodes.map((n) => [n.id, n]))
  const wires = new Set(b.wires.map((w) => w.id))
  return (
    a.nodes.every((n) => {
      const other = places.get(n.id)
      return other !== undefined && other.x === n.x && other.y === n.y && (other.size ?? 1) === (n.size ?? 1) && other.machine === n.machine && other.balance === n.balance
    }) && a.wires.every((w) => wires.has(w.id))
  )
}

/**
 * Se a prancha ainda está como veio (ninguém mexeu), troca pro arranjo desta tela.
 * Desenho em que o jogador já mexeu fica como ele deixou. Devolve o mesmo objeto
 * quando não há o que trocar.
 */
export function rearrange(design: Design, sheet: Sheet, narrow: boolean): Design {
  return sameDrawing(design, presetOf(sheet, !narrow)) ? presetOf(sheet, narrow) : design
}
