import { locale } from '../../src/i18n/index.ts'
import type { Locale } from '../../src/i18n/index.ts'
import { useStore } from '../../src/state/store.ts'

/**
 * Os textos que só existem no protótipo: a barra dele, a folha de contato e as duas
 * frases que mudam com o design novo. Todo o resto vem dos textos do jogo (src/i18n).
 * Na implantação do design, o que sobrar daqui entra lá.
 */
interface ProtoText {
  pageTitle: string
  /** Segunda linha da folha vazia: no design novo a bolinha de ligar fica ao lado da miniatura. */
  emptyThen: string
  /** A linha embaixo do título do índice de pranchas. */
  indexLead: string
  bar: { tag: string; hint: string; reduce: string; reset: string }
  contact: { title: string; lead: string; onPaper: string; onWhite: string; hero: string }
}

const TEXT: Record<Locale, ProtoText> = {
  pt: {
    pageTitle: 'Drawn to Scale: protótipo de design',
    emptyThen: 'Depois ligue uma na outra, puxando da bolinha ao lado dela.',
    indexLead: 'Nove folhas em quatro níveis, da primeira página no ar até o maior movimento do ano.',
    bar: {
      tag: 'Protótipo de design',
      hint: 'O jogo de verdade ainda não foi alterado.',
      reduce: 'Reduzir movimento',
      reset: 'Reiniciar demonstração',
    },
    contact: {
      title: 'Folha de contato',
      lead: 'Todas as miniaturas nos tamanhos em que aparecem no jogo: 40 px na bandeja de peças, 68 px na folha, e ampliadas pra conferir o traço.',
      onPaper: 'Sobre o papel',
      onWhite: 'Sobre branco',
      hero: 'Ilustração-assinatura',
    },
  },
  en: {
    pageTitle: 'Drawn to Scale: design prototype',
    emptyThen: 'Then connect them by pulling from the dot next to a part.',
    indexLead: 'Nine sheets in four levels, from the first page going live to the busiest day of the year.',
    bar: {
      tag: 'Design prototype',
      hint: "The real game hasn't been changed yet.",
      reduce: 'Reduce motion',
      reset: 'Restart demo',
    },
    contact: {
      title: 'Contact sheet',
      lead: 'Every miniature at the sizes it shows up in the game: 40 px in the parts tray, 68 px on the sheet, and enlarged to check the line work.',
      onPaper: 'On paper',
      onWhite: 'On white',
      hero: 'Signature illustration',
    },
  },
}

export const protoTitle = (code: Locale): string => TEXT[code].pageTitle

export function useProtoText(): ProtoText {
  return TEXT[useStore(locale, (code) => code)]
}
