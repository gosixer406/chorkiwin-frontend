// The browser's PWA install prompt, shared by the install bar and the header's
// app button. The browser fires `beforeinstallprompt` once per page and the
// saved event can be used only once, so it is kept here, captured as soon as
// this module loads (the install bar imports it at startup).
const INSTALLED_STORAGE_KEY = 'pwaInstalled'

let deferredPrompt = null

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault()
        deferredPrompt = event
    })
    window.addEventListener('appinstalled', () => {
        deferredPrompt = null
        window.localStorage.setItem(INSTALLED_STORAGE_KEY, '1')
    })
}

/**
 * Opens the browser's install prompt. Without one (iOS Safari, already
 * installed, or the browser has not offered it yet) explains how to install
 * from the browser menu. Resolves to 'accepted', 'dismissed' or null.
 */
export async function promptPwaInstall() {
    if (!deferredPrompt) {
        window.alert('To install this app, open your browser menu and choose “Install app” or “Add to Home screen”.')
        return null
    }
    const event = deferredPrompt
    deferredPrompt = null
    await event.prompt()
    const choice = await event.userChoice
    if (choice.outcome === 'accepted') window.localStorage.setItem(INSTALLED_STORAGE_KEY, '1')
    return choice.outcome
}
