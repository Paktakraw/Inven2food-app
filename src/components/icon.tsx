import { cn } from '@/lib/utils'

/**
 * Bootstrap Icons glyph (font, loaded once in the root layout). Decorative only: the text next to it
 * carries the meaning, so it is hidden from screen readers. `name` is the icon name without the "bi-" prefix.
 */
export function Icon({ name, className }: { name: string; className?: string }) {
  return <i aria-hidden="true" className={cn('bi', `bi-${name}`, className)} />
}
