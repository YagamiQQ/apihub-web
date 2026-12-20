<script setup lang="ts">
useHead({
  title: 'Мониторинг организаций — ApiHub',
  meta: [
    {
      name: 'description',
      content: 'Мониторинг изменений организаций: подписки на контрагентов по ИНН, события изменений ЕГРЮЛ и ручная проверка.',
    },
  ],
})

interface MonitoringSubscription {
  id?: string
  user_id?: string
  inn?: string | null
  ogrn?: string | null
  name?: string | null
  email?: string | null
  created_at?: string | null
  active?: boolean
  last_checked_at?: string | null
  last_event_at?: string | null
}

interface MonitoringEvent {
  id?: string
  subscription_id?: string
  inn?: string
  type?: string
  title?: string
  description?: string
  date?: string
  source?: string
  details?: Record<string, unknown> | null
  created_at?: string | null
  notified?: boolean
}

interface MonitoringPollResult {
  polled_at?: string
  subscriptions_checked?: number
  events_created?: number
  errors?: Record<string, string> | null
}

const { accessToken, user, fetchMe, isAdmin, expire } = useAuth()
const route = useRoute()
const { openLogin } = useAuthModal()

type PageState = 'idle' | 'loading' | 'ready' | 'unauth' | 'forbidden' | 'error'

const pageState = ref<PageState>('idle')
const pageError = ref('')
const subscriptions = ref<MonitoringSubscription[]>([])
const search = ref('')
const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase('ru')
  return subscriptions.value.filter(sub => [sub.name, sub.inn, sub.ogrn].some(v => v?.toLocaleLowerCase('ru').includes(q)) || !q)
})
const actionBusy = ref<string | null>(null)
const actionMessage = ref('')
const actionError = ref('')
const checkingKey = ref<string | null>(null)
const selectedEventTypes = ref<string[]>([])
const eventsOpen = ref<Record<string, boolean>>({})
const eventsByKey = ref<Record<string, MonitoringEvent[]>>({})
const eventsState = ref<Record<string, 'idle' | 'loading' | 'ready' | 'error'>>({})
const eventsError = ref<Record<string, string>>({})
let loadSeq = 0

const EVENT_TYPE_LABELS: Record<string, string> = {
  MANAGER_CHANGED: 'Смена руководителя',
  ADDRESS_CHANGED: 'Смена адреса',
  CAPITAL_CHANGED: 'Изменение уставного капитала',
  FOUNDER_CHANGED: 'Изменение состава учредителей',
  OKVED_CHANGED: 'Изменение ОКВЭД',
  STATUS_CHANGED: 'Изменение статуса',
  NAME_CHANGED: 'Смена наименования',
  LICENSES_CHANGED: 'Изменение лицензий',
  EGRUL_CHANGE: 'Изменение ЕГРЮЛ',
  CHANGES: 'Изменение организации',
}

function subKey(sub: MonitoringSubscription): string {
  return String(sub.inn || sub.ogrn || sub.id || '')
}

function subTitle(sub: MonitoringSubscription): string {
  return sub.name || (sub.inn ? `Организация ИНН ${sub.inn}` : sub.ogrn ? `Организация ОГРН ${sub.ogrn}` : 'Организация')
}

function toggleEventType(type: string) {
  const key = type.toUpperCase()
  selectedEventTypes.value = selectedEventTypes.value.includes(key)
    ? selectedEventTypes.value.filter(item => item !== key)
    : [...selectedEventTypes.value, key]
}
function eventMatches(type?: string): boolean {
  if (!selectedEventTypes.value.length) return true
  const key = String(type || 'CHANGES').toUpperCase()
  return selectedEventTypes.value.some(selected => selected === key || (selected === 'CHANGES' && !EVENT_TYPE_LABELS[key]))
}
function eventTypeLabel(type?: string): string {
  const key = String(type || '').toUpperCase()
  return EVENT_TYPE_LABELS[key] || type || 'Событие'
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function authHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (accessToken.value) headers.Authorization = `Bearer ${accessToken.value}`
  if (json) headers['Content-Type'] = 'application/json'
  return headers
}

async function loadSubscriptions() {
  if (!accessToken.value) {
    pageState.value = 'unauth'
    subscriptions.value = []
    return
  }
  const seq = ++loadSeq
  pageState.value = 'loading'
  pageError.value = ''
  try {
    const response = await fetch('/api/v1/party/monitoring', {
      headers: authHeaders(),
    })
    if (seq !== loadSeq) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      subscriptions.value = []
      return
    }
    if (response.status === 402) {
      pageState.value = 'error'
      pageError.value = 'Лимит мониторинга исчерпан. Проверьте условия тарифа в кабинете.'
      return
    }
    if (response.status === 403) {
      pageState.value = 'forbidden'
      subscriptions.value = []
      return
    }
    if (!response.ok) {
      pageState.value = 'error'
      pageError.value = 'Не удалось загрузить подписки. Повторите попытку.'
      return
    }
    const json = await response.json().catch(() => null)
    const payload = json?.data ?? json
    if (seq !== loadSeq) return
    const list = Array.isArray(payload) ? payload : payload?.subscriptions
    if (!Array.isArray(list)) throw new Error()
    subscriptions.value = list as MonitoringSubscription[]
    pageState.value = 'ready'
    const subject = route.query.subject
    if (typeof subject === 'string' && /^\d{10,15}$/.test(subject)) {
      const match = subscriptions.value.find(s => s.inn === subject || s.ogrn === subject)
      if (match && !eventsOpen.value[subKey(match)]) {
        search.value = subject
        toggleEvents(match)
      }
    }
  } catch {
    if (seq !== loadSeq) return
    pageState.value = 'error'
    pageError.value = 'Не удалось загрузить подписки. Проверьте подключение к интернету и повторите попытку.'
  }
}

async function loadEvents(sub: MonitoringSubscription) {
  const owner = accessToken.value
  const key = subKey(sub)
  if (!key) return
  eventsState.value = { ...eventsState.value, [key]: 'loading' }
  eventsError.value = { ...eventsError.value, [key]: '' }
  const identifier = sub.inn || sub.ogrn || key
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}/events`, {
      headers: authHeaders(),
    })
    if (owner !== accessToken.value) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (response.status === 403 || response.status === 402) {
      eventsState.value = { ...eventsState.value, [key]: 'error' }
      eventsError.value = { ...eventsError.value, [key]: response.status === 402 ? 'Лимит мониторинга исчерпан.' : 'События мониторинга доступны в PRO.' }
      return
    }
    if (!response.ok) {
      eventsState.value = { ...eventsState.value, [key]: 'error' }
      eventsError.value = { ...eventsError.value, [key]: 'Не удалось загрузить события. Повторите попытку.' }
      return
    }
    const json = await response.json().catch(() => null)
    const payload = json?.data ?? json
    if (owner !== accessToken.value) return
    const list = Array.isArray(payload) ? payload : payload?.events
    if (!Array.isArray(list)) throw new Error()
    eventsByKey.value = { ...eventsByKey.value, [key]: list as MonitoringEvent[] }
    eventsState.value = { ...eventsState.value, [key]: 'ready' }
  } catch {
    if (owner !== accessToken.value) return
    eventsState.value = { ...eventsState.value, [key]: 'error' }
    eventsError.value = { ...eventsError.value, [key]: 'Не удалось загрузить события. Проверьте подключение и повторите.' }
  }
}

function toggleEvents(sub: MonitoringSubscription) {
  const key = subKey(sub)
  if (!key) return
  const open = !eventsOpen.value[key]
  eventsOpen.value = { ...eventsOpen.value, [key]: open }
  if (open && eventsState.value[key] !== 'ready' && eventsState.value[key] !== 'loading') {
    void loadEvents(sub)
  }
}

async function unsubscribe(sub: MonitoringSubscription) {
  const owner = accessToken.value
  const key = subKey(sub)
  if (!key || actionBusy.value) return
  const identifier = sub.inn || sub.ogrn || key
  actionBusy.value = `unsubscribe:${key}`
  actionMessage.value = ''
  actionError.value = ''
  try {
    const response = await fetch(`/api/v1/party/monitoring/${encodeURIComponent(identifier)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    if (owner !== accessToken.value) return
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (response.status === 403) {
      actionError.value = 'Отписка доступна только в PRO.'
      return
    }
    if (!response.ok) {
      actionError.value = `Не удалось отписаться: сервис вернул ошибку ${response.status}.`
      return
    }
    subscriptions.value = subscriptions.value.filter(item => subKey(item) !== key)
    actionMessage.value = `Подписка на «${subTitle(sub)}» отключена.`
  } catch {
    if (owner !== accessToken.value) return
    actionError.value = 'Не удалось отписаться. Проверьте подключение и повторите попытку.'
  } finally {
    if (owner === accessToken.value) actionBusy.value = null
  }
}

async function runCheck(sub?: MonitoringSubscription) {
  const owner = accessToken.value
  if (checkingKey.value) return
  const key = sub ? subKey(sub) : '__all__'
  checkingKey.value = key
  actionMessage.value = ''
  actionError.value = ''
  const body: Record<string, string> = {}
  if (sub) {
    if (sub.inn) body.inn = sub.inn
    else if (sub.ogrn) body.ogrn = sub.ogrn
  }
  try {
    const response = await fetch('/api/v1/party/monitoring/check', {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify(body),
    })
    if (owner !== accessToken.value) return
    if (response.status === 402 || response.status === 429) {
      actionError.value = response.status === 402 ? 'Лимит проверок исчерпан. Проверьте тариф в кабинете.' : 'Слишком много проверок. Повторите позже.'
      return
    }
    if (response.status === 401) {
      expire()
      pageState.value = 'unauth'
      return
    }
    if (response.status === 403) {
      actionError.value = sub
        ? 'Ручная проверка доступна владельцу подписки в PRO.'
        : 'Проверка всех подписок доступна только администратору.'
      return
    }
    if (response.status === 400) {
      actionError.value = 'Проверьте ИНН или ОГРН подписки.'
      return
    }
    if (!response.ok) {
      actionError.value = `Не удалось запустить проверку: ошибка ${response.status}.`
      return
    }
    const json = await response.json().catch(() => null)
    const result = (json?.data ?? json) as MonitoringPollResult | null
    if (owner !== accessToken.value) return
    const checked = result?.subscriptions_checked
    if (typeof checked !== 'number' || Object.keys(result?.errors || {}).length || (sub && !checked)) {
      actionError.value = 'Не удалось подтвердить обновление всех данных. Повторите проверку позже.'
      return
    }
    const created = result?.events_created
    const parts: string[] = ['Ручная проверка выполнена.']
    if (typeof checked === 'number') parts.push(`Проверено подписок: ${checked}.`)
    if (typeof created === 'number') parts.push(`Новых событий: ${created}.`)
    actionMessage.value = parts.join(' ')
    if (sub && eventsOpen.value[key]) await loadEvents(sub)
    else if (sub) {
      // обновим статус событий при следующем открытии
      eventsState.value = { ...eventsState.value, [key]: 'idle' }
    }
  } catch {
    if (owner !== accessToken.value) return
    actionError.value = 'Не удалось запустить проверку. Проверьте подключение и повторите попытку.'
  } finally {
    if (owner === accessToken.value) checkingKey.value = null
  }
}

watch(accessToken, (token) => {
  actionBusy.value = checkingKey.value = null
  loadSeq++
  search.value = ''
  selectedEventTypes.value = []
  subscriptions.value = []
  eventsByKey.value = {}
  eventsOpen.value = {}
  eventsState.value = {}
  eventsError.value = {}
  actionError.value = actionMessage.value = ''
  if (token) void loadSubscriptions()
  if (!token) {
    pageState.value = 'unauth'
    subscriptions.value = []
  }
})

onMounted(async () => {
  if (!accessToken.value) {
    pageState.value = 'unauth'
    return
  }
  if (!user.value) await fetchMe()
  void loadSubscriptions()
})
</script>

<template>
  <section class="mon">
    <div class="container">
      <header class="mon-hero">
        <p class="mon-hero__eyebrow">Мониторинг</p>
        <h1 class="mon-hero__title">Мониторинг изменений организаций</h1>
        <p class="mon-hero__lead">
          Подписки на контрагентов по ИНН/ОГРН: события смены руководителя, адреса,
          учредителей и другие изменения ЕГРЮЛ с уведомлениями на email.
        </p>
      </header>

      <!-- Требуется вход -->
      <div v-if="pageState === 'unauth'" class="mon-state">
        <h2 class="mon-state__title">Войдите, чтобы управлять мониторингом</h2>
        <p class="mon-state__text">
          Список подписок и события привязаны к вашему аккаунту. Войдите или
          зарегистрируйтесь — после входа подписки станут доступны.
        </p>
        <div class="mon-state__actions">
          <button type="button" class="mon-btn mon-btn--primary" @click="openLogin(route.fullPath)">Войти</button>
          <NuxtLink to="/#ls-title" class="mon-btn mon-btn--secondary">Проверить контрагента</NuxtLink>
        </div>
      </div>

      <!-- Загрузка -->
      <div v-else-if="pageState === 'loading'" class="mon-state" role="status">
        <span class="mon-spinner" aria-hidden="true" />
        <h2 class="mon-state__title">Загружаем подписки</h2>
        <p class="mon-state__text">Получаем список организаций, за которыми вы следите.</p>
      </div>

      <!-- PRO paywall -->
      <div v-else-if="pageState === 'forbidden'" class="mon-state mon-state--paywall">
        <span class="mon-lock" aria-hidden="true">PRO</span>
        <h2 class="mon-state__title">Мониторинг доступен в PRO</h2>
        <p class="mon-state__text">
          Доступ к мониторингу ограничен. Сравните условия подписок.
        </p>
        <div class="mon-state__actions">
          <NuxtLink to="/pricing#pro" class="mon-btn mon-btn--primary">Открыть тарифы PRO</NuxtLink>
          <NuxtLink to="/#ls-title" class="mon-btn mon-btn--secondary">К проверке контрагента</NuxtLink>
        </div>
      </div>

      <!-- Ошибка -->
      <div v-else-if="pageState === 'error'" class="mon-state mon-state--error" role="alert">
        <h2 class="mon-state__title">Не удалось загрузить мониторинг</h2>
        <p class="mon-state__text">{{ pageError }}</p>
        <div class="mon-state__actions">
          <button type="button" class="mon-btn mon-btn--primary" @click="loadSubscriptions">Повторить</button>
        </div>
      </div>

      <!-- Список подписок -->
      <div v-else-if="pageState === 'ready'" class="mon-body">
        <div class="mon-toolbar">
          <div class="mon-toolbar__title">
            <h2>Ваши подписки</h2>
            <span class="mon-count">{{ subscriptions.length }}</span>
          </div>
          <div class="mon-toolbar__actions">
            <button type="button" class="mon-btn mon-btn--secondary mon-btn--sm" @click="loadSubscriptions">Обновить</button>
            <button
              v-if="isAdmin"
              type="button"
              class="mon-btn mon-btn--secondary mon-btn--sm"
              :disabled="!!checkingKey"
              @click="runCheck()"
            >
              {{ checkingKey === '__all__' ? 'Проверяем…' : 'Проверить все подписки' }}
            </button>
          </div>
        </div>

        <p v-if="actionMessage" class="mon-alert mon-alert--ok" role="status">{{ actionMessage }}</p>
        <p v-if="actionError" class="mon-alert mon-alert--error" role="alert">{{ actionError }}</p>

        <label v-if="subscriptions.length" class="block mb-3">Поиск по подпискам
          <input v-model="search" type="search" class="block p-3 border rounded-lg w-full min-h-11" placeholder="Название, ИНН или ОГРН">
        </label>
        <fieldset v-if="subscriptions.length" class="mon-event-filter">
          <legend>Какие события показывать</legend>
          <label v-for="(label, type) in EVENT_TYPE_LABELS" :key="type" class="mon-event-filter__item">
            <input
              type="checkbox"
              :checked="selectedEventTypes.includes(type)"
              @change="toggleEventType(type)"
            >
            <span>{{ label }}</span>
          </label>
          <button
            v-if="selectedEventTypes.length"
            type="button"
            class="mon-link-btn"
            @click="selectedEventTypes = []"
          >Показать все</button>
        </fieldset>
        <div v-if="!subscriptions.length" class="mon-state mon-state--empty">
          <h2 class="mon-state__title">Подписок пока нет</h2>
          <p class="mon-state__text">
            Откройте карточку контрагента и нажмите «Отслеживать» —
            мы будем отслеживать изменения организации.
          </p>
          <div class="mon-state__actions">
            <NuxtLink to="/#ls-title" class="mon-btn mon-btn--primary">Проверить контрагента</NuxtLink>
          </div>
        </div>

        <p v-else-if="!filtered.length" role="status">Подписки не найдены.</p>
        <ul v-else class="mon-list">
          <li v-for="sub in filtered" :key="sub.id || subKey(sub)" class="mon-card">
            <div class="mon-card__head">
              <div class="mon-card__identity">
                <h3 class="mon-card__name">{{ subTitle(sub) }}</h3>
                <p class="mon-card__idents">
                  <span v-if="sub.inn">ИНН <strong>{{ sub.inn }}</strong></span>
                  <span v-if="sub.ogrn">ОГРН <strong>{{ sub.ogrn }}</strong></span>
                  <span v-if="sub.email" class="mon-card__email">{{ sub.email }}</span>
                </p>
              </div>
              <span class="mon-badge" :class="sub.active === false ? 'mon-badge--muted' : 'mon-badge--ok'">
                {{ sub.active === false ? 'неактивна' : 'активна' }}
              </span>
            </div>

            <dl class="mon-card__meta">
              <div>
                <dt>Подписка создана</dt>
                <dd>{{ formatDateTime(sub.created_at) }}</dd>
              </div>
              <div>
                <dt>Последняя проверка</dt>
                <dd>{{ formatDateTime(sub.last_checked_at) }}</dd>
              </div>
              <div>
                <dt>Последнее событие</dt>
                <dd>{{ formatDateTime(sub.last_event_at) }}</dd>
              </div>
            </dl>

            <div class="mon-card__actions">
              <button
                type="button"
                class="mon-btn mon-btn--secondary mon-btn--sm"
                :aria-expanded="!!eventsOpen[subKey(sub)]"
                :aria-controls="`mon-events-${subKey(sub)}`"
                @click="toggleEvents(sub)"
              >
                {{ eventsOpen[subKey(sub)] ? 'Скрыть события' : 'События' }}
              </button>
              <button
                type="button"
                class="mon-btn mon-btn--secondary mon-btn--sm"
                :disabled="checkingKey === subKey(sub)"
                @click="runCheck(sub)"
              >
                {{ checkingKey === subKey(sub) ? 'Проверяем…' : 'Проверить сейчас' }}
              </button>
              <NuxtLink
                v-if="sub.inn"
                :to="`/party/${encodeURIComponent(sub.inn)}`"
                class="mon-btn mon-btn--ghost mon-btn--sm"
              >Открыть карточку</NuxtLink>
              <button
                type="button"
                class="mon-btn mon-btn--danger mon-btn--sm"
                :disabled="actionBusy === `unsubscribe:${subKey(sub)}`"
                @click="unsubscribe(sub)"
              >
                {{ actionBusy === `unsubscribe:${subKey(sub)}` ? 'Отписываем…' : 'Отписаться' }}
              </button>
            </div>

            <div
              v-if="eventsOpen[subKey(sub)]"
              :id="`mon-events-${subKey(sub)}`"
              class="mon-events"
            >
              <p v-if="eventsState[subKey(sub)] === 'loading'" class="mon-events__state" role="status">
                Загружаем события…
              </p>
              <p v-else-if="eventsState[subKey(sub)] === 'error'" class="mon-events__state mon-events__state--error" role="alert">
                {{ eventsError[subKey(sub)] || 'Не удалось загрузить события.' }}
                <button type="button" class="mon-link-btn" @click="loadEvents(sub)">Повторить</button>
              </p>
              <p v-else-if="!(eventsByKey[subKey(sub)] || []).length" class="mon-events__state">
                С момента подписки сервис не зарегистрировал событий.
              </p>
              <ul v-else class="mon-events__list">
                <li v-if="!(eventsByKey[subKey(sub)] || []).some(ev => eventMatches(ev.type))" class="mon-events__state">
                  Нет событий выбранных типов.
                </li>
                <li v-for="(ev, idx) in (eventsByKey[subKey(sub)] || []).filter(ev => eventMatches(ev.type))" :key="ev.id || idx" class="mon-event">
                  <div class="mon-event__head">
                    <span class="mon-event__type">{{ eventTypeLabel(ev.type) }}</span>
                    <span class="mon-event__date">{{ formatDateTime(ev.date || ev.created_at) }}</span>
                  </div>
                  <p v-if="ev.title" class="mon-event__title">{{ ev.title }}</p>
                  <p v-if="ev.description" class="mon-event__desc">{{ ev.description }}</p>
                  <p class="mon-event__meta">
                    <span v-if="ev.source">Источник: {{ ev.source }}</span>
                    <span v-if="typeof ev.notified === 'boolean'">{{ ev.notified ? 'уведомление отправлено' : 'уведомление ожидает отправки' }}</span>
                    <NuxtLink
                      v-if="sub.inn || sub.ogrn"
                      :to="`/party/${sub.inn || sub.ogrn}?tab=history`"
                      class="underline"
                    >Открыть изменение</NuxtLink>
                  </p>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.mon-event-filter { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; margin: 0 0 14px; padding: 12px; border: 1px solid var(--line); border-radius: 10px; }
.mon-event-filter legend { padding: 0 6px; font-size: 13px; font-weight: 700; }
.mon-event-filter__item { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; font-size: 13px; cursor: pointer; }
.mon-event-filter__item input { width: 18px; height: 18px; }
.mon {
  padding: 28px 0 64px;
}

.mon-hero {
  max-width: 820px;
  margin: 0 auto 24px;
  text-align: center;
}

.mon-hero__eyebrow {
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--brand);
}

.mon-hero__title {
  font-size: clamp(1.9rem, 4vw, 2.7rem);
  line-height: 1.1;
  letter-spacing: -0.03em;
  font-weight: 800;
  color: var(--text);
  text-wrap: balance;
}

.mon-hero__lead {
  margin-top: 10px;
  font-size: 16px;
  line-height: 1.55;
  color: var(--text-soft);
  text-wrap: balance;
}

.mon-state {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-width: 760px;
  margin: 0 auto;
  padding: 26px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
}

.mon-state--paywall {
  border-style: dashed;
  border-color: var(--line-strong);
}

.mon-state--error {
  border-color: var(--bad);
}

.mon-state__title {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}

.mon-state__text {
  max-width: 62ch;
  font-size: 14px;
  line-height: 1.55;
  color: var(--text-soft);
}

.mon-state__text code {
  font-family: var(--font-mono);
  font-size: 12.5px;
  color: var(--text);
}

.mon-state__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.mon-lock {
  display: inline-grid;
  place-items: center;
  min-width: 38px;
  height: 28px;
  padding: 0 8px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: var(--brand-hover);
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
  border-radius: 8px;
}

.mon-spinner {
  width: 24px;
  height: 24px;
  border: 2.5px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  animation: mon-spin 0.7s linear infinite;
}

.mon-body {
  display: grid;
  gap: 14px;
  max-width: 1040px;
  margin: 0 auto;
  min-width: 0;
}

.mon-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.mon-toolbar__title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mon-toolbar__title h2 {
  font-size: 18px;
  font-weight: 800;
  color: var(--text);
}

.mon-count {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 22px;
  padding: 0 7px;
  font-size: 12px;
  font-weight: 800;
  color: var(--text-soft);
  background: var(--bg-muted);
  border: 1px solid var(--line);
  border-radius: 999px;
}

.mon-toolbar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  padding: 0 16px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  text-decoration: none;
  border: 1px solid transparent;
  border-radius: 10px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

.mon-btn--sm {
  min-height: 34px;
  padding: 0 11px;
  font-size: 12.5px;
  border-radius: 8px;
}

.mon-btn--primary {
  color: var(--on-brand);
  background: var(--brand);
  border-color: var(--brand-hover);
}

.mon-btn--primary:hover {
  background: var(--brand-hover);
}

.mon-btn--secondary {
  color: var(--text);
  background: var(--bg);
  border-color: var(--line-strong);
}

.mon-btn--secondary:hover {
  color: var(--brand);
  background: var(--bg-subtle);
  border-color: var(--brand);
}

.mon-btn--ghost {
  color: var(--brand);
  background: var(--brand-bg);
  border-color: var(--brand-soft);
}

.mon-btn--ghost:hover {
  background: var(--brand-soft);
}

.mon-btn--danger {
  color: var(--bad);
  background: var(--bad-bg);
  border-color: var(--bad);
}

.mon-btn--danger:hover {
  background: var(--bad-bg);
}

.mon-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.mon-alert {
  padding: 9px 12px;
  font-size: 13px;
  line-height: 1.45;
  border: 1px solid var(--line);
  border-radius: 10px;
}

.mon-alert--ok {
  font-weight: 600;
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok);
}

.mon-alert--error {
  font-weight: 600;
  color: var(--bad);
  background: var(--bad-bg);
  border-color: var(--bad);
}

.mon-list {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mon-card {
  display: grid;
  gap: 10px;
  padding: 16px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 14px;
  min-width: 0;
}

.mon-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.mon-card__identity {
  min-width: 0;
}

.mon-card__name {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
  overflow-wrap: anywhere;
}

.mon-card__idents {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin-top: 3px;
  font-size: 13px;
  color: var(--text-soft);
}

.mon-card__idents strong {
  font-weight: 700;
  color: var(--text);
}

.mon-card__email {
  color: var(--text-mute);
}

.mon-badge {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 2px 9px;
  font-size: 11px;
  font-weight: 800;
  border: 1px solid transparent;
  border-radius: 999px;
}

.mon-badge--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok);
}

.mon-badge--muted {
  color: var(--text-soft);
  background: var(--bg-muted);
  border-color: var(--line);
}

.mon-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0;
}

.mon-card__meta > div {
  display: grid;
  gap: 1px;
}

.mon-card__meta dt {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.mon-card__meta dd {
  font-size: 13px;
  color: var(--text);
}

.mon-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mon-events {
  display: grid;
  gap: 8px;
  padding: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: 10px;
  min-width: 0;
}

.mon-events__state {
  font-size: 13px;
  color: var(--text-soft);
}

.mon-events__state--error {
  color: var(--bad);
}

.mon-link-btn {
  display: inline;
  padding: 0;
  font-family: inherit;
  font-size: inherit;
  font-weight: 700;
  color: var(--brand);
  text-decoration: underline;
  text-underline-offset: 2px;
  background: none;
  border: none;
  cursor: pointer;
}

.mon-events__list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.mon-event {
  padding: 10px 12px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 9px;
  min-width: 0;
}

.mon-event__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.mon-event__type {
  font-size: 13px;
  font-weight: 800;
  color: var(--text);
}

.mon-event__date {
  font-size: 12px;
  color: var(--text-mute);
}

.mon-event__title {
  margin-top: 3px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
  overflow-wrap: anywhere;
}

.mon-event__desc {
  margin-top: 2px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.mon-event__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin-top: 5px;
  font-size: 11.5px;
  color: var(--text-mute);
}

@media (max-width: 600px) {
  .mon {
    padding: 20px 0 48px;
  }

  .mon-state {
    padding: 18px 16px;
  }

  .mon-card {
    padding: 14px 12px;
  }

  .mon-card__actions .mon-btn {
    flex: 1 1 auto;
  }
}

@keyframes mon-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .mon-spinner {
    animation: none;
  }

  .mon-btn {
    transition: none;
  }
}
</style>
