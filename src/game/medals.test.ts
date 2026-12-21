import { describe, expect, it } from 'vitest'
import { compareApproved, medalOf } from './medals.ts'

describe('medalhas', () => {
  it('foto do pão: atender todo mundo por R$ 470 é ouro; perder pedidos por R$ 410 é prata', () => {
    expect(medalOf('foto-de-pao', 470, 1)).toBe('gold')
    expect(medalOf('foto-de-pao', 410, 0.972)).toBe('silver')
    expect(compareApproved('foto-de-pao', { cost: 470, success: 1 }, { cost: 410, success: 0.972 })).toBeLessThan(0)
  })

  it('ouro pede as duas coisas: a meta de pedidos e o custo', () => {
    expect(medalOf('foto-de-pao', 480, 1)).toBe('silver')
    expect(medalOf('foto-de-pao', 470 * 1.2 + 10, 1)).toBe('bronze')
  })

  it('onde a folha só pede custo, a fração não importa', () => {
    expect(medalOf('parceiro-travou', 590, 0.91)).toBe('gold')
  })

  it('a meta tolera a fração guardada com precisão simples no banco', () => {
    expect(medalOf('no-ar', 300, Math.fround(0.99))).toBe('gold')
    expect(medalOf('no-ar', 300, 0.9899)).toBe('silver')
  })

  it('mesma medalha: ganha a mais barata', () => {
    expect(compareApproved('no-ar', { cost: 300, success: 1 }, { cost: 290, success: 1 })).toBeGreaterThan(0)
  })

  it('modo avançado não tem medalha por custo', () => {
    expect(medalOf('laboratorio', 100, 1)).toBeNull()
  })
})
