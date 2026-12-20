// /api/auth/logout: o login mora em server/auth.ts (empacotado em ../_lib/server.js).
import { handle } from '../_lib/server.js'

export default { fetch: handle }
