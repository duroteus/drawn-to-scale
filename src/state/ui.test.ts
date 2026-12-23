import { beforeEach, describe, expect, it } from 'vitest'
import { SEVERAL_TIMES, learnedSeveral, sawSeveralTip, severalTip } from './ui.ts'

describe('a dica de ligar em várias de uma vez', () => {
  beforeEach(() => severalTip.set(SEVERAL_TIMES))

  it('aparece algumas vezes pra quem liga do jeito de sempre, e depois some', () => {
    for (let shown = 1; shown <= SEVERAL_TIMES; shown++) {
      expect(severalTip.get()).toBeGreaterThan(0)
      sawSeveralTip()
    }
    expect(severalTip.get()).toBe(0)
    // Depois de acabar, não volta nem fica negativa.
    sawSeveralTip()
    expect(severalTip.get()).toBe(0)
  })

  it('some de vez quando a pessoa usa a tecla', () => {
    sawSeveralTip()
    learnedSeveral()
    expect(severalTip.get()).toBe(0)
  })
})
