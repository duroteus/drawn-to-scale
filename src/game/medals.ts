import type { AdvancedId, LevelId } from './levels.ts'

/**
 * Medalhas: cada folha aprovada ganha uma, contra o próprio jogo e não contra outros
 * jogadores. Copiar a solução de alguém não tira nada de ninguém, então não há o que
 * trapacear.
 *
 * - ouro: atendeu pelo menos a meta de pedidos da folha (99%, ou o máximo que dá nela)
 *   e custou o mínimo que se conhece pra chegar lá (ou menos);
 * - prata: até 20% acima desse custo, atendendo a meta ou não;
 * - bronze: passou.
 *
 * Passar raspando, perdendo pedidos pra economizar, não é a melhor solução: por isso a
 * meta de pedidos. Sem ela, a montagem mais barata que mal passa levava o ouro, e a que
 * atende todo mundo por um pouco mais ficava com a prata.
 */
export type Medal = 'gold' | 'silver' | 'bronze'

/** O que o ouro pede numa folha: a fração de pedidos atendidos e o custo máximo. */
export interface Gold {
  cost: number
  /**
   * A fração mínima de pedidos atendidos. Falta nas folhas em que a montagem mais barata
   * já é a que atende mais: lá não há o que escolher, e o ouro é só o custo.
   */
  success?: number
}

/** A meta de pedidos do ouro, quando alguma montagem dentro do orçamento chega nela. */
export const GOLD_SUCCESS = 0.99

/**
 * O ouro de cada folha. Saiu de uma busca por todas as combinações de peças e tamanhos
 * dentro do orçamento, cada uma rodada no ensaio do jogo: a mais barata que atende 99%
 * dos pedidos; onde nenhuma chega a 99%, a mais barata entre as que atendem o máximo que
 * a folha deixa. O par.test.ts refaz a busca e acusa se algum número aqui ficar diferente,
 * por exemplo depois de rebalancear uma folha.
 */
export const GOLD: Record<Exclude<LevelId, AdvancedId>, Gold> = {
  'no-ar': { cost: 300, success: 0.99 },
  'maquina-maior': { cost: 420, success: 0.99 },
  'saiu-no-jornal': { cost: 880, success: 0.99 },
  'pane-as-seis': { cost: 540 },
  cardapio: { cost: 600, success: 0.99 },
  'nota-fiscal': { cost: 610, success: 0.99 },
  'foto-de-pao': { cost: 470, success: 0.99 },
  'banco-tropecou': { cost: 760 },
  'robo-na-porta': { cost: 680, success: 0.99 },
  'parceiro-travou': { cost: 670 },
  'dia-das-maes': { cost: 940, success: 0.99 },
  'encurtador-1': { cost: 420, success: 0.99 },
  'encurtador-2': { cost: 600, success: 0.99 },
  'encurtador-3': { cost: 660, success: 0.976 },
  'notificacoes-1': { cost: 610, success: 0.99 },
  'notificacoes-2': { cost: 690, success: 0.99 },
  'notificacoes-3': { cost: 770, success: 0.99 },
  'video-1': { cost: 660, success: 0.99 },
  'video-2': { cost: 720, success: 0.99 },
  'video-3': { cost: 940, success: 0.99 },
  'loja-1': { cost: 590, success: 0.99 },
  'loja-2': { cost: 1040, success: 0.99 },
  'loja-3': { cost: 1490 },
  'feed-1': { cost: 700, success: 0.99 },
  'feed-2': { cost: 1150, success: 0.99 },
  'feed-3': { cost: 1490 },
  'api-1': { cost: 540, success: 0.99 },
  'api-2': { cost: 760, success: 0.99 },
  'api-3': { cost: 1010, success: 0.99 },
}

/** Até quanto acima do custo do ouro ainda é prata. */
export const SILVER = 1.2

/** O que o ouro pede numa folha. As do modo avançado não têm: lá a régua são as soluções enviadas. */
export function goldOf(levelId: LevelId): Gold | undefined {
  return (GOLD as Partial<Record<LevelId, Gold>>)[levelId]
}

/** A fração de pedidos atendidos chega na meta? A folga cobre o banco, que guarda a fração com precisão simples. */
function reaches(success: number, goal: number | undefined): boolean {
  return goal === undefined || success >= goal - 1e-6
}

/**
 * A medalha de um projeto aprovado com este custo e esta fração de pedidos atendidos. No
 * modo avançado ainda não há medalha por custo (null): ela sai da comparação com as
 * soluções que as pessoas mandarem.
 */
export function medalOf(levelId: LevelId, cost: number, success: number): Medal | null {
  const gold = goldOf(levelId)
  if (!gold) return null
  if (cost <= gold.cost && reaches(success, gold.success)) return 'gold'
  if (cost <= gold.cost * SILVER) return 'silver'
  return 'bronze'
}

const RANK: Record<Medal, number> = { gold: 3, silver: 2, bronze: 1 }

/**
 * Qual de duas aprovações vale mais na mesma folha: a de medalha melhor e, empatando, a
 * mais barata. Negativo quando `a` é melhor. É a régua de "melhor solução" em todo lugar:
 * no progresso guardado, ao juntar com a conta e na galeria.
 */
export function compareApproved(levelId: LevelId, a: { cost: number; success: number }, b: { cost: number; success: number }): number {
  const ma = medalOf(levelId, a.cost, a.success)
  const mb = medalOf(levelId, b.cost, b.success)
  const byMedal = (mb ? RANK[mb] : 0) - (ma ? RANK[ma] : 0)
  return byMedal || a.cost - b.cost
}
