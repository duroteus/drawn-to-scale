import type { PieceKind } from '../engine/types.ts'
import { createStore } from '../state/store.ts'
import type { Locale } from './detect.ts'
import type { PieceText } from './types.ts'

/**
 * A máscara de nomes: as peças do jogo com o nome que cada serviço tem num provedor de
 * nuvem. Só o nome muda. O desenho, as regras e os números são os mesmos, e os textos das
 * pranchas continuam falando do conceito ("o servidor", "a fila").
 *
 * Os nomes saem da tabela de equivalências do Google Cloud (AWS, Azure e Google lado a lado),
 * conferida em dezembro de 2026. Duas escolhas fora dela: o cache da Azure leva o nome novo
 * (o Azure Cache for Redis está sendo aposentado em favor do Azure Managed Redis), e o
 * limitador é o firewall de aplicação de cada um, que é onde se limita pedido por endereço.
 * Worker, disjuntor e parceiro não são um serviço de prateleira: ficam com o nome do jogo.
 *
 * A máscara só vale no modo avançado. Nas pranchas do projeto e nas entrevistas a pessoa
 * ainda está aprendendo o que cada peça faz, e lá os nomes são sempre os do jogo.
 */
export const PROVIDERS = ['aws', 'gcp', 'azure'] as const
export type Provider = (typeof PROVIDERS)[number]

export const PROVIDER_NAME: Record<Provider, string> = { aws: 'AWS', gcp: 'Google Cloud', azure: 'Azure' }
/** Na caixa de escolha, onde o espaço é pouco. */
export const PROVIDER_SHORT: Record<Provider, string> = { aws: 'AWS', gcp: 'GCP', azure: 'Azure' }

type Text = string | Record<Locale, string>

interface Alias {
  /** Nome curto, embaixo da peça: "EC2", e daí "EC2 A". */
  label: Text
  /** Nome por extenso, na lista de peças: "Amazon EC2". */
  name: Text
  /** O nome curto já traz a palavra do jogo ("Réplica RDS"): numa frase, não se repete. */
  whole?: true
}

const replica = (of: string): Alias => ({
  label: { pt: `Réplica ${of}`, en: `${of} replica` },
  name: { pt: `Réplica de leitura do ${of}`, en: `${of} read replica` },
  whole: true,
})

export const ALIASES: Record<Provider, Partial<Record<PieceKind, Alias>>> = {
  aws: {
    cdn: { label: 'CloudFront', name: 'Amazon CloudFront' },
    lb: { label: 'ELB', name: 'Elastic Load Balancing' },
    server: { label: 'EC2', name: 'Amazon EC2' },
    cache: { label: 'ElastiCache', name: 'Amazon ElastiCache' },
    db: { label: 'RDS', name: 'Amazon RDS' },
    replica: replica('RDS'),
    queue: { label: 'SQS', name: 'Amazon SQS' },
    limiter: { label: 'WAF', name: 'AWS WAF' },
  },
  gcp: {
    cdn: { label: 'Cloud CDN', name: 'Cloud CDN' },
    lb: { label: 'Load Balancing', name: 'Cloud Load Balancing' },
    server: { label: 'Compute Engine', name: 'Compute Engine' },
    cache: { label: 'Memorystore', name: 'Memorystore' },
    db: { label: 'Cloud SQL', name: 'Cloud SQL' },
    replica: replica('Cloud SQL'),
    queue: { label: 'Cloud Tasks', name: 'Cloud Tasks' },
    limiter: { label: 'Cloud Armor', name: 'Google Cloud Armor' },
  },
  azure: {
    cdn: { label: 'Front Door', name: 'Azure Front Door' },
    lb: { label: 'Load Balancer', name: 'Azure Load Balancer' },
    server: { label: 'Azure VM', name: 'Azure Virtual Machines' },
    cache: { label: 'Managed Redis', name: 'Azure Managed Redis' },
    db: { label: 'Azure SQL', name: 'Azure SQL Database' },
    replica: replica('Azure SQL'),
    queue: { label: 'Service Bus', name: 'Azure Service Bus' },
    limiter: { label: 'Azure WAF', name: 'Azure WAF' },
  },
}

const KEY = 'prancheta:provider'
const known = (v: unknown): Provider | null => PROVIDERS.find((p) => p === v) ?? null

function saved(): Provider | null {
  try {
    return known(localStorage.getItem(KEY))
  } catch {
    // Sem armazenamento (ou fora do navegador): os nomes do jogo.
    return null
  }
}

/** O provedor que o jogador escolheu, ou `null` pros nomes do próprio jogo. Fica lembrado neste navegador. */
export const chosenProvider = createStore<Provider | null>(saved())

/** A folha aberta aceita a máscara? Quem diz é o jogo, a cada troca de prancha (`allowMask`). */
let allowed = false

/** O provedor que está valendo agora: o escolhido, se a folha aberta aceita a máscara. */
export const provider = createStore<Provider | null>(null)

const apply = () => provider.set(allowed ? chosenProvider.get() : null)

export function allowMask(on: boolean): void {
  allowed = on
  apply()
}

export function setProvider(next: Provider | null): void {
  chosenProvider.set(next)
  apply()
  try {
    if (next) localStorage.setItem(KEY, next)
    else localStorage.removeItem(KEY)
  } catch {
    // Sem armazenamento: vale só nesta visita.
  }
}

const say = (text: Text, locale: Locale) => (typeof text === 'string' ? text : text[locale])

/** O nome que a peça tem no provedor escolhido, ou `null` se ela fica com o nome do jogo. */
export function aliasOf(kind: PieceKind, locale: Locale): { label: string; name: string; whole: boolean } | null {
  const chosen = provider.get()
  const alias = chosen && ALIASES[chosen][kind]
  return alias ? { label: say(alias.label, locale), name: say(alias.name, locale), whole: alias.whole === true } : null
}

/** As peças de um idioma, com o nome trocado na hora da leitura: quem lê não precisa saber da máscara. */
export function masked(plain: Record<PieceKind, PieceText>, locale: Locale): Record<PieceKind, PieceText> {
  const out = {} as Record<PieceKind, PieceText>
  for (const kind of Object.keys(plain) as PieceKind[]) {
    const text = plain[kind]
    out[kind] = {
      ...text,
      get label() {
        return aliasOf(kind, locale)?.label ?? text.label
      },
      get name() {
        return aliasOf(kind, locale)?.name ?? text.name
      },
    }
  }
  return out
}
