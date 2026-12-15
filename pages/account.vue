<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: 'Личный кабинет — API Hub' })

type AccountTab = 'general' | 'stats' | 'transactions' | 'billing'

interface TabDef { key: AccountTab; label: string }
const tabs: TabDef[] = [
  { key: 'general',      label: 'Общее'               },
  { key: 'stats',        label: 'Статистика'           },
  { key: 'transactions', label: 'Приход-расход'        },
  { key: 'billing',      label: 'Реквизиты для акта'  },
]
const activeTab = ref<AccountTab>('general')

// ─── Interfaces ───────────────────────────────────────────────
interface Stats {
  totalRequests30d: number
  successfulRequests30d: number
  failedRequests30d: number
  totalCost30d: number | string
  avgResponseTimeMs: number
  requestsByDay: Record<string, number>
  topEndpoints: Array<{ endpoint: string; count: number }>
  balance: number | string
  freeRequestsRemaining: number
}

interface Transaction {
  id: number
  endpointKey: string
  displayName?: string
  cost: number | string
  status: 'SUCCESS' | 'FAILED' | 'REFUNDED'
  fromCache: boolean
  fromFreeQuota: boolean
  responseTimeMs: number | null
  errorMessage: string | null
  createdAt: string
}

interface MonthRow {
  month: string
  totalRequests: number
  successfulRequests: number
  failedRequests: number
  totalCost: number | string
  avgResponseTimeMs: number
}

// ─── State ────────────────────────────────────────────────────
const { user, fetchMe, resendCode } = useAuth()
const { api } = useApi()
const toast = useToast()

const stats  = ref<Stats | null>(null)
const txs    = ref<Transaction[]>([])
const txTotal = ref(0)
const months = ref<MonthRow[]>([])
const loading = ref(true)

// General tab
const apiKeyShown   = ref(false)
const copied        = ref(false)
const resending     = ref(false)
const regenerating  = ref(false)

// Password change
const pwForm = reactive({ current: '', next: '', confirm: '' })
const pwLoading = ref(false)
const pwError = ref<string | null>(null)
const pwSuccess = ref(false)
const showPwCurrent = ref(false)
const showPwNext = ref(false)

// Stats tab
const selectedApiKey = ref<string | null>(null)

// Transactions tab
const txFilter = ref<'all' | 'debit'>('all')

// Billing tab — реквизиты (сохраняются в localStorage)
const billingForm = reactive({
  orgName:  '',
  inn:      '',
  kpp:      '',
  contact:  '',
  phone:    '',
  address:  '',
})
const billingSaving = ref(false)
const billingSaved  = ref(false)

// Invoice modal — счёт для юрлиц (предоплата)
const invoiceModal   = ref(false)
const invoiceAmount  = ref(9900)
const invoiceForm    = reactive({ orgName: '', inn: '', kpp: '', contact: '', phone: '', address: '' })
const invoiceSending = ref(false)

function openInvoice() {
  // Предзаполнить из реквизитов, если есть
  invoiceForm.orgName  = billingForm.orgName
  invoiceForm.inn      = billingForm.inn
  invoiceForm.kpp      = billingForm.kpp
  invoiceForm.contact  = billingForm.contact
  invoiceForm.phone    = billingForm.phone
  invoiceForm.address  = billingForm.address
  invoiceModal.value   = true
}

async function submitInvoice() {
  if (!invoiceForm.orgName || !invoiceForm.inn) {
    toast.add({ title: 'Укажите организацию и ИНН', color: 'error', icon: 'i-lucide-circle-alert' })
    return
  }
  invoiceSending.value = true
  try {
    await api('/api/v1/account/invoice', {
      method: 'POST',
      body: {
        amount:  invoiceAmount.value,
        orgName: invoiceForm.orgName,
        inn:     invoiceForm.inn,
        kpp:     invoiceForm.kpp,
        contact: invoiceForm.contact,
        phone:   invoiceForm.phone,
        address: invoiceForm.address,
      },
    })
    invoiceModal.value = false
    toast.add({ title: 'Счёт сформирован', description: 'Мы пришлём PDF на вашу почту в течение нескольких минут', color: 'success', icon: 'i-lucide-file-text' })
    // Сохраним реквизиты для будущих счетов
    Object.assign(billingForm, invoiceForm)
    localStorage.setItem('apihub:billing', JSON.stringify({ ...billingForm }))
  } catch {
    toast.add({ title: 'Не удалось сформировать счёт', description: 'Попробуйте позже или напишите нам', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    invoiceSending.value = false
  }
}

// ─── Load ─────────────────────────────────────────────────────
async function load() {
  loading.value = true
  try {
    await fetchMe()
    const [s, t, m] = await Promise.all([
      api<Stats>('/api/v1/account/stats'),
      api<{ total: number; items: Transaction[] }>('/api/v1/account/transactions?size=200'),
      api<{ months: MonthRow[] }>('/api/v1/account/stats/monthly'),
    ])
    stats.value  = s
    txs.value    = t.items
    txTotal.value = t.total
    months.value = m.months
  } finally {
    loading.value = false
  }
  // Load billing details from localStorage
  const saved = localStorage.getItem('apihub:billing')
  if (saved) Object.assign(billingForm, JSON.parse(saved))
}

onMounted(load)

// ─── General helpers ──────────────────────────────────────────
async function copyKey() {
  if (!user.value?.apiKey) return
  await navigator.clipboard.writeText(user.value.apiKey)
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

function maskKey(k?: string) {
  if (!k) return ''
  return k.slice(0, 7) + '•'.repeat(Math.max(0, k.length - 11)) + k.slice(-4)
}

async function resendConfirmation() {
  if (!user.value?.email) return
  resending.value = true
  try {
    await resendCode(user.value.email)
    toast.add({ title: 'Письмо отправлено', icon: 'i-lucide-mail', color: 'success' })
  } catch {
    toast.add({ title: 'Не удалось отправить', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    resending.value = false
  }
}

async function regenerateKey() {
  if (!confirm('Текущий API-ключ перестанет работать сразу после замены. Продолжить?')) return
  regenerating.value = true
  try {
    await api('/api/v1/account/regenerate-key', { method: 'POST' })
    await fetchMe()
    toast.add({ title: 'API-ключ обновлён', icon: 'i-lucide-key-round', color: 'success' })
  } catch {
    toast.add({ title: 'Не удалось обновить ключ', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    regenerating.value = false
  }
}

async function changePassword() {
  pwError.value = null
  pwSuccess.value = false
  if (!pwForm.current) { pwError.value = 'Введите текущий пароль'; return }
  if (pwForm.next.length < 8) { pwError.value = 'Новый пароль — минимум 8 символов'; return }
  if (pwForm.next !== pwForm.confirm) { pwError.value = 'Пароли не совпадают'; return }
  pwLoading.value = true
  try {
    await api('/api/v1/account/change-password', {
      method: 'POST',
      body: { currentPassword: pwForm.current, newPassword: pwForm.next },
    })
    pwSuccess.value = true
    pwForm.current = ''; pwForm.next = ''; pwForm.confirm = ''
    toast.add({ title: 'Пароль изменён', icon: 'i-lucide-lock', color: 'success' })
  } catch (e: any) {
    pwError.value = e?.data?.message || 'Не удалось изменить пароль'
  } finally {
    pwLoading.value = false
  }
}

// ─── Stats helpers ────────────────────────────────────────────
// Aggregate per-API stats from transactions
const apiStats = computed(() => {
  const map: Record<string, { key: string; name: string; total: number; success: number; failed: number; cost: number }> = {}
  for (const tx of txs.value) {
    const k = tx.endpointKey
    if (!map[k]) map[k] = { key: k, name: tx.displayName || tx.endpointKey, total: 0, success: 0, failed: 0, cost: 0 }
    map[k].total++
    if (tx.status === 'SUCCESS') map[k].success++
    else if (tx.status === 'FAILED') map[k].failed++
    map[k].cost += Number(tx.cost ?? 0)
  }
  return Object.values(map).sort((a, b) => b.total - a.total)
})

// Monthly rows for selected API (or all)
const statsMonths = computed(() => {
  if (!selectedApiKey.value) return months.value
  const map: Record<string, { month: string; totalRequests: number; successfulRequests: number; failedRequests: number; totalCost: number }> = {}
  for (const tx of txs.value) {
    if (tx.endpointKey !== selectedApiKey.value) continue
    const m = tx.createdAt.slice(0, 7)
    if (!map[m]) map[m] = { month: m, totalRequests: 0, successfulRequests: 0, failedRequests: 0, totalCost: 0 }
    map[m].totalRequests++
    if (tx.status === 'SUCCESS') map[m].successfulRequests++
    else if (tx.status === 'FAILED') map[m].failedRequests++
    map[m].totalCost += Number(tx.cost ?? 0)
  }
  return Object.values(map).sort((a, b) => b.month.localeCompare(a.month))
})

const selectedApiStats = computed(() =>
  selectedApiKey.value ? apiStats.value.find(a => a.key === selectedApiKey.value) : null
)

// ─── Transactions helpers ─────────────────────────────────────
const filteredTxs = computed(() => {
  if (txFilter.value === 'debit') return txs.value.filter(t => Number(t.cost) > 0)
  return txs.value
})

// ─── Billing helpers ──────────────────────────────────────────
function saveBilling() {
  billingSaving.value = true
  setTimeout(() => {
    localStorage.setItem('apihub:billing', JSON.stringify({ ...billingForm }))
    billingSaving.value = false
    billingSaved.value = true
    setTimeout(() => (billingSaved.value = false), 2000)
    toast.add({ title: 'Реквизиты сохранены', icon: 'i-lucide-check', color: 'success' })
  }, 300)
}

// ─── Formatting ───────────────────────────────────────────────
function fmtMoney(v: any) {
  const n = Number(v ?? 0)
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽'
}

function fmtMonthName(m: string) {
  const [y, mm] = m.split('-')
  const names = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь']
  return `${names[parseInt(mm, 10) - 1] || mm} ${y}`
}

function fmtDateTime(iso: string) {
  if (!iso) return ''
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const chartData = computed(() => {
  if (!stats.value?.requestsByDay) return []
  const dates = Object.keys(stats.value.requestsByDay).sort()
  const max = Math.max(1, ...Object.values(stats.value.requestsByDay))
  return dates.map(d => ({ date: d, count: stats.value!.requestsByDay[d], h: stats.value!.requestsByDay[d] / max * 100 }))
})
</script>

<template>
  <section class="account">
    <div class="container">
      <div class="account__head">
        <h1 class="account__title">Личный кабинет</h1>
        <NuxtLink to="/monitoring" class="btn btn--ghost btn--sm-cta">Мониторинг организаций</NuxtLink>
      </div>

      <!-- ══════════ TAB NAVIGATION ══════════ -->
      <div class="acctabs">
        <button
          v-for="t in tabs" :key="t.key"
          type="button"
          class="acctabs__tab"
          :class="{ 'acctabs__tab--active': activeTab === t.key }"
          @click="activeTab = t.key"
        >{{ t.label }}</button>
      </div>

      <!-- ══════════ TAB CONTENT WRAPPER ══════════ -->
      <div class="acctab-body">

        <!-- ─────────── TAB 1: ОБЩЕЕ ─────────── -->
        <div v-show="activeTab === 'general'" class="tab-general">
          <div class="tab-general__grid">

            <!-- LEFT: email + keys -->
            <div class="tab-general__left">

              <!-- Email section -->
              <div class="accsec">
                <h3 class="accsec__title">Имя и почта</h3>
                <div class="accsec__field">
                  <div class="accsec__label">Электронная почта</div>
                  <div class="accsec__value">
                    {{ user?.email ?? '—' }}
                    <span v-if="user?.emailVerified" class="acc-status acc-status--ok">✓ подтверждена</span>
                    <span v-else class="acc-status acc-status--warn">⚠ не подтверждена</span>
                  </div>
                  <div v-if="!user?.emailVerified" class="accsec__warning">
                    <p>Пройдите по ссылке в письме, чтобы подтвердить почту.</p>
                    <button
                      class="accsec__link"
                      :disabled="resending"
                      @click="resendConfirmation"
                    >{{ resending ? 'Отправляем…' : 'Отправить подтверждение ещё раз' }}</button>
                  </div>
                </div>
              </div>

              <!-- API Key section -->
              <div class="accsec">
                <h3 class="accsec__title">Ключи</h3>
                <div class="accsec__field">
                  <div class="accsec__label">API-ключ</div>
                  <div v-if="loading" class="accsec__value"><USkeleton class="h-4 w-64" /></div>
                  <div v-else class="accsec__key-row">
                    <code class="accsec__key">{{ apiKeyShown ? user?.apiKey : maskKey(user?.apiKey) }}</code>
                    <button class="accsec__link" @click="apiKeyShown = !apiKeyShown">
                      {{ apiKeyShown ? 'скрыть' : 'показать' }}
                    </button>
                    <button class="accsec__link" @click="copyKey">
                      {{ copied ? '✓ скопировано' : 'копировать' }}
                    </button>
                    <button class="accsec__link accsec__link--danger" :disabled="regenerating" @click="regenerateKey">
                      {{ regenerating ? 'обновляем…' : 'сгенерировать новый' }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Password change section -->
              <div class="accsec">
                <h3 class="accsec__title">Безопасность</h3>
                <form class="pw-form" @submit.prevent="changePassword">
                  <div class="pw-form__row">
                    <label class="pw-form__label">Текущий пароль</label>
                    <div class="pw-form__field">
                      <input
                        v-model="pwForm.current"
                        :type="showPwCurrent ? 'text' : 'password'"
                        class="pw-form__input"
                        placeholder="Текущий пароль"
                        autocomplete="current-password"
                      />
                      <button type="button" class="pw-form__eye" @click="showPwCurrent = !showPwCurrent">
                        <UIcon :name="showPwCurrent ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
                      </button>
                    </div>
                  </div>
                  <div class="pw-form__row">
                    <label class="pw-form__label">Новый пароль</label>
                    <div class="pw-form__field">
                      <input
                        v-model="pwForm.next"
                        :type="showPwNext ? 'text' : 'password'"
                        class="pw-form__input"
                        placeholder="Минимум 8 символов"
                        autocomplete="new-password"
                        minlength="8"
                      />
                      <button type="button" class="pw-form__eye" @click="showPwNext = !showPwNext">
                        <UIcon :name="showPwNext ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
                      </button>
                    </div>
                  </div>
                  <div class="pw-form__row">
                    <label class="pw-form__label">Повтор пароля</label>
                    <input
                      v-model="pwForm.confirm"
                      type="password"
                      class="pw-form__input"
                      placeholder="Повторите новый пароль"
                      autocomplete="new-password"
                    />
                  </div>
                  <div v-if="pwError" class="pw-form__error">{{ pwError }}</div>
                  <div v-if="pwSuccess" class="pw-form__success">Пароль успешно изменён</div>
                  <button type="submit" class="btn btn--primary pw-form__submit" :disabled="pwLoading">
                    {{ pwLoading ? 'Сохраняем…' : 'Изменить пароль' }}
                  </button>
                </form>
              </div>

            </div>

            <!-- RIGHT: balance + free quota -->
            <div class="tab-general__right">

              <!-- Balance card -->
              <div class="acc-card">
                <div class="acc-card__title">Деньги</div>
                <div v-if="loading"><USkeleton class="h-8 w-32 mb-3" /></div>
                <template v-else>
                  <div class="acc-card__balance">
                    <span class="acc-card__balance-num">{{ fmtMoney(user?.balance) }}</span>
                    <span class="acc-card__balance-label">на счету</span>
                  </div>
                  <div class="acc-card__actions">
                    <button class="btn btn--outline" @click="toast.add({ title: 'Оплата картой — скоро', color: 'neutral' })">
                      картой
                    </button>
                    <button class="btn btn--outline" @click="openInvoice">
                      счёт для юрлиц
                    </button>
                  </div>
                </template>
              </div>

              <!-- Free quota card -->
              <div class="acc-card">
                <div class="acc-card__title">Бесплатные запросы</div>
                <div v-if="loading"><USkeleton class="h-4 w-full" /></div>
                <template v-else>
                  <div class="acc-card__free-label">Компания по email</div>
                  <div class="acc-card__free">
                    <span class="acc-card__free-num">{{ user?.freeRequestsRemaining ?? 0 }}</span>
                    <span class="acc-card__free-of">/ 100 всего</span>
                  </div>
                  <div class="progress mt-2">
                    <div class="progress__bar"
                      :style="{ width: Math.min(100, (user?.freeRequestsRemaining ?? 0) / 100 * 100) + '%' }"
                    ></div>
                  </div>
                  <div class="acc-card__free-note">Все остальные API — платно за каждый вызов</div>
                </template>
              </div>

            </div>
          </div>
        </div>

        <!-- ─────────── TAB 2: СТАТИСТИКА ─────────── -->
        <div v-show="activeTab === 'stats'" class="tab-stats">

          <!-- API selector -->
          <div class="api-selector">
            <button
              type="button"
              class="api-selector__btn"
              :class="{ 'api-selector__btn--active': selectedApiKey === null }"
              @click="selectedApiKey = null"
            >Все API</button>
            <button
              v-for="a in apiStats" :key="a.key"
              type="button"
              class="api-selector__btn"
              :class="{ 'api-selector__btn--active': selectedApiKey === a.key }"
              @click="selectedApiKey = a.key"
            >{{ a.name }}</button>
          </div>

          <!-- Summary cards -->
          <div class="stats-summary" v-if="!loading">
            <template v-if="selectedApiKey && selectedApiStats">
              <div class="stats-card">
                <div class="stats-card__label">Запросов (100 последних)</div>
                <div class="stats-card__value">{{ selectedApiStats.total.toLocaleString('ru-RU') }}</div>
              </div>
              <div class="stats-card">
                <div class="stats-card__label">Успешно</div>
                <div class="stats-card__value text-green">{{ selectedApiStats.success }}</div>
              </div>
              <div class="stats-card">
                <div class="stats-card__label">Ошибок</div>
                <div class="stats-card__value text-red">{{ selectedApiStats.failed }}</div>
              </div>
              <div class="stats-card">
                <div class="stats-card__label">Потрачено</div>
                <div class="stats-card__value">{{ fmtMoney(selectedApiStats.cost) }}</div>
              </div>
            </template>
            <template v-else-if="stats">
              <div class="stats-card">
                <div class="stats-card__label">Запросов за 30 дней</div>
                <div class="stats-card__value">{{ stats.totalRequests30d.toLocaleString('ru-RU') }}</div>
              </div>
              <div class="stats-card">
                <div class="stats-card__label">Успешно</div>
                <div class="stats-card__value text-green">{{ stats.successfulRequests30d }}</div>
              </div>
              <div class="stats-card">
                <div class="stats-card__label">Ошибок</div>
                <div class="stats-card__value text-red">{{ stats.failedRequests30d }}</div>
              </div>
              <div class="stats-card">
                <div class="stats-card__label">Потрачено за 30 дней</div>
                <div class="stats-card__value">{{ fmtMoney(stats.totalCost30d) }}</div>
              </div>
            </template>
          </div>
          <div class="stats-summary" v-else>
            <div v-for="i in 4" :key="i" class="stats-card">
              <USkeleton class="h-3 w-24 mb-2" /><USkeleton class="h-7 w-20" />
            </div>
          </div>

          <!-- Chart (all APIs only) -->
          <div v-if="!selectedApiKey && chartData.length" class="stats-chart-wrap">
            <div class="stats-chart-title">Запросы по дням (30 дней)</div>
            <div class="stats-chart">
              <div
                v-for="(d, i) in chartData" :key="i"
                class="stats-chart__bar"
                :style="{ height: Math.max(2, d.h) + '%' }"
                :title="`${d.date}: ${d.count}`"
              ></div>
            </div>
          </div>

          <!-- Monthly table -->
          <div class="stats-table-wrap" v-if="statsMonths.length">
            <div class="stats-table-title">По месяцам</div>
            <div class="stats-month-table">
              <div class="stats-month-table__head">
                <div>Месяц</div>
                <div>Запросов</div>
                <div>Успех</div>
                <div>Ошибок</div>
                <div>Потрачено</div>
              </div>
              <div v-for="m in statsMonths" :key="m.month" class="stats-month-table__row">
                <div><b>{{ fmtMonthName(m.month) }}</b></div>
                <div>{{ m.totalRequests.toLocaleString('ru-RU') }}</div>
                <div class="text-green">{{ m.successfulRequests }}</div>
                <div class="text-red">{{ m.failedRequests }}</div>
                <div>{{ fmtMoney(m.totalCost) }}</div>
              </div>
            </div>
          </div>
          <div v-else-if="!loading" class="acctab-empty">Данных пока нет — начните использовать API</div>

        </div>

        <!-- ─────────── TAB 3: ПРИХОД-РАСХОД ─────────── -->
        <div v-show="activeTab === 'transactions'" class="tab-tx">

          <div class="tx-filters">
            <button
              v-for="f in [{ key: 'all', label: 'Все' }, { key: 'debit', label: 'Списания' }]"
              :key="f.key"
              type="button"
              class="tx-filter"
              :class="{ 'tx-filter--active': txFilter === f.key }"
              @click="txFilter = (f.key as any)"
            >{{ f.label }}</button>
            <span class="tx-filters__hint">показано {{ filteredTxs.length }} из {{ txTotal }}</span>
          </div>

          <div v-if="loading" class="tx-skeleton">
            <USkeleton v-for="i in 5" :key="i" class="h-12 w-full" />
          </div>

          <div v-else-if="filteredTxs.length" class="tx-list">
            <div class="tx-list__head">
              <div>Дата</div>
              <div>Услуга</div>
              <div>Статус</div>
              <div>Ответ</div>
              <div class="tx-list__amount-col">Сумма</div>
            </div>
            <div v-for="t in filteredTxs" :key="t.id" class="tx-list__row">
              <div class="tx-list__date">{{ fmtDateTime(t.createdAt) }}</div>
              <div>
                <div class="tx-list__name">{{ t.displayName || t.endpointKey }}</div>
                <code class="tx-list__key">{{ t.endpointKey }}</code>
              </div>
              <div>
                <span
                  class="tx-status"
                  :class="t.status === 'SUCCESS' ? 'tx-status--ok' : t.status === 'FAILED' ? 'tx-status--err' : 'tx-status--neutral'"
                >{{ t.status === 'SUCCESS' ? 'Успех' : t.status === 'FAILED' ? 'Ошибка' : 'Возврат' }}</span>
                <span v-if="t.fromCache" class="tx-badge">cache</span>
                <span v-if="t.fromFreeQuota" class="tx-badge">free</span>
              </div>
              <div class="muted">{{ t.responseTimeMs != null ? t.responseTimeMs + ' ms' : '—' }}</div>
              <div class="tx-list__amount" :class="Number(t.cost) > 0 ? 'tx-list__amount--debit' : ''">
                {{ Number(t.cost) > 0 ? '−' : '' }}{{ fmtMoney(t.cost) }}
              </div>
            </div>
          </div>
          <div v-else class="acctab-empty">Транзакций пока нет</div>

        </div>

        <!-- ─────────── TAB 4: РЕКВИЗИТЫ ─────────── -->
        <div v-show="activeTab === 'billing'" class="tab-billing">
          <div class="tab-billing__grid">
            <div class="tab-billing__form">
              <div class="billing-field">
                <label class="billing-label">Наименование организации</label>
                <input v-model="billingForm.orgName" class="billing-input" placeholder="ООО Компания" />
              </div>
              <div class="billing-row">
                <div class="billing-field">
                  <label class="billing-label">ИНН</label>
                  <input v-model="billingForm.inn" class="billing-input" placeholder="7712345678" maxlength="12" />
                </div>
                <div class="billing-field">
                  <label class="billing-label">КПП</label>
                  <input v-model="billingForm.kpp" class="billing-input" placeholder="771201001" maxlength="9" />
                </div>
              </div>
              <div class="billing-field">
                <label class="billing-label">Контактное лицо</label>
                <input v-model="billingForm.contact" class="billing-input" placeholder="Иванов Иван Иванович" />
              </div>
              <div class="billing-field">
                <label class="billing-label">Телефон</label>
                <input v-model="billingForm.phone" class="billing-input" placeholder="+7 (999) 000-00-00" type="tel" />
              </div>
              <div class="billing-field">
                <label class="billing-label">Адрес доставки документов</label>
                <input v-model="billingForm.address" class="billing-input" placeholder="г. Москва, ул. Ленина, д. 1, офис 2" />
              </div>
              <button
                type="button"
                class="btn btn--primary"
                :disabled="billingSaving"
                @click="saveBilling"
              >{{ billingSaved ? '✓ Сохранено' : billingSaving ? 'Сохраняем…' : 'Сохранить реквизиты' }}</button>
            </div>

            <div class="tab-billing__info">
              <div class="acc-card">
                <div class="acc-card__title">Зачем заполнять?</div>
                <p class="acc-card__text">
                  Мы используем реквизиты для формирования закрывающих документов — актов и счетов-фактур.
                  Документы отправляются на указанный адрес в начале следующего месяца.
                </p>
              </div>
              <div class="acc-card">
                <div class="acc-card__title">Закрывающие документы</div>
                <p class="acc-card__text">
                  За предыдущий месяц — до 15-го числа.<br>
                  Формат: акт оказанных услуг + реестр запросов в CSV.
                </p>
              </div>
            </div>
          </div>
        </div>

      </div><!-- /acctab-body -->
    </div>
  </section>

  <!-- ══════════ INVOICE MODAL ══════════ -->
  <Teleport to="body">
    <div v-if="invoiceModal" class="inv-overlay" @click.self="invoiceModal = false">
      <div class="inv-modal">

        <div class="inv-modal__head">
          <h2 class="inv-modal__title">Счёт на оплату</h2>
          <button class="inv-modal__close" @click="invoiceModal = false" aria-label="Закрыть">✕</button>
        </div>

        <div class="inv-modal__body">

          <!-- Сумма -->
          <div class="inv-section">
            <div class="inv-label">Сумма пополнения, ₽</div>
            <div class="inv-amounts">
              <button
                v-for="preset in [9900, 19900, 49900, 99900]"
                :key="preset"
                type="button"
                class="inv-amount-btn"
                :class="{ 'inv-amount-btn--active': invoiceAmount === preset }"
                @click="invoiceAmount = preset"
              >{{ preset.toLocaleString('ru-RU') }} ₽</button>
            </div>
            <div class="inv-amount-custom">
              <input
                v-model.number="invoiceAmount"
                type="number"
                class="billing-input"
                placeholder="Или введите сумму вручную"
                min="1000"
              />
            </div>
          </div>

          <div class="inv-divider"></div>

          <!-- Реквизиты -->
          <div class="inv-section">
            <div class="inv-label">Реквизиты организации</div>

            <div class="billing-field">
              <label class="billing-label">Организация *</label>
              <input v-model="invoiceForm.orgName" class="billing-input" placeholder='ООО "Компания"' />
            </div>

            <div class="billing-row">
              <div class="billing-field">
                <label class="billing-label">ИНН *</label>
                <input v-model="invoiceForm.inn" class="billing-input" placeholder="7712345678" maxlength="12" />
              </div>
              <div class="billing-field">
                <label class="billing-label">КПП</label>
                <input v-model="invoiceForm.kpp" class="billing-input" placeholder="771201001" maxlength="9" />
              </div>
            </div>

            <div class="billing-field">
              <label class="billing-label">Контактное лицо</label>
              <input v-model="invoiceForm.contact" class="billing-input" placeholder="Иванов Иван Иванович" />
            </div>

            <div class="billing-field">
              <label class="billing-label">Телефон</label>
              <input v-model="invoiceForm.phone" class="billing-input" placeholder="+7 (999) 000-00-00" type="tel" />
            </div>

            <div class="billing-field">
              <label class="billing-label">Адрес доставки счёта</label>
              <input v-model="invoiceForm.address" class="billing-input" placeholder="г. Москва, ул. Ленина, д. 1" />
            </div>
          </div>

          <p class="inv-note">
            Счёт — не первичный документ и не требуется для бухгалтерского учёта.
            После оплаты баланс пополнится автоматически. Закрывающие документы (акт) — по запросу.
          </p>

          <button
            type="button"
            class="btn btn--primary inv-submit"
            :disabled="invoiceSending"
            @click="submitInvoice"
          >{{ invoiceSending ? 'Формируем…' : 'Сформировать счёт' }}</button>

        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* ══════ ACCOUNT SHELL ══════ */
.account {
  padding: 40px 0 80px;
}

.account__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

/* ══════ TAB NAVIGATION ══════ */
.acctabs {
  display: flex;
  border-bottom: 1px solid var(--line);
  margin-bottom: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.acctabs::-webkit-scrollbar { display: none; }

.acctabs__tab {
  padding: 11px 18px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-soft);
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
  transition: color 0.15s, border-color 0.15s;
  margin-bottom: -1px;
}
.acctabs__tab:hover { color: var(--brand); }
.acctabs__tab--active {
  color: var(--brand);
  border-bottom-color: var(--brand);
  font-weight: 700;
}

/* ══════ TAB CONTENT WRAPPER ══════ */
.acctab-body {
  border: 1px solid var(--line);
  border-top: none;
  border-radius: 0 0 var(--radius-lg) var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  min-height: 400px;
}

.acctab-empty {
  padding: 48px 24px;
  text-align: center;
  font-size: 14px;
  color: var(--text-mute);
}

/* ══════ TAB 1: ОБЩЕЕ ══════ */
.tab-general__grid {
  display: grid;
  grid-template-columns: 1fr 300px;
  gap: 0;
}

.tab-general__left {
  padding: 28px 32px;
  border-right: 1px solid var(--line);
}

.tab-general__right {
  padding: 24px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  background: var(--bg-subtle);
  border-radius: 0 0 var(--radius-lg) 0;
}

/* Section block */
.accsec {
  margin-bottom: 28px;
}
.accsec:last-child { margin-bottom: 0; }

.accsec__title {
  font-size: 16px;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 14px;
}

.accsec__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
}
.accsec__field:last-child { margin-bottom: 0; }

.accsec__label {
  font-size: 12px;
  color: var(--text-mute);
  font-weight: 600;
}

.accsec__value {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--text);
  font-weight: 500;
}

.accsec__warning {
  font-size: 13px;
  color: var(--warn);
  line-height: 1.5;
}
.accsec__warning p { margin: 0 0 4px; }

.accsec__link {
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  font-size: 13px;
  color: var(--brand);
  cursor: pointer;
  text-decoration: underline;
  font-weight: 600;
}
.accsec__link:hover { color: var(--brand-hover); }
.accsec__link:disabled { opacity: 0.5; cursor: not-allowed; }
.accsec__link--danger { color: var(--bad); }
.accsec__link--danger:hover { color: var(--bad); text-decoration-thickness: 2px; }

.accsec__key-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.accsec__key {
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--text);
  background: var(--bg-muted);
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  letter-spacing: 0.03em;
}

/* Password change form */
.pw-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 420px;
}

.pw-form__row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.pw-form__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-soft);
}

.pw-form__field {
  position: relative;
  display: flex;
  align-items: center;
}

.pw-form__input {
  width: 100%;
  height: 40px;
  padding: 0 40px 0 12px;
  font-family: var(--font-sans);
  font-size: 14px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  outline: none;
  appearance: none;
  box-sizing: border-box;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}

/* Поле без eye-кнопки (повтор пароля) — нет правого отступа под иконку */
.pw-form__row > .pw-form__input {
  padding-right: 14px;
}

.pw-form__input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-glow);
}

.pw-form__eye {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-mute);
  font-size: 16px;
  padding: 0;
  transition: color 120ms ease;
}

.pw-form__eye:hover { color: var(--text); }

.pw-form__error {
  font-size: 13px;
  color: var(--bad);
  background: var(--bad-bg);
  border: 1px solid var(--bad-border);
  border-radius: var(--radius-sm);
  padding: 8px 12px;
}

.pw-form__success {
  font-size: 13px;
  color: var(--ok);
  background: var(--ok-bg);
  border: 1px solid var(--ok);
  border-radius: var(--radius-sm);
  padding: 8px 12px;
}

.pw-form__submit {
  align-self: flex-start;
  margin-top: 4px;
}

/* Balance / info cards (right column) */
.acc-card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  padding: 16px 18px;
  box-shadow: var(--shadow-xs);
}

.acc-card__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  margin-bottom: 12px;
}

.acc-card__balance {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 14px;
}

.acc-card__balance-num {
  font-size: 28px;
  font-weight: 800;
  color: var(--text);
  line-height: 1;
}

.acc-card__balance-label {
  font-size: 13px;
  color: var(--text-mute);
}

.acc-card__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.acc-card__free-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-mute);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: 4px;
}

.acc-card__free {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-bottom: 4px;
}

.acc-card__free-note {
  font-size: 11px;
  color: var(--text-mute);
  margin-top: 8px;
  line-height: 1.4;
}

.acc-card__free-num {
  font-size: 24px;
  font-weight: 800;
  color: var(--brand);
}

.acc-card__free-of {
  font-size: 13px;
  color: var(--text-mute);
}

.acc-card__text {
  font-size: 13px;
  color: var(--text-soft);
  line-height: 1.6;
  margin: 0;
}

/* ══════ TAB 2: СТАТИСТИКА ══════ */
.tab-stats {
  padding: 24px 28px;
}

/* API selector pills */
.api-selector {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 24px;
}

.api-selector__btn {
  padding: 6px 14px;
  border: 1px solid var(--line);
  border-radius: 99px;
  background: var(--surface);
  font-size: 13px;
  font-weight: 500;
  color: var(--text-soft);
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}
.api-selector__btn:hover { border-color: var(--brand); color: var(--brand); }
.api-selector__btn--active {
  border-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand-dark);
  font-weight: 700;
}

/* Summary stat cards */
.stats-summary {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin-bottom: 28px;
}

.stats-card {
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  padding: 14px 16px;
}

.stats-card__label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-mute);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: 6px;
}

.stats-card__value {
  font-size: 24px;
  font-weight: 800;
  color: var(--text);
  line-height: 1;
}

/* Sparkline chart */
.stats-chart-wrap {
  margin-bottom: 28px;
}
.stats-chart-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-soft);
  margin-bottom: 10px;
}
.stats-chart {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 64px;
  background: var(--bg-subtle);
  border-radius: var(--radius-md);
  padding: 8px 12px;
}
.stats-chart__bar {
  flex: 1;
  background: var(--brand);
  border-radius: 2px 2px 0 0;
  opacity: 0.7;
  min-height: 2px;
  transition: opacity 0.12s;
}
.stats-chart__bar:hover { opacity: 1; }

/* Monthly table */
.stats-table-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-soft);
  margin-bottom: 10px;
}

.stats-month-table {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.stats-month-table__head,
.stats-month-table__row {
  display: grid;
  grid-template-columns: 140px 100px 80px 80px 1fr;
  padding: 9px 16px;
  gap: 8px;
  align-items: center;
}

.stats-month-table__head {
  background: var(--bg-subtle);
  font-size: 11px;
  font-weight: 700;
  color: var(--text-mute);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-bottom: 1px solid var(--line);
}

.stats-month-table__row {
  font-size: 13px;
  color: var(--text-soft);
  border-bottom: 1px solid var(--line);
}
.stats-month-table__row:last-child { border-bottom: none; }
.stats-month-table__row:hover { background: var(--bg-subtle); }
.stats-month-table__row b { color: var(--text); font-size: 14px; }

/* ══════ TAB 3: ПРИХОД-РАСХОД ══════ */
.tab-tx {
  padding: 24px 28px;
}

.tx-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 20px;
}

.tx-filter {
  padding: 5px 14px;
  border: 1px solid var(--line);
  border-radius: 99px;
  background: var(--surface);
  font-size: 13px;
  font-weight: 500;
  color: var(--text-soft);
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}
.tx-filter:hover { border-color: var(--brand); color: var(--brand); }
.tx-filter--active {
  border-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand-dark);
  font-weight: 700;
}

.tx-filters__hint {
  margin-left: auto;
  font-size: 12px;
  color: var(--text-mute);
}

.tx-skeleton {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tx-list {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.tx-list__head,
.tx-list__row {
  display: grid;
  grid-template-columns: 110px 1fr 120px 70px 100px;
  padding: 9px 16px;
  gap: 8px;
  align-items: center;
}

.tx-list__head {
  background: var(--bg-subtle);
  font-size: 11px;
  font-weight: 700;
  color: var(--text-mute);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-bottom: 1px solid var(--line);
}

.tx-list__row {
  font-size: 13px;
  color: var(--text-soft);
  border-bottom: 1px solid var(--line);
}
.tx-list__row:last-child { border-bottom: none; }
.tx-list__row:hover { background: var(--bg-subtle); }

.tx-list__date { color: var(--text-mute); font-size: 12px; }

.tx-list__name {
  font-size: 13px;
  color: var(--text);
  font-weight: 500;
}

.tx-list__key {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-mute);
  display: block;
  margin-top: 1px;
}

.tx-list__amount-col { text-align: right; }

.tx-list__amount {
  text-align: right;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.tx-list__amount--debit { color: var(--bad); }

.tx-badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 99px;
  font-size: 10px;
  font-weight: 600;
  background: var(--bg-muted);
  color: var(--text-mute);
  margin-left: 4px;
  vertical-align: middle;
}

/* ══════ TAB 4: РЕКВИЗИТЫ ══════ */
.tab-billing {
  padding: 28px 32px;
}

.tab-billing__grid {
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 32px;
  align-items: start;
}

.tab-billing__form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tab-billing__info {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.billing-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.billing-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-soft);
}

.billing-input {
  width: 100%;
  padding: 10px 13px;
  font-size: 14px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  font-family: inherit;
  box-sizing: border-box;
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
  height: auto;
  min-height: unset;
  appearance: none;
}
.billing-input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.12);
}
.billing-input::placeholder { color: var(--text-mute); }

.billing-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

/* ══════ UTILITIES ══════ */
.text-green { color: var(--ok); }
.text-red   { color: var(--bad); }
.muted      { color: var(--text-mute); }

.progress {
  height: 5px;
  background: var(--bg-muted);
  border-radius: 99px;
  overflow: hidden;
}
.progress__bar {
  height: 100%;
  background: var(--brand);
  border-radius: 99px;
  transition: width 0.4s;
}
.mt-2 { margin-top: 8px; }

/* ══════ RESPONSIVE ══════ */
@media (max-width: 900px) {
  .tab-general__grid,
  .tab-billing__grid {
    grid-template-columns: 1fr;
  }
  .tab-general__right {
    border-right: none;
    border-top: 1px solid var(--line);
    flex-direction: row;
    flex-wrap: wrap;
    border-radius: 0;
  }
  .tab-general__right .acc-card { flex: 1; min-width: 200px; }
  .stats-summary {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 600px) {
  .tab-general__left,
  .tab-stats,
  .tab-tx,
  .tab-billing {
    padding: 20px 16px;
  }
  .stats-summary { grid-template-columns: 1fr 1fr; }
  .tx-list__head,
  .tx-list__row {
    grid-template-columns: 90px 1fr 80px;
  }
  .tx-list__head > div:nth-child(n+4),
  .tx-list__row > div:nth-child(n+4) { display: none; }
}

/* ══════ STATUS BADGES (native, no UBadge) ══════ */
.acc-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 99px;
  font-size: 12px;
  font-weight: 600;
}
.acc-status--ok   { background: var(--ok-bg); color: var(--ok); }
.acc-status--warn { background: var(--warn-bg); color: var(--warn); }

.tx-status {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 700;
}
.tx-status--ok      { background: var(--ok-bg); color: var(--ok); }
.tx-status--err     { background: var(--bad-bg); color: var(--bad); }
.tx-status--neutral { background: var(--bg-muted); color: var(--text-mute); }

/* ══════ INVOICE MODAL ══════ */
.inv-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.inv-modal {
  background: var(--surface);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  width: 100%;
  max-width: 520px;
  max-height: 90vh;
  overflow-y: auto;
}

.inv-modal__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px 16px;
  border-bottom: 1px solid var(--line);
  position: sticky;
  top: 0;
  background: var(--surface);
  z-index: 1;
}

.inv-modal__title {
  font-size: 18px;
  font-weight: 800;
  color: var(--text);
  margin: 0;
}

.inv-modal__close {
  background: none;
  border: none;
  font-size: 18px;
  color: var(--text-mute);
  cursor: pointer;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  line-height: 1;
  transition: background 0.15s, color 0.15s;
}
.inv-modal__close:hover { background: var(--bg-muted); color: var(--text); }

.inv-modal__body {
  padding: 20px 24px 24px;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.inv-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 20px;
}

.inv-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-soft);
}

.inv-divider {
  height: 1px;
  background: var(--line);
  margin: 4px 0 20px;
}

.inv-amounts {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.inv-amount-btn {
  padding: 7px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
  font-size: 14px;
  font-weight: 600;
  color: var(--text-soft);
  cursor: pointer;
  font-family: inherit;
  transition: border-color 0.15s, color 0.15s, background 0.15s;
}
.inv-amount-btn:hover { border-color: var(--brand); color: var(--brand); }
.inv-amount-btn--active {
  border-color: var(--brand);
  background: var(--brand-bg);
  color: var(--brand-dark);
}

.inv-amount-custom { margin-top: 4px; }

.inv-note {
  font-size: 12px;
  color: var(--text-mute);
  line-height: 1.6;
  margin: 0 0 16px;
}

.inv-submit {
  width: 100%;
  justify-content: center;
  padding: 13px !important;
  font-size: 15px !important;
}
</style>
