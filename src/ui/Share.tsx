import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n/index.ts'
import { SITE } from '../links.ts'
import { HintCard } from './Hint.tsx'
import { linkedinPostUrl, nativeShare, whatsappUrl, withLink } from './share.ts'
import { LinkedInMark, WhatsAppMark } from './Marks.tsx'
import { Icon } from './Symbol.tsx'

/**
 * Copia na hora, dentro do próprio clique. O botão do LinkedIn copia a frase e abre outra
 * aba no mesmo clique: a cópia assíncrona do navegador pode falhar aí, porque a página
 * perde o foco antes de ela terminar. Esta termina antes de a aba abrir.
 */
function copyNow(text: string): boolean {
  const focused = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
  document.body.appendChild(area)
  area.select()
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    // Navegador que não deixa: quem chama tenta o outro jeito.
  }
  area.remove()
  if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  return copied
}

/**
 * O botão de compartilhar: uma frase pronta e um link, o do jogo ou o de uma prancha (`url`).
 *
 * No celular abre o menu do sistema, que já lista WhatsApp, LinkedIn e o resto. No
 * computador abre um cartão com LinkedIn, WhatsApp e copiar. O LinkedIn não aceita o texto
 * do post, então ao abri-lo a frase vai junto pra área de transferência e o cartão avisa.
 *
 * `compact` é só o ícone, como os outros do carimbo; sem ele, o botão tem nome.
 */
export function ShareButton({ text, url = SITE, compact = false }: { text: string; url?: string; compact?: boolean }) {
  const t = useT()
  const button = useRef<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<'link' | 'linkedin' | null>(null)
  const id = useId()
  const message = withLink(text, url)

  // O cartão fecha com um toque fora dele (e fora do botão, que já alterna).
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const card = document.getElementById(id)
      if (!(e.target instanceof Node) || (!button.current?.contains(e.target) && !card?.contains(e.target))) setOpen(false)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [open, id])

  const copy = (what: 'link' | 'linkedin') => {
    if (copyNow(message)) setCopied(what)
    else void navigator.clipboard?.writeText(message).then(() => setCopied(what), () => {})
  }

  const press = () => {
    if (nativeShare(navigator, matchMedia('(pointer: coarse)').matches)) {
      // Cancelar o menu do sistema também cai no catch: não é erro.
      navigator.share({ text, url }).catch(() => {})
      return
    }
    setCopied(null)
    setOpen((v) => !v)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={compact ? 'social__link pressable' : 'btn btn--quiet share pressable'}
        title={compact ? t.share.hint : undefined}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={press}
      >
        <Icon name="share" size={16} />
        <span className={compact ? 'sr-only' : undefined}>{t.share.button}</span>
      </button>
      {open && (
        <HintCard
          id={id}
          role="dialog"
          className="share__card"
          anchor={() => button.current?.getBoundingClientRect() ?? null}
          near={() => button.current}
          order={compact ? ['below', 'left', 'above'] : ['above', 'below']}
          onClose={() => setOpen(false)}
        >
          <strong>{t.share.title}</strong>
          {/* Um jeito por linha, com a marca de cada um na frente do nome. */}
          <div className="share__ways">
            <a className="btn btn--quiet pressable" href={linkedinPostUrl(message)} target="_blank" rel="noreferrer" onClick={() => copy('linkedin')}>
              <LinkedInMark size={16} />
              LinkedIn
            </a>
            <a className="btn btn--quiet pressable" href={whatsappUrl(message)} target="_blank" rel="noreferrer">
              <WhatsAppMark size={16} />
              WhatsApp
            </a>
            <button type="button" className="btn btn--quiet pressable" onClick={() => copy('link')}>
              <Icon name={copied === 'link' ? 'check' : 'link'} size={16} />
              {copied === 'link' ? t.share.copied : t.share.copy}
            </button>
          </div>
          <small aria-live="polite">{copied === 'linkedin' ? t.share.pasteOnLinkedin : t.share.linkedinNote}</small>
        </HintCard>
      )}
    </>
  )
}
