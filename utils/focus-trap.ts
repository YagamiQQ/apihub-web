/**
 * Удерживает Tab/Shift+Tab внутри открытого диалога.
 * Нативная модальность Chromium/Firefox может выпускать фокус на body после
 * последнего элемента, поэтому диалоги дополнительно используют этот обработчик.
 */
export function trapDialogFocus(event: KeyboardEvent | Event): void {
  const key = (event as KeyboardEvent).key
  if (key !== 'Tab') return
  const root = event.currentTarget as HTMLElement | null
  if (!root) return
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter(el => el.getClientRects().length > 0 && !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true')
  if (!nodes.length) {
    event.preventDefault()
    root.focus()
    return
  }
  const first = nodes[0]!
  const last = nodes[nodes.length - 1]!
  const active = document.activeElement
  const inside = !!active && root.contains(active)
  if (event.shiftKey) {
    if (!inside || active === first) {
      event.preventDefault()
      last.focus()
    }
  } else if (!inside || active === last) {
    event.preventDefault()
    first.focus()
  }
}
