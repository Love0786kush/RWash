import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { BRAND_WORDMARK, BRAND_WORDMARK_NAME } from './brandWordmark'

interface SpinnerProps {
  size?: 'small' | 'medium' | 'large'
  color?: 'primary' | 'white'
}

export const Spinner: React.FC<SpinnerProps> = ({ size = 'medium', color = 'primary' }) => {
  const sizeClasses = {
    small: 'loader-ring loader-ring-sm',
    medium: 'loader-ring',
    large: 'loader-ring !w-14 !h-14 !border-4',
  }

  return (
    <div className="flex items-center justify-center">
      <div
        className={`animate-spin rounded-full border-solid border-t-transparent ${sizeClasses[size]}`}
        style={{
          borderColor: color === 'white' ? '#FFFFFF' : 'var(--theme-p, currentColor)',
          borderTopColor: 'transparent',
        }}
        role="status"
        aria-label="loading"
      />
    </div>
  )
}

type FullPageSpinnerProps = {
  brandName?: string
  splash?: boolean
  /** Fired when the wordmark has landed on the header brand, so the real
   * header brand can be revealed underneath it without a visible swap. */
  onLand?: () => void
  onDone?: () => void
}

/** Baseline of an inline text element, in page coordinates. */
const textBaseline = (el: HTMLElement): number => {
  const probe = document.createElement('span')
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;overflow:hidden;'
  el.appendChild(probe)
  const y = probe.getBoundingClientRect().top
  probe.remove()
  return y
}

/**
 * Animate UI style intro (animate-ui.com `home-intro`):
 * a veil + 60vmin glow, the brand wordmark drawn as outlines (each glyph is a
 * closed contour, so the stroke starts at one point and closes back on it),
 * then the wordmark glides into the header brand before the veil lifts.
 */
export const FullPageSpinner: React.FC<FullPageSpinnerProps> = ({
  brandName = 'RWash',
  splash = false,
  onLand,
  onDone,
}) => {
  const reduce = useReducedMotion()
  const name = (brandName || 'RWash').trim() || 'RWash'
  const brandRef = useRef<HTMLDivElement>(null)
  const wordRef = useRef<HTMLHeadingElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [landed, setLanded] = useState(false)
  const [handed, setHanded] = useState(false)
  const [morph, setMorph] = useState({ x: 0, y: 0, scale: 0.16 })
  // The brand name is drawn from real glyph outlines only when it matches the
  // pre-built wordmark; any other business name keeps the text fallback.
  const outlined = name.toLowerCase() === BRAND_WORDMARK_NAME.toLowerCase()
  const [strokeWidth, setStrokeWidth] = useState(14)

  // Keep the newest callbacks in refs so a parent re-render (inline props)
  // can never re-arm the intro timers mid-animation.
  const onLandRef = useRef(onLand)
  const onDoneRef = useRef(onDone)
  onLandRef.current = onLand
  onDoneRef.current = onDone

  // Keep the outline stroke a constant 1.6px on screen, whatever the viewport
  // size the wordmark is rendered at.
  useLayoutEffect(() => {
    if (!outlined) return
    const el = svgRef.current
    if (!el) return
    const height = el.getBoundingClientRect().height
    if (height > 0) {
      setStrokeWidth(Math.round((1.6 * (BRAND_WORDMARK.ascent + BRAND_WORDMARK.descent) / height) * 100) / 100)
    }
  }, [outlined])

  useEffect(() => {
    if (!splash || !onDoneRef.current) return

    const timers: number[] = []
    let measured = false

    const schedule = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(fn, ms))
    }

    const handoff = () => {
      setHanded(true)
      onLandRef.current?.()
    }

    // Align the actual glyph box with the real header brand. Uses the
    // wordmark's own rect (not its flex wrapper) so the scaled result lands
    // pixel-on-pixel, and waits for the webfont so metrics are final.
    const measure = () => {
      if (measured) return
      const wrap = brandRef.current
      const word = wordRef.current
      const svg = svgRef.current
      if (!wrap) return
      const wordEl = outlined ? svg : word
      if (!wordEl) return
      const box = wrap.getBoundingClientRect()
      const glyph = wordEl.getBoundingClientRect()
      if (!box.width || !box.height || !glyph.height) return

      let x = 0
      let y = 0
      let scale = 0.16

      const target = document.getElementById('rwash-brand-target')
      if (target) {
        const t = target.getBoundingClientRect()
        if (t.width > 0 && t.height > 0) {
          const wc = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
          if (outlined && svg) {
            // The outlined wordmark is the same font, weight and tracking as
            // the header brand, so the scale is simply the ratio between the
            // two font sizes and the baselines are matched exactly.
            const em = (BRAND_WORDMARK.ascent + BRAND_WORDMARK.descent) / 1000
            const splashEm = glyph.height / em
            const targetEm = parseFloat(getComputedStyle(target).fontSize) || splashEm
            scale = Math.max(0.05, Math.min(1, targetEm / splashEm))
            const hc = {
              x: glyph.left,
              y: glyph.top + (BRAND_WORDMARK.ascent / (BRAND_WORDMARK.ascent + BRAND_WORDMARK.descent)) * glyph.height,
            }
            const tc = { x: t.left, y: textBaseline(target) }
            x = tc.x - wc.x - (hc.x - wc.x) * scale
            y = tc.y - wc.y - (hc.y - wc.y) * scale
          } else {
            scale = Math.max(0.1, Math.min(0.6, t.height / glyph.height))
            const hc = { x: glyph.left + glyph.width / 2, y: glyph.top + glyph.height / 2 }
            const tc = { x: t.left + t.width / 2, y: t.top + t.height / 2 }
            x = tc.x - wc.x - (hc.x - wc.x) * scale
            y = tc.y - wc.y - (hc.y - wc.y) * scale
          }
        }
      }

      measured = true
      setMorph({ x, y, scale })
      setLanded(true)

      // Phases are chained off the actual morph start (which waits for the
      // webfont), never off fixed wall-clock times, so a slow font can never
      // hand off while the wordmark is still mid-flight.
      if (reduce) {
        schedule(handoff, 90)
        schedule(() => onDoneRef.current?.(), 140)
      } else {
        schedule(handoff, 700)
        schedule(() => onDoneRef.current?.(), 940)
      }
    }

    const measureAfterFonts = () => {
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
      if (!fonts) return measure()
      let settled = false
      const run = () => {
        if (settled) return
        settled = true
        // Let layout settle after the font swap before reading rects.
        schedule(measure, 60)
      }
      // The header brand is real text: wait for its exact font face, otherwise
      // the baseline is still measured against the fallback font and the
      // wordmark lands a fraction of a pixel off.
      const load = async () => {
        const target = document.getElementById('rwash-brand-target')
        if (target && fonts.load) {
          const cs = getComputedStyle(target)
          try {
            await fonts.load(`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`)
          } catch {}
        }
        run()
      }
      fonts.ready.then(load).catch(load)
      schedule(run, 900)
    }

    // Draw the letters, then glide the wordmark onto the header brand. The
    // veil lifts while the wordmark travels, so the page is already visible
    // when it lands — exactly like animate-ui.com's intro.
    schedule(measureAfterFonts, reduce ? 40 : 1300)
    // Safety net: never trap the app behind the intro.
    schedule(() => {
      if (!measured) onDoneRef.current?.()
    }, reduce ? 600 : 4000)

    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [splash, reduce])

  return (
    <motion.div
      className="fixed inset-0 z-[120] flex items-center justify-center overflow-hidden"
      role="status"
      aria-label={`Loading ${name}`}
      aria-live="polite"
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* veil, 60vmin glow (animate-ui home-intro) */}
      <motion.div
        className="absolute inset-0"
        style={{ backgroundColor: 'var(--theme-bg, #F8FAFC)' }}
        initial={{ opacity: 1 }}
        animate={{ opacity: landed || reduce ? 0 : 1 }}
        transition={{ duration: reduce ? 0 : 0.9, ease: [0.4, 0, 0.2, 1] }}
      >
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full"
          style={{
            width: 'min(60vmin, 560px)',
            height: 'min(60vmin, 560px)',
            marginLeft: 'calc(min(60vmin, 560px) / -2)',
            marginTop: 'calc(min(60vmin, 560px) / -2)',
            background: 'color-mix(in srgb, var(--theme-text, #0F172A) 10%, transparent)',
            filter: 'blur(64px)',
          }}
          initial={reduce ? { opacity: 0.9, scale: 1 } : { opacity: 0.001, scale: 0.4 }}
          animate={reduce ? { opacity: 0.9, scale: 1 } : { opacity: [0.001, 1, 0.85], scale: [0.4, 1, 1] }}
          transition={reduce ? { duration: 0 } : { duration: 1.5, times: [0, 0.5, 1], ease: 'easeOut' }}
        />
      </motion.div>

      {/* wordmark layer stays above the veil so it hands over cleanly */}
      <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center">
        <motion.div
          ref={brandRef}
          className="relative flex w-[min(86vw,760px)] items-center justify-center"
          style={{ willChange: 'transform' }}
          initial={false}
          animate={
            reduce
              ? { x: 0, y: 0, scale: 1, opacity: 1 }
              : landed
                ? { x: morph.x, y: morph.y, scale: morph.scale, opacity: handed ? 0 : 1 }
                : { x: 0, y: 0, scale: 1, opacity: 1 }
          }
          transition={
            reduce
              ? { duration: 0 }
              : {
                  duration: 0.65,
                  ease: [0.4, 0, 0.2, 1],
                  opacity: { duration: 0.16, ease: 'easeOut' },
                }
          }
        >
          <div className="relative flex flex-col items-center">
            <span className="sr-only">{name}</span>

            {outlined ? (
              /* Real glyph outlines: every letter is a closed contour, so the
                 stroke is drawn from one starting point and closes back on it. */
              <svg
                ref={svgRef}
                viewBox={BRAND_WORDMARK.viewBox}
                className="block"
                style={{
                  height: 'calc(clamp(3.25rem, 10vw, 7rem) * 1.26)',
                  width: 'auto',
                  color: 'var(--theme-text, #0F172A)',
                }}
                aria-hidden="true"
              >
                {BRAND_WORDMARK.letters.map((letter, i) => (
                  <g key={letter.char}>
                    <motion.path
                      d={letter.d}
                      fill="currentColor"
                      initial={{ fillOpacity: 0 }}
                      animate={{ fillOpacity: 1 }}
                      transition={{
                        duration: reduce ? 0 : 0.35,
                        delay: reduce ? 0 : 0.55 + i * 0.09,
                        ease: 'easeOut',
                      }}
                    />
                    <motion.path
                      d={letter.d}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      pathLength={1}
                      initial={{ strokeDasharray: '0 1' }}
                      animate={{ strokeDasharray: '1 0' }}
                      transition={{
                        duration: reduce ? 0 : 0.5,
                        delay: reduce ? 0 : 0.1 + i * 0.11,
                        ease: [0.4, 0, 0.2, 1],
                      }}
                    />
                  </g>
                ))}
              </svg>
            ) : (
              <>
                {/* outline, wiped in from the left */}
                <motion.h1
                  ref={wordRef}
                  className="font-display relative block whitespace-nowrap text-center font-black leading-none tracking-tight"
                  style={{
                    fontSize: 'clamp(3.25rem, 10vw, 7rem)',
                    color: 'transparent',
                    WebkitTextStroke: '1.6px var(--theme-text, #0F172A)',
                  }}
                  initial={reduce ? { clipPath: 'inset(0 0% 0 0)' } : { clipPath: 'inset(0 100% 0 0)' }}
                  animate={{ clipPath: 'inset(0 0% 0 0)' }}
                  transition={reduce ? { duration: 0 } : { duration: 1.05, delay: 0.3, ease: [0.4, 0, 0.2, 1] }}
                >
                  {name}
                </motion.h1>

                {/* fill, revealed once the outline is drawn */}
                <motion.h1
                  aria-hidden="true"
                  className="font-display pointer-events-none absolute inset-0 block whitespace-nowrap text-center font-black leading-none tracking-tight"
                  style={{
                    fontSize: 'clamp(3.25rem, 10vw, 7rem)',
                    color: 'var(--theme-text, #0F172A)',
                  }}
                  initial={reduce ? { opacity: 1 } : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduce ? 0 : 0.5, delay: reduce ? 0 : 1.1, ease: 'easeOut' }}
                >
                  {name}
                </motion.h1>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </motion.div>
  )
}

export const SkeletonLoader: React.FC<{ rows?: number }> = ({ rows = 4 }) => {
  return (
    <div className="w-full space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex w-full items-center gap-4 rounded-[var(--card-radius,16px)] border p-4 sm:p-5"
          style={{
            backgroundColor: 'var(--theme-card, #FFFFFF)',
            borderColor: 'var(--theme-border, rgba(148, 163, 184, 0.2))',
          }}
        >
          <div
            className="h-10 w-10 flex-shrink-0 rounded-xl"
            style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #64748B) 14%, transparent)' }}
          />
          <div className="flex-1 space-y-2 py-1">
            <div
              className="h-3.5 w-2/5 rounded-full"
              style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #64748B) 16%, transparent)' }}
            />
            <div
              className="h-2.5 w-3/4 rounded-full"
              style={{ backgroundColor: 'color-mix(in srgb, var(--theme-text, #64748B) 10%, transparent)' }}
            />
          </div>
          <div
            className="h-8 w-20 flex-shrink-0 rounded-xl"
            style={{ backgroundColor: 'color-mix(in srgb, var(--theme-p, #64748B) 12%, transparent)' }}
          />
        </div>
      ))}
    </div>
  )
}
