import { useEffect } from 'react'
import { stepEvent, togglePlay } from '../../src/state/clock.ts'
import { backToDrawing, game, redo, removeSelected, resizeSelected, select, undo } from '../../src/state/game.ts'
import { useStore } from '../../src/state/store.ts'
import { ArtDefs } from './ui/art.tsx'
import { Bench } from './ui/Bench.tsx'
import { Board } from './ui/Board.tsx'
import { ContactSheet } from './ui/ContactSheet.tsx'
import { Notes } from './ui/Notes.tsx'
import { ProtoBar } from './ui/ProtoBar.tsx'
import { Intro } from '../../src/ui/Intro.tsx'
import { LeaderboardDialog } from '../../src/ui/Online.tsx'
import { WelcomeDialog } from '../../src/ui/Welcome.tsx'
import { SheetIndex, TitleBlock } from './ui/TitleBlock.tsx'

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

/** Com ?arte na URL, o protótipo mostra só a folha de contato das ilustrações. */
const showArt = new URLSearchParams(location.search).has('arte')

function Game() {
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
              <div className="lower">
                <Bench />
                <TitleBlock />
              </div>
            </div>
          </div>
        </main>
      </div>
      <SheetIndex />
      <LeaderboardDialog />
      <Intro />
      <WelcomeDialog />
      <ProtoBar />
    </div>
  )
}

export default function App() {
  return showArt ? <ContactSheet /> : <Game />
}
