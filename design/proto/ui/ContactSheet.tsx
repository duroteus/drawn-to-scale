import { KIND_ORDER } from '../../../src/game/catalog.ts'
import { useT } from '../../../src/i18n/index.ts'
import { useProtoText } from '../text.ts'
import { ArtDefs, Hero, Model } from './art.tsx'

const SIZES = [40, 68, 88]

/**
 * Folha de contato: todas as ilustrações lado a lado, nos tamanhos em que aparecem,
 * sobre o papel e sobre branco. Serve pra conferir se a família tem o mesmo peso de
 * traço, a mesma luz e se cada uma se reconhece no menor tamanho. Abre com ?arte.
 */
export function ContactSheet() {
  const t = useT()
  const { contact } = useProtoText()
  return (
    <div className="contact">
      <ArtDefs />
      <h1>{contact.title}</h1>
      <p>{contact.lead}</p>

      <h2>{contact.onPaper}</h2>
      <div className="contact__grid">
        {KIND_ORDER.map((kind) => (
          <div key={kind} className="contact__cell contact__cell--paper">
            <span className="contact__name">{t.pieces[kind].label}</span>
            <div className="contact__row">
              {SIZES.map((size) => (
                <Model key={size} kind={kind} size={size} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <h2>{contact.onWhite}</h2>
      <div className="contact__grid">
        {KIND_ORDER.map((kind) => (
          <div key={kind} className="contact__cell contact__cell--white">
            <span className="contact__name">{t.pieces[kind].label}</span>
            <div className="contact__row">
              {SIZES.map((size) => (
                <Model key={size} kind={kind} size={size} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <h2>{contact.hero}</h2>
      <div className="contact__heroes">
        <div className="contact__cell--paper">
          <Hero width={240} />
        </div>
        <div className="contact__cell--paper">
          <Hero width={420} />
        </div>
        <div className="contact__cell--white">
          <Hero width={240} />
        </div>
      </div>
    </div>
  )
}
