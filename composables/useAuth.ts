// composables/useAuth.ts
// Хранит JWT access / refresh в cookies + пользователя в useState.
import { clearPartyCache } from '~/utils/party-cache'

interface AuthUser {
  id: number
  email: string
  inn?: string
  balance?: number | string
  emailVerified?: boolean
  admin?: boolean
  createdAt?: string
}

interface LoginResponse {
  userId: number
  email: string
  accessToken: string
  refreshToken: string
}

function cookiesUsable(): boolean {
  if (!import.meta.client) return true
  try {
    const probe = '__apihub_cookie_probe'
    document.cookie = `${probe}=1; path=/; SameSite=Lax`
    const ok = document.cookie.includes(`${probe}=1`)
    document.cookie = `${probe}=; max-age=0; path=/; SameSite=Lax`
    return ok
  } catch {
    return false
  }
}

function useAuthCookie(name: string, opts: Record<string, any>) {
  if (import.meta.client && !cookiesUsable()) {
    // Cookies запрещены: не роняем приложение, храним токен только в памяти вкладки.
    return ref<string | null>(null)
  }
  try {
    return useCookie<string | null>(name, opts)
  } catch {
    return ref<string | null>(null)
  }
}

export function useAuth() {
  const user = useState<AuthUser | null>('auth:user', () => null)
  const route = useRoute()
  const config = useRuntimeConfig()
  const returnTo = useState('auth:return', () => '')

  const accessToken = useAuthCookie('accessToken', {
    maxAge: 60 * 60,            // 1 час
    sameSite: 'lax',
    secure: false,              // TODO: true за https-прокси
  })
  const refreshToken = useAuthCookie('refreshToken', {
    maxAge: 60 * 60 * 24 * 30,  // 30 дней
    sameSite: 'lax',
    secure: false,
  })

  const isAuth = computed(() => !!accessToken.value && !!user.value)
  const isAdmin = computed(() => !!user.value?.admin)

  function clearLegacyBillingStorage() {
    if (!import.meta.client) return
    try { localStorage.removeItem('apihub:billing') } catch { /* Хранилище отключено */ }
  }

  function setReturnTo(raw?: string | null) {
    if (typeof raw !== 'string') return
    const value = raw.trim()
    if (!value.startsWith('/') || value.startsWith('//') || /^\/(login|signup|reset-password)(\/|\?|$)/.test(value)) return
    returnTo.value = value.slice(0, 500)
  }

  async function login(email: string, password: string) {
    const data = await $fetch<LoginResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    accessToken.value = data.accessToken
    refreshToken.value = data.refreshToken
    clearLegacyBillingStorage()
    if (!await fetchMe()) throw new Error('Профиль недоступен')
    return data
  }

  interface RegisterExtras {
    name?: string
    apisNeeded?: string[]
    purpose?: string
    volume?: string
  }

  async function register(email: string, password: string, extras: RegisterExtras = {}) {
    return await $fetch<any>(
      '/api/v1/auth/register',
      { method: 'POST', body: { email, password, ...extras } },
    )
  }

  async function verifyEmail(email: string, code: string) {
    const data = await $fetch<LoginResponse>('/api/v1/auth/verify-email', {
      method: 'POST',
      body: { email, code },
    })
    accessToken.value = data.accessToken
    refreshToken.value = data.refreshToken
    clearLegacyBillingStorage()
    if (!await fetchMe()) throw new Error('Профиль недоступен')
    return data
  }

  async function resendCode(email: string) {
    await $fetch('/api/v1/auth/resend-code', { method: 'POST', body: { email } })
  }

  async function fetchMe() {
    if (!accessToken.value) return null
    const token = accessToken.value
    try {
      const base = import.meta.server ? String(config.gatewayBase || '').replace(/\/$/, '') : ''
      const me = await $fetch<AuthUser>(`${base}/api/v1/account/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (token !== accessToken.value) return null
      const { id, email, balance, emailVerified, admin, createdAt } = me
      user.value = { id, email, balance, emailVerified, admin, createdAt }
      return user.value
    } catch (e: any) {
      if (token === accessToken.value && e?.response?.status === 401) expire()
      return null
    }
  }

  function clearSession() {
    accessToken.value = null
    refreshToken.value = null
    user.value = null
    if (import.meta.client) {
      clearNuxtData()
      clearPartyCache()
      clearLegacyBillingStorage()
      try { sessionStorage.removeItem('apihub:billing') } catch { /* Хранилище отключено */ }
    }
  }

  function expire() {
    if (!accessToken.value) return
    returnTo.value = /^\/(account|monitoring|pricing|companies|party\/(?:\d{10}|\d{13}))$/.test(route.path)
      ? route.fullPath : '/account'
    clearSession()
    if (import.meta.client) void navigateTo('/login', { replace: true })
  }

  function logout() {
    returnTo.value = ''
    clearSession()
    return navigateTo('/', { replace: true })
  }

  return { user, accessToken, refreshToken, isAuth, isAdmin, login, register, verifyEmail, resendCode, fetchMe, logout, expire, returnTo, setReturnTo }
}
