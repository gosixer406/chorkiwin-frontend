// Casino games open in this same window (no new tab): the game tile shows a
// loader while the backend makes the launch URL, then the window moves on to
// the provider. The player comes back with the browser's Back button or the
// provider's exit (public/game-return.html), which loads the site again.
//
//   * Before leaving, a marker is saved. When the site shows again with that
//     marker set, the game is over: the game session is closed and the wallet
//     refreshed (what the old tab watcher did when the game tab closed).
//   * While the player is on the game the site is "away on a game", so the
//     5-minute away sign-out does not end the player's session.
import { api } from '@/lib/api'
import { normalizeGame } from '@/lib/games'
import { leaveForGame, markSeen, returnFromGame } from '@/lib/away-logout'
import { requestAccountRefresh } from '@/lib/refresh-account'

const CASINO_ACTIVE_KEY = 'velki_casino_game_active'
// Read by public/game-return.html: where the provider's exit button lands.
const CASINO_RETURN_PATH_KEY = 'velki_casino_return_path'
export const OPEN_GAME_PREFIX = '/open-game/'

/** `/open-game/<platform>/<game uid>?name=<game name>` (old links still work). */
export function openGamePath({ uid, name = 'Game', platform = 1 }) {
    return `${OPEN_GAME_PREFIX}${platform}/${encodeURIComponent(uid)}?name=${encodeURIComponent(name || 'Game')}`
}

// Reference catalogue tiles carry a placeholder id: find the live game by name.
export async function resolveGameUid({ uid, name }) {
    if (!String(uid).startsWith('reference:')) return uid
    const response = await api.get(`/api/9w/hall/games?search=${encodeURIComponent(name)}&limit=20`)
    const matches = (response.data || []).map(normalizeGame)
    const game = matches.find((candidate) => candidate.name.trim().toLowerCase() === String(name).trim().toLowerCase()) || matches[0]
    if (!game) throw new Error('This provider game is temporarily unavailable.')
    return game.uid
}

/** Leave the site for the provider's game, in this window. */
export function enterCasinoGame(gameUrl) {
    try {
        localStorage.setItem(CASINO_ACTIVE_KEY, String(Date.now()))
        localStorage.setItem(CASINO_RETURN_PATH_KEY, `${window.location.pathname}${window.location.search}${window.location.hash}`)
    } catch { /* storage unavailable: the wallet poll still catches up */ }
    leaveForGame()
    window.location.assign(gameUrl)
}

/**
 * The site is on screen again after a casino game: close the game session and
 * refresh the wallet. Returns true when there was a game to finish.
 */
export function finishCasinoGameOnReturn() {
    if (window.location.pathname.startsWith(OPEN_GAME_PREFIX)) return false
    let active
    try {
        active = !!localStorage.getItem(CASINO_ACTIVE_KEY)
        if (active) localStorage.removeItem(CASINO_ACTIVE_KEY)
    } catch { return false }
    if (!active) return false
    returnFromGame({ force: true })
    markSeen()
    api.post('/api/9w/close', {}).catch(() => {})
    requestAccountRefresh()
    return true
}
