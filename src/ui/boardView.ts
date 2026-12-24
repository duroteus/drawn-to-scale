import { SHEET } from '../engine/design.ts'
import type { Room } from '../engine/design.ts'
import { WIDTHS, type Layout } from '../game/layout.ts'
import type { Pt } from './geometry.ts'

/**
 * Como a folha de desenho (em unidades lógicas) está encaixada na tela neste momento.
 * Fica fora do React porque quem arrasta peças e fios precisa converter coordenadas
 * a cada movimento do cursor, inclusive de fora do componente da folha.
 */
export interface Fit {
  /** Escala: pixels de tela por unidade da folha. */
  k: number
  /** Deslocamento da folha dentro do palco, em pixels. */
  tx: number
  ty: number
  /** Tamanho do palco em pixels: a área visível, ou mais que ela quando a folha não cabe. */
  w: number
  h: number
  /** Faixa em que começam as peças. */
  layout: Layout
  /** O palco é maior que a área visível: dá pra arrastar a vista. */
  scroll: boolean
}

/** Abaixo disso os nomes das peças ficam ilegíveis: em vez de encolher mais, a folha passa a rolar. */
const MIN_SCALE = 0.65
const MAX_SCALE = 1.3
const PAD = 14

/**
 * Tela estreita (celular): a folha inteira não cabe legível. Em vez dela, o que se encaixa
 * na largura é a faixa da esquerda, onde as peças começam; o resto se alcança arrastando.
 */
const NARROW_MIN = 0.52
const NARROW_PAD = 6

export const boardView = {
  fit: { k: 1, tx: 0, ty: 0, w: SHEET.w, h: SHEET.h, layout: 'wide', scroll: false } as Fit,
  /** O elemento que rola (a janela por onde se vê o palco). */
  el: null as HTMLElement | null,

  /** Ponto da tela → ponto da folha. */
  toSheet(clientX: number, clientY: number): Pt {
    const el = this.el
    const rect = el?.getBoundingClientRect()
    const { k, tx, ty } = this.fit
    return {
      x: (clientX - (rect?.left ?? 0) + (el?.scrollLeft ?? 0) - tx) / k,
      y: (clientY - (rect?.top ?? 0) + (el?.scrollTop ?? 0) - ty) / k,
    }
  },

  /**
   * A folga em volta da folha, nas unidades dela: até onde o palco vai além de cada borda.
   * É por onde uma peça arrastada pode passar pra chegar na lixeira, que fica na margem.
   */
  room(): Room {
    const { k, tx, ty, w, h } = this.fit
    return { left: tx / k, top: ty / k, right: (w - tx) / k - SHEET.w, bottom: (h - ty) / k - SHEET.h }
  },

  /** O ponto da tela cai na parte visível do palco, com a folha ou com a margem dela embaixo? */
  onStage(clientX: number, clientY: number): boolean {
    const rect = this.el?.getBoundingClientRect()
    return rect !== undefined && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
  },

  /** O ponto da tela cai dentro da folha (e dentro da parte visível dela)? */
  contains(clientX: number, clientY: number): boolean {
    const rect = this.el?.getBoundingClientRect()
    if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false
    const p = this.toSheet(clientX, clientY)
    return p.x >= 0 && p.x <= SHEET.w && p.y >= 0 && p.y <= SHEET.h
  },
}

/**
 * Encaixa a folha na área disponível. Cabendo inteira num tamanho legível, fica
 * centralizada. Senão, o palco fica maior que a área e quem cabe na largura é a faixa
 * estreita onde as peças começam.
 */
export function fitSheet(w: number, h: number): Fit {
  // Escolhe a maior faixa que ainda deixa os nomes legíveis. A altura só afeta
  // o zoom, assim a troca da bandeja pelos controles não rearranja as peças.
  const wide = w >= WIDTHS.wide * MIN_SCALE + PAD * 2
  const pad = wide ? PAD : NARROW_PAD
  const layout = wide ? 'wide' : w >= WIDTHS.medium * MIN_SCALE + pad * 2 ? 'medium' : 'narrow'
  const width = WIDTHS[layout]
  const min = layout === 'narrow' ? NARROW_MIN : MIN_SCALE
  const k = Math.max(min, Math.min(MAX_SCALE, (w - pad * 2) / width, (h - pad * 2) / SHEET.h))
  const tx = Math.max(pad, (w - width * k) / 2)
  const stageW = Math.max(w, Math.ceil(SHEET.w * k + tx + pad))
  const stageH = Math.max(h, Math.ceil(SHEET.h * k + pad * 2))
  return {
    k,
    tx,
    ty: (stageH - SHEET.h * k) / 2,
    w: stageW,
    h: stageH,
    layout,
    scroll: stageW > w || stageH > h,
  }
}

/** Uma linha da malha: onde ela fica no palco, em pixels, e se é das fortes (uma a cada 100 da folha). */
export interface GridLine {
  at: number
  major: boolean
}

/**
 * As linhas da malha do palco inteiro, em pixels do palco. São as mesmas linhas em que as
 * peças se encaixam, e cobrem também as margens em volta da folha.
 *
 * A posição vem exata, com fração. Quem desenha põe cada linha numa caixa própria, e é o
 * navegador que arredonda a caixa pro pixel do aparelho: com a folha encolhida ou esticada o
 * passo da malha não dá um número inteiro de pixels (18,9, por exemplo), e a malha desenhada
 * como um fundo só saía manchada, com umas linhas fortes e outras fracas.
 */
export function gridLines(fit: Fit): { columns: GridLine[]; rows: GridLine[] } {
  const step = SHEET.grid * fit.k
  const every = (offset: number, size: number): GridLine[] => {
    const out: GridLine[] = []
    for (let i = Math.ceil(-offset / step); offset + i * step < size; i++) out.push({ at: Math.round((offset + i * step) * 1000) / 1000, major: i % 5 === 0 })
    return out
  }
  return { columns: every(fit.tx, fit.w), rows: every(fit.ty, fit.h) }
}
