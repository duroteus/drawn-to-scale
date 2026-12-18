import { LOCALES, MESSAGES, locale, setLocale, useT } from '../i18n/index.ts'
import { useStore } from '../state/store.ts'

/**
 * A chave de idioma, no carimbo da prancha. O jogo já abre no idioma detectado; isto
 * é pra quem quer o outro. Cada opção leva o nome do idioma escrito nele mesmo, pra
 * ser achada por quem não lê o idioma que está na tela.
 */
export function LangSwitch() {
  const t = useT()
  const current = useStore(locale, (code) => code)
  return (
    <div className="lang" role="radiogroup" aria-label={t.block.language}>
      {LOCALES.map((code) => {
        const { tag, language } = MESSAGES[code]
        return (
          <button key={code} type="button" role="radio" aria-checked={code === current} lang={tag} title={language} onClick={() => setLocale(code)}>
            {code.toUpperCase()}
            <span className="sr-only"> {language}</span>
          </button>
        )
      })}
    </div>
  )
}
