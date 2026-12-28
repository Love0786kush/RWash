// Class-name joiner.
//
// `twMerge` resolves Tailwind conflicts so a caller can override a component
// default (e.g. `className="w-full"`) without both classes surviving and
// fighting over the same CSS property. Without it, `p-1.5` from a component
// and `p-0` from a caller both land in the class list and the winner depends
// on stylesheet order — the classic "size mapping does not apply" bug.
import { twMerge } from 'tailwind-merge'

export type ClassValue = string | number | null | undefined | false | ClassValue[]

export function cn(...inputs: ClassValue[]): string {
  const out: string[] = []
  const walk = (value: ClassValue) => {
    if (!value && value !== 0) return
    if (Array.isArray(value)) {
      value.forEach(walk)
      return
    }
    out.push(String(value))
  }
  inputs.forEach(walk)
  return twMerge(out.join(' '))
}
