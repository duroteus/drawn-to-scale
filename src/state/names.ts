import { allowMask } from '../i18n/provider.ts'
import { game, levelOf } from './game.ts'

/** A máscara de nomes dos provedores acompanha a prancha aberta: só vale no modo avançado. */
export function followNames(): void {
  const apply = () => allowMask(levelOf(game.get()).kind === 'advanced')
  apply()
  game.subscribe(apply)
}
