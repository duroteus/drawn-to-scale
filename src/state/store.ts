import { useSyncExternalStore } from 'react'

/**
 * Guarda de estado mínima, fora do React: os manipuladores de arrastar e o laço de
 * animação leem e escrevem direto nela, e os componentes assinam só o pedaço que usam.
 */
export interface Store<T> {
  get(): T
  set(next: T | ((prev: T) => T)): void
  subscribe(fn: () => void): () => void
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial
  const subs = new Set<() => void>()
  return {
    get: () => state,
    set(next) {
      const value = typeof next === 'function' ? (next as (prev: T) => T)(state) : next
      if (Object.is(value, state)) return
      state = value
      for (const fn of subs) fn()
    },
    subscribe(fn) {
      subs.add(fn)
      return () => {
        subs.delete(fn)
      }
    },
  }
}

/**
 * Assina um pedaço do estado. `pick` precisa devolver um valor estável (um primitivo ou
 * uma referência que já existe no estado): criar objeto novo aqui faz o React repetir
 * o render sem parar.
 */
export function useStore<T, S>(store: Store<T>, pick: (state: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()))
}
