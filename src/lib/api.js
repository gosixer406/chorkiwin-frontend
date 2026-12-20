import { clearSeen, returnFromGame } from './away-logout'
import { responseCacheTtl } from './cache-policy'
import { isMaintenanceResponse, reportMaintenance } from './maintenance'
const API_ORIGIN =(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
// In dev, API calls go through the Vite /api proxy so they stay same-origin.
// The backend's CORS only allows localhost, so a phone opening the dev server
// via the LAN IP would otherwise have every request blocked.
const API_BASE = import.meta.env.DEV ? '' : API_ORIGIN
const SESSION_KEY = 'velki_session'
// One backend serves many sites; it picks the site (tenant) from this host.
// Each site has its own frontend build. Set VITE_TENANT_DOMAIN when the build
// runs on a host that is not registered for the site (dev, preview, CDN).
export const TENANT_HOST = (import.meta.env.VITE_TENANT_DOMAIN || window.location.host).toLowerCase()
// Caches that only speed up first paint and can be thrown away at any time.
const DISPOSABLE_STORAGE_KEYS = ['velki_home_catalogues_v1', 'velki_home_sections_v1', 'velki_login_banner_v1']
let refreshRequest = null

// App (client) token: the backend serves only our own sites. Every request
// carries X-Client-Token, a short-lived JWT the backend gives to this site's
// origin (POST /api/auth/client-token); it is renewed a minute before expiry
// and fetched again when the backend says it is missing or stale.
const CLIENT_TOKEN_KEY = 'velki_client_token'
const CLIENT_TOKEN_PATH = '/api/auth/client-token'
let clientToken = null
let clientTokenRequest = null

function readClientToken() {
    if (clientToken) return clientToken
    try {
        clientToken = JSON.parse(sessionStorage.getItem(CLIENT_TOKEN_KEY) || 'null')
    } catch {
        clientToken = null
    }
    return clientToken
}

// Set when the API's CORS does not accept X-Client-Token yet (an older backend):
// the header is then left out for this browser session, so nothing breaks.
// A backend that requires the token says so (CLIENT_TOKEN_REQUIRED) and the
// header is turned back on.
const CLIENT_TOKEN_OFF_KEY = 'velki_client_token_off'
const clientTokenOff = () => {
    try { return sessionStorage.getItem(CLIENT_TOKEN_OFF_KEY) === '1' } catch { return false }
}
const setClientTokenOff = (off) => {
    try {
        if (off) sessionStorage.setItem(CLIENT_TOKEN_OFF_KEY, '1')
        else sessionStorage.removeItem(CLIENT_TOKEN_OFF_KEY)
    } catch { /* storage blocked */ }
}

function forgetClientToken() {
    clientToken = null
    try { sessionStorage.removeItem(CLIENT_TOKEN_KEY) } catch { /* storage blocked */ }
}

async function getClientToken(force = false) {
    if (!force && clientTokenOff()) return null
    const cached = readClientToken()
    if (!force && cached?.token && cached.expiresAt - Date.now() > 60_000) return cached.token
    if (clientTokenRequest) return clientTokenRequest
    clientTokenRequest = (async () => {
        try {
            const response = await fetch(`${API_BASE}${CLIENT_TOKEN_PATH}`, {
                method: 'POST',
                headers: { Accept: 'application/json', 'X-Tenant': TENANT_HOST },
            })
            const payload = await parseResponse(response)
            const token = payload.data?.client_token
            if (!token) return null
            clientToken = { token, expiresAt: Date.now() + Number(payload.data.expires_in || 900) * 1000 }
            try { sessionStorage.setItem(CLIENT_TOKEN_KEY, JSON.stringify(clientToken)) } catch { /* storage blocked */ }
            return token
        } catch {
            // The API still answers while the backend only reports missing tokens.
            return null
        }
    })().finally(() => {
        clientTokenRequest = null
    })
    return clientTokenRequest
}

const isClientTokenError = (error) =>
    error?.status === 401 && error?.payload?.errors?.code === 'CLIENT_TOKEN_REQUIRED'
const responseCache = new Map()
const inFlightGets = new Map()

function getCacheKey(path, auth) {
    const accessToken = auth ? (readSession().accessToken || '') : ''
    return `${accessToken || 'guest'}:${path}`
}

export function readSession() {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') || {}
    } catch {
        return {}
    }
}

export function writeSession(session) {
    if (!session?.accessToken && !session?.refreshToken) {
        localStorage.removeItem(SESSION_KEY)
        return
    }
    const value = JSON.stringify(session)
    try {
        localStorage.setItem(SESSION_KEY, value)
    } catch {
        // Storage is full: the session matters more than the page caches, so
        // drop those and try once more.
        DISPOSABLE_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key))
        try {
            localStorage.setItem(SESSION_KEY, value)
        } catch {
            // Still blocked: the in-memory Redux state keeps this tab signed in.
        }
    }
}

export function clearSession() {
    localStorage.removeItem(SESSION_KEY)
    // A stale away-timer stamp would sign the next login straight back out.
    clearSeen()
    returnFromGame({ force: true })
}

export const LOGOUT_REASON_KEY = 'velki_logout_reason'

async function parseResponse(response) {
    const contentType = response.headers.get('content-type') || ''
    const payload = contentType.includes('application/json')
        ? await response.json()
        : { success: response.ok, message: await response.text() }

    // API in maintenance: <MaintenanceGate> takes over the screen.
    if (isMaintenanceResponse(response.status, payload)) reportMaintenance(payload.message)

    if (!response.ok || payload.success === false) {
        const error = new Error(payload.message || `Request failed (${response.status})`)
        error.status = response.status
        error.payload = payload
        throw error
    }
    return payload
}

async function refreshAccessToken() {
    if (refreshRequest) return refreshRequest

    refreshRequest = (async () => {
        const appToken = await getClientToken()
        const session = readSession()
        if (!session.refreshToken) return null

        const response = await fetch(`${API_BASE}/api/auth/refresh`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${session.refreshToken}`,
                'X-Tenant': TENANT_HOST,
                ...(appToken ? { 'X-Client-Token': appToken } : {}),
            },
        })
        const payload = await parseResponse(response)
        const accessToken = payload.data?.access_token
        if (!accessToken) return null
        // Another request may have updated the stored user while refresh was
        // in flight. Merge into the newest session instead of restoring a
        // stale snapshot.
        writeSession({ ...readSession(), accessToken })
        return accessToken
    })().finally(() => {
        refreshRequest = null
    })

    return refreshRequest
}

async function executeApiRequest(path, options = {}) {
    const { auth = true, retry = true, clientRetry = true, body, headers, ...requestOptions } = options
    const session = readSession()
    const requestHeaders = new Headers(headers || {})
    requestHeaders.set('Accept', 'application/json')
    requestHeaders.set('X-Tenant', TENANT_HOST)
    const appToken = await getClientToken()
    if (appToken) requestHeaders.set('X-Client-Token', appToken)
    if (body !== undefined && !(body instanceof FormData)) {
        requestHeaders.set('Content-Type', 'application/json')
    }
    if (auth && session.accessToken) {
        requestHeaders.set('Authorization', `Bearer ${session.accessToken}`)
    }

    try {
        const response = await fetch(`${API_BASE}${path}`, {
            ...requestOptions,
            headers: requestHeaders,
            body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
        })
        return await parseResponse(response)
    } catch (error) {
        // Missing / stale app token: get a fresh one and send the request once more.
        if (isClientTokenError(error)) {
            setClientTokenOff(false)
            forgetClientToken()
            if (clientRetry && (await getClientToken(true))) {
                return executeApiRequest(path, { ...options, clientRetry: false })
            }
            throw error
        }
        // No HTTP answer at all while the app token was sent: most likely the
        // API's CORS refused the X-Client-Token header (older backend). Send it
        // once more without the header, and leave it out from now on.
        if (appToken && !error?.status && clientRetry) {
            setClientTokenOff(true)
            return executeApiRequest(path, { ...options, clientRetry: false })
        }
        if (auth && retry && error.status === 401 && session.refreshToken) {
            try {
                const accessToken = await refreshAccessToken()
                if (accessToken) return executeApiRequest(path, { ...options, retry: false })
            } catch {
                // The refresh token is no longer valid.
            }
        }
        if (auth && error.status === 401) {
            // A newer login on another device ended this session; the login page shows why.
            if (/another device/i.test(error.message)) {
                try { sessionStorage.setItem(LOGOUT_REASON_KEY, error.message) } catch { /* storage blocked */ }
            }
            clearSession()
            window.dispatchEvent(new CustomEvent('velki:unauthorized'))
        }
        throw error
    }
}

export async function apiRequest(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase()
    const ttl = method === 'GET' && options.cache !== 'no-store'
        ? responseCacheTtl(path)
        : 0
    if (!ttl) return executeApiRequest(path, options)

    const cacheKey = getCacheKey(path, options.auth !== false)
    const cached = responseCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) return cached.payload
    if (cached) responseCache.delete(cacheKey)
    if (inFlightGets.has(cacheKey)) return inFlightGets.get(cacheKey)

    const request = executeApiRequest(path, options)
        .then((payload) => {
            // Never freeze a partial provider snapshot. Catalogue components
            // intentionally retry while meta.loading is true.
            if (!payload?.meta?.loading) {
                responseCache.set(cacheKey, { payload, expiresAt: Date.now() + ttl })
            }
            return payload
        })
        .finally(() => inFlightGets.delete(cacheKey))
    inFlightGets.set(cacheKey, request)
    return request
}

export const api = {
    get: (path, options) => apiRequest(path, { ...options, method: 'GET' }),
    post: (path, body, options) => apiRequest(path, { ...options, method: 'POST', body }),
    patch: (path, body, options) => apiRequest(path, { ...options, method: 'PATCH', body }),
    delete: (path, options) => apiRequest(path, { ...options, method: 'DELETE' }),
}

export function apiAssetUrl(value) {
    if (!value) return ''
    if (/^(https?:|data:|blob:)/i.test(value)) return value
    return `${API_ORIGIN}${value.startsWith('/') ? value : `/${value}`}`
}

// Ask for the app token as soon as the site loads, in parallel with the page
// itself, so the first API calls do not wait for it.
if (typeof window !== 'undefined') getClientToken().catch(() => {})
