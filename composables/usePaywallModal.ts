// Глобальное состояние модального окна подключения PRO.
// useState обеспечивает SSR-безопасный singleton на уровне приложения.

export interface PaywallModalPayload {
  /** Заголовок/поле, на которое нажали (например, «Юридический адрес»). */
  title?: string
  /** Описание секции/подсказка из masked_fields. */
  preview?: string | null
  /** Название раздела (например, «Реквизиты»). */
  context?: string | null
}

export function usePaywallModal() {
  const isOpen = useState<boolean>('paywallModal:open', () => false)
  const title = useState<string>('paywallModal:title', () => '')
  const preview = useState<string>('paywallModal:preview', () => '')
  const context = useState<string>('paywallModal:context', () => '')

  function openPaywall(payload: PaywallModalPayload = {}) {
    title.value = payload.title || ''
    preview.value = payload.preview || ''
    context.value = payload.context || ''
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  return { isOpen, title, preview, context, openPaywall, close }
}
