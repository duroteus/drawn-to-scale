import { describe, expect, it } from 'vitest'
import { installWay, isIos } from './install.ts'

describe('o botão de instalar', () => {
  it('reconhece iPhone e iPad, inclusive o iPad que se apresenta como Mac', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true)
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 15)', 'Linux armv8l', 5)).toBe(false)
  })

  it('usa a janela do navegador quando ele oferece', () => {
    expect(installWay({ standalone: false, prompt: true, ios: false })).toBe('prompt')
  })

  it('no iPhone, mostra o caminho pelo menu Compartilhar', () => {
    expect(installWay({ standalone: false, prompt: false, ios: true })).toBe('ios')
  })

  it('some quando o jogo já está aberto como app, ou quando não há como instalar', () => {
    expect(installWay({ standalone: true, prompt: true, ios: true })).toBe(null)
    expect(installWay({ standalone: false, prompt: false, ios: false })).toBe(null)
  })
})
