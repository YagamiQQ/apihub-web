// composables/useApi.ts
// Обёртка над $fetch, автоматически добавляет Bearer JWT если он есть.

export function useApi() {
  const { accessToken, expire } = useAuth()

  async function api<T = any>(url: string, opts: any = {}): Promise<T> {
    const headers: Record<string, string> = { ...(opts.headers || {}) }
    const token = accessToken.value
    if (token) headers.Authorization = `Bearer ${token}`

    try {
      return await $fetch<T>(url, { ...opts, headers })
    } catch (e: any) {
      const status = e?.response?.status ?? e?.statusCode
      if (status === 401 && token && token === accessToken.value) expire()
      throw e
    }
  }

  return { api }
}
