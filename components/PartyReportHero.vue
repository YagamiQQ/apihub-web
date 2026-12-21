<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { trapDialogFocus } from '~/utils/focus-trap'
import {
  formatDateRu,
  formatDateTimeRu,
  type PartyCheck,
  sectionState,
} from '~/utils/party-report'

const props = defineProps<{
  report: PartyCheck
}>()

const route = useRoute()
const router = useRouter()
const { accessToken } = useAuth()
const { openLogin } = useAuthModal()

interface MonitoringSubscription {
  id?: string
  inn?: string | null
  ogrn?: string | null
  name?: string | null
  active?: boolean
  paused?: boolean
  status?: 'ACTIVE' | 'PAUSED' | 'INACTIVE' | string
}

const tracked = ref(false)
const trackLoading = ref(false)
const trackBusy = ref(false)
const trackMessage = ref('')
const trackTone = ref<'neutral' | 'success' | 'error' | 'pro'>('neutral')
const trackLinkTo = ref('')
const trackLinkLabel = ref('')
let syncSeq = 0
let syncController: AbortController | null = null
let syncPromise: Promise<void> = Promise.resolve()

const companyInn = computed(() => String(props.report.inn || props.report.identity?.inn || '').trim())
const companyOgrn = computed(() => String(props.report.ogrn || props.report.identity?.ogrn || '').trim())
const trackingIdentifier = computed(() => companyInn.value || companyOgrn.value)
const canTrack = computed(() => Boolean(trackingIdentifier.value))
const registry = computed(() => props.report.sections?.egrul)
const publicFields = computed(() => Object.fromEntries(
  (registry.value?.public_fields || []).filter(f => !f.missing && f.value).map(f => [f.key, f.value]),
))
const registration = computed(() => registry.value?.data?.registration_date || publicFields.value.registration_date)
const numberDate = computed(() => registry.value?.data?.ogrn_date || publicFields.value.ogrn_date)
const sliceDate = computed(() => registry.value?.as_of || publicFields.value.slice_date)
const copyStatus = ref('')
async function copyDetails() {
  const identity = props.report.identity
  const details = [
    fullName.value || shortName.value,
    companyInn.value && `ИНН ${companyInn.value}`,
    companyOgrn.value && `ОГРН ${companyOgrn.value}`,
    identity?.kpp && `КПП ${identity.kpp}`,
    identity?.address || publicFields.value.address,
    registration.value && `Дата регистрации: ${formatDateRu(registration.value)}`,
    numberDate.value && `Дата ОГРН: ${formatDateRu(numberDate.value)}`,
  ].filter(Boolean).join('\n')
  try {
    await navigator.clipboard.writeText(details)
    copyStatus.value = 'Реквизиты скопированы'
  } catch {
    copyStatus.value = 'Не удалось скопировать. Выделите реквизиты и скопируйте вручную.'
  }
}

function authHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
  if (json) headers['Content-Type'] = 'application/json'
  return headers
}

async function responseError(response: Response): Promise<string> {
  try {
    const json: any = await response.json()
    const err = json?.error
    if (err && typeof err === 'object') {
      if (String(err.code) === '-3314') return 'Достигнут лимит подписок'
      if (String(err.code) === '-3317') return 'Подписка уже отключена'
    }
  } catch {
    // тело ошибки не обязательно JSON
  }
  return ''
}

function matchesReport(sub: MonitoringSubscription): boolean {
  const inn = companyInn.value
  const ogrn = companyOgrn.value
  return (Boolean(inn) && sub.inn === inn) || (Boolean(ogrn) && sub.ogrn === ogrn)
}

function isTrackedSubscription(sub: MonitoringSubscription): boolean {
  if (sub.active === false) return false
  const status = String(sub.status || '').toUpperCase()
  if (status === 'INACTIVE') return false
  // ACTIVE и PAUSED считаются отслеживаемыми: подписка активна, но не рассылает письма.
  return status === 'ACTIVE' || status === 'PAUSED' || status === '' || Boolean(sub.active)
}

function setMessage(
  text: string,
  tone: 'neutral' | 'success' | 'error' | 'pro' = 'neutral',
  link?: { to: string; label: string },
) {
  trackMessage.value = text
  trackTone.value = tone
  trackLinkTo.value = link?.to || ''
  trackLinkLabel.value = link?.label || ''
}

function handleForbidden() {
  tracked.value = false
  setMessage(
    'Отслеживание изменений доступно в тарифе PRO.',
    'pro',
    { to: '/pricing', label: 'Открыть PRO' },
  )
}

function handleUnauthorized() {
  tracked.value = false
  setMessage('Войдите, чтобы отслеживать изменения компании.', 'error')
}

function syncTracked(): Promise<void> {
  const seq = ++syncSeq
  syncController?.abort()
  syncController = null
  if (!accessToken.value || !canTrack.value) {
    tracked.value = false
    trackLoading.value = false
    if (!accessToken.value) setMessage('')
    syncPromise = Promise.resolve()
    return syncPromise
  }
  const local = new AbortController()
  syncController = local
  trackLoading.value = true
  syncPromise = (async () => {
    try {
      const response = await fetch('/api/v1/party/monitoring', {
        headers: authHeaders(),
        signal: local.signal,
      })
      if (seq !== syncSeq) return
      if (response.status === 401) {
        handleUnauthorized()
        return
      }
      if (response.status === 403) {
        handleForbidden()
        return
      }
      if (!response.ok) {
        const detail = await responseError(response)
        if (seq !== syncSeq) return
        const statusNote = response.status === 402
          ? 'Лимит мониторинга исчерпан.'
          : response.status === 503
            ? 'Сервис мониторинга временно недоступен.'
            : response.status === 429
              ? 'Слишком много запросов.'
              : ''
        setMessage(
          `Не удалось проверить отслеживание${statusNote ? `: ${statusNote}` : ''}${detail ? ` (${detail})` : !statusNote ? ` (ошибка ${response.status})` : ''}.`,
          'error',
        )
        return
      }
      const json: any = await response.json().catch(() => null)
      if (seq !== syncSeq) return
      const payload = json?.data ?? json
      const list = Array.isArray(payload)
        ? payload
        : (Array.isArray(payload?.subscriptions) ? payload.subscriptions : [])
      tracked.value = (list as MonitoringSubscription[]).some(sub =>
        sub && isTrackedSubscription(sub) && matchesReport(sub),
      )
      if (tracked.value) {
        setMessage('Компания отслеживается.', 'success')
      } else {
        setMessage('')
      }
    } catch {
      if (seq !== syncSeq || local.signal.aborted) return
      setMessage('Не удалось проверить отслеживание. Проверьте подключение к интернету.', 'error')
    } finally {
      if (seq === syncSeq) trackLoading.value = false
    }
  })()
  return syncPromise
}

function subscriptionErrorCodeFromJson(json: any): string {
  const err = json?.error && typeof json.error === 'object' ? json.error : json
  const code = err?.code ?? json?.code
  return code != null ? String(code) : ''
}

async function subscribe() {
  const identifier = companyInn.value
    ? { inn: companyInn.value }
    : { ogrn: companyOgrn.value }
  setMessage('Оформляем подписку…', 'neutral')
  try {
    const response = await fetch('/api/v1/party/monitoring', {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify(identifier),
    })
    if (response.status === 401) {
      handleUnauthorized()
      openLogin(route.fullPath)
      return
    }
    if (response.status === 403) {
      handleForbidden()
      return
    }
    if (response.status === 400) {
      const detail = await responseError(response)
      setMessage(detail || 'Не удалось подписаться: проверьте ИНН/ОГРН компании.', 'error')
      return
    }
    if (response.status === 402) {
      handleForbidden()
      return
    }
    if (response.status === 409) {
      let code = ''
      try {
        code = subscriptionErrorCodeFromJson(await response.clone().json())
      } catch {
        code = ''
      }
      setMessage(
        code === '-3314' || !code
          ? 'Достигнут лимит подписок на текущем тарифе.'
          : `Достигнут лимит подписок на текущем тарифе (${code}).`,
        'error',
        { to: '/monitoring', label: 'Открыть мониторинг' },
      )
      return
    }
    if (response.status === 429) {
      setMessage('Слишком много запросов. Повторите попытку чуть позже.', 'error')
      return
    }
    if (!response.ok) {
      const detail = await responseError(response)
      setMessage(
        response.status === 503
          ? 'Сервис мониторинга временно недоступен. Повторите попытку позже.'
          : `Не удалось оформить подписку: сервис вернул ошибку ${response.status}${detail ? ` (${detail})` : ''}.`,
        'error',
      )
      return
    }
    const json: any = await response.json().catch(() => null)
    if (json && json.success === false) {
      setMessage('Не удалось оформить подписку. Повторите попытку позже.', 'error')
      return
    }
    tracked.value = true
    setMessage('Компания добавлена в отслеживаемые.', 'success', {
      to: `/monitoring${trackingIdentifier.value ? `?subject=${encodeURIComponent(trackingIdentifier.value)}` : ''}`,
      label: 'Открыть мониторинг',
    })
  } catch {
    setMessage('Не удалось оформить подписку. Проверьте подключение к интернету и повторите попытку.', 'error')
  }
}

async function unsubscribe() {
  const identifier = trackingIdentifier.value
  if (!identifier) return
  setMessage('Отключаем отслеживание…', 'neutral')
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    if (response.status === 401) {
      handleUnauthorized()
      openLogin(route.fullPath)
      return
    }
    if (response.status === 403) {
      handleForbidden()
      return
    }
    if (!response.ok) {
      const detail = await responseError(response)
      const note = response.status === 402
        ? 'Лимит мониторинга исчерпан.'
        : response.status === 503
          ? 'Сервис мониторинга временно недоступен. Повторите попытку позже.'
          : response.status === 429
            ? 'Слишком много запросов. Повторите попытку чуть позже.'
            : ''
      if (note) {
        setMessage(note, 'error')
        return
      }
      setMessage(
        `Не удалось отключить отслеживание: сервис вернул ошибку ${response.status}${detail ? ` (${detail})` : ''}.`,
        'error',
      )
      return
    }
    tracked.value = false
    setMessage('Отслеживание компании отключено.', 'success')
  } catch {
    setMessage('Не удалось отключить отслеживание. Проверьте подключение к интернету и повторите попытку.', 'error')
  }
}

function trackingPath(): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(route.query)) {
    if (key === 'track' || value === undefined) continue
    if (Array.isArray(value)) value.forEach(v => v != null && query.append(key, String(v)))
    else if (value != null) query.set(key, String(value))
  }
  query.set('track', '1')
  return `${route.path}?${query.toString()}`
}

const confirmation = ref<HTMLDialogElement>()
const correctionDialog = ref<HTMLDialogElement>()
const correctionSubmitted = ref('')
function openCorrection() {
  if (!accessToken.value) {
    openLogin(route.fullPath)
    return
  }
  correctionSubmitted.value = ''
  correctionDialog.value?.showModal()
}
function onCorrectionSubmitted(correction: Record<string, any>) {
  correctionSubmitted.value = String(correction?.id || '')
}
function toggleTracking() {
  if (trackBusy.value || trackLoading.value) return
  if (!accessToken.value) {
    setMessage('Войдите, чтобы отслеживать изменения компании.', 'error')
    openLogin(trackingPath())
    return
  }
  if (!canTrack.value) {
    setMessage('Не удалось определить ИНН/ОГРН компании для подписки.', 'error')
    return
  }
  confirmation.value?.showModal()
}
defineExpose({ toggleTracking })

async function confirmTracking() {
  if (trackBusy.value || trackLoading.value || !accessToken.value || !canTrack.value) return
  confirmation.value?.close()
  trackBusy.value = true
  try {
    if (tracked.value) await unsubscribe()
    else await subscribe()
  } finally {
    trackBusy.value = false
  }
}

let openingPendingTrack = false
async function maybeOpenPendingTrack() {
  if (route.query.track !== '1' || !accessToken.value || !canTrack.value) return
  if (openingPendingTrack) return
  openingPendingTrack = true
  try {
    if (trackLoading.value) await syncPromise.catch(() => {})
    else {
      await syncTracked().catch(() => {})
      while (trackLoading.value) await syncPromise.catch(() => {})
    }
    if (route.query.track !== '1' || !accessToken.value) return
    if (!tracked.value && !trackBusy.value && !trackLoading.value) {
      if (confirmation.value && !confirmation.value.open) confirmation.value.showModal()
    }
    const query = { ...route.query }
    delete query.track
    void router.replace({ path: route.path, query })
  } finally {
    openingPendingTrack = false
  }
}
onMounted(() => {
  void syncTracked()
  void maybeOpenPendingTrack()
})
watch(() => [route.query.track, accessToken.value], () => {
  void maybeOpenPendingTrack()
})
watch(
  () => [companyInn.value, companyOgrn.value, accessToken.value],
  () => {
    void syncTracked()
  },
)
onBeforeUnmount(() => {
  syncSeq += 1
  syncController?.abort()
  syncController = null
})

const shortName = computed(() => {
  const name = props.report.identity?.name
  return name?.short_with_opf || name?.full_with_opf || 'Сведения о контрагенте'
})

const fullName = computed(() => {
  const name = props.report.identity?.name
  if (!name?.full_with_opf) return ''
  return name.full_with_opf === shortName.value ? '' : name.full_with_opf
})

const statusActive = computed(() => {
  const status = props.report.status
  if (!status) return false
  return status.active === true || status.code === 'ACTIVE'
})

const statusReason = computed(() => {
  const status = props.report.status as (typeof props.report.status & { reason?: string; basis?: string }) | undefined
  return String(status?.reason || status?.basis || '').trim()
})

const statusText = computed(() => {
  const status = props.report.status
  if (!status) return 'Статус не указан'
  if (statusActive.value) {
    return props.report.identity?.type === 'INDIVIDUAL'
      ? 'Действующий индивидуальный предприниматель'
      : 'Действующая организация'
  }
  const label = status.label && status.label !== 'Статус не указан' ? status.label : ''
  return label || statusReason.value || 'Статус не указан'
})

const lockedSections = computed(() =>
  Object.entries(props.report.sections || {})
    .filter(([key, section]) => sectionState(key, section) === 'pro').length,
)
</script>

<template>
  <header id="summary" class="pr-hero" tabindex="-1" aria-labelledby="pr-company-title">
    <div class="pr-hero__head">
      <nav class="crumbs" aria-label="Путь к карточке">
        <NuxtLink to="/">Поиск</NuxtLink>
        <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
        <NuxtLink no-prefetch to="/companies">Компании</NuxtLink>
        <UIcon name="i-lucide-chevron-right" aria-hidden="true" />
        <span>{{ report.identity?.region || 'Карточка' }}</span>
      </nav>
      <div class="pr-hero__title-row">
        <h1 id="pr-company-title" class="pr-hero__name"><span class="company-mark" aria-hidden="true"><UIcon name="i-lucide-building-2" /></span>{{ shortName }}</h1>
        <div class="pr-hero__actions">
          <NuxtLink
            v-if="lockedSections > 0"
            to="/pricing"
            class="pr-hero__btn pr-hero__btn--pro"
          >
            <UIcon name="i-lucide-sparkles" aria-hidden="true" />
            Сравнить тарифы
          </NuxtLink>
          <button type="button" class="pr-hero__btn" @click="openCorrection">
            <UIcon name="i-lucide-file-pen-line" aria-hidden="true" />
            Исправить данные
          </button>
          <button
            type="button"
            class="pr-hero__btn"
            :class="{ 'pr-hero__btn--active': tracked }"
            :aria-pressed="tracked"
            :disabled="trackBusy || trackLoading"
            :aria-busy="trackBusy || trackLoading ? 'true' : undefined"
            data-track-toggle
            @click="toggleTracking"
          >
            <UIcon
              :name="trackBusy || trackLoading ? 'i-lucide-loader-circle' : (tracked ? 'i-lucide-bell-ring' : 'i-lucide-bell')"
              :class="{ 'pr-hero__spin': trackBusy || trackLoading }"
              aria-hidden="true"
            />
            {{ tracked ? 'Отслеживается' : 'Отслеживать' }}
          </button>
        </div>
      </div>
      <p class="pr-hero__status">
        <span v-if="fullName" class="pr-hero__full">{{ fullName }}</span>
        <span v-if="companyInn" class="identifier">ИНН {{ companyInn }}</span>
        <span v-if="companyOgrn" class="identifier">{{ report.identity?.type === 'INDIVIDUAL' ? 'ОГРНИП' : 'ОГРН' }} {{ companyOgrn }}</span>
        <span v-if="report.identity?.kpp" class="identifier">КПП {{ report.identity.kpp }}</span>
        <button type="button" class="pr-hero__btn" @click="copyDetails">Скопировать реквизиты</button>
        <span role="status">{{ copyStatus }}</span>
      </p>
      <p class="pr-hero__status">
        <span v-if="registration">Дата регистрации: {{ formatDateRu(registration) }}</span>
        <span v-if="numberDate">Дата ОГРН: {{ formatDateRu(numberDate) }}</span>
        <span class="pr-hero__state" :class="statusActive ? 'pr-hero__state--ok' : report.status?.active === false && statusText !== 'Статус не указан' ? 'pr-hero__state--bad' : 'pr-hero__state--unknown'">
          <UIcon :name="statusActive ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'" aria-hidden="true" />
          {{ statusText }}
          <span v-if="statusReason && statusReason !== statusText" class="pr-hero__reason">— {{ statusReason }}</span>
        </span>
        <span>Срез ЕГРЮЛ: {{ sliceDate ? formatDateRu(sliceDate) : 'дата не указана' }}</span>
        <span v-if="registry?.fetched_at">Получено: {{ formatDateTimeRu(registry.fetched_at) }}</span>
        <span v-if="report.checked_at">Проверка: {{ formatDateTimeRu(report.checked_at) }}</span>
        <span v-if="companyOgrn && !companyInn">ИНН неизвестен. Проверки по ИНН недоступны.</span>
      </p>
      <dialog ref="confirmation" aria-labelledby="tracking-title" class="tracking-dialog" @keydown="trapDialogFocus">
        <form method="dialog">
          <button class="pr-hero__btn" aria-label="Закрыть" autofocus>×</button>
          <h2 id="tracking-title">{{ tracked ? 'Отключить отслеживание?' : 'Отслеживать изменения?' }}</h2>
          <p>{{ shortName }} · {{ companyOgrn ? `ОГРН ${companyOgrn}` : `ИНН ${companyInn}` }}</p>
          <button class="pr-hero__btn" type="button" :disabled="trackBusy || trackLoading" @click="confirmTracking">
            {{ tracked ? 'Отключить' : 'Отслеживать' }}
          </button>
          <button class="pr-hero__btn">Отмена</button>
        </form>
      </dialog>
      <dialog ref="correctionDialog" aria-labelledby="correction-dialog-title" class="tracking-dialog correction-dialog" @keydown="trapDialogFocus">
        <form method="dialog">
          <button class="pr-hero__btn" aria-label="Закрыть" autofocus>×</button>
          <h2 id="correction-dialog-title">Исправить данные</h2>
          <p class="correction-dialog__intro">
            Опишите ошибку в сведениях компании и укажите основание. Обращение увидят только вы и оператор поддержки.
          </p>
          <CorrectionRequestForm
            :default-inn="companyInn"
            :default-ogrn="companyOgrn"
            submit-label="Отправить обращение"
            @submitted="onCorrectionSubmitted"
          />
          <p v-if="correctionSubmitted" class="correction-dialog__done" role="status">
            Обращение № {{ correctionSubmitted }} принято.
            <NuxtLink to="/account?tab=profile#corrections" @click="correctionDialog?.close()">Открыть мои обращения</NuxtLink>
          </p>
          <button type="button" class="pr-hero__btn" @click="correctionDialog?.close()">Закрыть</button>
        </form>
      </dialog>
      <p
        v-if="trackMessage || trackLinkTo"
        class="pr-hero__track-note"
        :class="{
          'pr-hero__track-note--success': trackTone === 'success',
          'pr-hero__track-note--error': trackTone === 'error',
          'pr-hero__track-note--pro': trackTone === 'pro',
        }"
        :data-track-state="trackBusy || trackLoading ? 'loading' : trackTone"
        role="status"
        aria-live="polite"
      >
        {{ trackMessage }}
        <NuxtLink
          v-if="trackLinkTo"
          :to="trackLinkTo"
          class="pr-hero__track-link"
        >{{ trackLinkLabel }}</NuxtLink>
      </p>
    </div>
  </header>
</template>

<style scoped>
.tracking-dialog { margin: auto; padding: 24px; max-width: min(460px, 94vw); border-radius: 12px; color: var(--text); background: white; }
.correction-dialog { max-width: min(620px, 94vw); width: 100%; }
.correction-dialog__intro { margin: 10px 0; color: var(--text-soft); font-size: 14px; }
.correction-dialog__done { margin: 8px 0; color: var(--ok); font-size: 13px; }
.correction-dialog__done a { text-decoration: underline; }
.tracking-dialog::backdrop { background: rgb(0 0 0 / 45%); }
.tracking-dialog h2 { font-size: 20px; line-height: 1.4; font-weight: 600; }
.tracking-dialog p { margin: 16px 0; overflow-wrap: anywhere; }
.tracking-dialog button:first-child { float: right; }
.pr-hero {
  --rp-blue: #346df1;
  min-width: 0;
  margin-bottom: -14px;
  color: #35383b;
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 19px;
  scroll-margin-top: calc(var(--header-h) + 12px);
}
.pr-hero:focus { outline: none; }

.pr-hero__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 8px;
  row-gap: 11px;
  margin-bottom: 6px;
}
.pr-hero__title-row {
  position: relative;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  min-width: 0;
}
.pr-hero__name {
  display: inline;
  margin: 0;
  color: #333;
  font-family: var(--font-sans);
  font-size: 24px;
  font-weight: 500;
  line-height: 30px;
  letter-spacing: 0;
  overflow-wrap: anywhere;
}
.pr-hero__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.pr-hero__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 2px 8px;
  border: 0;
  border-radius: 4px;
  background: #fafafa;
  color: #2c63e6;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 500;
  line-height: 16px;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease;
}
.pr-hero__btn :deep(.iconify) { width: 16px; height: 16px; flex: none; color: #a9adb3; }
.pr-hero__btn:hover { background: #fff; color: #2459d0; }
.pr-hero__btn--active { color: #2c63e6; }
.pr-hero__btn--pro { color: #2c63e6; }
.pr-hero__btn--pro :deep(.iconify) { color: #2c63e6; }
.pr-hero__btn:focus-visible { outline: 2px solid var(--rp-blue); outline-offset: 2px; }
.pr-hero__btn:disabled { cursor: wait; opacity: 0.72; }
.pr-hero__spin { animation: pr-hero-spin 0.9s linear infinite; }
@keyframes pr-hero-spin { to { transform: rotate(360deg); } }

.pr-hero__status {
  flex-shrink: 0;
  width: 100%;
  margin: 0;
  color: #666;
  font-size: 12px;
  font-weight: 400;
  line-height: 14px;
}
.pr-hero__full {
  display: inline;
  margin: 0 14px 0 0;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}
.pr-hero__state {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
  vertical-align: top;
}
.pr-hero__state :deep(.iconify) { width: 15px; height: 15px; flex: none; }
.pr-hero__state--ok { color: #347a12; }
.pr-hero__state--ok :deep(.iconify) { color: #347a12; }
.pr-hero__state--bad { color: #c62f2f; }
.pr-hero__state--bad :deep(.iconify) { color: #c62f2f; }
.pr-hero__track-note { margin: 4px 0 0; color: #666; font-size: 12px; line-height: 16px; }
.pr-hero__track-note--success { color: #347a12; }
.pr-hero__track-note--error { color: #b42318; }
.pr-hero__track-note--pro { color: #2c63e6; }
.pr-hero__track-link { color: inherit; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }

@media (max-width: 767px) {
  .pr-hero { margin-bottom: -6px; }
  .pr-hero__head { display: block; margin-bottom: 0; }
  .pr-hero__title-row { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-bottom: 8px; }
  .pr-hero__name { display: block; width: 100%; font-size: 18px; line-height: 26px; margin: 0; }
  .pr-hero__actions { margin-bottom: 0; }
  .pr-hero__btn { font-size: 12px; line-height: 14px; height: 24px; padding: 0 8px; }
  .pr-hero__status { margin-top: 8px; font-size: 10px; line-height: 14px; }
  .pr-hero__full { margin: 0 6px 0 0; }
  .pr-hero__state :deep(.iconify) { width: 13px; height: 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .pr-hero__btn { transition: none; }
  .pr-hero__spin { animation: none; }
}
.pr-hero { padding: 18px 0 4px; }
.pr-hero .pr-hero__title-row { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; }
.pr-hero .pr-hero__name { margin: 0; font: 600 clamp(21px, 2.2vw, 30px)/1.2 var(--font-sans); letter-spacing: -.025em; color: var(--desk-ink); overflow-wrap: anywhere; }
.pr-hero .pr-hero__actions { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.pr-hero .pr-hero__btn { border-radius: 8px; padding: 0 14px; min-height: 40px; font-size: 15px; color: var(--brand); border: 1px solid var(--desk-field); }
.pr-hero .pr-hero__btn--pro { background: var(--brand); color: white; border-color: var(--brand); }
.pr-hero .pr-hero__btn:hover { color: white; background: var(--desk-ink); }
.pr-hero .pr-hero__status { display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; font-size: 14px; line-height: 20px; margin-top: 12px; }
.pr-hero__full { flex-basis: 100%; }
.pr-hero .pr-hero__state--unknown { color: var(--text-soft); }
.identifier { font: 500 13px/1.5 var(--font-mono); color: var(--text-soft); user-select: all; }
@media (max-width: 760px) {
  .pr-hero .pr-hero__title-row { flex-direction: column; }
  .pr-hero .pr-hero__btn { min-height: 44px; padding-inline: 10px; }
}
.pr-hero__title-row { width: 100%; }
.crumbs { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 4px; font-size: 14px; color: var(--text-mute); }
.crumbs a { display: inline-flex; align-items: center; min-height: 24px; color: var(--brand); }
.crumbs a:hover { text-decoration: underline; }
.pr-hero .pr-hero__name { font: 600 clamp(24px, 2.8vw, 40px)/1.18 var(--font-display); letter-spacing: -.035em; }
.pr-hero .pr-hero__btn { border-radius: 5px; background: white; color: var(--desk-ink); }
.pr-hero .pr-hero__btn--pro, .pr-hero .pr-hero__btn:hover { color: white; background: var(--desk-ink); }
.pr-hero .pr-hero__state { font: 500 14px/1.5 var(--font-sans); }
.pr-hero .pr-hero__state--ok { background: var(--brand-bg); color: var(--brand); padding: 4px 10px; border-radius: 3px; }
.pr-hero { padding:8px 4px; background:transparent; min-width:0 }
.pr-hero .pr-hero__name { display:flex; gap:16px; align-items:center; font:600 clamp(24px,2.4vw,36px)/1.15 Rubik,var(--font-sans); letter-spacing:-.04em }
.company-mark { display:grid; place-items:center; background:#354ad4; color:white; width:54px; aspect-ratio:1; flex:none; border-radius:16px; font-size:30px }
.pr-hero .pr-hero__title-row { align-items:center }
.pr-hero .pr-hero__btn { border-radius:12px; background:var(--desk-ink); color:white; border:0; min-height:44px }
.pr-hero .pr-hero__btn:hover { background:var(--brand) }
.pr-hero .pr-hero__state--ok { color:#006046; background:#ccf6e8; border-radius:20px }
.pr-hero .pr-hero__full { order:3; flex-basis:auto; font-size:12px }
@media(max-width:700px) {
  .pr-hero .pr-hero__title-row { align-items:flex-start }
  .company-mark { width:42px; font-size:24px; border-radius:12px }
}
</style>
