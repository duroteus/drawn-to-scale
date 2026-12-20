/** Onde a dica flutuante fica na tela. Conta separada do componente pra dar pra testar sem navegador. */

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface Extent {
  width: number
  height: number
}

/** De que lado do trecho a dica fica. */
export type Place = 'above' | 'below' | 'right' | 'left'

const GAP = 8
const MARGIN = 8

/**
 * Tenta os lados na ordem pedida e fica com o primeiro em que a dica cabe inteira na janela.
 * Em cima e embaixo ela alinha à esquerda do trecho; dos lados, alinha ao topo dele.
 * Se não couber em nenhum, usa o primeiro lado mesmo assim. E nunca sai da janela: encosta
 * na margem.
 */
export function placeHint(anchor: Box, card: Extent, view: Extent, order: readonly Place[] = ['below', 'above']): { left: number; top: number } {
  const right = anchor.left + anchor.width
  const bottom = anchor.top + anchor.height
  const spot: Record<Place, { left: number; top: number; fits: boolean }> = {
    above: { left: anchor.left, top: anchor.top - GAP - card.height, fits: anchor.top - GAP - card.height >= MARGIN },
    below: { left: anchor.left, top: bottom + GAP, fits: bottom + GAP + card.height <= view.height - MARGIN },
    right: { left: right + GAP, top: anchor.top, fits: right + GAP + card.width <= view.width - MARGIN },
    left: { left: anchor.left - GAP - card.width, top: anchor.top, fits: anchor.left - GAP - card.width >= MARGIN },
  }
  const place = order.find((p) => spot[p].fits) ?? order[0] ?? 'below'
  const clamp = (value: number, max: number) => Math.max(MARGIN, Math.min(value, max))
  return {
    left: clamp(spot[place].left, view.width - MARGIN - card.width),
    top: clamp(spot[place].top, view.height - MARGIN - card.height),
  }
}

/** O retângulo que contém os dois. */
export function union(a: Box, b: Box): Box {
  const left = Math.min(a.left, b.left)
  const top = Math.min(a.top, b.top)
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  }
}

export function inside(box: Box, x: number, y: number): boolean {
  return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
}
