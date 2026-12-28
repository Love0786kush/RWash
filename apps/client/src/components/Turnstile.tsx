import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: { sitekey: string; callback: (token: string) => void; 'expired-callback': () => void; theme?: 'light' | 'dark' }) => string
      reset: (widgetId?: string) => void
    }
  }
}

interface Props {
  siteKey?: string
  onToken: (token: string | null) => void
  theme?: 'light' | 'dark'
}

const SCRIPT_ID = 'cf-turnstile-script'

export function Turnstile({ siteKey, onToken, theme = 'light' }: Props) {
  const ref = useRef<HTMLDivElement | null>(null)
  const widgetId = useRef<string | undefined>(undefined)

  // Keep the latest callback in a ref so the widget is rendered once per
  // site key and never re-mounted just because the parent re-rendered.
  const onTokenRef = useRef(onToken)
  useEffect(() => {
    onTokenRef.current = onToken
  })

  useEffect(() => {
    onTokenRef.current(null)
    if (!siteKey || !ref.current) return

    let cancelled = false
    const render = () => {
      if (cancelled || !ref.current || !window.turnstile) return
      ref.current.innerHTML = ''
      widgetId.current = window.turnstile.render(ref.current, {
        sitekey: siteKey,
        callback: (token) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(null),
        theme,
      })
    }

    if (window.turnstile) {
      render()
    } else if (!document.getElementById(SCRIPT_ID)) {
      const script = document.createElement('script')
      script.id = SCRIPT_ID
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      script.onload = render
      document.head.appendChild(script)
    }

    return () => {
      cancelled = true
      if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current)
      widgetId.current = undefined
    }
  }, [siteKey, theme])

  if (!siteKey) return null
  return <div ref={ref} className="min-h-16" data-sitekey={siteKey} />
}
