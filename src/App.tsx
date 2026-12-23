import { useEffect } from 'react'
import { stepEvent, togglePlay } from './state/clock.ts'
import { backToDrawing, game, redo, removeSelected, resizeSelected, select, undo } from './state/game.ts'
import { useStore } from './state/store.ts'
import { ArtDefs } from './ui/art.tsx'
import { Bench } from './ui/Bench.tsx'
import { Board } from './ui/Board.tsx'
import { DonateDialog } from './ui/Donate.tsx'
import { Notes } from './ui/Notes.tsx'
import { InviteDialog } from './ui/Invite.tsx'
import { Intro } from './ui/Intro.tsx'
import { Datasheet } from './ui/Machines.tsx'
import { SolutionsDialog } from './ui/Online.tsx'
import { ProfileDialog } from './ui/Profile.tsx'
import { PieceSheet } from './ui/PieceSheet.tsx'
import { Tutorial } from './ui/Tutorial.tsx'
import { WelcomeDialog } from './ui/Welcome.tsx'
import { SheetIndex } from './ui/SheetIndex.tsx'
import { TitleBlock } from './ui/TitleBlock.tsx'
import { VerdictDialog } from './ui/Verdict.tsx'

/** Atalhos de teclado. Não interferem quando o foco está num botão ou campo. */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      // Digitando num campo (as contas da entrevista): as teclas são do campo, não do desenho.
      if ((e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') || e.target instanceof HTMLTextAreaElement) return
      const onControl = e.target instanceof Element && e.target.closest('button, a, input, select, textarea') != null
      const mod = e.metaKey || e.ctrlKey
      const { mode } = game.get()

      if (mode === 'play') {
        if (e.key === ' ' && !onControl) {
          e.preventDefault()
          togglePlay()
        } else if (e.key === 'ArrowRight' && !mod) {
          e.preventDefault()
          stepEvent(1)
        } else if (e.key === 'ArrowLeft' && !mod) {
          e.preventDefault()
          stepEvent(-1)
        } else if (e.key === 'Escape') {
          backToDrawing()
        }
        return
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !onControl) {
        e.preventDefault()
        removeSelected()
      } else if (!mod && (e.key === '+' || e.key === '=')) {
        // Máquina maior ou menor pra peça selecionada (Ctrl/⌘ com + e − fica com o zoom do navegador).
        e.preventDefault()
        resizeSelected(1)
      } else if (!mod && (e.key === '-' || e.key === '_')) {
        e.preventDefault()
        resizeSelected(-1)
      } else if (e.key === 'Escape') {
        select(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export default function App() {
  const mode = useStore(game, (s) => s.mode)
  useShortcuts()

  return (
    <div className="page" data-mode={mode}>
      <ArtDefs />
      <div className="page__desk">
        {/* A folha de papel em cima da mesa. Dentro dela, o quadro a tinta com os campos. */}
        <main className="sheet">
          <div className="sheet__frame">
            <Notes />
            <div className="work">
              <Board />
              <Tutorial />
              <div className="lower">
                <Bench />
                <TitleBlock />
              </div>
            </div>
          </div>
        </main>
      </div>
      <PieceSheet />
      <SheetIndex />
      <VerdictDialog />
      <SolutionsDialog />
      <Datasheet />
      <Intro />
      <InviteDialog />
      <WelcomeDialog />
      <ProfileDialog />
      <DonateDialog />
    </div>
  )
}
