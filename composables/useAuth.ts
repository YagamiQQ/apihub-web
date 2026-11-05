// composables/useAuth.ts
// Хранит JWT access / refresh в cookies + пользователя в useState.

interface AuthUser {
  id: number
  email: string
  apiKey: string
  inn?: string
  balance?: number | string
  freeRequestsRemaining?: number
  emailVerified?: boolean
  admin?: boolean
  createdAt?: string
}

interface LoginResponse {
  userId: number
  email: string
  apiKey: string
  freeRequestsRemaining: number
  accessToken: string
  refreshToken: string
}

export function useAuth() {
  const user = useState<AuthUser | null>('auth:user', () => null)

  const accessToken = useCookie<string | null>('accessToken', {
    maxAge: 60 * 60,            // 1 час
    sameSite: 'lax',
    secure: false,              // TODO: true за https-прокси
  })
  const refreshToken = useCookie<string | null>('refreshToken', {
    maxAge: 60 * 60 * 24 * 30,  // 30 дней
    sameSite: 'lax',
    secure: false,
  })

  const isAuth = computed(() => !!accessToken.value && !!user.value)
  const isAdmin = computed(() => !!user.value?.admin)

  async function login(email: string, password: string) {
    const data = await $fetch<LoginResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    accessToken.value = data.accessToken
    refreshToken.value = data.refreshToken
    await fetchMe()
    return data
  }

  interface RegisterExtras {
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
    await fetchMe()
    return data
  }

  async function resendCode(email: string) {
    await $fetch('/api/v1/auth/resend-code', { method: 'POST', body: { email } })
  }

  async function fetchMe() {
    if (!accessToken.value) return null
    try {
      const me = await $fetch<AuthUser>('/api/v1/account/me', {
        headers: { Authorization: `Bearer ${accessToken.value}` },
      })
      user.value = me
      return me
    } catch (e: any) {
      // токен протух — чистим
      accessToken.value = null
      refreshToken.value = null
      user.value = null
      return null
    }
  }

  function logout() {
    accessToken.value = null
    refreshToken.value = null
    user.value = null
    navigateTo('/')
  }

  return { user, accessToken, refreshToken, isAuth, isAdmin, login, register, verifyEmail, resendCode, fetchMe, logout }
}
