const messages: Record<string, string> = {
  '-3340': 'Войдите в аккаунт.',
  '-3341': 'Объект не найден. Обновите список.',
  '-3342': 'Данные изменились. Обновите список и проверьте состав.',
  '-3343': 'Подтвердите удаление.',
  '-3344': 'Проверьте название, условия и идентификаторы.',
  '-3345': 'Превышен лимит. Уменьшите выборку.',
  '-3346': 'Файл больше 2 МБ.',
  '-3347': 'В файле больше 10 000 строк.',
  '-3348': 'Файл ещё формируется. Обновите статус.',
  '-3349': 'Срок хранения истёк. Создайте выгрузку повторно.',
  '-3350': 'Файл не сформирован. Повторите выгрузку.',
  '-3351': 'Выгрузка отменена. Создайте её повторно.',
  '-3352': 'Повтор недоступен. Обновите статус.',
  '-3353': 'Выберите от 2 до 10 разных ИНН или ОГРН.',
  '-3355': 'Выгрузка доступна на тарифе PRO Start или PRO Business. Оформите PRO, чтобы скачать выборку.',
  '-3354': 'Не удалось прочитать файл. Используйте CSV или TXT.',
  '-3304': 'Файл слишком большой. Сократите число компаний или полей.',
  REPORT_RETRY_REQUIRES_NEW_CHECK: 'Нужна новая проверка. Списания не было.',
  REPORT_CANCELLED: 'Выгрузка отменена.',
  REPORT_FAILED: 'Ошибка подготовки файла.',
  400: 'Проверьте введённые данные.',
  401: 'Войдите заново.',
  402: 'Проверьте тариф и доступный остаток.',
  403: 'Недостаточно прав для этого действия.',
  404: 'Запись не найдена.',
  409: 'Состояние изменилось. Обновите данные.',
  410: 'Срок хранения истёк или файл отозван.',
  422: 'Проверьте пароль и код подтверждения.',
  429: 'Слишком много запросов. Повторите позже.',
}

export function useWorkspace() {
  const { api } = useApi()
  const { accessToken } = useAuth()
  const busy = ref(false)
  const error = ref('')
  const keys = new Map<string, string>()
  const controller = new AbortController()
  onBeforeUnmount(() => controller.abort())
  watch(accessToken, () => controller.abort())

  async function request<T = any>(path: string, method = 'GET', body?: unknown, operation?: string) {
    const headers: Record<string, string> = {}
    if (operation) {
      if (!keys.has(operation)) keys.set(operation, crypto.randomUUID())
      headers['X-Idempotency-Key'] = keys.get(operation)!
    }
    const result = await api(`/api/v1/${path}`, { method, body, headers, cache: 'no-store', retry: 0, timeout: 20000, signal: controller.signal })
    if (result?.success === false) throw { data: result }
    if (operation) keys.delete(operation)
    return (result?.data ?? result) as T
  }

  async function run(action: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try { await action() }
    catch (e: any) {
      const code = e?.data?.error?.code ?? e?.data?.code
      error.value = messages[code] || messages[e?.response?.status] || 'Сервис недоступен. Повторите попытку.'
    } finally { busy.value = false }
  }

  function filenameFromDisposition(value: string | null): string {
    if (!value) return ''
    const utf = /filename\*=UTF-8''([^;]+)/i.exec(value)
    if (utf?.[1]) {
      try { return decodeURIComponent(utf[1].trim().replace(/^"|"$/g, '')) } catch { /* ignore */ }
    }
    const plain = /filename="?([^";]+)"?/i.exec(value)
    return plain?.[1]?.trim() || ''
  }

  async function download(path: string, fallback = 'export') {
    let responseHeaders: Headers | null = null
    const blob = await api<Blob>(`/api/v1/${path}`, {
      responseType: 'blob',
      cache: 'no-store',
      retry: 0,
      signal: controller.signal,
      onResponse(context: any) {
        responseHeaders = context?.response?.headers ?? null
      },
    })
    if (!(blob instanceof Blob) || !blob.size || blob.type.includes('text/html')) throw new Error()
    const filename = filenameFromDisposition(responseHeaders?.get('content-disposition') ?? null) || fallback
    const expiresAt = responseHeaders?.get('x-export-expires-at') || ''
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
    return { filename, expiresAt }
  }

  return { request, run, error, busy, download }
}
