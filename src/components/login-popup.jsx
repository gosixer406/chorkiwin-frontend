import { useCallback, useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { X } from 'lucide-react'
import { api, apiAssetUrl } from '@/lib/api'
import { currentLoginId } from '@/lib/auth'

// Player Popup announcements: after the player signs in, each live popup its
// Master Agent (or anyone above it) posted opens in the middle of the screen,
// one after another. "Close" hides that popup until the player signs in
// again (it stays hidden across page reloads of this login); "Don't show
// today" hides it until midnight. On this browser. Editing the popup shows it
// again.

/** Local midnight that ends today. */
const endOfToday = () => {
  const d = new Date()
  d.setHours(24, 0, 0, 0)
  return d.getTime()
}
const storageKey = (userId) => `velki_popup_closed:${userId || 'me'}`

function readClosed(userId) {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(userId)) || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function isHidden(closed, popup, now, loginId) {
  const entry = closed[popup.id]
  if (!entry) return false
  if ((entry.v || '') !== (popup.updated_at || '')) return false
  // Closed during this login: hidden until the next sign-in.
  if ('login' in entry) return entry.login === loginId
  return now < Number(entry.until || 0)
}

export default function LoginPopup() {
  const { isLoggedIn, user } = useSelector((state) => state.auth)
  const userId = user?.id
  const [queue, setQueue] = useState([])

  useEffect(() => {
    if (!isLoggedIn) return undefined
    let alive = true
    api.get('/api/popups', { cache: 'no-store' })
      .then((response) => {
        if (!alive) return
        const list = Array.isArray(response.data) ? response.data : []
        const closed = readClosed(userId)
        const now = Date.now()
        const loginId = currentLoginId()
        setQueue(list.filter((popup) => !isHidden(closed, popup, now, loginId)))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [isLoggedIn, userId])

  const current = isLoggedIn ? queue[0] : null

  // 'close': until the next sign-in; 'today': until midnight.
  const dismiss = useCallback((mode) => {
    setQueue((list) => {
      const popup = list[0]
      if (popup) {
        const closed = readClosed(userId)
        const v = popup.updated_at || ''
        closed[popup.id] = mode === 'today'
          ? { until: endOfToday(), v }
          : { login: currentLoginId(), v }
        try {
          localStorage.setItem(storageKey(userId), JSON.stringify(closed))
        } catch {
          // Storage blocked: it just shows again next time.
        }
      }
      return list.slice(1)
    })
  }, [userId])

  useEffect(() => {
    if (!current) return undefined
    const onKey = (event) => { if (event.key === 'Escape') dismiss('close') }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current, dismiss])

  if (!current) return null

  const color = current.text_color || '#ffffff'
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.title || 'Announcement'}
      className="fixed inset-0 z-[22000] flex items-center justify-center bg-black/70 p-5 backdrop-blur-[2px]"
      onClick={(event) => { if (event.target === event.currentTarget) dismiss('close') }}
    >
      <div className="relative w-full max-w-[380px] overflow-hidden rounded-2xl border border-white/10 bg-[linear-gradient(180deg,#24303a_0%,#141a20_100%)] shadow-[0_24px_60px_rgba(0,0,0,.5)]">
        <button
          type="button"
          onClick={() => dismiss('close')}
          aria-label="Close announcement"
          className="absolute right-2.5 top-2.5 z-10 grid size-8 place-items-center rounded-full bg-black/55 text-white transition-opacity hover:opacity-80"
        >
          <X className="size-4" strokeWidth={2.5} />
        </button>
        {current.image_url && (
          <img
            src={apiAssetUrl(current.image_url)}
            alt=""
            className="block max-h-[55vh] w-full bg-[#0d1115] object-contain"
          />
        )}
        {(current.title || current.message) && (
          <div className="px-5 pb-1 pt-4 text-center" style={{ color }}>
            {current.title && (
              <h2 className="font-noto-bangla text-[17px] font-extrabold leading-snug text-white">{current.title}</h2>
            )}
            {current.message && (
              <p className="mt-1.5 whitespace-pre-line font-noto-bangla text-[14px] leading-relaxed">{current.message}</p>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2.5 px-5 pb-5 pt-4">
          <button
            type="button"
            onClick={() => dismiss('today')}
            className="h-10 rounded-lg border border-[#26FFBE] font-poppins text-[12px] font-semibold text-[#26FFBE] transition-opacity hover:opacity-80"
          >
            Don&apos;t show today
          </button>
          <button
            type="button"
            onClick={() => dismiss('close')}
            className="h-10 rounded-lg bg-[#26FFBE] font-poppins text-[13px] font-bold text-[#0d1115] transition-opacity hover:opacity-90"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
