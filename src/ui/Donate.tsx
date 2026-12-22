import { useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/index.ts'
import { CARD_HERE, CheckoutFailure, RETURN_PARAM, donationPaid, openCheckout } from '../online/checkout.ts'
import type { CheckoutError } from '../online/checkout.ts'
import { CURRENCIES, DONATION, currencySign, donationMoney, validAmount } from '../online/donation.ts'
import type { Currency } from '../online/donation.ts'
import { useStore } from '../state/store.ts'
import { donateOpen } from '../state/ui.ts'
import { Confetti } from './Confetti.tsx'
import { Icon } from './Symbol.tsx'
import { Vignette } from './art.tsx'

/**
 * O apoio pelo cartão, sem sair do jogo: escolher o valor, pagar no formulário do Stripe
 * e o agradecimento. A moeda começa pelo idioma (real em português, dólar em inglês) e
 * quem quiser troca.
 *
 * Se o formulário não abrir (bloqueador de anúncios, servidor sem chave), o diálogo diz
 * por quê e, havendo uma página de pagamento de fora (VITE_DONATE_URL), aponta pra ela.
 */

const ELSEWHERE = (import.meta.env.VITE_DONATE_URL as string | undefined)?.trim() || null

type Step =
  | 'amount'
  | 'pay'
  | 'done'
  /** Na volta de um pagamento que saiu da página: perguntando ao servidor se ele terminou. */
  | 'checking'
  | 'unpaid'

/** O id da sessão que veio no endereço, na volta de um pagamento. Sai do endereço ao ser lido. */
function returnedSession(): string | null {
  try {
    const url = new URL(location.href)
    const id = url.searchParams.get(RETURN_PARAM)
    if (!id) return null
    url.searchParams.delete(RETURN_PARAM)
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    return id
  } catch {
    return null
  }
}

/** Lido uma vez, quando a página carrega: voltar de um pagamento já abre o diálogo conferindo. */
const RETURNED = returnedSession()
if (RETURNED) donateOpen.set(true)
let checked = false

export function DonateDialog() {
  return CARD_HERE ? <Dialog /> : null
}

function Dialog() {
  const t = useT()
  const open = useStore(donateOpen, (v) => v)
  const dialog = useRef<HTMLDialogElement>(null)
  const form = useRef<HTMLDivElement>(null)

  const [step, setStep] = useState<Step>(RETURNED ? 'checking' : 'amount')
  /** A moeda escolhida à mão. Sem escolha, ela acompanha o idioma do jogo. */
  const [choice, setChoice] = useState<Currency | null>(null)
  const currency = choice ?? (t.locale === 'pt' ? 'brl' : 'usd')
  /** O botão de valor escolhido. Sem escolha (ou trocando de moeda), vale o do meio. */
  const [preset, setPreset] = useState<number | null>(null)
  /** O que está escrito em "outro valor". Vazio, vale o botão escolhido. */
  const [other, setOther] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<CheckoutError | null>(null)
  /** Muda a cada "tentar de novo", pra abrir o formulário outra vez. */
  const [attempt, setAttempt] = useState(0)

  const range = DONATION[currency]
  const amount = preset != null && range.presets.includes(preset) ? preset : range.presets[1]
  const chosen = other === '' ? amount : Number(other)
  const valid = validAmount(currency, chosen)
  const money = (value: number) => donationMoney(currency, value, t.tag)

  const pickCurrency = (next: Currency) => {
    setChoice(next)
    setPreset(null)
    setOther('')
  }

  /** Vai pra etapa de pagamento (ou tenta abrir o formulário de novo). */
  const pay = () => {
    setError(null)
    setLoading(true)
    setStep('pay')
    setAttempt((n) => n + 1)
  }

  const close = () => {
    donateOpen.set(false)
    // Fechado, o diálogo volta pro começo: o formulário do Stripe sai junto.
    setStep('amount')
    setError(null)
  }

  // Abre e fecha junto com a guarda.
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
      // O foco vai pro botão de continuar, não pro de fechar: é a ação esperada.
      el.querySelector<HTMLButtonElement>('.donate__foot .btn')?.focus()
    }
    if (!open && el.open) el.close()
  }, [open])

  // A volta de um pagamento que precisou sair da página: confere com o servidor antes de agradecer.
  useEffect(() => {
    if (!RETURNED || checked) return
    checked = true
    void donationPaid(RETURNED).then((paid) => setStep(paid ? 'done' : 'unpaid'))
  }, [])

  // Na etapa de pagamento, o formulário do Stripe entra no quadro; saindo dela, ele sai.
  useEffect(() => {
    if (step !== 'pay' || !form.current) return
    let current = true
    const checkout = openCheckout(form.current, { currency, amount: chosen, locale: t.locale }, () => {
      if (current) setStep('done')
    })
    checkout.ready.then(
      () => current && setLoading(false),
      (err: unknown) => {
        if (!current) return
        setError(err instanceof CheckoutFailure ? err.reason : 'failed')
        setLoading(false)
      },
    )
    return () => {
      current = false
      checkout.close()
    }
    // O valor e a moeda não mudam durante o pagamento: pra trocar, volta-se pra etapa anterior.
  }, [step, attempt, currency, chosen, t.locale])

  const title = step === 'pay' ? t.donate.paying(money(chosen)) : step === 'done' ? t.donate.doneTitle : t.donate.title

  return (
    <dialog
      ref={dialog}
      className="index donate"
      aria-labelledby="donate-title"
      onClose={close}
      onClick={(e) => {
        // Com o cartão pela metade, um clique fora não joga o formulário fora.
        if (e.target === e.currentTarget && step !== 'pay') close()
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <h2 id="donate-title">{title}</h2>
          <button type="button" className="tool" onClick={close}>
            <Icon name="close" />
            <span className="sr-only">{t.donate.close}</span>
          </button>
        </header>

        {step === 'amount' && (
          <>
            <p className="donate__lead">{t.donate.lead}</p>
            <div className="donate__pick">
              <div className="lang donate__currency" role="radiogroup" aria-label={t.donate.currency}>
                {CURRENCIES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    role="radio"
                    aria-checked={code === currency}
                    title={t.donate.currencies[code]}
                    onClick={() => pickCurrency(code)}
                  >
                    {currencySign(code, t.tag)}
                    <span className="sr-only"> {t.donate.currencies[code]}</span>
                  </button>
                ))}
              </div>
              <div className="donate__amounts" role="group" aria-label={t.donate.amounts}>
                {range.presets.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="btn btn--quiet pressable donate__amount"
                    aria-pressed={other === '' && amount === value}
                    onClick={() => {
                      setPreset(value)
                      setOther('')
                    }}
                  >
                    {money(value)}
                  </button>
                ))}
              </div>
              <label className="donate__other">
                <span>{t.donate.other}</span>
                <span className="donate__field">
                  <span aria-hidden="true">{currencySign(currency, t.tag)}</span>
                  <input
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={5}
                    value={other}
                    aria-invalid={!valid}
                    aria-describedby="donate-range"
                    // Só algarismos: o valor é inteiro, sem centavos.
                    onChange={(e) => setOther(e.target.value.replace(/\D/g, '').replace(/^0+/, ''))}
                  />
                </span>
              </label>
            </div>
            <p id="donate-range" className={`donate__range${valid ? '' : ' is-off'}`}>
              {t.donate.range(money(range.min), money(range.max))}
            </p>
            <footer className="donate__foot">
              <button type="button" className="btn btn--main pressable" disabled={!valid} onClick={pay}>
                {t.donate.next(valid ? money(chosen) : `${currencySign(currency, t.tag)} …`)}
              </button>
            </footer>
          </>
        )}

        {step === 'pay' && (
          <>
            <p className="donate__bar">
              <button type="button" className="link" onClick={() => setStep('amount')}>
                {t.donate.change}
              </button>
            </p>
            {loading && (
              <div className="donate__state">
                <Vignette kind="loading" width={150} />
                <p className="donate__wait" role="status">
                  {t.donate.opening}
                </p>
              </div>
            )}
            {error && (
              <div className="donate__error donate__state" role="alert">
                <Vignette kind="error" width={150} />
                <p>{t.donate.errors[error]}</p>
                <p className="donate__ways">
                  {error !== 'off' && (
                    <button type="button" className="btn btn--quiet pressable" onClick={pay}>
                      {t.donate.retry}
                    </button>
                  )}
                  {ELSEWHERE && (
                    <a className="link" href={ELSEWHERE} target="_blank" rel="noreferrer">
                      {t.donate.elsewhere}
                    </a>
                  )}
                </p>
              </div>
            )}
            {/* O quadro do Stripe. Fica na página desde o começo da etapa: é nele que o formulário é montado. */}
            <div ref={form} className="donate__form" hidden={loading || error != null} />
          </>
        )}

        {step === 'checking' && (
          <p className="donate__wait" role="status">
            {t.donate.checking}
          </p>
        )}

        {step === 'done' && (
          <>
            {/* Doação confirmada: confete pela tela. Só aqui, porque só o cartão confirma o pagamento. */}
            <Confetti />
            <p className="donate__thanks">{t.donate.done}</p>
            <footer className="donate__foot">
              <button type="button" className="btn btn--main pressable" onClick={close}>
                {t.donate.close}
              </button>
            </footer>
          </>
        )}

        {step === 'unpaid' && (
          <>
            <p className="donate__thanks">{t.donate.unpaid}</p>
            <footer className="donate__foot">
              <button type="button" className="btn btn--quiet pressable" onClick={() => setStep('amount')}>
                {t.donate.retry}
              </button>
            </footer>
          </>
        )}
      </div>
    </dialog>
  )
}
