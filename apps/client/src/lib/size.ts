// The single size scale for the whole client website.
//
// Every control, field, label, heading, radius and rhythm value used by the
// public site and the customer dashboard comes from this file. Nothing else
// may invent a competing size: when a surface needs a different size it
// reads a different token from here — it does not type a one-off utility.
//
// The scale is deliberately small (sm → md → lg) so a caller can always
// predict how a component will look next to its neighbours.
//
// Two rules make the scale hold together:
//   1. `controlHeight`, `controlPadding`, `controlText` and `controlGap`
//      always move together — a `sm` control is 36px tall with 11px type and
//      a 6px gap, a `md` control is 44px tall with 12px type, and so on.
//   2. Fields (input / textarea / select) use the same heights as buttons, so
//      a form stacks into a clean column of equal-width controls.

export type Size = 'sm' | 'md' | 'lg'

/** Height of an interactive control — buttons, selects, triggers. */
export const controlHeight: Record<Size, string> = {
  sm: 'h-9',
  md: 'h-11',
  lg: 'h-13',
}

/** Horizontal padding of an interactive control. */
export const controlPadding: Record<Size, string> = {
  sm: 'px-3.5',
  md: 'px-5',
  lg: 'px-7',
}

/** Gap between the parts of an interactive control. */
export const controlGap: Record<Size, string> = {
  sm: 'gap-1.5',
  md: 'gap-2',
  lg: 'gap-2.5',
}

/** Type size of an interactive control. */
export const controlText: Record<Size, string> = {
  sm: 'text-[11px]',
  md: 'text-xs',
  lg: 'text-sm',
}

/** Horizontal padding of a text field. */
export const fieldPadding: Record<Size, string> = {
  sm: 'px-3',
  md: 'px-4',
  lg: 'px-5',
}

/** The only font sizes used anywhere on the website. */
export const text = {
  micro: 'text-[9px]',
  tiny: 'text-[10px]',
  label: 'text-[11px]',
  body: 'text-xs',
  bodyLg: 'text-sm',
  lead: 'text-base',
  title: 'text-lg',
  section: 'text-2xl',
  sectionLg: 'text-3xl',
  hero: 'text-4xl',
} as const

/** Heading scale — page, section and card titles. */
export const heading = {
  card: 'text-base',
  section: 'text-2xl md:text-3xl',
  page: 'text-3xl md:text-4xl',
} as const

/** Letter-spacing used by every uppercase label. */
export const tracking = {
  label: 'tracking-wider',
  kicker: 'tracking-[0.2em]',
} as const

/** Radius tokens. */
export const radius = {
  sm: 'rounded-lg',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  xl: 'rounded-3xl',
  pill: 'rounded-full',
} as const

/** Spacing rhythm inside a surface. */
export const space = {
  tight: 'space-y-1.5',
  stack: 'space-y-3',
  block: 'space-y-6',
  section: 'space-y-12',
  page: 'space-y-16',
} as const

/** Vertical rhythm between the chapters of a landing page. */
export const section = {
  y: 'pt-24',
  container: 'mx-auto max-w-8xl px-6 md:px-8',
  measure: 'mx-auto max-w-xl',
} as const

/** Page shells for the public routes. */
export const page = {
  shell: 'mx-auto w-full max-w-7xl px-6 py-8',
  wide: 'mx-auto w-full max-w-8xl px-6 md:px-8',
} as const

/** Card padding — one value per card density. */
export const cardPadding = {
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
} as const
