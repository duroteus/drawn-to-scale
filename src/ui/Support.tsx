import { useEffect, useState } from 'react'
import { useT } from '../i18n/index.ts'
import { CARD_HERE } from '../online/checkout.ts'
import { donateOpen } from '../state/ui.ts'
import { Icon } from './Symbol.tsx'

/**
 * "Apoie o projeto": um convite discreto, sem cara de cobrança. Aparece no índice de
 * pranchas e no fim do jogo, nunca no meio de uma prancha.
 *
 * Só existe se o build tiver pelo menos um jeito de doar:
 *   VITE_DONATE_PIX  o "Pix copia e cola" (sem valor fixo, de chave aleatória), ou só a chave
 *   VITE_DONATE_URL  página de doação pra quem está fora do Brasil (Ko-fi, Buy Me a Coffee…)
 *   VITE_STRIPE_PUBLISHABLE_KEY  o cartão sem sair do jogo (ui/Donate.tsx); passa na frente do link
 *
 * Com o "copia e cola", o jogo desenha o QR code: no computador a pessoa aponta o celular
 * pra tela; no celular (onde ninguém escaneia a própria tela) o que aparece é o botão de copiar.
 */

const PIX = (import.meta.env.VITE_DONATE_PIX as string | undefined)?.trim() || null
const URL = (import.meta.env.VITE_DONATE_URL as string | undefined)?.trim() || null

const CAN_DONATE = Boolean(PIX || URL || CARD_HERE)

/** É um "Pix copia e cola" (BR Code), e não só uma chave? */
const isBrCode = (text: string) => text.startsWith('000201')

/** O QR code do Pix, desenhado na tinta da prancha. A biblioteca só carrega quando ele aparece. */
function PixQr({ code }: { code: string }) {
  const [qr, setQr] = useState<{ size: number; d: string } | null>(null)

  useEffect(() => {
    let alive = true
    void import('qrcode').then(({ default: QRCode }) => {
      const { modules } = QRCode.create(code, { errorCorrectionLevel: 'M' })
      let d = ''
      for (let row = 0; row < modules.size; row++) {
        for (let col = 0; col < modules.size; col++) if (modules.get(row, col)) d += `M${col} ${row}h1v1h-1z`
      }
      if (alive) setQr({ size: modules.size, d })
    })
    return () => {
      alive = false
    }
  }, [code])

  if (!qr) return <span className="support__qr" />
  // Margem de 4 módulos em volta: é o que os leitores precisam pra achar o código.
  return (
    <svg className="support__qr" viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges" aria-hidden="true">
      <rect x="-4" y="-4" width={qr.size + 8} height={qr.size + 8} className="support__qr-paper" />
      <path d={qr.d} className="support__qr-ink" />
    </svg>
  )
}

/** No menu de pranchas o código Pix só é montado quando o jogador pede. */
export function SupportOption() {
  const t = useT()
  const [open, setOpen] = useState(false)
  if (!CAN_DONATE) return null
  return (
    <>
      <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t.support.title}<Icon name="right" size={15} />
      </button>
      {open && <Support />}
    </>
  )
}

export function Support() {
  const t = useT()
  const [copied, setCopied] = useState(false)
  if (!CAN_DONATE) return null

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true))
  }

  const pix =
    PIX &&
    (isBrCode(PIX) ? (
      <span className="support__pix support__pix--code">
        <PixQr code={PIX} />
        <span className="support__pix-how">
          <span className="support__scan">{t.support.scan}</span>
          <button type="button" className="btn btn--quiet pressable" onClick={() => copy(PIX)}>
            {copied ? t.support.codeCopied : t.support.copyCode}
          </button>
        </span>
      </span>
    ) : (
      <span className="support__pix">
        <span>{t.support.pix}</span>
        <code>{PIX}</code>
        <button type="button" className="link" onClick={() => copy(PIX)}>
          {copied ? t.support.copied : t.support.copy}
        </button>
      </span>
    ))
  // O cartão tem o mesmo peso do Pix: uma linha dizendo o que acontece e um botão igual ao dele.
  // Com a chave do Stripe no build, o pagamento abre aqui mesmo; sem ela, o botão leva pra página de fora.
  const link = CARD_HERE ? (
    <span className="support__card">
      <span>{t.support.cardHere}</span>
      <button type="button" className="btn btn--quiet pressable" onClick={() => donateOpen.set(true)}>
        {t.support.link}
      </button>
    </span>
  ) : (
    URL && (
      <span className="support__card">
        <span>{t.support.card}</span>
        <a className="btn btn--quiet pressable" href={URL} target="_blank" rel="noreferrer">
          {t.support.link}
        </a>
      </span>
    )
  )

  return (
    <aside className="support" aria-label={t.support.title}>
      <p>{t.support.lead}</p>
      <div className="support__ways">
        {t.locale === 'pt' ? (
          <>
            {pix}
            {link}
          </>
        ) : (
          <>
            {link}
            {pix}
          </>
        )}
      </div>
    </aside>
  )
}
