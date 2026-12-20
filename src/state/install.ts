import { createStore } from './store.ts'

/**
 * Instalar o jogo como app (PWA).
 *
 * No Chrome, Edge e nos navegadores do Android, o próprio navegador oferece a instalação:
 * ele avisa com o evento `beforeinstallprompt`, que é guardado aqui pra o botão "Instalar"
 * abrir a janela dele na hora que a pessoa quiser.
 *
 * No iPhone e no iPad não existe esse evento: lá se instala pelo menu Compartilhar →
 * Adicionar à Tela de Início. O botão então mostra esse caminho.
 *
 * Em qualquer outro caso (Firefox no computador, ou o jogo já aberto como app), o botão
 * não aparece.
 */

/** O evento do Chrome. Não está nos tipos do DOM porque não é padrão. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Como dá pra instalar aqui: pela janela do navegador, pelo caminho do iOS, ou não dá. */
export type InstallWay = 'prompt' | 'ios' | null

/** Pelo navegador, sem olhar o evento: é um iPhone ou iPad? (iPadOS se apresenta como Mac com toque.) */
export function isIos(userAgent: string, platform: string, touchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1)
}

/** Como mostrar o botão, dado o que se sabe do navegador. */
export function installWay(opts: { standalone: boolean; prompt: boolean; ios: boolean }): InstallWay {
  if (opts.standalone) return null
  if (opts.prompt) return 'prompt'
  return opts.ios ? 'ios' : null
}

let saved: InstallPrompt | null = null

function standalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

function current(): InstallWay {
  return installWay({ standalone: standalone(), prompt: saved !== null, ios: isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints) })
}

export const install = createStore<InstallWay>(typeof window === 'undefined' ? null : current())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Sem isto, o Chrome mostra a barra dele por conta própria. Quem decide a hora é o botão.
    event.preventDefault()
    saved = event as InstallPrompt
    install.set(current())
  })
  window.addEventListener('appinstalled', () => {
    saved = null
    install.set(null)
  })
}

/** Abre a janela de instalação do navegador. Instalado ou recusado, o evento não serve mais. */
export async function promptInstall(): Promise<void> {
  const event = saved
  if (!event) return
  saved = null
  await event.prompt()
  const { outcome } = await event.userChoice
  install.set(outcome === 'accepted' ? null : current())
}
