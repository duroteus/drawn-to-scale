import { createStore } from './store.ts'

/** O índice de pranchas está aberto? */
export const indexOpen = createStore(false)

/** O placar (o modal do troféu) está aberto? */
export const boardOpen = createStore(false)
