// Единый источник статуса PRO-тарифа для выгрузок подборки и разделов карточки.
// Использует существующий endpoint /api/v1/account/suggest-subscription (checkProPlan).
// Запрос выполняется один раз на токен и только на клиенте; гость не делает запросов.

export const PARTY_PRO_PLANS = ['PRO_START', 'PRO_BUSINESS', 'MAX'] as const

interface PartyPlanState {
  token: string | null
  loaded: boolean
  loading: boolean
  plan: string
  checkProPlan: string
  pro: boolean
  error: string
  /** Сколько проверок PRO осталось — для информационной подсказки, не для гейта. */
  checkProRemaining: number | null
}

export function usePartyPlan() {
  const { accessToken } = useAuth()
  const { api } = useApi()

  const state = useState<PartyPlanState>('party:plan', () => ({
    token: null,
    loaded: false,
    loading: false,
    plan: '',
    checkProPlan: '',
    pro: false,
    error: '',
    checkProRemaining: null,
  }))

  const token = computed(() => (typeof accessToken.value === 'string' ? accessToken.value : ''))

  function reset() {
    state.value = {
      token: null,
      loaded: false,
      loading: false,
      plan: '',
      checkProPlan: '',
      pro: false,
      error: '',
      checkProRemaining: null,
    }
  }

  async function load(force = false) {
    const currentToken = token.value
    if (!currentToken) {
      if (state.value.token !== null || state.value.loaded) reset()
      return
    }
    if (!force && state.value.token === currentToken && (state.value.loaded || state.value.loading)) return
    state.value = {
      token: currentToken,
      loaded: false,
      loading: true,
      plan: '',
      checkProPlan: '',
      pro: false,
      error: '',
      checkProRemaining: null,
    }
    try {
      const data = await api<any>('/api/v1/account/suggest-subscription', {
        cache: 'no-store',
        retry: 0,
        timeout: 15000,
      })
      if (token.value !== currentToken) return
      const plan = String(data?.plan || '').toUpperCase()
      const checkProPlan = String(data?.checkProPlan || '').toUpperCase()
      const remaining = Number(data?.checkProRemaining)
      state.value = {
        token: currentToken,
        loaded: true,
        loading: false,
        plan,
        checkProPlan,
        pro: (PARTY_PRO_PLANS as readonly string[]).includes(checkProPlan),
        error: '',
        checkProRemaining: Number.isFinite(remaining) ? remaining : null,
      }
    } catch {
      if (token.value !== currentToken) return
      // Ошибка тарифа не должна ломать карточку: считаем доступ бесплатным,
      // но сохраняем причину, чтобы UI мог показать нейтральную подсказку.
      state.value = {
        token: currentToken,
        loaded: true,
        loading: false,
        plan: '',
        checkProPlan: '',
        pro: false,
        error: 'Не удалось проверить тариф',
        checkProRemaining: null,
      }
    }
  }

  onMounted(() => {
    if (token.value) void load()
  })

  watch(token, (next, prev) => {
    if (!next) {
      reset()
      return
    }
    if (next !== prev) void load()
  })

  const ready = computed(() => !token.value || (state.value.token === token.value && state.value.loaded))
  const loading = computed(() => !!token.value && !ready.value)
  const isPro = computed(() => !!token.value && ready.value && state.value.pro)
  const planLabel = computed(() => {
    const value = state.value.checkProPlan || state.value.plan
    if (!ready.value) return ''
    if (value === 'PRO_START') return 'PRO Start'
    if (value === 'PRO_BUSINESS') return 'PRO Business'
    if (value === 'MAX') return 'PRO'
    return value && value !== 'NONE' ? value : 'Бесплатно'
  })

  return {
    state,
    ready,
    loading,
    isPro,
    planLabel,
    load,
    reset,
  }
}
