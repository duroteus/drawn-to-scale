import { PIECE } from '../../src/engine/design.ts'

/**
 * Preparação do protótipo. Roda antes de qualquer outra coisa carregar.
 *
 * 1. No design novo a peça é uma miniatura em pé com o nome embaixo: mais estreita e
 *    mais alta que a caixa de hoje. O protótipo troca a medida aqui, sem mexer no jogo.
 *    Na implantação isso vira a constante de verdade.
 */
Object.assign(PIECE as { w: number; h: number }, { w: 120, h: 100 })

/**
 * 2. O protótipo usa o mesmo código de estado do jogo, que guarda o progresso no
 *    navegador. Pra nunca encostar no progresso de verdade (mesmo aberto no mesmo
 *    endereço), tudo que o protótipo lê e grava ganha um prefixo próprio.
 */
const PREFIX = 'prototipo:'
try {
  const { getItem, setItem, removeItem } = Storage.prototype
  Storage.prototype.getItem = function (key) {
    return getItem.call(this, PREFIX + key)
  }
  Storage.prototype.setItem = function (key, value) {
    setItem.call(this, PREFIX + key, value)
  }
  Storage.prototype.removeItem = function (key) {
    removeItem.call(this, PREFIX + key)
  }
} catch {
  // Navegador sem armazenamento: o estado do jogo já lida com isso.
}
