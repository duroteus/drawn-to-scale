import { useT } from '../i18n/index.ts'
import { LINKEDIN, REPO } from '../links.ts'
import { InstallButton } from './Install.tsx'
import { GitHubMark, LinkedInMark } from './Marks.tsx'
import { ShareButton } from './Share.tsx'

/**
 * Instalar e compartilhar o jogo, e os dois endereços de fora, no carimbo da prancha (onde um projeto diz de quem é):
 * o código do jogo e o perfil de quem fez. São as marcas dos dois sites, na tinta da folha.
 */
export function Social() {
  const t = useT()
  return (
    <div className="social">
      <InstallButton />
      <ShareButton text={t.share.game} compact />
      <a className="social__link pressable" href={REPO} target="_blank" rel="noreferrer" title={t.block.github}>
        <GitHubMark size={15} />
        <span className="sr-only">{t.block.github}</span>
      </a>
      <a className="social__link pressable" href={LINKEDIN} target="_blank" rel="noreferrer" title={t.block.linkedin}>
        <LinkedInMark size={14} />
        <span className="sr-only">{t.block.linkedin}</span>
      </a>
    </div>
  )
}
