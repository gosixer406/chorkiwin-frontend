import { useEffect, useState } from 'react'
import { promptPwaInstall } from '@/lib/pwa-install'

// Closing the bar hides it on this device for 24 hours; after that it shows
// again on the next page load (for guests and players alike).
const DISMISSED_STORAGE_KEY = 'velki:pwa-install-dismissed-at'
const HIDE_FOR_MS = 24 * 60 * 60 * 1000

function dismissedRecently() {
    const dismissedAt = Number(window.localStorage.getItem(DISMISSED_STORAGE_KEY)) || 0
    return Date.now() - dismissedAt < HIDE_FOR_MS
}

export default function PwaInstallBar() {
    const [hidden, setHidden] = useState(dismissedRecently)
    const isInstalled = window.matchMedia?.('(display-mode: standalone)').matches
        || window.navigator.standalone === true
    const isShown = !isInstalled && !hidden

    useEffect(() => {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/service-worker.js').catch(() => undefined)
        }

        const handleInstalled = () => setHidden(true)
        window.addEventListener('appinstalled', handleInstalled)
        return () => window.removeEventListener('appinstalled', handleInstalled)
    }, [])

    useEffect(() => {
        if (!isShown) return undefined

        const previousPaddingTop = document.body.style.paddingTop
        const alreadyHadVisibleClass = document.body.classList.contains('pwa-install-visible')
        document.body.style.paddingTop = '56px'
        document.body.classList.add('pwa-install-visible')
        return () => {
            document.body.style.paddingTop = previousPaddingTop
            if (!alreadyHadVisibleClass) document.body.classList.remove('pwa-install-visible')
        }
    }, [isShown])

    const close = () => {
        window.localStorage.setItem(DISMISSED_STORAGE_KEY, String(Date.now()))
        setHidden(true)
    }

    const install = async () => {
        if ((await promptPwaInstall()) === 'accepted') close()
    }

    if (!isShown) return null

    return (
        <aside
            aria-label="Install chorkiwin.com application"
            className="fixed inset-x-0 top-0 z-[99999] mx-auto flex h-14 w-full max-w-[430px] items-center border-b border-line bg-[linear-gradient(90deg,var(--c-page)_0%,var(--c-surface)_60%,var(--c-surface-2)_100%)] px-3 shadow-[0_2px_10px_rgba(0,0,0,0.35)] font-sans text-white"
        >
            <button type="button" onClick={close} aria-label="Close app install prompt" className="mr-3 shrink-0 border-0 bg-transparent p-0 text-[22px] font-normal leading-none text-white">✕</button>
            <img src="/favicon.png" alt="chorkiwin.com" width="28" height="28" className="mr-3 size-8 shrink-0 rounded-lg object-fill ring-1 ring-gold/40" />
            <div className="min-w-0 flex-1 leading-[1.2]">
                <strong className="block text-sm font-bold">chorkiwin.com App</strong>
                <span className="block truncate text-xs text-ink-muted">Install our app for faster access!.</span>
            </div>
            <button type="button" onClick={install} className="ml-2 shrink-0 rounded-md border-0 bg-[linear-gradient(180deg,var(--c-gold-light)_0%,var(--c-gold)_45%,var(--c-gold-dark)_100%)] px-[18px] py-2 text-sm font-bold text-on-gold shadow-[0_0_10px_color-mix(in_srgb,var(--c-gold)_45%,transparent)]">Install</button>
        </aside>
    )
}
