import { describe, expect, it } from 'vitest'
import { linkedinPostUrl, linkedinUrl, nativeShare, whatsappUrl, withLink } from './share.ts'

describe('compartilhar', () => {
  it('monta os endereços com o texto codificado', () => {
    expect(linkedinUrl('https://www.drawntoscale.dev')).toBe('https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fwww.drawntoscale.dev')
    expect(linkedinPostUrl(withLink('Ouro & 100%?', 'https://x.dev'))).toBe('https://www.linkedin.com/feed/?shareActive=true&text=Ouro%20%26%20100%25%3F%20https%3A%2F%2Fx.dev')
    expect(whatsappUrl(withLink('Ouro & 100%?', 'https://x.dev'))).toBe('https://wa.me/?text=Ouro%20%26%20100%25%3F%20https%3A%2F%2Fx.dev')
  })

  it('menu do sistema só com toque e onde o navegador sabe compartilhar', () => {
    const share = () => Promise.resolve()
    expect(nativeShare({ share }, true)).toBe(true)
    expect(nativeShare({ share }, false)).toBe(false)
    expect(nativeShare({}, true)).toBe(false)
  })
})
