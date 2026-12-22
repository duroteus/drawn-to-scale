import { useEffect, useRef } from 'react'
import { CHOICES, CHOICE_IDS, MACHINES, MACHINE_IDS, SPEED, chosen, machineCost, machineOf } from '../engine/pieces.ts'
import type { Machine } from '../engine/pieces.ts'
import type { ChoiceId, Choices, PieceNode, ReqKind } from '../engine/types.ts'
import type { GameLevel } from '../game/levels.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import type { ChoiceText, ChoiceTexts } from '../i18n/types.ts'
import { choose, chooseMachine, game, levelOf } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { datasheetOpen } from '../state/ui.ts'
import { Icon, RequestGlyph } from './Symbol.tsx'

/** As famílias do catálogo, na ordem em que aparecem: a do meio-termo, a de núcleo e a de memória. */
const FAMILIES: Machine['family'][] = ['general', 'compute', 'memory']
const KINDS: ReqKind[] = ['read', 'write', 'static', 'job']
const SPEEDS = Object.keys(SPEED) as (keyof typeof SPEED)[]

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * A máquina de uma peça, no modo avançado: o catálogo inteiro à vista, uma linha por
 * família, com os núcleos, a memória e o preço de cada uma. No ensaio só mostra qual é.
 */
export function MachinePicker({ node, editing }: { node: PieceNode; editing: boolean }) {
  const t = useT()
  const current = machineOf(node).id
  const title = `machine-${node.id}`
  // Máquina que veio comprada na prancha: mostra qual é, sem o catálogo pra escolher.
  if (node.locked) {
    const m = MACHINES[current]
    return (
      <div className="detail__size">
        <h3>{t.machines.pick}</h3>
        <p className="machines__owned">
          <span className="machines__id">{current}</span>
          <span className="num">{t.machines.spec(m.vcpu, m.gb)}</span>
          <span className="num">{t.format.money(machineCost(node.kind, current))}</span>
        </p>
        <p className="detail__meta">{t.machines.locked}</p>
        <DatasheetButton />
      </div>
    )
  }
  return (
    <div className="detail__size">
      <h3 id={title}>{t.machines.pick}</h3>
      <div className="machines" role="radiogroup" aria-labelledby={title}>
        {FAMILIES.map((family) => (
          <div key={family} className="machines__family">
            <span className="machines__name">{t.machines.family[family]}</span>
            <div className="machines__row">
              {MACHINE_IDS.filter((id) => MACHINES[id].family === family).map((id) => {
                const m = MACHINES[id]
                const cost = t.format.money(machineCost(node.kind, id))
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    className="pressable"
                    aria-checked={id === current}
                    aria-label={`${id}: ${t.machines.spec(m.vcpu, m.gb)}, ${cost}`}
                    // Cada coluna é um número de núcleos (1, 2, 4, 8): máquinas equivalentes ficam uma embaixo da outra.
                    style={{ gridColumn: Math.log2(m.vcpu) + 1 }}
                    disabled={!editing}
                    onClick={() => chooseMachine(node.id, id)}
                  >
                    <span className="machines__id">{id}</span>
                    <span className="machines__spec num">{t.machines.short(m.vcpu, m.gb)}</span>
                    <span className="machines__cost num">{cost}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <p className="detail__meta">
        {cap(t.machines.pickKey)}. {t.machines.pickNote}
      </p>
      <DatasheetButton />
    </div>
  )
}

/**
 * Uma escolha da peça que não é de máquina, no modo avançado: como o balanceador distribui, o
 * que o aplicativo faz sem resposta, quem busca a cópia nova do cache. As opções vêm empilhadas,
 * cada uma com o que faz em uma frase. No ensaio só mostra qual está valendo.
 */
export function ChoicePicker<K extends ChoiceId>({ node, what, editing }: { node: PieceNode; what: K; editing: boolean }) {
  const texts: ChoiceTexts = useT()
  const text: ChoiceText<Choices[K]> = texts[what]
  const options: readonly Choices[K][] = CHOICES[what].options
  const current = chosen(node, what)
  const title = `${what}-${node.id}`
  return (
    <div className="detail__size">
      <h3 id={title}>{text.pick}</h3>
      <div className="choices" role="radiogroup" aria-labelledby={title}>
        {options.map((option) => (
          <button key={option} type="button" role="radio" className="pressable" aria-checked={option === current} disabled={!editing} onClick={() => choose(node.id, what, option)}>
            <span className="choices__name">{text.names[option]}</span>
            <span className="choices__does">{text.does[option]}</span>
          </button>
        ))}
      </div>
      <p className="detail__meta">{text.note}</p>
    </div>
  )
}

/** A mesma escolha na ficha técnica: o que a prancha fixa, e o que cada opção faz. */
function ChoiceSection<K extends ChoiceId>({ what, level }: { what: K; level: GameLevel }) {
  const texts: ChoiceTexts = useT()
  const text: ChoiceText<Choices[K]> = texts[what]
  const options: readonly Choices[K][] = CHOICES[what].options
  const facts = text.facts?.(level) ?? []
  const title = `datasheet-${what}`
  return (
    <section className="datasheet__choice" aria-labelledby={title}>
      <h3 id={title}>{text.sheet}</h3>
      {facts.length > 0 && (
        <ul className="datasheet__rules">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      <dl>
        {options.map((option) => (
          <div key={option}>
            <dt>{text.names[option]}</dt>
            <dd>{text.does[option]}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** O botão que abre a ficha técnica. */
export function DatasheetButton() {
  const t = useT()
  return (
    <button type="button" className="link pressable" onClick={() => datasheetOpen.set(true)}>
      {t.machines.sheet.open}
    </button>
  )
}

/**
 * O peso de cada tipo de pedido da prancha: o tamanho (que gasta núcleo) e a memória que ocupa.
 * Onde montar a resposta faz o banco ler mais do que ela pesa, uma coluna a mais diz quanto.
 */
export function PacketTable({ level }: { level: GameLevel }) {
  const t = useT()
  const packets = level.packets
  if (!packets) return null
  const words = wordsOf(t, level).requests
  const { columns, note, scan } = t.machines.packets
  const scans = KINDS.some((kind) => packets[kind]?.scan)
  return (
    <>
      <table className="specs specs--packets">
        <thead>
          <tr>
            <th scope="col">{columns.kind}</th>
            <th scope="col" className="num">
              {columns.size}
            </th>
            <th scope="col" className="num">
              {columns.memory}
            </th>
            {scans && (
              <th scope="col" className="num">
                {columns.scan}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {KINDS.filter((kind) => packets[kind]).map((kind) => (
            <tr key={kind}>
              <th scope="row">
                <RequestGlyph kind={kind} />
                {cap(words[kind].one)}
              </th>
              <td className="num">{t.machines.mb(packets[kind]!.mb)}</td>
              <td className="num">{t.machines.mb(packets[kind]!.mem)}</td>
              {scans && <td className="num">{packets[kind]!.scan ? t.machines.mb(packets[kind]!.scan!) : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="specs__note">
        {note}
        {scans && ` ${scan}`}
      </p>
    </>
  )
}

/**
 * A ficha técnica: as regras da conta, os pacotes da prancha, o catálogo de máquinas e
 * a velocidade de cada peça. É a folha que o jogador consulta pra fazer a conta na mão.
 */
export function Datasheet() {
  const open = useStore(datasheetOpen, (v) => v)
  const level = useStore(game, levelOf)
  const dialog = useRef<HTMLDialogElement>(null)
  const t = useT()
  const sheet = t.machines.sheet

  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      className="index datasheet"
      aria-labelledby="datasheet-title"
      onClose={() => datasheetOpen.set(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) datasheetOpen.set(false)
      }}
    >
      <div className="index__sheet">
        <header className="index__head">
          <div>
            <h2 id="datasheet-title">{sheet.title}</h2>
            <p>{sheet.lead}</p>
          </div>
          <button type="button" className="tool pressable index__close" onClick={() => datasheetOpen.set(false)}>
            <Icon name="close" />
            <span className="sr-only">{sheet.close}</span>
          </button>
        </header>

        <ul className="datasheet__rules">
          {sheet.rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>

        <div className="datasheet__grid">
          <section aria-labelledby="datasheet-catalog">
            <h3 id="datasheet-catalog">{sheet.catalog}</h3>
            <table className="specs">
              <thead>
                <tr>
                  <th scope="col">{sheet.columns.machine}</th>
                  <th scope="col" className="num">
                    {sheet.columns.cores}
                  </th>
                  <th scope="col" className="num">
                    {sheet.columns.memory}
                  </th>
                  <th scope="col" className="num">
                    {sheet.columns.cost}
                  </th>
                </tr>
              </thead>
              {FAMILIES.map((family) => (
                <tbody key={family}>
                  <tr className="specs__group">
                    <th scope="rowgroup" colSpan={4}>
                      {t.machines.family[family]}
                    </th>
                  </tr>
                  {MACHINE_IDS.filter((id) => MACHINES[id].family === family).map((id) => (
                    <tr key={id}>
                      <th scope="row">{id}</th>
                      <td className="num">{MACHINES[id].vcpu}</td>
                      <td className="num">{MACHINES[id].gb} GB</td>
                      <td className="num">{t.format.money(MACHINES[id].cost)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
            <p className="datasheet__note">{sheet.managed}</p>
          </section>

          <div className="datasheet__side">
            <section aria-labelledby="datasheet-speeds">
              <h3 id="datasheet-speeds">{sheet.speeds}</h3>
              <table className="specs">
                <tbody>
                  {SPEEDS.map((key) => (
                    <tr key={key}>
                      <th scope="row">{sheet.speed[key]}</th>
                      <td className="num">{sheet.perSecond(SPEED[key])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {level.packets && (
              <section aria-labelledby="datasheet-packets">
                <h3 id="datasheet-packets">{t.machines.packets.title}</h3>
                <PacketTable level={level} />
              </section>
            )}
          </div>
        </div>

        {CHOICE_IDS.filter((id) => CHOICES[id].open(level)).map((id) => (
          <ChoiceSection key={id} what={id} level={level} />
        ))}
      </div>
    </dialog>
  )
}
