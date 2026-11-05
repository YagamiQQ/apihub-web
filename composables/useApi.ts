// composables/useApi.ts
// Обёртка над $fetch, автоматически добавляет Bearer JWT если он есть.

export function useApi() {
  const { accessToken, logout } = useAuth()

  async function api<T = any>(url: string, opts: any = {}): Promise<T> {
    const headers: Record<string, string> = { ...(opts.headers || {}) }
    if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`

    try {
      return await $fetch<T>(url, { ...opts, headers })
    } catch (e: any) {
      const status = e?.response?.status ?? e?.statusCode
      if (status === 401 || status === 403) {
        // токен протух — разлогиниваем и редирект на login
        logout()
      }
      throw e
    }
  }

  return { api }
}
