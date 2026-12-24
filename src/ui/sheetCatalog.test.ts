import { describe, expect, it } from 'vitest'
import { ADVANCED, CASE_IDS, CASES, LEVELS, SHEETS } from '../game/levels.ts'
import { en } from '../i18n/en.ts'
import { pt } from '../i18n/pt.ts'
import { catalog, interviewPage, PAGE_SIZE, searchSheets, sheetContext, suggestedGroup } from './sheetCatalog.ts'

describe('fichário de pranchas', () => {
  it('distribui todas as pranchas sem misturar as etapas das entrevistas', () => {
    const { project, interviews } = catalog(pt, {})
    expect(project.flatMap((g) => g.levels)).toEqual(LEVELS)
    for (const id of CASE_IDS) expect(interviews.find((g) => g.id === id)?.levels).toEqual(CASES[id])
    expect([...project, ...interviews].flatMap((g) => g.levels).length + ADVANCED.length).toBe(SHEETS.length)
    expect(suggestedGroup(project).id).toBe('tutorial')
  })

  it('sugere continuar a entrevista em andamento, depois uma que falta começar', () => {
    const done = { passed: true }
    const progress = Object.fromEntries(CASES.encurtador.map((l) => [l.id, done]))
    const { interviews } = catalog(pt, { ...progress, 'notificacoes-1': done, 'notificacoes-2': { passed: false } })
    expect(suggestedGroup(interviews)).toMatchObject({ id: 'notificacoes', passed: 1, status: 'started' })
    expect(suggestedGroup(interviews.filter((g) => g.id !== 'notificacoes')).status).toBe('new')
    expect(interviews.find((g) => g.id === 'encurtador')?.status).toBe('complete')
  })

  it('conta uma tentativa reprovada como entrevista iniciada, sem dar a aprovação', () => {
    const { interviews } = catalog(pt, { 'video-1': { passed: false } })
    expect(suggestedGroup(interviews)).toMatchObject({ id: 'video', passed: 0, status: 'started' })
  })

  it('filtra antes de paginar e preserva a última página incompleta', () => {
    const base = catalog(pt, {}).interviews[0]
    const cases = Array.from({ length: 30 }, (_, i) => ({ ...base, id: String(i) }))
    cases[0].status = 'started'
    cases[1].status = 'complete'
    const pages = Array.from({ length: 3 }, (_, i) => interviewPage(cases, 'all', i))
    expect(pages[0].groups).toHaveLength(PAGE_SIZE)
    expect(pages.flatMap((p) => p.groups)).toEqual(cases)
    expect(interviewPage(cases, 'started', 0).groups).toEqual([cases[0]])
    // Página além do fim: fica a última, com as 8 que sobram das 28 novas.
    expect(interviewPage(cases, 'new', 5)).toEqual({ groups: cases.slice(22), start: 20, total: 28 })
    expect(interviewPage(cases, 'complete', 5)).toEqual({ groups: [cases[1]], start: 0, total: 1 })
  })

  it('distingue etapas de mesmo título pelo caso, inclusive sem acentos', () => {
    const matches = searchSheets(pt, '  O   BASICO ')
    const contexts = matches.map((l) => sheetContext(pt, l))
    expect(contexts).toEqual(expect.arrayContaining(['Encurtador de links', 'Notificações', 'Upload de vídeo']))
    expect(searchSheets(pt, 'basico notificacoes').map((l) => l.id)).toEqual(['notificacoes-1'])
    expect(searchSheets(en, 'Notifications basics').map((l) => l.id)).toEqual(['notificacoes-1'])
  })

  it('consulta as três trilhas e os assuntos, inclusive os ainda trancados', () => {
    expect(searchSheets(pt, 'paoja senior')).toEqual(LEVELS.filter((l) => l.tier === 'senior'))
    expect(searchSheets(pt, 'entrevistas video')).toEqual(CASES.video)
    expect(searchSheets(en, 'advanced')).toEqual(ADVANCED)
    expect(searchSheets(pt, 'cache').some((l) => l.id === 'cardapio')).toBe(true)
    expect(searchSheets(pt, '   ')).toEqual([])
    expect(searchSheets(en, 'no-such-sheet')).toEqual([])
  })
})
