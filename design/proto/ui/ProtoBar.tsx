import { useEffect, useState } from 'react'
import { useProtoText } from '../text.ts'

const KEY = 'reduzir-movimento'

function read(): boolean {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * A barra do protótipo (não faz parte do jogo): liga o modo de movimento reduzido, pra
 * provar que tudo continua legível sem animação, e reinicia a demonstração, pra rever a
 * entrada da folha, o estado vazio e o laudo.
 */
export function ProtoBar() {
  const [reduced, setReduced] = useState(read)
  const { bar } = useProtoText()

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduced)
    try {
      sessionStorage.setItem(KEY, reduced ? '1' : '0')
    } catch {
      // Sem armazenamento: a escolha vale só até recarregar.
    }
  }, [reduced])

  function reset() {
    try {
      localStorage.removeItem('prancheta:v1')
    } catch {
      // Sem armazenamento não há o que apagar.
    }
    location.reload()
  }

  return (
    <footer className="protobar">
      <span className="protobar__tag">{bar.tag}</span>
      <span className="protobar__hint">{bar.hint}</span>
      <label className="protobar__switch">
        <input type="checkbox" checked={reduced} onChange={(e) => setReduced(e.target.checked)} />
        {bar.reduce}
      </label>
      <button type="button" className="btn btn--quiet pressable" onClick={reset}>
        {bar.reset}
      </button>
    </footer>
  )
}
