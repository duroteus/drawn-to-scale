import type { PieceKind } from '../engine/types.ts'
import type { LevelId } from '../game/levels.ts'

/**
 * A peça que aparece na imagem do resultado: a que aquela prancha ensina. Não entrega a
 * resposta (é uma peça só, e o enunciado já fala dela), e varia de uma prancha pra outra,
 * em vez de repetir a arte do grupo em todas.
 *
 * Escrita à mão, porque não sai de conta nenhuma: em "Máquina maior" nenhuma peça é nova
 * (o que muda é o tamanho do servidor), e em "O banco cai no meio da entrega" o que importa
 * é o banco que cai, que está na folha desde a primeira etapa.
 */
export const CARD_ART: Record<LevelId, PieceKind> = {
  'no-ar': 'server',
  'maquina-maior': 'server',
  'saiu-no-jornal': 'lb',
  'pane-as-seis': 'lb',
  cardapio: 'cache',
  'nota-fiscal': 'queue',
  'foto-de-pao': 'cdn',
  'banco-tropecou': 'replica',
  'robo-na-porta': 'limiter',
  'parceiro-travou': 'breaker',
  'dia-das-maes': 'worker',
  'encurtador-1': 'lb',
  'encurtador-2': 'cache',
  'encurtador-3': 'replica',
  'notificacoes-1': 'queue',
  'notificacoes-2': 'worker',
  'notificacoes-3': 'worker',
  'video-1': 'worker',
  'video-2': 'cache',
  'video-3': 'lb',
  'loja-1': 'partner',
  'loja-2': 'queue',
  'loja-3': 'breaker',
  'feed-1': 'replica',
  'feed-2': 'queue',
  'feed-3': 'db',
  'api-1': 'partner',
  'api-2': 'limiter',
  'api-3': 'breaker',
  laboratorio: 'worker',
  embarque: 'cache',
  matricula: 'server',
  'ultimo-dia': 'lb',
  deploy: 'lb',
  resultado: 'db',
  placar: 'cache',
  rastreio: 'replica',
  fechamento: 'server',
  rotas: 'queue',
}
