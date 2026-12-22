import { beforeEach, describe, expect, it, vi } from 'vitest'
import { levelById } from '../game/levels.ts'

vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

/** Um navegador de mentira: só o endereço, o histórico e o aviso de voltar. */
let entries: { path: string; state: unknown }[] = []
let at = 0
let popped: (e: { state: unknown }) => void = () => {}
const location = { search: '', get pathname() { return entries[at].path } }

async function visit(path: string, prepare: (g: typeof import('./game.ts')) => void = () => {}) {
  vi.resetModules()
  entries = [{ path, state: null }]
  at = 0
  vi.stubGlobal('location', location)
  vi.stubGlobal('history', {
    pushState: (state: unknown, _: string, p: string) => { entries = [...entries.slice(0, at + 1), { path: p, state }]; at++ },
    replaceState: (state: unknown, _: string, p?: string) => { entries[at] = { path: p ?? entries[at].path, state } },
  })
  vi.stubGlobal('window', { addEventListener: (_: string, fn: typeof popped) => (popped = fn) })
  const g = await import('./game.ts')
  const address = await import('./address.ts')
  const { invitation } = await import('./ui.ts')
  prepare(g)
  address.followAddress()
  return { ...g, ...address, invitation }
}
const back = () => popped({ state: entries[--at].state })

beforeEach(() => vi.unstubAllGlobals())
beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})

describe('o endereço acompanha a prancha', () => {
  it('a página inicial fica limpa até trocar de prancha, e voltar desfaz a troca', async () => {
    const g = await visit('/')
    expect(location.pathname).toBe('/')
    g.openSheet('encurtador-1')
    expect(location.pathname).toBe('/p/encurtador')
    back()
    expect(g.game.get().levelId).toBe('no-ar')
    expect(location.pathname).toBe('/')
  })

  it('link de prancha trancada vira convite, e aceitar abre só ela', async () => {
    const g = await visit('/p/embarque')
    expect(g.invitation.get()?.id).toBe('embarque')
    expect(g.game.get().levelId).toBe('no-ar')
    g.acceptInvitation()
    expect(g.game.get().levelId).toBe('embarque')
    expect(entries.map((e) => e.path)).toEqual(['/p/embarque'])
    expect(g.isUnlocked(g.game.get(), levelById('laboratorio'))).toBe(false)
    expect(g.isUnlocked(g.game.get(), levelById('matricula'))).toBe(false)
  })

  it('fechar o convite fica onde estava', async () => {
    const g = await visit('/p/embarque')
    g.declineInvitation()
    expect(g.game.get().levelId).toBe('no-ar')
    expect(location.pathname).toBe('/p/no-ar')
    expect(g.isUnlocked(g.game.get(), levelById('embarque'))).toBe(false)
  })

  it('com a prancha liberada, entra direto', async () => {
    const g = await visit('/p/embarque', (m) => m.unlockEverything())
    expect(g.invitation.get()).toBeNull()
    expect(g.game.get().levelId).toBe('embarque')
  })

  it('se a prancha se libera com o convite aberto (a conta chegou), entra', async () => {
    const g = await visit('/p/embarque')
    g.unlockEverything()
    expect(g.invitation.get()).toBeNull()
    expect(g.game.get().levelId).toBe('embarque')
  })

  it('entrevista: recarregar fica na mesma etapa, e o link de outra pessoa abre a etapa em que ele está', async () => {
    const passed = { 'encurtador-1': { passed: true } }
    const same = await visit('/p/encurtador', (m) => m.game.set((s) => ({ ...s, progress: passed, levelId: 'encurtador-1' })))
    expect(same.game.get().levelId).toBe('encurtador-1')
    const other = await visit('/p/encurtador', (m) => m.game.set((s) => ({ ...s, progress: passed })))
    expect(other.game.get().levelId).toBe('encurtador-2')
  })

  it('link errado abre o jogo e avisa', async () => {
    const g = await visit('/p/nao-existe')
    expect(location.pathname).toBe('/')
    expect(g.game.get().note?.notice.type).toBe('bad-link')
  })
})
