import { useId } from 'react'
import { useT } from '../i18n/index.ts'

/** O visto (ou o xis) que o revisor risca na caixa. O traço se desenha quando o laudo sai. */
export function Tick({ pass }: { pass: boolean }) {
  return (
    <svg className="need__tick" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
      {pass ? (
        <path d="M4.5 12.5l5 5 10-11" pathLength={1} />
      ) : (
        <>
          <path d="M6 6l12 12" pathLength={1} />
          <path d="M18 6L6 18" pathLength={1} />
        </>
      )}
    </svg>
  )
}

/** O carimbo do revisor. A palavra em caixa alta é do próprio carimbo, não um rótulo. */
export function Stamp({ passed, revision }: { passed: boolean; revision: number }) {
  const t = useT()
  // O carimbo aparece na coluna e na janela do laudo ao mesmo tempo: cada um com o seu desgaste.
  const wear = useId()
  return (
    <div className={`stamp ${passed ? 'stamp--ok' : 'stamp--no'}`} role="status">
      <svg viewBox="0 0 190 76" aria-hidden="true">
        <defs>
          <filter id={wear}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="7" result="noise" />
            <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -6 4" result="holes" />
            <feComposite in="SourceGraphic" in2="holes" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#${wear})`}>
          <rect x="3" y="3" width="184" height="70" rx="7" fill="none" stroke="currentColor" strokeWidth="4" />
          <rect x="9.5" y="9.5" width="171" height="57" rx="3.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <text x="95" y="42" textAnchor="middle" className="stamp__word">
            {t.notes.stampWord(passed)}
          </text>
          <text x="95" y="59" textAnchor="middle" className="stamp__rev">
            {t.notes.revision(revision)}
          </text>
        </g>
      </svg>
      <span className="sr-only">{t.notes.stamp(passed, revision)}</span>
    </div>
  )
}
