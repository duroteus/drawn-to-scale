import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'
import { useT, wordsOf } from '../i18n/index.ts'
import { game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { closeVerdict, verdictOpen } from '../state/verdict.ts'
import { Laudo } from './Laudo.tsx'
import { sheetContext } from './sheetCatalog.ts'
import { Stamp, Tick } from './Stamp.tsx'
import { Icon } from './Symbol.tsx'

/**
 * O laudo em janela: assim que o ensaio termina, o resultado sai por cima da prancha. Em
 * cima, o carimbo e cada requisito com o número que deu. No meio, o que aconteceu e, se
 * aprovou, o que se ganhou. No rodapé, sempre à vista, o que fazer agora.
 *
 * Fechar a janela (no ×, no Esc ou clicando fora) deixa a prancha como sempre foi no fim
 * de um ensaio: a folha parada no último instante e o laudo inteiro na coluna, com o diário.
 */
export function VerdictDialog() {
  const t = useT()
  const open = useStore(verdictOpen, (v) => v)
  const result = useStore(game, (s) => s.result)
  const level = useStore(game, levelOf)
  const revision = useStore(game, (s) => s.revisions[s.levelId]?.at(-1)?.n ?? 0)
  const dialog = useRef<HTMLDialogElement>(null)
  // O cartão de compartilhar estava aberto quando o Esc foi apertado? Ele se fecha antes de a janela perguntar.
  const sharing = useRef(false)

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
      // O foco cai no passo principal: Enter segue pra próxima prancha, ou volta ao desenho.
      el.querySelector<HTMLButtonElement>('.verdict__foot .btn--main')?.focus({ preventScroll: true })
    }
    if (!open && el.open) el.close()
  }, [open])

  const passed = result?.verdict.passed ?? false

  return (
    <dialog
      ref={dialog}
      className="index verdict"
      data-passed={passed}
      aria-labelledby="verdict-title"
      onClose={closeVerdict}
      onKeyDownCapture={(e) => {
        if (e.key === 'Escape') sharing.current = e.currentTarget.querySelector('.share__card') !== null
      }}
      onCancel={(e) => {
        // Com o cartão de compartilhar aberto, o Esc fecha só o cartão, não a janela.
        if (sharing.current) e.preventDefault()
        sharing.current = false
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeVerdict()
      }}
    >
      {open && result && (
        <div className="index__sheet">
          <header className="index__head">
            <h2 id="verdict-title" className="welcome__title">
              <span className="invite__track">{sheetContext(t, level)}</span>
              <span className="invite__name">{t.levels[level.id].title}</span>
            </h2>
            <button type="button" className="tool" onClick={closeVerdict}>
              <Icon name="close" />
              <span className="sr-only">{t.index.close}</span>
            </button>
          </header>

          <div className="verdict__top">
            <ul className="needs__list">
              {level.requirements.map((req, i) => {
                const check = result.verdict.checks[i]
                return (
                  <li key={i} className={`need need--${check.pass ? 'pass' : 'fail'}`} style={{ '--i': i } as CSSProperties}>
                    <span className="need__box" aria-hidden="true">
                      <Tick pass={check.pass} />
                    </span>
                    <span className="need__label">{t.requirement.label(req, wordsOf(t, level).requests)}</span>
                    <span className="need__value num">
                      {t.requirement.value(req.type, check.value)}
                      <span className="sr-only"> ({check.pass ? t.notes.met : t.notes.unmet})</span>
                    </span>
                  </li>
                )
              })}
            </ul>
            <Stamp passed={passed} revision={revision} />
          </div>

          <div className="verdict__body">
            <Laudo part="summary" windowed />
            <Laudo part="result" />
          </div>

          <footer className="verdict__foot">
            <Laudo part="actions" />
          </footer>
        </div>
      )}
    </dialog>
  )
}
