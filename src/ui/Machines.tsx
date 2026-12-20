import { useEffect, useRef } from 'react'
import { BALANCES, MACHINES, MACHINE_IDS, SPEED, balanceOf, machineCost, machineOf } from '../engine/pieces.ts'
import type { Machine } from '../engine/pieces.ts'
import type { PieceNode, ReqKind } from '../engine/types.ts'
import type { GameLevel } from '../game/levels.ts'
import { useT, wordsOf } from '../i18n/index.ts'
import { chooseBalance, chooseMachine, game, levelOf } from '../state/game.ts'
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
 * Como o balanceador distribui os pedidos, no modo avançado: os três algoritmos, cada um
 * com o que faz em uma frase. No ensaio só mostra qual está valendo.
 */
export function BalancePicker({ node, editing }: { node: PieceNode; editing: boolean }) {
  const t = useT()
  const current = balanceOf(node)
  const title = `balance-${node.id}`
  return (
    <div className="detail__size">
      <h3 id={title}>{t.balance.pick}</h3>
      <div className="balances" role="radiogroup" aria-labelledby={title}>
        {BALANCES.map((id) => (
          <button key={id} type="button" role="radio" className="pressable" aria-checked={id === current} disabled={!editing} onClick={() => chooseBalance(node.id, id)}>
            <span className="balances__name">{t.balance.names[id]}</span>
            <span className="balances__does">{t.balance.does[id]}</span>
          </button>
        ))}
      </div>
      <p className="detail__meta">{t.balance.note}</p>
    </div>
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

/** O peso de cada tipo de pedido da prancha: o tamanho (que gasta núcleo) e a memória que ocupa. */
export function PacketTable({ level }: { level: GameLevel }) {
  const t = useT()
  const packets = level.packets
  if (!packets) return null
  const words = wordsOf(t, level).requests
  const { columns } = t.machines.packets
  return (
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
          </tr>
        ))}
      </tbody>
    </table>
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
                <p className="datasheet__note">{t.machines.packets.note}</p>
              </section>
            )}
          </div>
        </div>

        <section className="datasheet__balance" aria-labelledby="datasheet-balance">
          <h3 id="datasheet-balance">{t.balance.sheet}</h3>
          <dl>
            {BALANCES.map((id) => (
              <div key={id}>
                <dt>{t.balance.names[id]}</dt>
                <dd>{t.balance.does[id]}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </dialog>
  )
}
