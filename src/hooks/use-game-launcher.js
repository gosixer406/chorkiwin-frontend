import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { api } from '@/lib/api'
import { preconnectGameOrigins, rememberGameOrigin, validatedGameLaunchUrl } from '@/lib/game-launch-url'
import { beginEmbeddedGame, cancelEmbeddedGame, openEmbeddedGame } from '@/lib/game-session-events'
import { beginExchangeLaunch, endExchangeOnReturn, rememberExchangeReturnPath, rememberExchangeWallet, requestAccountRefresh, waitForExchangeRelaunch } from '@/lib/refresh-account'
import { leaveForGame, returnFromGame } from '@/lib/away-logout'
import { enterCasinoGame, resolveGameUid } from '@/lib/casino-game-tab'

// Every game list uses this hook; warm the provider hosts once per page load.
preconnectGameOrigins()

// If the browser never leaves (navigation cancelled), let the tile be used again.
const LEAVE_TIMEOUT_MS = 20_000

function platformCode() {
    return window.matchMedia('(max-width: 768px)').matches ? 2 : 1
}

export default function useGameLauncher() {
    const navigate = useNavigate()
    const location = useLocation()
    const { isLoggedIn, user } = useSelector((state) => state.auth)
    const [launchingId, setLaunchingId] = useState('')
    const [error, setError] = useState('')
    const launchInFlight = useRef(false)

    const requireLogin = () => {
        if (isLoggedIn) return true
        navigate('/login', { state: { returnTo: `${location.pathname}${location.search}` } })
        return false
    }

    // The loader stays on the tile until the provider page replaces the site.
    const holdLoaderWhileLeaving = () => {
        window.setTimeout(() => {
            launchInFlight.current = false
            setLaunchingId('')
        }, LEAVE_TIMEOUT_MS)
    }

    /**
     * Casino (sameWindow) and 9 Wickets (topLevel) open in this same window:
     * the tile shows a loader while the launch request runs, then the window
     * moves on to the provider. Other sportsbooks open in the on-site frame.
     */
    const runLaunch = async (id, path, body, { collectOnReturn = false, topLevel = false, sameWindow = false, title = 'Game' } = {}) => {
        if (!requireLogin()) return
        // React state is not synchronous, so a fast double tap could submit two
        // launches before the button became disabled. The second provider
        // session invalidates the first one and produces the "login again"
        // screen. A ref closes that gap immediately.
        if (launchInFlight.current) return
        launchInFlight.current = true

        setError('')
        setLaunchingId(id)
        const leavesSite = topLevel || sameWindow
        const embeddedToken = leavesSite ? '' : beginEmbeddedGame({ title })
        let leaving = false

        try {
            if (topLevel) {
                rememberExchangeReturnPath(body.return_path)
                await waitForExchangeRelaunch()
            }
            const requestBody = { platform: platformCode(), language: 'en', ...body }
            if (sameWindow) requestBody.game_uid = await resolveGameUid({ uid: body.game_uid, name: title })
            const response = await api.post(path, requestBody)
            if (topLevel) {
                // This page is still on screen until the provider page loads:
                // that is the launch, not the player coming back.
                beginExchangeLaunch()
            }
            // The provider transfer has already committed when this response
            // arrives. Keep the recovery marker even if its URL is unusable.
            if (collectOnReturn && response.data?.transfer_id) rememberExchangeWallet(user?.wallet, response.data.transfer_id, window)
            const gameUrl = validatedGameLaunchUrl(response.data?.game_url)
            rememberGameOrigin(gameUrl)

            if (sameWindow) {
                leaving = true
                enterCasinoGame(gameUrl)
            } else if (topLevel) {
                leaving = true
                leaveForGame()
                window.location.assign(gameUrl)
            } else {
                openEmbeddedGame({ url: gameUrl, title, token: embeddedToken })
            }
        } catch (launchError) {
            // The backend can report a committed transfer without a launch URL.
            // Bring that balance straight back, since the player never left.
            if (collectOnReturn && launchError.payload?.errors?.funds_transferred) {
                rememberExchangeWallet(user?.wallet, launchError.payload?.errors?.transfer_id, window)
            }
            if (topLevel) {
                endExchangeOnReturn()
                returnFromGame({ force: true })
                requestAccountRefresh()
            }
            if (embeddedToken) cancelEmbeddedGame(embeddedToken)
            setError(launchError.message || 'Unable to launch this game right now.')
        } finally {
            if (leaving) {
                holdLoaderWhileLeaving()
            } else {
                launchInFlight.current = false
                setLaunchingId('')
            }
        }
    }

    return {
        error,
        clearError: () => setError(''),
        launchingId,
        launchGame: (game) => runLaunch(
            game.uid,
            '/api/9w/launch',
            { game_uid: game.uid, wallet_mode: 'both' },
            { title: game.name || 'Casino Game', sameWindow: true },
        ),
        launchSportsbook: (provider, title = `${String(provider).toUpperCase()} Sports`) => provider === '9w'
            ? runLaunch('sports-9w', '/api/9wicket/launch', {
                page: 'highlight',
                return_path: `${location.pathname}${location.search}${location.hash}`,
            }, { collectOnReturn: true, topLevel: true, title: '9Wickets' })
            : runLaunch(`sports-${provider}`, '/api/9w/launch-sportsbook', {
                provider, wallet_mode: 'both',
            }, { title }),
    }
}
