import { describe, expect, it } from 'vitest'
import { autoLocale, detectLocale, inBrazil, parseLocale } from './detect.ts'

describe('fuso horário', () => {
  it('reconhece os fusos do Brasil, de Noronha ao Acre', () => {
    for (const zone of ['America/Sao_Paulo', 'America/Noronha', 'America/Manaus', 'America/Rio_Branco', 'America/Bahia', 'America/Cuiaba']) {
      expect(inBrazil(zone), zone).toBe(true)
    }
  })

  it('reconhece os nomes antigos e ignora maiúsculas', () => {
    expect(inBrazil('Brazil/East')).toBe(true)
    expect(inBrazil('America/Porto_Acre')).toBe(true)
    expect(inBrazil('america/sao_paulo')).toBe(true)
    expect(inBrazil(' America/Sao_Paulo ')).toBe(true)
  })

  it('vizinhos no mesmo horário de Brasília não são Brasil', () => {
    for (const zone of ['America/Argentina/Buenos_Aires', 'America/Montevideo', 'America/Cayenne', 'America/La_Paz', 'America/Bogota']) {
      expect(inBrazil(zone), zone).toBe(false)
    }
    expect(inBrazil('Europe/Lisbon')).toBe(false)
    expect(inBrazil('America/New_York')).toBe(false)
    expect(inBrazil('Asia/Tokyo')).toBe(false)
  })

  it('fuso genérico ou ausente não diz onde a pessoa está', () => {
    for (const zone of ['UTC', 'GMT', 'Etc/UTC', 'Etc/GMT+3', 'Etc/Unknown', '', '  ', null, undefined]) {
      expect(inBrazil(zone), String(zone)).toBe(null)
    }
  })
})

describe('código de idioma', () => {
  it('aceita o idioma com ou sem região', () => {
    expect(parseLocale('pt')).toBe('pt')
    expect(parseLocale('pt-BR')).toBe('pt')
    expect(parseLocale('pt_PT')).toBe('pt')
    expect(parseLocale('en')).toBe('en')
    expect(parseLocale('EN-us')).toBe('en')
    expect(parseLocale(' en ')).toBe('en')
  })

  it('recusa o que o jogo não tem', () => {
    for (const value of ['es', 'fr-FR', 'english', 'ptx', '', null, undefined]) {
      expect(parseLocale(value), String(value)).toBe(null)
    }
  })
})

describe('idioma automático', () => {
  it('no Brasil é português, qualquer que seja o idioma do navegador', () => {
    expect(autoLocale({ timeZone: 'America/Sao_Paulo', languages: ['pt-BR'] })).toBe('pt')
    expect(autoLocale({ timeZone: 'America/Recife', languages: ['en-US'] })).toBe('pt')
    expect(autoLocale({ timeZone: 'America/Manaus' })).toBe('pt')
  })

  it('fora do Brasil é inglês, mesmo com o navegador em português', () => {
    expect(autoLocale({ timeZone: 'America/New_York', languages: ['en-US'] })).toBe('en')
    expect(autoLocale({ timeZone: 'Europe/Berlin', languages: ['de-DE', 'en'] })).toBe('en')
    expect(autoLocale({ timeZone: 'Europe/Lisbon', languages: ['pt-PT'] })).toBe('en')
    expect(autoLocale({ timeZone: 'Europe/London', languages: ['pt-BR'] })).toBe('en')
    expect(autoLocale({ timeZone: 'America/Argentina/Buenos_Aires', languages: ['es-AR'] })).toBe('en')
  })

  it('sem fuso que sirva, vale o idioma principal do navegador', () => {
    expect(autoLocale({ timeZone: 'UTC', languages: ['pt-BR', 'en'] })).toBe('pt')
    expect(autoLocale({ timeZone: null, languages: ['pt'] })).toBe('pt')
    expect(autoLocale({ timeZone: 'UTC', languages: ['en-US', 'pt-BR'] })).toBe('en')
    expect(autoLocale({ timeZone: 'Etc/GMT+3', languages: ['pt-PT'] })).toBe('en')
    expect(autoLocale({ timeZone: 'UTC', languages: [] })).toBe('en')
    expect(autoLocale({})).toBe('en')
  })
})

describe('ordem de decisão', () => {
  const inBrazilNow = { timeZone: 'America/Sao_Paulo', languages: ['pt-BR'] }
  const abroad = { timeZone: 'America/New_York', languages: ['en-US'] }

  it('o endereço manda mais que tudo', () => {
    expect(detectLocale({ ...inBrazilNow, query: 'en' })).toBe('en')
    expect(detectLocale({ ...abroad, query: 'pt' })).toBe('pt')
    expect(detectLocale({ ...inBrazilNow, saved: 'pt', query: 'en-US' })).toBe('en')
  })

  it('depois vem a escolha guardada', () => {
    expect(detectLocale({ ...inBrazilNow, saved: 'en' })).toBe('en')
    expect(detectLocale({ ...abroad, saved: 'pt' })).toBe('pt')
  })

  it('valor desconhecido no endereço ou no armazenamento não atrapalha', () => {
    expect(detectLocale({ ...inBrazilNow, query: 'xx', saved: 'klingon' })).toBe('pt')
    expect(detectLocale({ ...abroad, query: '', saved: '' })).toBe('en')
    expect(detectLocale({ ...abroad, query: 'es', saved: 'pt' })).toBe('pt')
  })

  it('sem nada disso, é automático', () => {
    expect(detectLocale(inBrazilNow)).toBe('pt')
    expect(detectLocale(abroad)).toBe('en')
  })
})
