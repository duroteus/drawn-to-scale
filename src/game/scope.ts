import { canAdd } from '../engine/design.ts'
import type { Design, Level, PieceKind, ReqKind } from '../engine/types.ts'
import { trackOf } from './levels.ts'
import type { GameLevel } from './levels.ts'

/** Uma saída que a dica do revisor pode sugerir: uma peça, ou trocar a máquina por uma maior. */
export type Remedy = PieceKind | 'resize'

/** Onde essa saída está pra quem joga a prancha: nela, só mais adiante no jogo, ou em nenhuma das duas. */
export type Reach = 'here' | 'later' | 'never'

/**
 * O que a prancha põe na mão do jogador. A dica usa isto pra sugerir o que serve nela e,
 * quando a saída é uma peça que ainda não apareceu, avisar que ela vem mais adiante.
 */
export interface Scope {
  has(item: Remedy): Reach
  /** O ensaio manda pedidos desse tipo? Não adianta sugerir fila onde não tem tarefa pesada. */
  sends(kind: ReqKind): boolean
  /** Prancha do modo avançado: a capacidade vem dos núcleos e da memória da máquina, não de vagas contadas. */
  machines: boolean
  /** Tem robô mandando pedidos no ensaio: é quando um limitador de taxa faz sentido. */
  flooded: boolean
  /** Ainda dá pra pôr mais uma peça deste tipo? Com o estoque todo na folha, "mais servidores" não é saída. */
  room(kind: PieceKind): boolean
  /** A prancha deixa escolher o que o aplicativo faz sem resposta: quantas tentativas ele tem, contando a primeira. */
  tries?: number
  /** O serviço de fora fica lento no meio do ensaio: é quando um disjuntor faz sentido. */
  stalls?: boolean
}

function offers(level: Level, drawn: Design, item: Remedy): boolean {
  // No modo avançado não tem tamanho P/M/G: a máquina de cada peça é escolhida no catálogo.
  if (item === 'resize') return level.resize === true || level.packets !== undefined
  return (level.inventory[item] ?? 0) > 0 || drawn.nodes.some((n) => n.kind === item)
}

/**
 * `design` é o desenho ensaiado: uma peça que já está nele conta como disponível, mesmo que
 * a prancha não deixe acrescentar outra. "Mais adiante" são as folhas seguintes da mesma
 * trilha: as próximas pranchas do projeto, ou as próximas etapas da mesma entrevista.
 */
export function scopeOf(level: GameLevel, design: Design): Scope {
  const ahead = trackOf(level).slice(level.number)
  const streams = Object.values(level.traffic).flat()
  return {
    has: (item) => (offers(level, design, item) ? 'here' : ahead.some((l) => offers(l, l.preset, item)) ? 'later' : 'never'),
    sends: (kind) => streams.some((s) => s.kind === kind),
    machines: level.packets !== undefined,
    flooded: streams.some((s) => s.bot === true),
    room: (kind) => canAdd(design, level, kind),
    ...(level.retry ? { tries: level.retry.tries } : {}),
    stalls: level.events.some((e) => e.type === 'slow' && ('id' in e.target ? design.nodes.find((n) => n.id === (e.target as { id: string }).id)?.kind : e.target.kind) === 'partner'),
  }
}
