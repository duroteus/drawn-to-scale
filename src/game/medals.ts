import type { LevelId } from './levels.ts'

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
export const PAR: Record<LevelId, number> = {
  'no-ar': 300,
  'maquina-maior': 420,
  'saiu-no-jornal': 880,
  'pane-as-seis': 540,
  cardapio: 600,
  'nota-fiscal': 610,
  'foto-de-pao': 410,
  'banco-tropecou': 700,
  'dia-das-maes': 890,
  'encurtador-1': 420,
  'encurtador-2': 600,
  'encurtador-3': 580,
}

/** Até quanto acima do mínimo ainda é prata. */
export const SILVER = 1.2

/** A medalha de um projeto aprovado com este custo. */
export function medalOf(levelId: LevelId, cost: number): Medal {
  const par = PAR[levelId]
  if (cost <= par) return 'gold'
  if (cost <= par * SILVER) return 'silver'
  return 'bronze'
}
