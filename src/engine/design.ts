import { CAN_CALL, CHOICES, CHOICE_IDS, DEFAULT_MACHINE, MACHINES, SIZES, SPECS, canResize, choiceIn, chosen, machineOf, sizeOf, usesMachine } from './pieces.ts'
import type { ChoiceId, Choices, Design, Level, MachineId, PieceKind, PieceNode, Size, Wire } from './types.ts'

/** Tamanho lógico da folha de desenho e das peças, em unidades do desenho. */
export const SHEET = { w: 1100, h: 580, grid: 20 } as const
/** A peça na folha: uma miniatura em pé com o nome embaixo. Ocupa um quadrado grande da malha (5 casas por 5). */
export const PIECE = { w: 100, h: 100 } as const

/**
 * Por que duas peças não se ligam. O motor só dá o motivo: a frase que o jogador lê
 * fica com os textos de cada idioma (`src/i18n`).
 */
export type WireRefusal =
  | { code: 'self' }
  | { code: 'missing' }
  /** Esses dois tipos de peça nunca se ligam, em nenhum sentido. */
  | { code: 'pair'; a: PieceKind; b: PieceKind }
  | { code: 'duplicate' }
  /** A réplica já copia de outro banco. */
  | { code: 'replica-fed' }
  /** O worker já puxa tarefas de outra fila. */
  | { code: 'worker-fed' }

export type WireVerdict =
  | {
      ok: true
      from: string
      to: string
      /** O fio que sai pra este entrar (os usuários só têm um). */
      replaces?: string
      /** Id da peça de onde o fio dos usuários saiu, quando ele trocou de lugar. */
      movedFrom?: string
    }
  | { ok: false; why: WireRefusal }

/**
 * Decide se duas peças podem ser ligadas e em que sentido. O jogador arrasta de
 * qualquer uma pra outra: o sentido certo sai dos tipos das peças.
 */
export function resolveWire(design: Design, aId: string, bId: string): WireVerdict {
  if (aId === bId) return { ok: false, why: { code: 'self' } }
  const a = design.nodes.find((n) => n.id === aId)
  const b = design.nodes.find((n) => n.id === bId)
  if (!a || !b) return { ok: false, why: { code: 'missing' } }

  let from: PieceNode
  let to: PieceNode
  if (CAN_CALL[a.kind].includes(b.kind)) [from, to] = [a, b]
  else if (CAN_CALL[b.kind].includes(a.kind)) [from, to] = [b, a]
  else return { ok: false, why: { code: 'pair', a: a.kind, b: b.kind } }

  if (design.wires.some((w) => w.from === from.id && w.to === to.id)) {
    return { ok: false, why: { code: 'duplicate' } }
  }

  // Os usuários só conhecem um endereço: ligar em outra peça troca o fio de lugar.
  if (from.kind === 'client') {
    const old = design.wires.find((w) => w.from === from.id)
    if (old) return { ok: true, from: from.id, to: to.id, replaces: old.id, movedFrom: old.to }
  }

  if (to.kind === 'replica' && from.kind === 'db') {
    const feeds = (w: Wire) => w.to === to.id && design.nodes.find((n) => n.id === w.from)?.kind === 'db'
    if (design.wires.some(feeds)) return { ok: false, why: { code: 'replica-fed' } }
  }
  if (to.kind === 'worker' && design.wires.some((w) => w.to === to.id)) {
    return { ok: false, why: { code: 'worker-fed' } }
  }

  return { ok: true, from: from.id, to: to.id }
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/**
 * A marca da próxima peça de um tipo. Servidor e worker ganham letra ("Servidor B").
 * As outras ficam sem marca, e ganham número só a partir da segunda ("Banco 2").
 */
export function nextTag(design: Design, kind: PieceKind): string {
  const taken = new Set(design.nodes.filter((n) => n.kind === kind).map((n) => n.tag))
  if (kind === 'server' || kind === 'worker') {
    for (const l of LETTERS) if (!taken.has(l)) return l
  }
  if (!taken.has('')) return ''
  for (let i = 2; ; i++) if (!taken.has(String(i))) return String(i)
}

export function nextId(design: Design, kind: PieceKind): string {
  const ids = new Set(design.nodes.map((n) => n.id))
  for (let i = 1; ; i++) if (!ids.has(`${kind}-${i}`)) return `${kind}-${i}`
}

export function snap(v: number): number {
  return Math.round(v / SHEET.grid) * SHEET.grid
}

/** Mantém a peça inteira dentro da folha, alinhada à grade. */
export function clampToSheet(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(SHEET.w - PIECE.w, snap(x))),
    y: Math.max(0, Math.min(SHEET.h - PIECE.h, snap(y))),
  }
}

/** Quantas peças de cada tipo o jogador acrescentou (as que vieram na prancha não contam). */
export function addedCount(design: Design, kind: PieceKind): number {
  return design.nodes.filter((n) => n.kind === kind && !n.fixed).length
}

export function canAdd(design: Design, level: Level, kind: PieceKind): boolean {
  return addedCount(design, kind) < (level.inventory[kind] ?? 0)
}

/** A altura em que os fios chegam numa peça, a partir do topo dela: o meio da miniatura. */
const WIRE_Y = 34

/** A reta de (x0, y0) a (x1, y1) passa por dentro da caixa? (Recorte de Liang-Barsky.) */
function crossesBox(x0: number, y0: number, x1: number, y1: number, box: { left: number; top: number; right: number; bottom: number }): boolean {
  const dx = x1 - x0
  const dy = y1 - y0
  let from = 0
  let to = 1
  for (const [p, q] of [[-dx, x0 - box.left], [dx, box.right - x0], [-dy, y0 - box.top], [dy, box.bottom - y0]]) {
    if (p === 0) {
      if (q < 0) return false
      continue
    }
    const t = q / p
    if (p < 0) from = Math.max(from, t)
    else to = Math.min(to, t)
    if (from > to) return false
  }
  return true
}

/**
 * Uma peça posta em (px, py) ficaria em cima de um fio? O fio é tratado como uma reta entre
 * os meios das duas miniaturas, o que é exato quando elas estão na mesma altura (o caso
 * mais comum) e uma boa aproximação nos outros. A folga em cima e embaixo garante que o
 * fio não passe rente à peça: peça em cima de fio parece ligada nele, e não está.
 */
function onWire(design: Design, px: number, py: number): boolean {
  const box = { left: px + 4, right: px + PIECE.w - 4, top: py - 14, bottom: py + PIECE.h + 4 }
  const at = new Map(design.nodes.map((n) => [n.id, n]))
  return design.wires.some((w) => {
    const a = at.get(w.from)
    const b = at.get(w.to)
    return a !== undefined && b !== undefined && crossesBox(a.x + PIECE.w / 2, a.y + WIRE_Y, b.x + PIECE.w / 2, b.y + WIRE_Y, box)
  })
}

/** A folga que uma peça guarda das vizinhas quando é o jogo que escolhe o lugar dela. */
const GAP = 4

/**
 * Pra peça que vai pro lugar de costume, andar de lado custa o dobro de subir ou descer:
 * as iguais formam uma coluna, e só depois de a coluna encher vem outra ao lado.
 */
const SIDEWAYS = 2

export interface Landing {
  /** A peça que está mudando de lugar. Ela mesma não é obstáculo, e pode cruzar fio. */
  moving?: string
  /** O lugar foi escolhido com o cursor: vale o livre mais perto dele, pra qualquer lado. */
  near?: boolean
}

/** Uma peça posta em (px, py) cobriria outra? `moving` é ela mesma, quando já está na folha. */
export function covers(design: Design, px: number, py: number, moving?: string, gap = 0): boolean {
  return design.nodes.some((n) => n.id !== moving && Math.abs(n.x - px) < PIECE.w + gap && Math.abs(n.y - py) < PIECE.h + gap)
}

/**
 * O lugar livre mais perto de (x, y), na malha e dentro da folha. Peça nova não cobre outra
 * peça nem fica em cima de um fio (peça em cima de fio parece ligada nele, e não está). Peça
 * que muda de lugar só não pode cobrir outra: duas no mesmo lugar parecem uma só. Quem a
 * põe encostada na vizinha de propósito, pode; solta em cima da vizinha, ela vai pro lado com
 * a mesma folga de uma peça nova.
 *
 * Todo lugar da malha entra na procura, do mais perto pro mais longe: a peça nunca vai parar
 * longe havendo um lugar vago ao lado.
 */
export function freeSpot(design: Design, x: number, y: number, { moving, near = moving !== undefined }: Landing = {}): { x: number; y: number } {
  const fresh = moving === undefined
  const overlaps = (px: number, py: number) => covers(design, px, py, moving, GAP)
  const busy = fresh ? (px: number, py: number) => overlaps(px, py) || onWire(design, px, py) : overlaps
  const start = clampToSheet(x, y)
  if (fresh ? !busy(start.x, start.y) : !covers(design, start.x, start.y, moving)) return start
  const side = near ? 1 : SIDEWAYS
  const cells: { x: number; y: number; dx: number; dy: number; far: number }[] = []
  for (let cx = 0; cx <= SHEET.w - PIECE.w; cx += SHEET.grid) {
    for (let cy = 0; cy <= SHEET.h - PIECE.h; cy += SHEET.grid) {
      const [dx, dy] = [cx - start.x, cy - start.y]
      cells.push({ x: cx, y: cy, dx, dy, far: Math.hypot(dx * side, dy) })
    }
  }
  // No empate, primeiro quem só sobe ou desce, depois embaixo antes de em cima, e à direita antes da esquerda.
  cells.sort((a, b) => a.far - b.far || Math.abs(a.dx) - Math.abs(b.dx) || b.dy - a.dy || b.dx - a.dx)
  // Primeiro um lugar sem peça e sem fio; não havendo, um sem peça (a folha está cheia de fios).
  for (const taken of [busy, overlaps]) {
    const cell = cells.find((c) => !taken(c.x, c.y))
    if (cell) return { x: cell.x, y: cell.y }
  }
  return start
}

/**
 * Onde uma peça nova, solta com o cursor em (x, y), vai ficar. Entrando no meio de um fio
 * (`splicing`), fica onde foi solta; senão, no lugar vago mais perto. É a mesma conta de quem
 * mostra o encaixe durante o arrasto e de quem põe a peça: o lugar mostrado é o lugar em que ela fica.
 */
export function dropSpot(design: Design, x: number, y: number, splicing = false): { x: number; y: number } {
  return splicing ? clampToSheet(x, y) : freeSpot(design, x, y, { near: true })
}

export function addPiece(design: Design, kind: PieceKind, x: number, y: number): { design: Design; id: string } {
  const id = nextId(design, kind)
  const pos = clampToSheet(x, y)
  const node: PieceNode = { id, kind, tag: nextTag(design, kind), x: pos.x, y: pos.y }
  return { design: { nodes: [...design.nodes, node], wires: design.wires }, id }
}

export function removePiece(design: Design, id: string): Design {
  const node = design.nodes.find((n) => n.id === id)
  if (!node || node.fixed) return design
  return {
    nodes: design.nodes.filter((n) => n.id !== id),
    wires: design.wires.filter((w) => w.from !== id && w.to !== id),
  }
}

export function movePiece(design: Design, id: string, x: number, y: number): Design {
  const pos = clampToSheet(x, y)
  return { nodes: design.nodes.map((n) => (n.id === id ? { ...n, ...pos } : n)), wires: design.wires }
}

/** Quanto uma peça pode sair da folha enquanto é arrastada, pra cada lado, nas unidades da folha. */
export interface Room {
  left: number
  top: number
  right: number
  bottom: number
}

const NO_ROOM: Room = { left: 0, top: 0, right: 0, bottom: 0 }

/**
 * A peça no meio de um arrasto. Ela fica exatamente embaixo do cursor, sem pular de linha
 * em linha da malha: o encaixe na grade só acontece ao soltar (`movePiece`). Com `room`,
 * ela também pode sair da folha até essa folga, pra chegar na lixeira, que fica na margem;
 * quem solta lá fora sem chegar na lixeira volta pra dentro, também com `movePiece`.
 */
export function dragPiece(design: Design, id: string, x: number, y: number, room: Room = NO_ROOM): Design {
  const pos = {
    x: Math.max(0 - room.left, Math.min(SHEET.w - PIECE.w + room.right, x)),
    y: Math.max(0 - room.top, Math.min(SHEET.h - PIECE.h + room.bottom, y)),
  }
  return { nodes: design.nodes.map((n) => (n.id === id ? { ...n, ...pos } : n)), wires: design.wires }
}

export function addWire(design: Design, aId: string, bId: string): { design: Design; verdict: WireVerdict } {
  const verdict = resolveWire(design, aId, bId)
  if (!verdict.ok) return { design, verdict }
  const wires = design.wires.filter((w) => w.id !== verdict.replaces)
  wires.push({ id: `${verdict.from}>${verdict.to}`, from: verdict.from, to: verdict.to })
  return { design: { nodes: design.nodes, wires }, verdict }
}

export function removeWire(design: Design, id: string): Design {
  return { nodes: design.nodes, wires: design.wires.filter((w) => w.id !== id) }
}

/**
 * Põe uma peça solta no meio de um fio: o fio de A pra B vira A → peça → B. Só vale pra
 * peça sem fio nenhum, e só se as duas ligações novas forem válidas no mesmo sentido do
 * fio (limitador entre os usuários e o balanceador entra; cache entre o servidor e o
 * banco não, porque o cache não chama o banco). Devolve o desenho novo, ou `null` se a
 * peça não pode entrar ali.
 */
export function spliceInto(design: Design, pieceId: string, wireId: string): Design | null {
  const wire = design.wires.find((w) => w.id === wireId)
  if (!wire || wire.from === pieceId || wire.to === pieceId) return null
  if (design.wires.some((w) => w.from === pieceId || w.to === pieceId)) return null
  const first = addWire(removeWire(design, wireId), wire.from, pieceId)
  if (!first.verdict.ok || first.verdict.from !== wire.from) return null
  const second = addWire(first.design, pieceId, wire.to)
  if (!second.verdict.ok || second.verdict.from !== pieceId) return null
  return second.design
}

/** Uma peça nova deste tipo, que ainda nem está na folha, poderia entrar no meio do fio? */
export function canSplice(design: Design, kind: PieceKind, wireId: string): boolean {
  const { design: withPiece, id } = addPiece(design, kind, 0, 0)
  return spliceInto(withPiece, id, wireId) !== null
}

/** A peça num tamanho. O tamanho pequeno não fica escrito: é o de toda peça nova. */
function withSize(node: PieceNode, size: Size): PieceNode {
  const { size: _old, ...rest } = node
  return size === 1 ? rest : { ...rest, size }
}

/** Troca o tamanho da máquina. Peça que não tem tamanho (ou que já está nele) fica como está. */
export function resizePiece(design: Design, id: string, size: Size): Design {
  const node = design.nodes.find((n) => n.id === id)
  if (!node || !canResize(node.kind) || !SIZES.includes(size) || sizeOf(node) === size) return design
  return { nodes: design.nodes.map((n) => (n === node ? withSize(n, size) : n)), wires: design.wires }
}

/** Modo avançado: troca a máquina em que a peça roda. A menor (G1) não fica escrita. */
export function setMachine(design: Design, id: string, machine: MachineId): Design {
  const node = design.nodes.find((n) => n.id === id)
  if (!node || node.locked || !usesMachine(node.kind) || !Object.hasOwn(MACHINES, machine) || machineOf(node).id === machine) return design
  const { machine: _old, ...rest } = node
  const next: PieceNode = machine === DEFAULT_MACHINE ? rest : { ...rest, machine }
  return { nodes: design.nodes.map((n) => (n === node ? next : n)), wires: design.wires }
}

/** Modo avançado: troca uma escolha da peça, como o algoritmo do balanceador. A primeira opção não fica escrita. */
export function setChoice<K extends ChoiceId>(design: Design, id: string, what: K, value: Choices[K]): Design {
  const node = design.nodes.find((n) => n.id === id)
  const { kind, options } = CHOICES[what]
  if (!node || node.kind !== kind || !options.includes(value) || chosen(node, what) === value) return design
  const next: PieceNode = { ...node, [what]: value }
  if (value === options[0]) delete next[what]
  return { nodes: design.nodes.map((n) => (n === node ? next : n)), wires: design.wires }
}

/** O tamanho seguinte (`step` 1) ou o anterior (`step` -1), se houver. */
export function stepSize(size: Size, step: 1 | -1): Size | undefined {
  return SIZES[SIZES.indexOf(size) + step]
}

/** O que um desenho guardado pode trazer em cada peça, incluindo o formato de antes dos idiomas. */
type SavedNode = Partial<Omit<PieceNode, 'size' | 'machine' | ChoiceId>> & Partial<Record<'name' | 'size' | 'machine' | ChoiceId, unknown>>

/**
 * A máquina guardada de uma peça, se for válida pra ela nesta prancha. `null` quando não
 * é: máquina fora do catálogo, em peça que não roda em máquina, ou em prancha do modo básico.
 */
function savedMachine(n: SavedNode, kind: PieceKind, level: Level): MachineId | null {
  if (n.machine === undefined || n.machine === DEFAULT_MACHINE) return DEFAULT_MACHINE
  if (!level.packets || !usesMachine(kind) || typeof n.machine !== 'string' || !Object.hasOwn(MACHINES, n.machine)) return null
  return n.machine as MachineId
}

/**
 * As escolhas guardadas de uma peça que não são as de sempre. `null` quando alguma não vale:
 * opção que não existe, em peça que não tem essa escolha, ou em prancha que não deixa escolher.
 */
function savedChoices(n: SavedNode, kind: PieceKind, level: Level): Partial<Choices> | null {
  const out: Partial<Choices> = {}
  for (const id of CHOICE_IDS) {
    const options: readonly unknown[] = CHOICES[id].options
    if (n[id] === undefined || n[id] === options[0]) continue
    if (choiceIn(level, kind) !== id || !options.includes(n[id])) return null
    Object.assign(out, { [id]: n[id] })
  }
  return out
}

/** O tamanho guardado de uma peça, se for válido pra ela nesta prancha. `null` quando não é. */
function savedSize(n: SavedNode, kind: PieceKind, level: Level): Size | null {
  if (n.size === undefined || n.size === 1) return 1
  if (!SIZES.includes(n.size as Size) || !canResize(kind) || !level.resize) return null
  return n.size as Size
}

/**
 * A marca de uma peça guardada. Antes de o jogo ter mais de um idioma, a peça guardava
 * o nome já escrito ("Servidor A", "Banco 2"): a marca é o que vem depois do tipo.
 */
function tagOf(n: SavedNode): string | null {
  if (typeof n.tag === 'string') return /^([A-Z]|\d{1,3})?$/.test(n.tag) ? n.tag : null
  if (typeof n.name === 'string') return / ([A-Z]|\d{1,3})$/.exec(n.name)?.[1] ?? ''
  return null
}

/**
 * Confere um desenho guardado no navegador contra a prancha atual. Se algo não bate
 * (a prancha mudou, o dado está corrompido), volta pro desenho original da prancha.
 */
export function restore(saved: unknown, level: Level): Design {
  const preset = structuredClone(level.preset)
  if (!saved || typeof saved !== 'object') return preset
  const d = saved as { nodes?: unknown; wires?: unknown }
  if (!Array.isArray(d.nodes) || !Array.isArray(d.wires)) return preset

  const nodes: PieceNode[] = []
  const ids = new Set<string>()
  for (const n of d.nodes as (SavedNode | null)[]) {
    if (!n || typeof n.id !== 'string' || typeof n.kind !== 'string' || !Object.hasOwn(SPECS, n.kind) || ids.has(n.id)) return preset
    if (typeof n.x !== 'number' || typeof n.y !== 'number') return preset
    const tag = tagOf(n)
    const size = savedSize(n, n.kind, level)
    const machine = savedMachine(n, n.kind, level)
    const choices = savedChoices(n, n.kind, level)
    if (tag === null || size === null || machine === null || choices === null) return preset
    ids.add(n.id)
    const original = level.preset.nodes.find((p) => p.id === n.id)
    // Peça marcada como original tem que existir na prancha, e do mesmo tipo.
    if (n.fixed ? !original || original.kind !== n.kind : original) return preset
    // Máquina que a prancha não deixa trocar tem que ser a mesma que veio nela.
    if (original?.locked && machine !== machineOf(original).id) return preset
    const node: PieceNode = { id: n.id, kind: n.kind, tag: original ? original.tag : tag, ...clampToSheet(n.x, n.y), ...choices }
    if (size !== 1) node.size = size
    if (machine !== DEFAULT_MACHINE) node.machine = machine
    if (original) node.fixed = true
    if (original?.locked) node.locked = true
    nodes.push(node)
  }
  // Toda peça que veio na prancha tem que continuar lá.
  if (level.preset.nodes.some((p) => !ids.has(p.id))) return preset

  let clean: Design = { nodes, wires: [] }
  for (const kind of Object.keys(SPECS) as PieceKind[]) {
    if (addedCount(clean, kind) > (level.inventory[kind] ?? 0)) return preset
  }
  for (const w of d.wires as (Partial<Wire> | null)[]) {
    if (!w || typeof w.from !== 'string' || typeof w.to !== 'string' || !ids.has(w.from) || !ids.has(w.to)) return preset
    const from = nodes.find((n) => n.id === w.from)!
    const to = nodes.find((n) => n.id === w.to)!
    if (!CAN_CALL[from.kind].includes(to.kind)) return preset
    const next = addWire(clean, w.from, w.to)
    if (next.verdict.ok) clean = next.design
  }
  return clean
}
