/**
 * Os endereços pra compartilhar. Sem tela nem rede: só monta os links.
 *
 * - LinkedIn: a página de publicar só recebe o link, não deixa preencher o texto do post.
 * - WhatsApp: recebe a mensagem inteira, com o link no fim.
 */
export function linkedinUrl(url: string): string {
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`
}

/**
 * O LinkedIn já com a caixa de publicar aberta e a frase escrita (o link vai dentro dela,
 * e o LinkedIn monta a prévia a partir dele). Este endereço não é documentado pelo
 * LinkedIn: se um dia ele parar de preencher o texto, a frase continua copiada pra colar.
 */
export function linkedinPostUrl(message: string): string {
  return `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(message)}`
}

export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}

/** A frase com o link no fim: é o que vai pro WhatsApp e pra área de transferência. */
export function withLink(text: string, url: string): string {
  return `${text} ${url}`
}

/**
 * Usa o menu de compartilhar do sistema? Só no celular e no tablet (toque como ponteiro
 * principal), onde ele lista os apps instalados. No computador, o do Windows ou do Mac
 * mostra pouca coisa: lá vale o menu do jogo.
 */
export function nativeShare(nav: { share?: unknown }, coarse: boolean): boolean {
  return coarse && typeof nav.share === 'function'
}
