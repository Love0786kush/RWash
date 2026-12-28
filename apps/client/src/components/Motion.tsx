// Scroll-reveal helpers built on Motion.
//
// Used sparingly: one per landing-page chapter, one per dashboard panel.
// Everything else animates through Animate UI primitives.

import React from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { inViewOnce, riseIn } from '../lib/motion'

interface RevealProps {
  children: React.ReactNode
  className?: string
  delay?: number
  as?: 'div' | 'section' | 'li' | 'article'
  style?: React.CSSProperties
}

/**
 * Fades + lifts its children once when they enter the viewport.
 * Under reduced motion the content simply appears.
 */
export const Reveal: React.FC<RevealProps> = ({ children, className, delay = 0, as = 'div', style }) => {
  const reduce = useReducedMotion()
  const Comp = motion[as] as typeof motion.div

  if (reduce) {
    const Plain = as
    return <Plain className={className} style={style}>{children}</Plain>
  }

  return (
    <Comp
      className={className}
      style={style}
      variants={inViewOnce}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.2 }}
      transition={{ delay }}
    >
      {children}
    </Comp>
  )
}

interface StaggerProps {
  children: React.ReactNode
  className?: string
  /** Delay between children, in seconds. */
  gap?: number
}

/** Staggers its direct children on scroll-in. */
export const Stagger: React.FC<StaggerProps> = ({ children, className, gap = 0.06 }) => {
  const reduce = useReducedMotion()

  if (reduce) return <div className={className}>{children}</div>

  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.15 }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: gap } },
      }}
    >
      {children}
    </motion.div>
  )
}

/** A single item inside a `<Stagger>` — it inherits the stagger timing. */
export const StaggerItem: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => {
  const reduce = useReducedMotion()
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div className={className} variants={riseIn}>
      {children}
    </motion.div>
  )
}
