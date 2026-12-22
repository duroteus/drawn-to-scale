import { useEffect, useRef } from 'react'
import { useT } from '../i18n/index.ts'
import { backToDrawing, game, openSheet } from '../state/game.ts'
import { detailFor, screenSize } from '../state/narrow.ts'
import { useStore } from '../state/store.ts'
import type { TutorialStep } from '../i18n/types.ts'
import { endTutorial, tutorial, tutorialStep } from '../state/tutorial.ts'
import { Model, Wastebasket } from './art.tsx'
import { Icon } from './Symbol.tsx'

function Sketch({ step }: { step: TutorialStep }) {
  switch (step) {
    case 'server':
    case 'inspect':
    case 'resize':
    case 'move':
    case 'peak':
    case 'bottleneck':
      return <Model kind="server" size={44} />
    case 'smallDb':
    case 'database':
      return <Model kind="db" size={44} />
    case 'undoPart':
    case 'undoWire':
      return <Icon name="undo" size={26} />
    case 'remove':
      return <Wastebasket size={42} />
    case 'next':
    case 'done':
      return <Icon name="check" size={28} />
    case 'choose':
    case 'noTarget':
    case 'clientWire':
    case 'dbWire':
    case 'selectWire':
    case 'cut':
      return (
        <svg width="42" height="32" viewBox="0 0 42 32" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="5" cy="22" r="3" />
          <path d="M8 22h7q6 0 6-6t6-6h7m-4-4 4 4-4 4" />
          <circle cx="38" cy="10" r="2.5" />
        </svg>
      )
    default:
      return <Icon name="play" size={23} />
  }
}

const controls: Partial<Record<TutorialStep, string>> = {
  server: '.parts',
  database: '.parts',
  undoWire: '.board__tools',
  undoPart: '.board__tools',
  run: '.btn--run',
  testLoad: '.btn--run',
  retry: '.btn--run',
  tryDesign: '.btn--run',
  inspect: '[data-piece="server-1"]',
  move: '[data-piece="server-1"]',
  remove: '[data-piece="server-1"]',
  smallDb: '[data-piece="db-1"]',
}

const detailControls: Partial<Record<TutorialStep, string>> = {
  resize: '.sizes',
  smallDb: '.sizes',
  remove: '.detail__remove',
}

/** A dica acompanha a ação. Ao abrir a ficha no toque, o guia vai junto, acima da bancada coberta. */
function Guide({ panel }: { panel: boolean }) {
  const t = useT()
  const exercise = useStore(tutorial, (v) => v)
  const wide = useStore(screenSize, (v) => v === 'wide')
  const asked = useStore(detailFor, (v) => v)
  const selected = useStore(game, (s) => s.selection?.type === 'piece' ? s.selection.id : null)
  const detailId = wide || selected === asked ? selected : null
  const practice = useStore(game, (s) => !!s.practiceReturn)
  const first = useStore(game, (s) => s.levelId === 'no-ar')
  const step = useStore(game, (s) => tutorialStep(s, exercise, detailId))
  const ref = useRef<HTMLElement>(null)

  const covered = !panel && !wide && !!detailId

  useEffect(() => {
    const guide = ref.current
    if (!step || !guide || covered) return
    if (panel || wide) {
      const body = panel
        ? guide.parentElement?.querySelector<HTMLElement>('.piece-sheet__body')
        : document.querySelector<HTMLElement>('.notes__body')
      const target = detailControls[step]
      const control = target && body?.querySelector<HTMLElement>(target)
      if (body && control) {
        const offset = control.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 12
        if (offset > 0) body.scrollTop += offset
      }
      return
    }

    // No celular o pedido pode ocupar a tela inteira. Traz a faixa e o controle juntos
    // pra vista, sem rolar durante o arrasto nem cobrir a grade com uma camada fixa.
    const frame = requestAnimationFrame(() => {
      const work = guide.parentElement
      const target = controls[step]
      const control = target ? work?.querySelector(target) : null
      const box = guide.getBoundingClientRect()
      const other = control?.getBoundingClientRect() ?? box
      const bottom = Math.max(box.bottom, other.bottom) + 14
      const top = Math.min(box.top, other.top) - 14
      if (bottom > innerHeight) window.scrollBy(0, bottom - innerHeight)
      else if (top < 0) window.scrollBy(0, top)
    })
    return () => cancelAnimationFrame(frame)
  }, [step, panel, wide, covered, detailId])

  if (!step) return null
  let tip = t.guide.text[step]
  if (panel && step === 'remove' && detailId === 'server-1') {
    tip = t.guide.removeInPanel
  } else if (panel && step !== 'resize' && !(step === 'smallDb' && detailId === 'db-1')) {
    tip = t.guide.close
  }
  const finish = step === 'done'
  const back = step === 'bottleneck' || step === 'report' || step === 'budget'
  return (
    <aside ref={ref} className="guide" data-step={step} aria-label={t.guide.part(first ? 1 : 2)} inert={covered}>
      <div className="guide__sketch"><Sketch step={step} /></div>
      <div className="guide__copy" role="status" aria-atomic="true">
        <strong>{t.guide.part(first ? 1 : 2)}</strong>
        <p>{tip}</p>
      </div>
      {!panel && step === 'next' && (
        <button type="button" className="btn btn--main pressable" onClick={() => openSheet('maquina-maior')}>{t.report.openSheet(2)}</button>
      )}
      {!panel && back && (
        <button type="button" className="btn pressable" onClick={backToDrawing}>{t.bench.back}</button>
      )}
      <button type="button" className={finish ? 'btn btn--main pressable' : 'link guide__skip'} onClick={endTutorial}>
        {practice ? t.guide.leave : finish ? t.guide.finish : t.guide.skip}
      </button>
    </aside>
  )
}

export function Tutorial({ panel = false }: { panel?: boolean }) {
  const active = useStore(tutorial, (v) => v !== null)
  return active ? <Guide panel={panel} /> : null
}
