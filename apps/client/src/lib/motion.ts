// Shared motion language for the client app.
//
// Built on Animate UI's own token set (`@animate-ui/react/utils/motion`) so the
// app never forks a second easing/duration system. `AnimateUIProvider` applies
// the same `tempo` to every Animate UI primitive, so one number paces the
// whole app.
//
// House rules (see docs/SECURE_SYSTEM_DESIGN.md §7):
//  - entrances use a spring, exits are quicker than entrances
//  - only transform + opacity are animated (never layout)
//  - every animation is interruptible and respects reduced motion

import type { Transition, Variants } from 'motion/react'
import { ease, motionTokens, spring, transition } from '@animate-ui/react/utils/motion'

export const EASE_OUT = ease.out
export const EASE_IN_OUT = ease.inOut
export const EASE_SOFT = ease.soft

export const springSoft: Transition = spring.entrance
export const springSnappy: Transition = spring.selection
export const springPop: Transition = spring.pop

export const tweenFast: Transition = transition.fade
export const tweenReveal: Transition = transition.reveal
export const tweenPanelIn: Transition = transition.panelIn
export const tweenPanelOut: Transition = transition.panelOut

/** Hero entrance — the one "dealt moment" on the landing page. */
export const heroStage: Variants = {
  hidden: { opacity: 0, y: 18, filter: 'blur(6px)' },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { ...spring.entrance, delay: 0.06 * i },
  }),
}

/** Generic content entrance used inside cards and panels. */
export const riseIn: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: { ...spring.entrance, delay: 0.05 * i },
  }),
}

/** Overlay / dialog content. */
export const overlayIn: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0, transition: spring.pop },
  exit: { opacity: 0, scale: 0.97, y: 4, transition: transition.dismiss },
}

export const fadeOnly: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transition.fade },
  exit: { opacity: 0, transition: transition.dismiss },
}

/** Viewport trigger — used sparingly, only for the landing page's chapters. */
export const inViewOnce: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: spring.entrance },
}

/** Card hover — a 2px lift, never a scale. */
export const cardHover = {
  rest: { y: 0 },
  hover: { y: -2, transition: spring.selection },
}

export { motionTokens }
