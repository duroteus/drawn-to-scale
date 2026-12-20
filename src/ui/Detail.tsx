import { addedCount, resolveWire } from '../engine/design.ts'
import { DEFAULT_MACHINE, SIZES, SPECS, canResize, costAt, machineCost, machineOf, memoryOf, sizeOf, specOf, usesMachine } from '../engine/pieces.ts'
import type { PieceSpec } from '../engine/pieces.ts'
import type { Level, PieceKind, PieceNode } from '../engine/types.ts'
import { useT } from '../i18n/index.ts'
import { connect, designOf, disconnect, game, levelOf, removeSelected, resize } from '../state/game.ts'
import { useStore } from '../state/store.ts'
import { Model } from './art.tsx'
import { BalancePicker, MachinePicker } from './Machines.tsx'

/**
 * O que a peça faz e o que vale saber dela, com os números do tamanho em que ela está.
 * No modo avançado, a peça que roda numa máquina mostra os números da máquina (`on`).
 */
function About({ kind, spec, on }: { kind: PieceKind; spec: PieceSpec; on?: { node: Pick<PieceNode, 'machine'>; packets: NonNullable<Level['packets']> } }) {
  const t = useT()
  const info = t.pieces[kind]
  const facts = on ? t.machines.facts(kind, machineOf(on.node), on.packets) : info.facts(spec)
  return (
    <>
      <p>{info.does}</p>
      {facts.length > 0 && (
        <ul className="detail__facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * O tamanho da máquina: as três opções lado a lado, com as vagas e o preço de cada uma,
 * pra comparar antes de escolher. No ensaio só mostra o tamanho, sem deixar trocar.
 */
function SizePicker({ node, editing }: { node: PieceNode; editing: boolean }) {
  const t = useT()
  const current = sizeOf(node)
  const title = `size-${node.id}`
  return (
    <div className="detail__size">
      <h3 id={title}>{t.detail.size}</h3>
      <div className="sizes" role="radiogroup" aria-labelledby={title}>
        {SIZES.map((size) => {
          const spec = specOf({ kind: node.kind, size })
          return (
            <button
              key={size}
              type="button"
              role="radio"
              className="pressable"
              aria-checked={size === current}
              disabled={!editing}
              onClick={() => resize(node.id, size)}
            >
              <span className="sizes__letter">{t.sizes[size].letter}</span>
              <span className="sizes__slots">{t.detail.sizeSlots(spec.slots)}</span>
              <span className="sizes__cost num">{t.format.money(spec.cost)}</span>
            </button>
          )
        })}
      </div>
      <p className="detail__meta">{t.detail.sizeNote}</p>
    </div>
  )
}

/** A descrição de um tipo de peça, enquanto o cursor está sobre ela na lista. */
export function KindDetail({ kind }: { kind: PieceKind }) {
  const level = useStore(game, levelOf)
  const design = useStore(game, designOf)
  const left = (level.inventory[kind] ?? 0) - addedCount(design, kind)
  // Modo avançado: o preço e os números dependem da máquina; aqui vão os da menor.
  const onMachine = level.packets !== undefined && usesMachine(kind)
  const t = useT()
  return (
    <section className="detail">
      <h2 className="detail__title">
        <Model kind={kind} size={52} />
        {t.pieces[kind].name}
      </h2>
      <About kind={kind} spec={SPECS[kind]} on={onMachine ? { node: {}, packets: level.packets! } : undefined} />
      <p className="detail__meta">
        {onMachine
          ? t.machines.stock(t.format.money(machineCost(kind, DEFAULT_MACHINE)), left)
          : t.detail.stock(t.format.money(SPECS[kind].cost), left)}
      </p>
      {level.resize && canResize(kind) && (
        <p className="detail__meta">{t.detail.sizes(SIZES.map((size) => `${t.sizes[size].letter} ${t.format.money(costAt(kind, size))}`))}</p>
      )}
    </section>
  )
}

/** A peça selecionada: o que ela faz, com quem está ligada e com quem pode se ligar. */
export function PieceDetail({ id }: { id: string }) {
  const design = useStore(game, designOf)
  const editing = useStore(game, (s) => s.mode === 'edit')
  const result = useStore(game, (s) => (s.mode === 'play' && s.revealed ? s.result : null))
  const resizable = useStore(game, (s) => levelOf(s).resize === true)
  const packets = useStore(game, (s) => levelOf(s).packets)
  const t = useT()
  const index = design.nodes.findIndex((n) => n.id === id)
  const node = design.nodes[index]
  if (!node) return null

  const name = (other: string) => {
    const piece = design.nodes.find((n) => n.id === other)
    return piece ? t.pieceName(piece) : other
  }
  const wires = design.wires.filter((w) => w.from === id || w.to === id)
  const linked = new Set(wires.map((w) => (w.from === id ? w.to : w.from)))
  const options = editing
    ? design.nodes.filter((n) => n.id !== id && !linked.has(n.id) && resolveWire(design, id, n.id).ok)
    : []
  const stats = result ? result.stats[index] : null
  const onMachine = packets !== undefined && usesMachine(node.kind)
  const looked = stats ? stats.hits + stats.misses : 0

  return (
    <section className="detail">
      <h2 className="detail__title">
        <Model kind={node.kind} size={52} />
        {t.pieceName(node)}
      </h2>
      <About kind={node.kind} spec={specOf(node, packets)} on={onMachine ? { node, packets: packets! } : undefined} />
      {resizable && canResize(node.kind) && <SizePicker node={node} editing={editing} />}
      {onMachine && <MachinePicker node={node} editing={editing} />}
      {packets !== undefined && node.kind === 'lb' && <BalancePicker node={node} editing={editing} />}

      {stats && (
        <dl className="detail__stats">
          <div>
            <dt>{node.kind === 'client' ? t.detail.made : t.detail.received}</dt>
            <dd className="num">{stats.received}</dd>
          </div>
          {stats.rejected > 0 && (
            <div className="is-bad">
              <dt>{t.detail.refused}</dt>
              <dd className="num">{stats.rejected}</dd>
            </div>
          )}
          {stats.lost > 0 && (
            <div className="is-bad">
              <dt>{t.detail.lost}</dt>
              <dd className="num">{stats.lost}</dd>
            </div>
          )}
          {looked > 0 && (
            <div>
              <dt>{t.detail.answered}</dt>
              <dd className="num">{Math.round((stats.hits / looked) * 100)}%</dd>
            </div>
          )}
          {stats.peakQueue > 0 && (
            <div>
              <dt>{t.detail.longestLine}</dt>
              <dd className="num">{stats.peakQueue}</dd>
            </div>
          )}
          {onMachine && stats.peakMem > 0 && (
            <div className={stats.peakMem >= memoryOf(machineOf(node)) * 0.95 ? 'is-bad' : undefined}>
              <dt>{t.machines.peakMemory}</dt>
              <dd className="num">{t.machines.memoryOf(stats.peakMem, memoryOf(machineOf(node)))}</dd>
            </div>
          )}
        </dl>
      )}

      {(wires.length > 0 || options.length > 0) && (
        <div className="detail__wires">
          <h3>{t.detail.wires}</h3>
          <ul>
            {wires.map((w) => (
              <li key={w.id}>
                <span>{w.from === id ? t.detail.sendsTo(name(w.to)) : t.detail.receivesFrom(name(w.from))}</span>
                {editing && (
                  <button type="button" className="link" onClick={() => disconnect(w.id)}>
                    {t.detail.disconnect}
                  </button>
                )}
              </li>
            ))}
            {options.map((n) => (
              <li key={n.id}>
                <button type="button" className="link" onClick={() => connect(id, n.id)}>
                  {t.detail.connectTo(t.pieceName(n))}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing &&
        (node.fixed ? (
          <p className="detail__meta">{t.detail.fixed}</p>
        ) : (
          <button type="button" className="btn btn--quiet pressable" onClick={removeSelected}>
            {t.detail.remove}
          </button>
        ))}
    </section>
  )
}
