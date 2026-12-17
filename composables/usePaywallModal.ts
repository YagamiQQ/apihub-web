// Глобальное состояние модального окна подключения PRO.
// useState обеспечивает SSR-безопасный singleton на уровне приложения.

export interface PaywallModalPayload {
  /** Заголовок/поле, на которое нажали (например, «Юридический адрес»). */
  title?: string
  /** Описание секции/подсказка из masked_fields. */
  preview?: string | null
  /** Название раздела (например, «Реквизиты»). */
  context?: string | null
  /** Поле отсутствует в нашем источнике — показать пояснение. */
  missing?: boolean
}

export function usePaywallModal() {
  const isOpen = useState<boolean>('paywallModal:open', () => false)
  const title = useState<string>('paywallModal:title', () => '')
  const preview = useState<string>('paywallModal:preview', () => '')
  const context = useState<string>('paywallModal:context', () => '')
  const missing = useState<boolean>('paywallModal:missing', () => false)

  function openPaywall(payload: PaywallModalPayload = {}) {
    title.value = payload.title || ''
    preview.value = payload.preview || ''
    context.value = payload.context || ''
    missing.value = payload.missing === true
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  return { isOpen, title, preview, context, missing, openPaywall, close }
}
