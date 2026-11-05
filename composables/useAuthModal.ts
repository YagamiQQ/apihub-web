// Глобальное состояние модального окна авторизации
// useState обеспечивает SSR-безопасный singleton на уровне приложения

export type AuthModalTab = 'login' | 'signup'

export function useAuthModal() {
  const isOpen = useState<boolean>('authModal:open', () => false)
  const activeTab = useState<AuthModalTab>('authModal:tab', () => 'login')

  function openLogin() {
    activeTab.value = 'login'
    isOpen.value = true
  }

  function openSignup() {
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
