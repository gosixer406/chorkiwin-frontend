// API maintenance. While the backend is in maintenance, CloudFront answers
// every API call with 503 {maintenance: true, message} (gosixer406/infra,
// docs/API_MAINTENANCE.md). parseResponse in ./api.js reports it here, and
// <MaintenanceGate> (components/maintenance-gate.jsx) shows the maintenance
// screen and checks /api/maintenance/status until it is lifted.

export const MAINTENANCE_EVENT = 'velki:maintenance'
const STATUS_PATH = '/api/maintenance/status'

// Same base as api.js: the Vite proxy in dev, the API origin in a build.
const apiBase = () =>
    import.meta.env?.DEV ? '' : (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '')

export function isMaintenanceResponse(status, payload) {
    return status === 503 && payload?.maintenance === true
}

export function reportMaintenance(message) {
    if (typeof window === 'undefined') return
    window.dispatchEvent(new CustomEvent(MAINTENANCE_EVENT, { detail: message || '' }))
}

/** Answered at the edge, never by the backend. Any failure counts as "no maintenance". */
export async function fetchMaintenanceStatus() {
    try {
        const response = await fetch(`${apiBase()}${STATUS_PATH}`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        })
        if (!response.ok) return { maintenance: false, message: '' }
        const data = await response.json()
        return { maintenance: data?.maintenance === true, message: String(data?.message || '') }
    } catch {
        return { maintenance: false, message: '' }
    }
}
