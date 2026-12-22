import type { GameLevel } from '../game/levels.ts'
import { createStore } from './store.ts'

/** O índice de pranchas está aberto? */
export const indexOpen = createStore(false)

/** O modal de soluções (a galeria e os custos da prancha) está aberto? */
export const solutionsOpen = createStore(false)

/** O perfil de quem entrou (as soluções guardadas na conta) está aberto? */
export const profileOpen = createStore(false)

/** O diálogo do apoio pelo cartão está aberto? */
export const donateOpen = createStore(false)

/** A ficha técnica do modo avançado está aberta? */
export const datasheetOpen = createStore(false)

/** A abertura animada está na tela? As boas-vindas esperam ela sair. */
export const introPlaying = createStore(false)

/** A prancha trancada pra onde um link trouxe o jogador, enquanto ele não decide o que fazer. */
export const invitation = createStore<GameLevel | null>(null)

const WELCOMED = 'drawn-welcome'

function welcomed(): boolean {
  try {
    return localStorage.getItem(WELCOMED) === '1'
  } catch {
    // Sem armazenamento: não insiste a cada visita.
    return true
  }
}

/** As boas-vindas estão abertas? Abrem sozinhas só no primeiro acesso. */
export const welcomeOpen = createStore(!welcomed())

/** Fecha as boas-vindas e lembra que já foram lidas. */
export function closeWelcome(): void {
  welcomeOpen.set(false)
  try {
    localStorage.setItem(WELCOMED, '1')
  } catch {
    // Sem armazenamento, sem problema.
  }
}

const DRAWING_ONLY = 'drawn-drawing-only'

/**
 * "Só desenho": a folha sem os nomes embaixo das peças, como uma prancha limpa. O nome,
 * o custo e o tamanho aparecem ao passar o mouse, no foco do teclado ou ao escolher a
 * peça. Fica lembrado neste navegador; o padrão é com os nomes.
 */
export const drawingOnly = createStore(readFlag(DRAWING_ONLY))

export function setDrawingOnly(on: boolean): void {
  drawingOnly.set(on)
  try {
    localStorage.setItem(DRAWING_ONLY, on ? '1' : '0')
  } catch {
    // Sem armazenamento: vale só nesta visita.
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

/**
 * O fio em que a peça na mão vai entrar se for solta agora (o id dele). A folha acende
 * esse fio: sem o aviso, a ligação automática seria uma surpresa.
 */
export const spliceAt = createStore<string | null>(null)
