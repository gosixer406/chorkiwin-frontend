import { useCallback, useEffect, useState } from 'react'
import { MAINTENANCE_EVENT, fetchMaintenanceStatus } from '../lib/maintenance'

const RECHECK_MS = 60_000
const DEFAULT_MESSAGE = 'We are performing scheduled maintenance. Please check back soon.'

/**
 * Shows the maintenance screen instead of the site while the API is in
 * maintenance (see lib/maintenance.js). Checks once on load, switches on as
 * soon as any API call reports maintenance, and reloads the page once it has
 * been lifted so the site starts fresh.
 */
export default function MaintenanceGate({ children }) {
    const [message, setMessage] = useState(null)
    const [checking, setChecking] = useState(false)

    useEffect(() => {
        const onMaintenance = (event) => {
            const detail = event.detail
            setMessage((current) => current ?? (detail || DEFAULT_MESSAGE))
        }
        window.addEventListener(MAINTENANCE_EVENT, onMaintenance)
        let live = true
        fetchMaintenanceStatus().then((status) => {
            if (live && status.maintenance) setMessage(status.message || DEFAULT_MESSAGE)
        })
        return () => {
            live = false
            window.removeEventListener(MAINTENANCE_EVENT, onMaintenance)
        }
    }, [])

    const active = message !== null
    useEffect(() => {
        if (!active) return undefined
        const timer = window.setInterval(async () => {
            const status = await fetchMaintenanceStatus()
            if (!status.maintenance) window.location.reload()
            else setMessage(status.message || DEFAULT_MESSAGE)
        }, RECHECK_MS)
        return () => window.clearInterval(timer)
    }, [active])

    const retry = useCallback(async () => {
        setChecking(true)
        const status = await fetchMaintenanceStatus()
        setChecking(false)
        if (!status.maintenance) window.location.reload()
        else setMessage(status.message || DEFAULT_MESSAGE)
    }, [])

    if (!active) return children

    return (
        <main role="alert" className="flex min-h-dvh items-center justify-center bg-[#F7F7F7] px-6 py-12">
            <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-lg">
                <div aria-hidden className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-3xl">
                    🛠️
                </div>
                <h1 className="mb-3 text-xl font-bold text-gray-900">Under maintenance</h1>
                <p className="mb-6 whitespace-pre-line text-sm leading-relaxed text-gray-600">{message}</p>
                <button
                    type="button"
                    onClick={retry}
                    disabled={checking}
                    className="rounded-full bg-gray-900 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                    {checking ? 'Checking…' : 'Try again'}
                </button>
                <p className="mt-4 text-xs text-gray-400">This page checks again every minute on its own.</p>
            </div>
        </main>
    )
}
