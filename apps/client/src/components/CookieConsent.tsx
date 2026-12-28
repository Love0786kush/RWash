// Cookie consent banner.
//
// The banner is a dark, self-contained surface (it floats over the page), so
// it deliberately does not use the theme card colours — but its type scale
// and control heights come from the shared scale in `lib/size.ts`, and the
// buttons are the shared Button so every action is the same size.

import React, { useState, useEffect } from 'react'
import { ShieldAlert } from 'lucide-react'
import { Button } from './ui/button'

export const CookieConsent: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false)
  const [showDetails, setShowDetails] = useState(false)

  // Preferences state
  const [preferences, setPreferences] = useState({
    analytics: true,
    marketing: false,
  })

  useEffect(() => {
    // Check if consent has already been given
    const consent = localStorage.getItem('cookie-consent')
    if (!consent) {
      // Show banner after 2 seconds
      const timer = setTimeout(() => {
        setIsVisible(true)
      }, 2000)
      return () => clearTimeout(timer)
    }
  }, [])

  const handleAcceptAll = () => {
    localStorage.setItem('cookie-consent', JSON.stringify({
      functional: true,
      analytics: true,
      marketing: true,
    }))
    setIsVisible(false)
  }

  const handleSavePreferences = () => {
    localStorage.setItem('cookie-consent', JSON.stringify({
      functional: true,
      analytics: preferences.analytics,
      marketing: preferences.marketing,
    }))
    setIsVisible(false)
  }

  const handleRejectAll = () => {
    localStorage.setItem('cookie-consent', JSON.stringify({
      functional: true,
      analytics: false,
      marketing: false,
    }))
    setIsVisible(false)
  }

  if (!isVisible) return null

  return (
    <div className="fixed bottom-6 left-6 right-6 z-[60] flex flex-col gap-4 rounded-3xl border border-white/10 bg-slate-950/95 p-6 text-left text-white elev-dialog animate-slide-up md:left-auto md:right-6 md:max-w-md">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-extrabold tracking-tight">Cookie Preferences</h3>
          <p className="text-xs leading-relaxed text-slate-400">
            We use cookies to optimize vehicle detailing bookings, personalize offers, and analyze traffic. Choose your preferences below.
          </p>
        </div>
      </div>

      {showDetails && (
        <div className="mt-1 space-y-3.5 border-t border-white/10 py-2 animate-fade-in">
          {/* Functional - Required */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <span className="block text-xs font-bold text-white">Functional Cookies</span>
              <p className="text-[10px] leading-normal text-slate-500">
                Required for essential features like secure customer logins and active booking sessions.
              </p>
            </div>
            <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-[9px] font-extrabold uppercase tracking-widest text-emerald-400">
              Required
            </span>
          </div>

          {/* Analytics */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <span className="block text-xs font-bold text-white">Analytics Cookies</span>
              <p className="text-[10px] leading-normal text-slate-500">
                Helps us monitor detailing traffic patterns and improve booking response times.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.analytics}
              onChange={(e) => setPreferences({ ...preferences, analytics: e.target.checked })}
              className="h-4 w-4 cursor-pointer rounded border-slate-700 bg-slate-800 text-white focus:ring-white/40"
              aria-label="Allow analytics cookies"
            />
          </div>

          {/* Marketing */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <span className="block text-xs font-bold text-white">Marketing Cookies</span>
              <p className="text-[10px] leading-normal text-slate-500">
                Allows us to share tailored detailing discounts, promotional codes, and banners.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.marketing}
              onChange={(e) => setPreferences({ ...preferences, marketing: e.target.checked })}
              className="h-4 w-4 cursor-pointer rounded border-slate-700 bg-slate-800 text-white focus:ring-white/40"
              aria-label="Allow marketing cookies"
            />
          </div>
        </div>
      )}

      {/* Button controls */}
      <div className="flex flex-col gap-2 border-t border-white/10 pt-2">
        {showDetails ? (
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={handleSavePreferences}
              size="sm"
              className="w-full bg-white text-slate-950 hover:bg-slate-100"
            >
              Save Choices
            </Button>
            <Button
              onClick={() => setShowDetails(false)}
              size="sm"
              variant="ghost"
              className="w-full border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              Go Back
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button
                onClick={handleAcceptAll}
                size="sm"
                className="w-full bg-white text-slate-900 hover:bg-slate-100"
              >
                Accept All
              </Button>
              <Button
                onClick={handleRejectAll}
                size="sm"
                variant="ghost"
                className="w-full border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                Reject All
              </Button>
            </div>
            <Button
              onClick={() => setShowDetails(true)}
              size="sm"
              variant="ghost"
              className="w-full text-slate-400 hover:text-white"
            >
              Customize Preferences
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
