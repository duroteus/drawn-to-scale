import { beforeEach, describe, expect, it, vi } from 'vitest'
import { levelById } from '../game/levels.ts'
import { furthestOpen, game, isUnlocked, relock, unlockEverything } from './game.ts'

// O relógio da reprodução usa o quadro de animação do navegador; aqui ele não precisa rodar.
vi.stubGlobal('requestAnimationFrame', () => 0)
vi.stubGlobal('cancelAnimationFrame', () => {})

describe('destravar e voltar a seguir a ordem', () => {
  beforeEach(() => {
    game.set((s) => ({ ...s, levelId: 'no-ar', unlockAll: false, progress: {} }))
  })

  it('sem progresso, só a primeira folha de cada trilha abre', () => {
    const s = game.get()
    expect(isUnlocked(s, levelById('no-ar'))).toBe(true)
    expect(isUnlocked(s, levelById('maquina-maior'))).toBe(false)
    expect(isUnlocked(s, levelById('encurtador-1'))).toBe(true)
    expect(isUnlocked(s, levelById('encurtador-2'))).toBe(false)
  })

  it('a folha mais adiantada é a seguinte à última aprovada', () => {
    const s = { ...game.get(), progress: { 'no-ar': { passed: true }, 'maquina-maior': { passed: true } } }
    expect(furthestOpen(s, levelById('foto-de-pao')).id).toBe('saiu-no-jornal')
    expect(furthestOpen(s, levelById('encurtador-3')).id).toBe('encurtador-1')
  })

  it('voltar a seguir a ordem tira o jogador de uma folha que ficou trancada', () => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'foto-de-pao', progress: { 'no-ar': { passed: true } } }))
    relock()
    const s = game.get()
    expect(s.unlockAll).toBe(false)
    expect(s.levelId).toBe('maquina-maior')
  })

  it('e não mexe na folha aberta quando ela continua liberada', () => {
    unlockEverything()
    game.set((s) => ({ ...s, levelId: 'maquina-maior', progress: { 'no-ar': { passed: true } } }))
    relock()
    expect(game.get().levelId).toBe('maquina-maior')
  })
})
