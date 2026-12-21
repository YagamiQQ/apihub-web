<script setup lang="ts">
import { formatDateTimeRu } from '~/utils/party-report'

definePageMeta({ middleware: 'auth' })
const route = useRoute()
const { user, accessToken, fetchMe, resendCode, logout, expire } = useAuth()
const { api } = useApi()
const sections = [
  { key: 'companies', label: 'Мои компании', to: '/account' },
  { key: 'reports', label: 'Отчёты', to: '/account?tab=reports' },
  { key: 'monitoring', label: 'Мониторинг', to: '/monitoring' },
  { key: 'billing', label: 'Тариф и оплата', to: '/account?tab=billing' },
  { key: 'profile', label: 'Профиль и безопасность', to: '/account?tab=profile' },
]
const current = computed(() =>
  sections.find(s => s.key === route.query.tab && s.key !== 'monitoring') || sections[0]!,
)
useHead(() => ({ title: `${current.value.label} — Личный кабинет | ApiHub` }))

const profileBusy = ref(true)
const profileError = ref(false)
async function loadProfile() {
  profileBusy.value = true
  profileError.value = !await fetchMe()
  profileBusy.value = false
}

/* ===== Мои компании (отслеживаемые подписки) ===== */
interface Sub {
  id?: string
  inn?: string | null
  ogrn?: string | null
  name?: string | null
  active?: boolean
  paused?: boolean
  status?: string
  last_event_at?: string | null
  last_checked_at?: string | null
  last_successful_at?: string | null
  source_available?: boolean | null
  source_error?: string | null
}
const subs = ref<Sub[]>([])
const subsState = ref<'idle' | 'loading' | 'ready' | 'pro' | 'error'>('idle')
const subsError = ref('')
let subSeq = 0
async function loadSubs() {
  const token = accessToken.value
  if (!token) return
  const seq = ++subSeq
  subsState.value = 'loading'
  subsError.value = ''
  try {
    const data = await api<any>('/api/v1/party/monitoring', { cache: 'no-store' })
    if (seq !== subSeq || token !== accessToken.value) return
    const payload = data?.data ?? data
    const list = Array.isArray(payload) ? payload : payload?.subscriptions
    if (!Array.isArray(list)) throw new Error()
    subs.value = list
    subsState.value = 'ready'
  } catch (e: any) {
    if (seq !== subSeq || token !== accessToken.value) return
    if (e?.response?.status === 401) { expire(); return }
    if (e?.response?.status === 402) {
      subsState.value = 'error'
      subsError.value = 'Лимит мониторинга исчерпан. Проверьте раздел «Тариф и оплата».'
      return
    }
    if (e?.response?.status === 403) { subsState.value = 'pro'; return }
    subsState.value = 'error'
    subsError.value = 'Не удалось загрузить ваши компании. Повторите попытку.'
  }
}

/* ===== Тариф и лимиты ===== */
interface SubInfo {
  plan?: string
  checkProPlan?: string
  checkProLimit?: number
  checkProUsed?: number
  checkProRemaining?: number
  checkProOveragePrice?: number | string
  billingPeriod?: string
  validUntil?: string
}
const plan = ref<SubInfo | null>(null)
const planError = ref('')
let planSeq = 0
async function loadPlan() {
  const token = accessToken.value
  if (!token) return
  const seq = ++planSeq
  planError.value = ''
  try {
    const data = await api<SubInfo>('/api/v1/account/suggest-subscription', { cache: 'no-store' })
    if (seq !== planSeq || token !== accessToken.value) return
    plan.value = data
  } catch (e: any) {
    if (seq !== planSeq || token !== accessToken.value) return
    if (e?.response?.status === 401) { expire(); return }
    planError.value = e?.response?.status === 403 ? 'Тариф недоступен для этого аккаунта.' : 'Не удалось загрузить тариф.'
  }
}

/* ===== Профиль и безопасность ===== */
const fields = [
  { key: 'current', label: 'Текущий пароль', autocomplete: 'current-password' },
  { key: 'next', label: 'Новый пароль', autocomplete: 'new-password' },
  { key: 'confirm', label: 'Повтор пароля', autocomplete: 'new-password' },
] as const
const passwords = reactive({ current: '', next: '', confirm: '' })
const visible = reactive({ current: false, next: false, confirm: false })
const pwErrors = reactive({ current: '', next: '', confirm: '' })
const saving = ref(false)
const resending = ref(false)
const notice = ref('')
function clearPasswords() {
  for (const { key } of fields) {
    passwords[key] = ''
    visible[key] = false
    pwErrors[key] = ''
  }
}
function validatePassword() {
  pwErrors.current = passwords.current ? '' : 'Введите текущий пароль'
  pwErrors.next = passwords.next.length >= 8 ? '' : 'Новый пароль должен быть не короче 8 символов'
  pwErrors.confirm = passwords.confirm === passwords.next ? '' : 'Пароли не совпадают'
  return !pwErrors.current && !pwErrors.next && !pwErrors.confirm
}
async function resend() {
  if (resending.value || !user.value?.email) return
  resending.value = true
  try {
    await resendCode(user.value.email)
    notice.value = 'Письмо отправлено.'
  } catch {
    notice.value = 'Не удалось отправить письмо.'
  } finally {
    resending.value = false
  }
}
async function changePassword() {
  if (saving.value) return
  notice.value = ''
  if (!validatePassword()) return
  saving.value = true
  try {
    await api('/api/v1/account/change-password', {
      method: 'POST', body: { currentPassword: passwords.current, newPassword: passwords.next },
    })
    clearPasswords()
    notice.value = 'Пароль изменён. Войдите с новым паролем на других устройствах.'
  } catch (e: any) {
    if (e?.response?.status === 422) pwErrors.current = 'Неверный текущий пароль'
    else if (e?.response?.status === 400) pwErrors.next = 'Проверьте новый пароль (минимум 8 символов)'
    else notice.value = 'Не удалось изменить пароль. Повторите попытку.'
  } finally {
    saving.value = false
  }
}

const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
function subTitle(sub: Sub) {
  return sub.name || (sub.inn ? `Организация ИНН ${sub.inn}` : sub.ogrn ? `Организация ОГРН ${sub.ogrn}` : 'Организация')
}
function subStatusText(sub: Sub) {
  const status = String(sub.status || '').toUpperCase()
  if (status === 'PAUSED' || sub.paused) return 'на паузе'
  if (status === 'INACTIVE' || sub.active === false) return 'неактивна'
  return 'активна'
}
function dateTime(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function reloadFor(sectionKey: string) {
  // First authenticated party requests may provision a subscription. Load
  // monitoring after lists settle, including when the lists request fails.
  if (sectionKey === 'billing') { void loadPlan() }
}
onMounted(() => {
  void loadProfile()
  reloadFor(current.value.key)
})
watch(current, section => {
  clearPasswords()
  notice.value = ''
  reloadFor(section.key)
})
const sessionVersion = ref(0)
watch(accessToken, (token, prev) => {
  sessionVersion.value++
  clearPasswords()
  notice.value = ''
  subs.value = []
  subsState.value = 'idle'
  plan.value = null
  planError.value = ''
  if (token && token !== prev) { void loadProfile(); reloadFor(current.value.key) }
})
</script>

<template>
  <div class="container cabinet py-8">
    <h1 class="text-2xl font-semibold mb-5">Личный кабинет</h1>
    <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-[264px_minmax(0,1fr)]">
      <nav class="hidden lg:flex flex-col gap-1" aria-label="Разделы кабинета">
        <NuxtLink v-for="section in sections" :key="section.key" :to="section.to"
          class="px-4 py-3 rounded-lg hover:bg-slate-100 min-h-11 flex items-center"
          :class="{ 'bg-white font-semibold': current === section }"
          :aria-current="current === section ? 'page' : undefined">{{ section.label }}</NuxtLink>
      </nav>
      <label class="lg:hidden block">
        <span class="block text-sm font-semibold mb-1">Раздел кабинета</span>
        <select class="bg-white border border-slate-300 rounded-lg w-full p-3 min-h-11" aria-label="Раздел кабинета"
          :value="current.to" @change="navigateTo(($event.target as HTMLSelectElement).value)">
          <option v-for="section in sections" :key="section.key" :value="section.to">{{ section.label }}</option>
        </select>
      </label>
      <section class="cabinet-panel min-w-0 bg-white rounded-xl border border-slate-200 p-4 sm:p-7 space-y-5">
        <h2 class="text-xl font-semibold">{{ current.label }}</h2>
        <p v-if="profileBusy" role="status">Загружаем профиль…</p>
        <div v-else-if="profileError" role="alert">
          Не удалось загрузить профиль.
          <button type="button" class="btn btn--ghost" @click="loadProfile">Повторить</button>
        </div>

        <!-- Мои компании -->
        <template v-if="current.key === 'companies'">
          <AccountLists :key="`lists-${sessionVersion}`" @settled="loadSubs" />
          <h3 class="font-semibold text-lg">Отслеживаемые компании</h3>
          <p v-if="subsState === 'loading'" role="status">Загружаем ваши компании…</p>
          <div v-else-if="subsState === 'pro'" role="status" class="space-y-2">
            <p>Отслеживание компаний доступно в тарифах PRO.</p>
            <NuxtLink to="/pricing#pro" class="btn btn--primary">Сравнить тарифы</NuxtLink>
          </div>
          <div v-else-if="subsState === 'error'" role="alert">
            {{ subsError }} <button type="button" class="btn btn--ghost" @click="loadSubs">Повторить</button>
          </div>
          <p v-else-if="!subs.length">
            Вы пока не отслеживаете компании. <NuxtLink to="/#ls-title" class="underline">Найдите компанию</NuxtLink>
            и нажмите «Отслеживать».
          </p>
          <ul v-else class="divide-y divide-slate-200">
            <li v-for="sub in subs" :key="sub.id || sub.inn || sub.ogrn" class="py-3 flex flex-wrap justify-between gap-2">
              <span>
                <strong>{{ subTitle(sub) }}</strong>
                <span class="block text-sm text-slate-600 tabular-nums">
                  <template v-if="sub.inn">ИНН {{ sub.inn }}</template>
                  <template v-if="sub.ogrn">{{ sub.inn ? ' · ' : '' }}ОГРН {{ sub.ogrn }}</template>
                </span>
                <span class="block text-sm text-slate-600">
                  Статус: {{ subStatusText(sub) }}
                  <template v-if="sub.source_available === false">
                    · источник недоступен
                  </template>
                </span>
                <span class="block text-sm text-slate-600">Последнее событие: {{ dateTime(sub.last_event_at) }}</span>
                <span class="block text-sm text-slate-600">Последняя проверка: {{ dateTime(sub.last_checked_at) }}</span>
                <span v-if="sub.last_successful_at" class="block text-sm text-slate-600">
                  Последнее успешное обновление: {{ dateTime(sub.last_successful_at) }}
                </span>
              </span>
              <NuxtLink v-if="sub.inn" :to="`/party/${sub.inn}`" class="btn btn--ghost">Открыть карточку</NuxtLink>
              <NuxtLink v-else-if="sub.ogrn" :to="`/party/${sub.ogrn}`" class="btn btn--ghost">Открыть карточку</NuxtLink>
              <NuxtLink v-if="sub.inn || sub.ogrn" :to="{ path: '/monitoring', query: { subject: sub.inn || sub.ogrn } }"
                class="btn btn--ghost" :aria-label="`События: ${subTitle(sub)}`">События</NuxtLink>
            </li>
          </ul>
          <div class="flex flex-wrap gap-3">
            <NuxtLink to="/#ls-title" class="btn btn--primary">Найти компанию</NuxtLink>
            <NuxtLink no-prefetch to="/companies" class="btn btn--ghost">Подбор</NuxtLink>
            <NuxtLink to="/monitoring" class="btn btn--ghost">Управлять мониторингом</NuxtLink>
          </div>
        </template>

        <!-- Отчёты -->
        <template v-else-if="current.key === 'reports'">
          <AccountReports :key="`reports-${sessionVersion}`" />
          <p>В карточке компании также доступен раздел «Документы и выгрузка».</p>
          <p class="text-sm text-slate-600">
            Проверку можно повторить по ИНН/ОГРН, а закрывающие документы по оплаченным заказам доступны в разделе «Тариф и оплата».
          </p>
          <div class="flex flex-wrap gap-3">
            <NuxtLink to="/#ls-title" class="btn btn--primary">Проверить компанию</NuxtLink>
            <NuxtLink to="/account?tab=billing" class="btn btn--ghost">Заказы и документы</NuxtLink>
            <NuxtLink to="/monitoring" class="btn btn--ghost">Мониторинг</NuxtLink>
          </div>
        </template>

        <!-- Тариф и оплата -->
        <template v-else-if="current.key === 'billing'">
          <p v-if="user?.balance != null" class="text-lg tabular-nums">Баланс: {{ money.format(Number(user.balance)) }}</p>
          <div class="space-y-1">
            <p v-if="planError" role="status" class="text-sm text-slate-600">{{ planError }}</p>
            <p v-else-if="plan" class="text-sm tabular-nums">
              Тариф проверок: <strong>{{ !plan.checkProPlan || plan.checkProPlan === 'NONE' ? 'Без PRO' : plan.checkProPlan }}</strong>
              <template v-if="plan.checkProLimit !== undefined && plan.checkProLimit !== null">
                · лимит {{ plan.checkProLimit }} в месяц
                <template v-if="plan.checkProUsed != null"> · использовано {{ plan.checkProUsed }}</template>
                <template v-if="plan.checkProRemaining != null"> · осталось {{ plan.checkProRemaining }}</template>
              </template>
              <template v-if="plan.validUntil"> · действует до {{ dateTime(plan.validUntil) }}</template>
            </p>
          </div>
          <NuxtLink class="btn btn--ghost" to="/pricing">Сравнить тарифы</NuxtLink>
          <AccountOrders />
          <BillingProfile />
          <AccountOperations />
        </template>

        <!-- Профиль и безопасность -->
        <template v-else-if="user">
          <p class="break-all">{{ user.email }} · {{ user.emailVerified ? 'Почта подтверждена' : 'Почта не подтверждена' }}</p>
          <p v-if="user.createdAt" class="text-sm text-slate-600">Аккаунт создан: {{ formatDateTimeRu(user.createdAt) }}</p>
          <button v-if="!user.emailVerified" type="button" class="btn btn--ghost" :disabled="resending" @click="resend">
            {{ resending ? 'Отправляем…' : 'Отправить подтверждение ещё раз' }}
          </button>
          <form class="max-w-md space-y-4" novalidate @submit.prevent="changePassword">
            <h3 class="font-semibold">Изменить пароль</h3>
            <div v-for="field in fields" :key="field.key">
              <label :for="`pw-${field.key}`" class="block text-sm font-semibold">{{ field.label }}</label>
              <div class="mt-1 flex rounded-lg border border-slate-300">
                <input :id="`pw-${field.key}`" v-model="passwords[field.key]" class="min-w-0 flex-1 p-3 min-h-11"
                  :type="visible[field.key] ? 'text' : 'password'" :autocomplete="field.autocomplete"
                  :aria-invalid="!!pwErrors[field.key]" :aria-describedby="pwErrors[field.key] ? `pw-${field.key}-error` : undefined">
                <button type="button" class="w-12"
                  :aria-label="`${visible[field.key] ? 'Скрыть' : 'Показать'}: ${field.label}`"
                  @click="visible[field.key] = !visible[field.key]">
                  <UIcon :name="visible[field.key] ? 'i-lucide-eye-off' : 'i-lucide-eye'" aria-hidden="true" />
                </button>
              </div>
              <p v-if="pwErrors[field.key]" :id="`pw-${field.key}-error`" class="text-red-800 text-sm mt-1" role="alert">{{ pwErrors[field.key] }}</p>
            </div>
            <p role="status">{{ notice }}</p>
            <button type="submit" class="btn btn--primary" :disabled="saving">{{ saving ? 'Сохраняем…' : 'Изменить пароль' }}</button>
          </form>
          <AccountLifecycle :key="`profile-${sessionVersion}`" />
          <LazyAccountOperator :key="`operator-${sessionVersion}`" />
          <AccountCorrections />
          <div>
            <button type="button" class="btn btn--ghost" @click="logout">Выйти из аккаунта</button>
          </div>
        </template>
        <template v-else-if="current.key === 'profile'">
          <p role="status">Профиль недоступен. Войдите снова.</p>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.cabinet h1 { font-size: clamp(26px, 3vw, 36px); line-height: 1.2; margin-bottom: 24px }
.cabinet nav a[aria-current="page"] { color: var(--brand); box-shadow: inset 3px 0 var(--brand) }
.cabinet-panel { overflow-wrap: anywhere }
.cabinet-panel :deep(section) { border-top: 1px solid var(--line); padding-top: 24px; margin-top: 24px }
.cabinet-panel :deep(h3) { font-size: 18px }
.cabinet-panel :deep(.underline) { color: var(--brand); text-underline-offset: 3px }
.cabinet-panel :deep(.btn) { white-space: normal; text-align: center; min-height: 44px; height: auto; padding-block: 8px; max-width: 100% }
.cabinet-panel :deep([role="alert"]) { color: var(--bad); display:flex; gap: 12px; align-items:center; flex-wrap:wrap }
@media (max-width: 540px) {
  .cabinet-panel :deep(.btn), .cabinet-panel :deep(form label), .cabinet-panel :deep(input[type="date"]), .cabinet-panel :deep(select) { width:100%; min-width:0 }
}
</style>
