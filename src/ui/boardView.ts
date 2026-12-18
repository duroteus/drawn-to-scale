import { SHEET } from '../engine/design.ts'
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
}

/** Abaixo disso os nomes das peças ficam ilegíveis: em vez de encolher mais, a folha passa a rolar. */
const MIN_SCALE = 0.72
const MAX_SCALE = 1.3
const PAD = 14

export const boardView = {
  fit: { k: 1, tx: 0, ty: 0, w: SHEET.w, h: SHEET.h } as Fit,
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

  /** O ponto da tela cai dentro da folha (e dentro da parte visível dela)? */
  contains(clientX: number, clientY: number): boolean {
    const rect = this.el?.getBoundingClientRect()
    if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false
    const p = this.toSheet(clientX, clientY)
    return p.x >= 0 && p.x <= SHEET.w && p.y >= 0 && p.y <= SHEET.h
  },
}

/** Encaixa a folha inteira na área disponível, centralizada. Se não couber legível, o palco fica maior que a área. */
export function fitSheet(w: number, h: number): Fit {
  const k = Math.max(MIN_SCALE, Math.min(MAX_SCALE, (w - PAD * 2) / SHEET.w, (h - PAD * 2) / SHEET.h))
  const stageW = Math.max(w, Math.ceil(SHEET.w * k + PAD * 2))
  const stageH = Math.max(h, Math.ceil(SHEET.h * k + PAD * 2))
  return { k, tx: (stageW - SHEET.w * k) / 2, ty: (stageH - SHEET.h * k) / 2, w: stageW, h: stageH }
}
