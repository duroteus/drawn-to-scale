import type { AdvancedId, LevelId } from './levels.ts'

/**
 * Medalhas: cada folha aprovada ganha uma, contra o próprio jogo e não contra outros
 * jogadores. Copiar a solução de alguém não tira nada de ninguém, então não há o que
 * trapacear.
 *
 * - ouro: custou o mínimo que se conhece pra folha (ou menos);
 * - prata: até 20% acima disso;
 * - bronze: passou.
 */
export type Medal = 'gold' | 'silver' | 'bronze'

/**
 * O menor custo que passa em cada folha. Saiu de uma busca por todas as combinações de
 * peças e tamanhos dentro do orçamento, cada uma rodada no ensaio do jogo (par.test.ts
 * refaz a busca e acusa se o número aqui ficar diferente, por exemplo depois de
 * rebalancear uma folha).
 */
export const PAR: Record<Exclude<LevelId, AdvancedId>, number> = {
  'no-ar': 300,
  'maquina-maior': 420,
  'saiu-no-jornal': 880,
  'pane-as-seis': 540,
  cardapio: 600,
  'nota-fiscal': 610,
  'foto-de-pao': 410,
  'banco-tropecou': 700,
  'dia-das-maes': 890,
  'robo-na-porta': 660,
  'parceiro-travou': 590,
  'encurtador-1': 420,
  'encurtador-2': 600,
  'encurtador-3': 580,
  'notificacoes-1': 610,
  'notificacoes-2': 690,
  'notificacoes-3': 770,
  'video-1': 660,
  'video-2': 720,
  'video-3': 840,
}

/** Até quanto acima do mínimo ainda é prata. */
export const SILVER = 1.2

/** O custo mínimo conhecido de uma folha. As do modo avançado não têm: lá a régua são as soluções enviadas. */
export function parOf(levelId: LevelId): number | undefined {
  return (PAR as Partial<Record<LevelId, number>>)[levelId]
}

/**
 * A medalha de um projeto aprovado com este custo. No modo avançado ainda não há medalha
 * por custo (null): ela vai sair da comparação com as soluções que as pessoas mandarem.
 */
export function medalOf(levelId: LevelId, cost: number): Medal | null {
  const par = parOf(levelId)
  if (par === undefined) return null
  if (cost <= par) return 'gold'
  if (cost <= par * SILVER) return 'silver'
  return 'bronze'
}
