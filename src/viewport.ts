/**
 * Is this a phone-sized screen? The one breakpoint JS shares with the
 * `max-width: 760px` blocks in the stylesheets, where panes stack vertically.
 */
export function isPhone(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches
}
