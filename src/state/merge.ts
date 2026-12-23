import type { Design } from '../engine/types.ts'
import { compareApproved } from '../game/medals.ts'
import type { LevelId } from '../game/levels.ts'

/** O que o jogo guarda entre visitas: no navegador e, pra quem entrou, na conta. */
export interface Saved {
  levelId: string
  designs: Record<string, Design>
  progress: Record<string, { passed: boolean; bestCost?: number; bestSuccess?: number; bestPoints?: number; best?: Design; bestRev?: number }>
  revisions: Record<string, unknown[]>
  hints: Record<string, number>
  estimates: Record<string, number>
  unlockAll: boolean
  /** As pranchas abertas por um link, fora da ordem. Quem jogou antes disso não tem. */
  invited?: string[]
  speed: number
  /** A revisão em que isto foi guardado (`SAVE_REV`). Ausente é a primeira. */
  rev?: number
}

/**
 * A revisão do que fica guardado. Sobe quando uma prancha muda o que já vem desenhado:
 * o jogo guarda o desenho de todas as pranchas, inclusive das que o jogador nem abriu,
 * então sem isto quem já tinha jogado ficaria pra sempre com o desenho inicial antigo.
 * Sobe também quando uma prancha vira outro exercício, pra medalha antiga não valer na nova.
 */
export const SAVE_REV = 5

/** As pranchas redesenhadas, e a revisão em que cada uma mudou. */
const REDRAWN: Record<string, number> = {
  'pane-as-seis': 2,
  cardapio: 2,
}

/**
 * As pranchas que viraram outro exercício (outro tráfego, outra queda, outros requisitos), e
 * a revisão em que cada uma mudou. As três do sênior passaram a começar em branco e ganharam
 * um segundo problema: o desenho antigo delas já não serve (`restore` devolve o começo novo).
 */
const REBALANCED: Record<string, number> = {
  'banco-tropecou': 3,
  'robo-na-porta': 3,
  'parceiro-travou': 3,
  // Passaram a derrubar cada servidor, um por vez: a nota é a do pior ensaio.
  embarque: 4,
  'ultimo-dia': 4,
  deploy: 4,
  matricula: 5,
}

/**
 * Aprovação guardada numa prancha que depois virou outro exercício. A aprovação fica:
 * ninguém perde o que já tinha destravado. O custo, a medalha e a nota só continuam se o melhor
 * desenho ainda aprova na prancha de hoje (`judge` roda o ensaio); senão ficam em branco
 * até o jogador aprovar de novo.
 */
export function rejudge(
  rev: number,
  progress: Saved['progress'],
  judge: (levelId: string, design: Design) => { passed: boolean; cost: number; success: number; points: number | null } | null,
): Saved['progress'] {
  let out = progress
  for (const [id, p] of Object.entries(progress)) {
    if (!p?.passed || rev >= (REBALANCED[id] ?? 0)) continue
    const score = p.best ? judge(id, p.best) : null
    if (!score?.passed) out = { ...out, [id]: { passed: true } }
    else if (score.points !== null) out = { ...out, [id]: { passed: true, bestCost: score.cost, bestPoints: score.points, best: p.best } }
    else out = { ...out, [id]: { passed: true, bestCost: score.cost, bestSuccess: score.success, best: p.best } }
  }
  return out
}

/**
 * O desenho guardado é o começo antigo de uma prancha que foi redesenhada depois? Vale
 * pra quem guardou antes da mudança e não tinha acrescentado nem ligado nada: as mesmas
 * peças e as mesmas ligações do começo. Desenho em que o jogador já trabalhou fica.
 */
export function staleStart(rev: number, levelId: string, design: Design, preset: Design): boolean {
  if (rev >= (REDRAWN[levelId] ?? 0)) return false
  if (design.nodes.length !== preset.nodes.length || design.wires.length !== preset.wires.length) return false
  const ids = new Set(preset.nodes.map((n) => n.id))
  const wires = new Set(preset.wires.map((w) => w.id))
  return design.nodes.every((n) => ids.has(n.id)) && design.wires.every((w) => wires.has(w.id))
}

/** Um progresso que ainda não jogou nada: nenhuma aprovação e nenhum ensaio. */
export function isFresh(s: Saved): boolean {
  return !Object.values(s.progress).some((p) => p.passed) && !Object.values(s.revisions).some((r) => r.length > 0)
}

/**
 * Junta o progresso deste aparelho com o da conta, quando alguém entra.
 *
 * - Aparelho novo (nada jogado aqui): vale o da conta inteiro, e o jogador continua de
 *   onde parou no outro aparelho.
 * - Os dois com jogo: nenhuma aprovação se perde. Em cada prancha fica a melhor aprovação
 *   (medalha melhor e, empatando, a mais barata), de onde ela vier; as dicas já vistas somam; os desenhos e as revisões deste
 *   aparelho ficam, e os da conta só entram onde aqui não tem (ou onde o desenho daqui
 *   ainda está em branco, segundo `isBlank`).
 */
export function mergeSaves(local: Saved, remote: Saved, isBlank: (key: string, design: Design) => boolean = () => false): Saved {
  const invited = [...new Set([...(local.invited ?? []), ...(remote.invited ?? [])])]
  // Quem acabou de chegar por um link continua na prancha do link.
  if (isFresh(local)) return local.levelId === 'no-ar' ? remote : { ...remote, levelId: local.levelId, invited }
  if (isFresh(remote)) return local

  const progress: Saved['progress'] = { ...remote.progress }
  for (const [id, mine] of Object.entries(local.progress)) {
    const theirs = progress[id]
    if (!theirs) {
      progress[id] = mine
      continue
    }
    const passed = mine.passed || theirs.passed
    const costs = [mine, theirs].filter((p) => p.passed && p.bestCost != null)
    // Modo avançado: fica a aprovação de maior nota. Nas outras pranchas, a de medalha
    // melhor e, empatando, a mais barata.
    const byPoints = costs.some((p) => p.bestPoints != null)
    const approved = (p: (typeof costs)[number]) => ({ cost: p.bestCost!, success: p.bestSuccess ?? 1 })
    const best = costs.sort((a, b) => (byPoints ? (b.bestPoints ?? -1) - (a.bestPoints ?? -1) : compareApproved(id as LevelId, approved(a), approved(b))))[0]
    progress[id] = best
      ? {
          passed,
          bestCost: best.bestCost,
          ...(best.bestSuccess != null ? { bestSuccess: best.bestSuccess } : {}),
          ...(best.bestPoints != null ? { bestPoints: best.bestPoints } : {}),
          best: best.best,
          // O número da revisão só vale junto com as revisões deste aparelho, que são as que ficam.
          ...(best === mine && mine.bestRev != null ? { bestRev: mine.bestRev } : {}),
        }
      : { passed }
  }

  const hints: Saved['hints'] = { ...remote.hints }
  for (const [id, n] of Object.entries(local.hints)) hints[id] = Math.max(n, hints[id] ?? 0)

  // Desenho em branco (igual ao começo da prancha) não conta como "tem desenho aqui".
  const designs: Saved['designs'] = { ...remote.designs }
  for (const [key, d] of Object.entries(local.designs)) {
    if (!designs[key] || !isBlank(key, d)) designs[key] = d
  }

  return {
    levelId: local.levelId,
    designs,
    progress,
    revisions: { ...remote.revisions, ...local.revisions },
    hints,
    estimates: { ...remote.estimates, ...local.estimates },
    unlockAll: local.unlockAll || remote.unlockAll,
    ...(invited.length ? { invited } : {}),
    speed: local.speed,
    rev: local.rev,
  }
}
