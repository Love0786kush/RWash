// Audio chime alert using browser Web Audio API (zero external assets required).
// Browsers block audio before the first user gesture: ek hi context reuse
// hota hai aur pehle gesture (click/keypress) ke baad hi chime bajta hai —
// bina gesture ke realtime alerts par sirf warning spam hota tha aur sound
// waise bhi nahi bajta tha.
let sharedCtx: AudioContext | null = null
let gestureSeen = false

if (typeof window !== 'undefined') {
  const markGesture = () => { gestureSeen = true }
  window.addEventListener('pointerdown', markGesture, { passive: true })
  window.addEventListener('keydown', markGesture)
}

function runningContext(): AudioContext | null {
  if (typeof window === 'undefined' || !gestureSeen) return null
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
  if (!AudioContextClass) return null
  if (!sharedCtx) sharedCtx = new AudioContextClass()
  if (sharedCtx.state === 'suspended') void sharedCtx.resume()
  return sharedCtx.state === 'running' ? sharedCtx : null
}

export function playAlert(): void {
  try {
    const ctx = runningContext()
    if (!ctx) return

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(587.33, ctx.currentTime) // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1) // A5

    gain.gain.setValueAtTime(0.2, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start()
    osc.stop(ctx.currentTime + 0.35)
  } catch {
    // Audio autoplay might be blocked before first user gesture
  }
}

export const playNewBookingAlertSound = playAlert

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false
  if (Notification.permission === 'granted') return true
  const res = await Notification.requestPermission()
  return res === 'granted'
}

export function triggerDesktopNotification(title: string, body: string, icon?: string): void {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: icon || '/favicon.svg',
      })
    } catch {
      // Fallback
    }
  }
}
