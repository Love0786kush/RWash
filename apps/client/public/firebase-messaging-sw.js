// apps/client/public/firebase-messaging-sw.js
// Background Web Push Notification Handler

importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.7.0/firebase-messaging-compat.js')

firebase.initializeApp({
  apiKey: 'AIzaSyCr3yvn545KJwZh6zkAzHoakbbHC9k3J9g',
  authDomain: 'carwash-7c308.firebaseapp.com',
  projectId: 'carwash-7c308',
  storageBucket: 'carwash-7c308.firebasestorage.app',
  messagingSenderId: '531658229291',
  appId: '1:531658229291:web:e553c36c9942bac1764c6e',
})

const messaging = firebase.messaging()

// Public (publishable) Supabase credentials — safe to ship in a service worker.
const SUPABASE_URL = 'https://ehwmwqqetgcbswzyhwod.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_AC6FbP4HzMhFnk6-HOZ16A_Zd7okp6T'

function trackNotificationClick(data, action) {
  const campaignId = data?.campaignId || data?.campaign_id
  if (!campaignId) return
  const clean = ['click', 'open', 'dismiss'].includes(String(action)) ? String(action) : 'click'
  fetch(`${SUPABASE_URL}/functions/v1/track-notification`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify({
      campaignId,
      action: clean,
      platform: 'website',
    }),
    keepalive: true,
  }).catch(() => {})
}

function webRoute(link) {
  const value = String(link || '').trim()
  if (!value) return '/'
  if (/^https?:\/\//i.test(value) || value.startsWith('/')) return value
  if (/^rwash:\/\/bookings?$/i.test(value)) return '/bookings'
  if (/^rwash:\/\/book$/i.test(value)) return '/book'
  const match = value.match(/^rwash:\/\/(.+)$/i)
  return match ? `/${match[1]}` : '/'
}

function parseButtons(raw) {
  let list = raw
  if (typeof list === 'string') {
    try { list = JSON.parse(list) } catch { list = [] }
  }
  if (!Array.isArray(list)) return []
  return list.slice(0, 3).map((b, index) => {
    const label = String(b?.label || b?.text || 'Open').slice(0, 24)
    const link = b?.deep_link || b?.action_url || b?.url || ''
    const type = String(b?.action_type || b?.type || 'deeplink')
    if (type === 'dismiss' || link === 'dismiss') {
      return { action: `btn_${index}`, title: label, link: '', kind: 'dismiss' }
    }
    return { action: `btn_${index}`, title: label, link: webRoute(link), kind: 'deeplink' }
  })
}

function clockLabel(data) {
  if (data?.clock12 || data?.digitalClock || data?.clockIST) {
    return String(data.clock12 || data.digitalClock || data.clockIST)
  }
  try {
    const timeZone = data?.clockTimezone || 'Asia/Kolkata'
    const options = data?.clockFormat === 'HH:mm'
      ? { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }
      : { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }
    const ts = Number(data?.clockTimestamp)
    return new Intl.DateTimeFormat('en-IN', options).format(ts ? new Date(ts) : new Date())
  } catch {
    return ''
  }
}

messaging.onBackgroundMessage((payload) => {
  const { title, body, image } = payload.notification ?? {}
  const data = payload.data ?? {}
  const buttons = parseButtons(data.actionButtons)
  const actions = buttons.length
    ? buttons.map(({ action, title: buttonTitle }) => ({ action, title: buttonTitle }))
    : [
        { action: 'open', title: 'Open' },
        { action: 'dismiss', title: 'Dismiss' },
      ]

  const live = data.liveClock === 'true' || data.liveClock === true
  const clock = live ? clockLabel(data) : ''
  const parts = []
  if (data.subtitle) parts.push(String(data.subtitle))
  if (clock) parts.push(`⏰ ${clock}`)
  if (body && !parts.some((part) => String(body).includes(part))) parts.push(String(body))
  const visibleBody = parts.join('\n') || 'New update from RWash'

  self.registration.showNotification(title || 'RWash', {
    body: visibleBody,
    icon: '/favicon.svg',
    image: image,
    badge: '/favicon.svg',
    data: {
      deepLink: webRoute(data.deepLink),
      campaignId: data.campaignId || data.campaign_id,
      buttons,
    },
    actions,
  })
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()

  const noteData = event.notification.data || {}
  const buttons = Array.isArray(noteData.buttons) ? noteData.buttons : []
  const clicked = buttons.find((b) => b.action === event.action)
  const isDismiss = event.action === 'dismiss' || clicked?.kind === 'dismiss'

  trackNotificationClick(noteData, isDismiss ? 'dismiss' : 'click')

  if (isDismiss) return

  const deepLink = clicked?.link || webRoute(noteData.deepLink) || '/'
  event.waitUntil(
    clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.navigate(deepLink)
            return client.focus()
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(deepLink)
        }
      })
  )
})

