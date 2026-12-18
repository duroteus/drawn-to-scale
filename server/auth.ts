import { createClerkClient } from '@clerk/backend'
import type { ClerkClient } from '@clerk/backend'

/**
 * Quem está pedindo. O navegador manda o token de sessão do Clerk no cabeçalho
 * Authorization, e o Clerk confere a assinatura. Nada do que o jogador manda no corpo
 * do pedido decide quem ele é.
 *
 * Só no desenvolvimento, com DEV_AUTH=1 e fora da Vercel, dá pra dizer quem é pelo
 * cabeçalho `x-dev-user`: assim o jogo e os testes rodam sem uma conta no Clerk.
 */
const DEV = process.env.DEV_AUTH === '1' && !process.env.VERCEL

/** De onde o jogo pode chamar a API (proteção contra pedidos forjados de outros sites). */
const ORIGINS = (process.env.APP_ORIGINS ?? 'https://www.drawntoscale.dev,https://drawntoscale.dev,https://drawn-to-scale.vercel.app')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

let client: ClerkClient | null = null

function clerk(): ClerkClient {
  client ??= createClerkClient({
    secretKey: process.env.CLERK_SECRET_KEY,
    publishableKey: process.env.CLERK_PUBLISHABLE_KEY ?? process.env.VITE_CLERK_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  })
  return client
}

/** O id de quem fez o pedido, ou `null` se ninguém entrou. */
export async function whoIs(req: Request): Promise<string | null> {
  if (DEV) {
    const id = req.headers.get('x-dev-user')?.trim()
    return id ? id.slice(0, 64) : null
  }
  if (!process.env.CLERK_SECRET_KEY) return null
  const state = await clerk().authenticateRequest(req, { authorizedParties: ORIGINS })
  if (!state.isAuthenticated) return null
  return state.toAuth()?.userId ?? null
}

/** O nome e a foto que o GitHub ou o Google mandaram pro Clerk. Só pra mostrar na galeria. */
export async function profileOf(userId: string): Promise<{ name: string; avatar_url: string | null }> {
  if (DEV) return { name: userId.slice(0, 60), avatar_url: null }
  const user = await clerk().users.getUser(userId)
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const email = user.primaryEmailAddress?.emailAddress
  const name = text(user.fullName) ?? text(user.username) ?? text(user.firstName) ?? text(email?.split('@')[0]) ?? 'Anônimo'
  const avatar = text(user.imageUrl)
  return { name: name.slice(0, 60), avatar_url: avatar && avatar.length <= 500 && avatar.startsWith('https://') ? avatar : null }
}
