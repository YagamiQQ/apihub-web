// Глобальное состояние модального окна авторизации
// useState обеспечивает SSR-безопасный singleton на уровне приложения

export type AuthModalTab = 'login' | 'signup'

function safeTarget(raw?: string): string {
  const value = String(raw || '').trim()
  if (!value.startsWith('/') || value.startsWith('//')) return ''
  if (/^\/(login|signup|reset-password)(\/|\?|$)/.test(value)) return ''
  return value.slice(0, 500)
}

export function useAuthModal() {
  const isOpen = useState<boolean>('authModal:open', () => false)
  const activeTab = useState<AuthModalTab>('authModal:tab', () => 'login')
  const returnTo = useState<string>('auth:return', () => '')

  function openLogin(target?: string) {
    const next = safeTarget(target)
    if (next) returnTo.value = next
    activeTab.value = 'login'
    isOpen.value = true
  }

  function openSignup(target?: string) {
    const next = safeTarget(target)
    if (next) returnTo.value = next
    activeTab.value = 'signup'
    isOpen.value = true
  }

  function close() {
    isOpen.value = false
  }

  function switchTab(tab: AuthModalTab) {
    activeTab.value = tab
  }

  return { isOpen, activeTab, openLogin, openSignup, close, switchTab }
}
