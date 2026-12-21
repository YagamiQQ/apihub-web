<script setup lang="ts">
import { trapDialogFocus } from '~/utils/focus-trap'

useHead({
  title: 'Тарифы на проверку контрагентов — ApiHub',
  meta: [
    {
      name: 'description',
      content: 'Тарифы ApiHub: бесплатная проверка компании, PRO Start и PRO Business с прозрачной ценой за месяц или год, разовая проверка за 15 ₽.',
    },
  ],
})

const route = useRoute()
const { isAuth, accessToken, expire } = useAuth()
const { api } = useApi()
const { openLogin } = useAuthModal()
const lastCompany = useState<{ inn?: string; ogrn?: string; name?: string } | null>('party:last-company', () => null)

type ProTier = {
  kind: 'free' | 'paid' | 'payg'
  sku: 'free' | 'payg' | 'start' | 'business'
  name: string
  tagline: string
  price: string
  priceNote: string
  priceYearNum?: number
  priceMonth?: string
  priceMonthNum?: number
  quota: string
  features: string[]
  included?: number
  extra?: number
}

const monthly = ref(true)
const proTiers: ProTier[] = [
  {
    kind: 'free', sku: 'free', name: 'Бесплатно',
    tagline: 'Проверить регистрацию и статус компании перед первым контактом.',
    price: '0 ₽', priceNote: '', quota: 'Открытые сведения о компании',
    features: ['Идентификация, ОГРН, ОКВЭД, регион', 'Реестр МСП и категория', 'Базовые риски с источниками'],
  },
  {
    kind: 'paid', sku: 'start', name: 'PRO Start',
    tagline: 'Проверять контрагентов перед сделкой и следить за изменениями.',
    price: '9 900 ₽', priceNote: '/ год', priceYearNum: 9900,
    priceMonth: '990 ₽ / мес', priceMonthNum: 990, included: 100, extra: 15,
    quota: '100 PRO-проверок в месяц, далее 15 ₽',
    features: ['Всё из бесплатной проверки', 'ЕГРЮЛ-карточка и граф связей', 'Лицензии из ЕГРЮЛ', 'Мониторинг изменений', 'Выгрузка подборок и разделов карточки в Excel/CSV'],
  },
  {
    kind: 'paid', sku: 'business', name: 'PRO Business',
    tagline: 'Для отдела продаж или закупок с большим числом проверок.',
    price: '29 900 ₽', priceNote: '/ год', priceYearNum: 29900,
    priceMonth: '2 990 ₽ / мес', priceMonthNum: 2990, included: 500, extra: 10,
    quota: '500 PRO-проверок в месяц, далее 10 ₽',
    features: ['Все возможности PRO Start', 'В пять раз больше проверок в месяц', 'Сверх лимита на 5 ₽ дешевле, чем в Start'],
  },
  {
    kind: 'payg', sku: 'payg', name: 'Разовая проверка',
    tagline: 'Одна проверка без подписки',
    price: '15 ₽', priceNote: '/ проверка', extra: 15, quota: 'Без минимального платежа',
    features: ['Без подписки и обязательств'],
  },
]

const volume = ref(100)
const subscriptions = proTiers.filter(t => t.kind !== 'payg')
const single = proTiers.find(t => t.kind === 'payg')!
const savings = (tier: ProTier) => ((tier.priceMonthNum ?? 0) * 12 - (tier.priceYearNum ?? 0)).toLocaleString('ru-RU')
const estimates = computed(() => proTiers.filter(t => t.kind !== 'free').map(t => {
  const fee = (monthly.value ? t.priceMonthNum : t.priceYearNum) ?? 0
  const extra = Math.max(0, volume.value - (t.included ?? 0)) * (t.extra ?? 0)
  return { name: t.name, total: fee + extra * (monthly.value ? 1 : 12) }
}))
const lowest = computed(() => Math.min(...estimates.value.map(t => t.total)))
const best = (name: string) => estimates.value.some(t => t.name === name && t.total === lowest.value)
const proCompare: Array<{ label: string; free: string; pro: string }> = [
  { label: 'Идентификация и МСП', free: 'Да', pro: 'Да' },
  { label: 'Базовые риски с обоснованием и источником', free: 'Да', pro: 'Да' },
  { label: 'Публичные реквизиты ЕГРЮЛ', free: 'Да', pro: 'Да' },
  { label: 'Граф связей и аффилированность', free: 'Ограниченно', pro: 'Да' },
  { label: 'Лицензии из ЕГРЮЛ', free: 'Кратко', pro: 'Да' },
  { label: 'Мониторинг изменений', free: '—', pro: 'Да' },
  { label: 'Выгрузка подборок и разделов карточки', free: '—', pro: 'Да, Excel/CSV' },
]

interface SelectedPlan {
  sku: 'start' | 'business' | 'payg'
  name: string
  period: 'MONTHLY' | 'ANNUAL'
  periodLabel: string
  volume: number
  label: string
  expected: string
}
const selectedPlan = ref<SelectedPlan | null>(null)

const company = computed(() => {
  const query = route.query
  const inn = typeof query.inn === 'string' ? query.inn : (lastCompany.value?.inn || '')
  const ogrn = typeof query.ogrn === 'string' ? query.ogrn : (lastCompany.value?.ogrn || '')
  const name = typeof query.company === 'string' ? query.company : (lastCompany.value?.name || '')
  if (!name && !inn && !ogrn) return null
  return { name: name || 'Выбранная компания', inn, ogrn }
})

const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })

function resetOrderOnChange() {
  orderSeq++
  restoring.value = restoreFailed.value = false
  if (import.meta.client && history.state?.billingOrder) history.replaceState({ ...history.state, billingOrder: null }, '')
  order.value = null
  orderState.value = 'idle'
  orderError.value = ''
  quote.value = null
  idempotencyKey.value = ''
}
watch([monthly, volume], () => { selectedPlan.value = null; resetOrderOnChange() })

/* ===== Заказ и счёт ===== */
type OrderState = 'idle' | 'loading' | 'need-profile' | 'ready' | 'creating' | 'created' | 'error'
const orderDialog = ref<HTMLDialogElement>()
const quote = ref<Record<string, any> | null>(null)
const order = ref<Record<string, any> | null>(null)
const orderState = ref<OrderState>('idle')
const orderError = ref('')
const idempotencyKey = ref('')
const profileConfigured = ref(false)
const pendingOrder = ref(false)
const downloadingDoc = ref('')
let orderSeq = 0
watch(accessToken, (_, previous) => {
  if (!previous) return
  pendingOrder.value = false
  orderDialog.value?.close()
  selectedPlan.value = null
  resetOrderOnChange()
})

function checksFor(plan: SelectedPlan): number {
  return plan.period === 'ANNUAL' ? plan.volume * 12 : plan.volume
}

async function prepareOrder() {
  const plan = selectedPlan.value
  if (!plan) return
  const seq = ++orderSeq
  order.value = null
  orderError.value = ''
  orderState.value = 'loading'
  quote.value = null
  try {
    const [q, profile] = await Promise.all([
      api<Record<string, any>>('/api/v1/plans/quote', {
        query: { sku: plan.sku, period: plan.period, checks: checksFor(plan) },
        cache: 'no-store',
      }),
      api<{ configured: boolean }>('/api/v1/account/billing-profile', { cache: 'no-store' }),
    ])
    if (seq !== orderSeq) return
    if (q?.sku !== plan.sku || q.period !== plan.period || Number(q.checks) !== checksFor(plan)
      || !(Number(q.total_price) > 0) || !Number.isFinite(Number(q.total_price)) || (q.currency && q.currency !== 'RUB')) throw new Error()
    quote.value = q
    profileConfigured.value = profile?.configured === true
    orderState.value = profileConfigured.value ? 'ready' : 'need-profile'
  } catch (e: any) {
    if (seq !== orderSeq) return
    if (e?.response?.status === 401) { expire(); return }
    orderError.value = 'Не удалось рассчитать заказ. Повторите попытку.'
    orderState.value = 'error'
  }
}

function openOrderDialog() {
  if (orderState.value === 'creating') return
  orderDialog.value?.showModal()
  if (orderState.value !== 'created') void prepareOrder()
}

const orderLabels: Record<string, string> = {
  CREATED: 'Создан', INVOICE_ISSUED: 'Счёт выставлен', PAID: 'Оплачен',
  CANCELLED: 'Отменён', REFUNDED: 'Возврат', EXPIRED: 'Срок действия истёк',
}
const restoring = ref(false)
const restoreFailed = ref(false)
async function restoreOrder() {
  const id = history.state?.billingOrder
  if (!accessToken.value || typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id)) return
  const seq = ++orderSeq
  restoring.value = true
  restoreFailed.value = false
  try {
    const saved = await api<Record<string, any>>(`/api/v1/account/orders/${id}`, { cache: 'no-store' })
    if (seq !== orderSeq) return
    if (saved?.orderId !== id) throw new Error()
    order.value = saved
    orderState.value = 'created'
    orderDialog.value?.showModal()
  } catch (e: any) {
    if (seq !== orderSeq) return
    if (e?.response?.status === 401) expire()
    else restoreFailed.value = true
  } finally {
    if (seq === orderSeq) restoring.value = false
  }
}
onMounted(restoreOrder)

function onProCta(tier: ProTier, period: 'year' | 'month') {
  if (tier.sku === 'free' || orderState.value === 'creating') return
  const once = tier.sku === 'payg'
  const periodCode = period === 'year' ? 'ANNUAL' : 'MONTHLY'
  const label = period === 'year' ? `${tier.price} / год` : (tier.priceMonth ?? `${tier.priceMonthNum} ₽ / мес`)
  selectedPlan.value = {
    sku: tier.sku,
    name: tier.name,
    period: periodCode,
    periodLabel: once ? 'разово' : period === 'year' ? 'год' : 'месяц',
    volume: once ? 1 : volume.value,
    label: once ? tier.price : label,
    expected: once ? 'Одна проверка без подписки. Выставление счёта не запускает проверку.' : `${tier.name}: ${tier.quota}.`,
  }
  resetOrderOnChange()
  if (!isAuth.value) {
    pendingOrder.value = true
    openLogin(route.fullPath)
    return
  }
  openOrderDialog()
}

watch(isAuth, value => {
  if (value && pendingOrder.value && selectedPlan.value) {
    pendingOrder.value = false
    openOrderDialog()
  }
})

function newIdempotencyKey(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `order-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function createOrder() {
  const plan = selectedPlan.value
  if (!plan || orderState.value === 'creating' || orderState.value === 'created') return
  if (!quote.value || !profileConfigured.value || (orderState.value !== 'ready' && orderState.value !== 'error')) return
  if (!isAuth.value) { openLogin(route.fullPath); return }
  if (!idempotencyKey.value) idempotencyKey.value = newIdempotencyKey()
  orderState.value = 'creating'
  const seq = ++orderSeq
  orderError.value = ''
  try {
    const created = await api<Record<string, any>>('/api/v1/account/orders', {
      method: 'POST',
      body: {
        sku: plan.sku,
        period: plan.period,
        checks: checksFor(plan),
        idempotencyKey: idempotencyKey.value,
      },
      cache: 'no-store',
    })
    if (seq !== orderSeq) return
    if (!created || !created.orderId) throw new Error()
    order.value = created
    orderState.value = 'created'
    try { history.replaceState({ ...history.state, billingOrder: created.orderId }, '') }
    catch { /* Заказ уже создан; результат доступен в кабинете. */ }
  } catch (e: any) {
    if (seq !== orderSeq) return
    const status = e?.response?.status
    if (status === 401) { expire(); return }
    const message = e?.data?.error?.message || e?.data?.message || ''
    if (status === 400 && /реквизит/i.test(message)) {
      profileConfigured.value = false
      orderState.value = 'need-profile'
      orderError.value = 'Сначала сохраните платёжные реквизиты в кабинете.'
      return
    }
    orderError.value = status === 409
      ? 'Ключ заказа уже использован с другими параметрами. Закройте окно и выберите тариф заново.'
      : 'Не удалось оформить заказ. Повторите попытку — повтор не создаст второй заказ.'
    orderState.value = 'error'
  }
}

async function downloadDocument(doc: Record<string, any>) {
  if (!doc?.documentId || downloadingDoc.value) return
  downloadingDoc.value = String(doc.documentId)
  orderError.value = ''
  try {
    const blob = await api<Blob>(`/api/v1/account/documents/${encodeURIComponent(doc.documentId)}/download`, {
      responseType: 'blob', cache: 'no-store',
    })
    if (!blob || !blob.size) throw new Error()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = doc.filename || 'document.csv'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } catch (e: any) {
    if (e?.response?.status === 401) { expire(); return }
    orderError.value = 'Не удалось скачать документ. Повторите попытку.'
  } finally {
    downloadingDoc.value = ''
  }
}

const invoiceDocument = computed(() => {
  const docs = Array.isArray(order.value?.documents) ? order.value!.documents : []
  return docs.find((doc: any) => doc.type === 'INVOICE' && doc.documentId) || null
})
function dateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>

<template>
  <section class="pricing-page">
    <div class="container">
      <header class="pricing-head">
        <h1 class="pricing-head__title">Тарифы на проверку контрагентов</h1>
        <p class="pricing-head__lead">
          Выберите подписку или <a href="#single">проверьте компанию разово за 15 ₽</a>.
        </p>
        <div class="price-options">
          <div class="period" role="group" aria-label="Период подписки PRO">
            <button type="button" :aria-pressed="monthly" @click="monthly = true">За месяц</button>
            <button type="button" :aria-pressed="!monthly" @click="monthly = false">За год</button>
          </div>
        </div>
      </header>

      <p v-if="restoring" role="status">Обновляем статус заказа…</p>
      <p v-else-if="restoreFailed" role="alert">Не удалось открыть заказ. <NuxtLink to="/account?tab=billing" class="underline">Проверить заказы в кабинете</NuxtLink></p>
      <p v-else-if="orderState === 'created' && order" class="my-4">
        <button type="button" class="underline" @click="openOrderDialog">Открыть заказ {{ order.invoiceNumber || order.orderId }}</button>
      </p>
      <p v-else-if="selectedPlan" role="status" class="my-4 font-semibold">
        {{ selectedPlan.name }} · {{ selectedPlan.periodLabel }} · {{ selectedPlan.label }}<template v-if="selectedPlan.sku !== 'payg'"> · Проверок в месяц: {{ selectedPlan.volume }}</template>.
        Компания: {{ company?.name || 'не выбрана' }}.
        Ожидаемый результат: доступ к выбранному тарифу после подтверждения оплаты.
        <button v-if="isAuth && orderState !== 'created'" type="button" class="underline ml-2" @click="openOrderDialog">Открыть заказ</button>
      </p>
      <section id="pro" class="pricing-block pricing-pro" aria-labelledby="pricing-pro-title">
        <div class="visually-hidden">
          <h2 id="pricing-pro-title" class="block-label">Проверка контрагента</h2>
        </div>

        <div class="tiers tiers--pro">
          <article
            v-for="t in subscriptions"
            :key="t.name"
            class="tier"
            :class="{ 'tier--highlight': t.kind === 'paid' && best(t.name), 'tier--free': t.kind === 'free' }"
          >
            <div class="tier__badges">
              <a v-if="best(t.name)" href="#estimate" class="tier__badge tier__badge--rec">Выгоднее при {{ volume }} пров./мес.</a>
              <span v-else-if="t.kind === 'free'" class="tier__badge">Базовый доступ</span>
              <span v-else class="tier__badge tier__badge--pro">{{ t.included }} проверок в месяц</span>
            </div>

            <div class="tier__head">
              <h3 class="tier__name">{{ t.name }}</h3>
              <p class="tier__tagline">{{ t.tagline }}</p>
              <p :key="String(monthly && t.kind === 'paid')" class="tier__price" aria-live="polite">
                <span class="tier__price-num">{{ monthly && t.priceMonth ? t.priceMonth.split('/')[0].trim() : t.price }}</span>
                <span class="tier__price-period">{{ monthly && t.priceMonth ? ' / мес' : ` ${t.priceNote}` }}</span>
              </p>
              <p v-if="t.kind === 'paid' && t.priceMonth" class="tier__price-alt">
                {{ monthly ? `При оплате за год — ${t.price}` : `Экономия за год — ${savings(t)} ₽` }}
              </p>
              <p class="tier__limit">{{ t.quota }}</p>
            </div>

            <ul class="tier__features">
              <li v-for="f in t.features" :key="f">
                <span class="tier__check" aria-hidden="true">
                  <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5 5.5 10.5 11.5 3.5"/></svg>
                </span>
                <span>{{ f }}</span>
              </li>
            </ul>

            <div class="tier__cta">
              <NuxtLink
                v-if="t.kind === 'free'"
                to="/#ls-title"
                class="tier__btn tier__btn--secondary"
              >Проверить бесплатно</NuxtLink>

              <template v-else>
                <button
                  v-if="!monthly"
                  type="button"
                  class="tier__btn tier__btn--primary"
                  :class="{ 'tier__btn--highlight': best(t.name) }"
                  :aria-label="'Оформить за год — тариф «' + t.name + '», ' + t.price"
                  @click="onProCta(t, 'year')"
                >Оформить за год</button>
                <button
                  v-if="monthly && t.priceMonth"
                  type="button"
                  class="tier__btn tier__btn--primary"
                  :aria-label="'Оформить на месяц — тариф «' + t.name + '», ' + t.priceMonth"
                  @click="onProCta(t, 'month')"
                >Оформить на месяц</button>
              </template>
            </div>
          </article>
        </div>

        <div id="single" class="single">
          <div><h3>Разовая проверка</h3><p>Одна PRO-проверка без подписки</p></div>
          <strong>{{ single.price }}</strong>
          <button type="button" class="tier__btn tier__btn--secondary" @click="onProCta(single, 'month')">Проверить за 15 ₽</button>
        </div>
        <nav class="price-links" aria-label="Помощь с выбором тарифа">
          <a class="compare-link" href="#compare">Сравнить возможности <UIcon name="i-lucide-arrow-down" aria-hidden="true" /></a>
        </nav>
        <div id="estimate" class="estimate">
          <div class="estimate-input">
            <label for="volume">Проверок в месяц <strong>{{ volume }}</strong></label>
            <input id="volume" v-model.number="volume" type="range" min="1" max="1000" step="1">
            <div class="volumes">
              <button v-for="n in [1,50,100,250,500,1000]" :key="n" type="button" :aria-pressed="volume===n" @click="volume=n">{{ n }}</button>
            </div>
          </div>
          <div class="estimate-output" aria-live="polite">
            <h2>Расходы за {{ monthly ? 'месяц' : 'год' }}</h2>
            <div v-for="e in estimates" :key="e.name" :class="{best:best(e.name)}">
              <span>{{ e.name }}{{ best(e.name) ? ' · выгоднее' : '' }}</span><strong>{{ e.total.toLocaleString('ru-RU') }} ₽</strong>
            </div>
          </div>
          <p>Расчёт для одинакового объёма каждый месяц. Сверх лимита Start — 15 ₽ за проверку, Business — 10 ₽. Без подписки — 15 ₽ за успешную проверку.</p>
        </div>
        <div id="compare" class="pro-compare">
          <h3 class="pro-compare__title">Бесплатно или PRO</h3>
          <div class="pro-compare__scroll" tabindex="0" role="region" aria-label="Сравнение бесплатной проверки и PRO">
            <table class="pro-compare__table">
              <caption class="visually-hidden">Сравнение бесплатной проверки и PRO</caption>
              <thead>
                <tr>
                  <th scope="col">Что входит</th>
                  <th scope="col">Бесплатно</th>
                  <th scope="col">PRO</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in proCompare" :key="row.label">
                  <th scope="row">{{ row.label }}</th>
                  <td>{{ row.free }}</td>
                  <td>{{ row.pro }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

    </div>
  </section>

  <!-- ══════ ORDER MODAL ══════ -->
  <Teleport to="body">
    <dialog ref="orderDialog" class="pr-overlay" aria-labelledby="order-modal-title" @cancel="orderState === 'creating' && $event.preventDefault()" @click.self="orderState !== 'creating' && orderDialog?.close()" @keydown="trapDialogFocus">
      <div class="pr-modal">
        <div class="pr-modal__head">
          <div>
            <p v-if="selectedPlan" class="pr-modal__plan">{{ selectedPlan.name }} · {{ selectedPlan.periodLabel }}</p>
            <h2 id="order-modal-title" class="pr-modal__title">{{ orderState === 'created' ? 'Ваш заказ' : 'Подтверждение заказа' }}</h2>
          </div>
          <button type="button" class="pr-modal__close" :disabled="orderState === 'creating'" aria-label="Закрыть" @click="orderDialog?.close()">
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>
        </div>

        <div class="pr-modal__body">
          <template v-if="selectedPlan">
            <dl class="order-summary">
              <div><dt>Тариф</dt><dd>{{ selectedPlan.name }}</dd></div>
              <div><dt>Период</dt><dd>{{ selectedPlan.periodLabel }}</dd></div>
              <div><dt>{{ selectedPlan.sku === 'payg' ? 'Проверок' : 'Проверок в месяц' }}</dt><dd>{{ selectedPlan.volume }}</dd></div>
              <div><dt>Компания</dt><dd>{{ company?.name || 'не выбрана' }}<template v-if="company?.inn"> · ИНН {{ company.inn }}</template><template v-else-if="company?.ogrn"> · ОГРН {{ company.ogrn }}</template></dd></div>
              <div><dt>Ожидаемый результат</dt><dd>{{ selectedPlan.expected }}</dd></div>
              <div v-if="quote"><dt>Сумма к оплате</dt><dd><strong>{{ money.format(Number(quote.total_price)) }}</strong></dd></div>
            </dl>
          </template>

          <p v-if="orderState === 'loading'" role="status">Рассчитываем стоимость заказа…</p>
          <div v-else-if="orderState === 'need-profile'" role="status" class="space-y-2">
            <p>Для оформления заказа сохраните платёжные реквизиты в личном кабинете.</p>
            <p v-if="orderError" role="alert">{{ orderError }}</p>
            <NuxtLink to="/account?tab=billing" class="pr-modal__submit" @click="orderDialog?.close()">Перейти к реквизитам</NuxtLink>
          </div>
          <template v-else-if="orderState === 'created' && order">
            <p role="status">Заказ оформлен. {{ order.invoiceNumber ? `Счёт ${order.invoiceNumber}` : `№ ${order.orderId}` }}<template v-if="order.totalAmount != null"> · {{ money.format(Number(order.totalAmount)) }}</template></p>
            <p class="pr-modal__desc">Статус заказа: {{ orderLabels[order.status] || 'Уточняется' }}. <template v-if="order.status === 'INVOICE_ISSUED' && order.expiresAt">Счёт действителен до {{ dateTime(order.expiresAt) }}.</template></p>
            <p v-if="orderError" role="alert">{{ orderError }}</p>
            <button
              v-if="invoiceDocument"
              type="button"
              class="pr-modal__submit"
              :disabled="downloadingDoc === invoiceDocument.documentId"
              @click="downloadDocument(invoiceDocument)"
            >{{ downloadingDoc === invoiceDocument.documentId ? 'Скачиваем…' : 'Скачать счёт CSV' }}</button>
            <NuxtLink to="/account?tab=billing" class="pr-modal__link" @click="orderDialog?.close()">Открыть заказы и документы в кабинете</NuxtLink>
          </template>
          <template v-else-if="orderState === 'error'">
            <p role="alert" class="pr-modal__error">{{ orderError }}</p>
            <button v-if="quote" type="button" class="pr-modal__submit" @click="createOrder">Повторить оформление</button>
            <button v-else type="button" class="pr-modal__submit" @click="prepareOrder">Повторить расчёт</button>
          </template>
          <template v-else-if="orderState === 'ready'">
            <p class="pr-modal__desc">Счёт и закрывающие документы появятся в кабинете. Повторное нажатие не создаст второй заказ.</p>
            <p v-if="orderError" role="alert" class="pr-modal__error">{{ orderError }}</p>
            <button type="button" class="pr-modal__submit" :disabled="orderState !== 'ready'" @click="createOrder">Оформить заказ и выставить счёт</button>
          </template>
          <template v-else-if="orderState === 'creating'">
            <p role="status" class="pr-modal__desc">Оформляем заказ…</p>
          </template>

          <button
            v-if="orderState !== 'created'"
            type="button"
            class="pr-modal__cancel"
            :disabled="orderState === 'creating'"
            @click="orderDialog?.close()"
          >Отмена</button>
          <p class="pr-modal__legal">Цена рассчитывается сервером по выбранному тарифу и объёму. Оплата в тестовом режиме не списывает реальные средства.</p>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<style scoped>
.pricing-page {
  padding: 44px 0 72px;
  background: var(--bg);
}
.pricing-head {
  max-width: 900px;
  margin: 0 0 28px;
  padding: 20px 24px 18px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: var(--shadow-sm);
}
.pricing-kicker {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0 0 12px;
  color: var(--brand);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.09em;

}
.pricing-kicker span { width: 20px; height: 1px; background: var(--brass); }
.pricing-head__title {
  margin: 0 0 14px;
  font-family: var(--font-sans);
  font-size: clamp(1.9rem, 3.4vw, 2.7rem);
  line-height: 1.04;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--text);
  text-wrap: balance;
}
.pricing-head__lead {
  margin: 0;
  font-size: 15.5px;
  line-height: 1.58;
  color: var(--text-soft);
  text-wrap: pretty;
}

.pricing-block { margin-top: 0; padding: 0; }
.pricing-block__head { max-width: 760px; margin-bottom: 22px; }
.block-label {
  margin: 0 0 8px;
  font-family: var(--font-sans);
  font-size: clamp(1.5rem, 2.4vw, 2rem);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.015em;
  color: var(--text);
}
.block-lead { margin: 0; font-size: 15px; line-height: 1.6; color: var(--text-soft); }

.tiers {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  align-items: stretch;
}
.tier {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 16px 16px 18px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  font-variant-numeric: tabular-nums;
  transition: transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) ease, background var(--dur-fast) ease;
}
.tier:hover { transform: translateY(-4px); box-shadow: 0 12px 28px rgba(31, 41, 55, 0.12); position: relative; z-index: 1; }
.tier--highlight {
  background: var(--brand-bg);
  border-color: var(--brand);
  box-shadow: 0 0 0 2px var(--brand-soft), var(--shadow-sm);
  padding: 16px 16px 18px;
}
.tier__badges { display: flex; align-items: center; min-height: 24px; }
.tier__badge {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 2px 7px;
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.03em;
  line-height: 1.3;
  background: var(--bg-muted);
  color: var(--text-soft);
}
.tier__badge--rec { background: var(--brand); color: var(--on-brand); border-color: var(--brand); }
.tier__badge--pro { background: var(--brand-bg); color: var(--brand); border-color: var(--brand-200); }
.tier__badge--payg { background: var(--brass-bg); color: var(--brass); border-color: var(--brass-border); }
.tier__badge--rec { background: var(--brand); border-color: var(--brand); color: var(--on-brand); }
.tier__head { display: flex; flex-direction: column; gap: 7px; }
.tier__name { margin: 0; font-family: var(--font-sans); font-size: 19px; font-weight: 600; line-height: 1.2; color: var(--text); }
.tier__tagline { margin: 0; font-size: 13px; line-height: 1.45; color: var(--text-mute); }
.tier__price { margin: 4px 0 0; white-space:nowrap }
.tier__price-num { font-family: var(--font-sans); font-size: clamp(1.6rem, 2.2vw, 2rem); font-weight: 600; line-height: 1.05; letter-spacing: -0.02em; color: var(--text); }
.tier__price-period { font-size: 13px; font-weight: 500; color: var(--text-mute); }
.tier__price-alt { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 10.5px; }
.tier__limit {
  margin: 2px 0 0;
  color: var(--text-soft);
  font-size: 12.5px;
  line-height: 1.45;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}

.tier__features { flex: 1; display: flex; flex-direction: column; gap: 9px; margin: 0; padding: 0; list-style: none; }
.tier__features li { display: flex; align-items: flex-start; gap: 8px; font-size: 13.5px; line-height: 1.5; color: var(--text-soft); }
.tier__check { flex: none; width: 14px; color: var(--brand); margin-top: 3px; }

.tier__cta { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
.tier__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 12px;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  text-align: center;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.tier__btn:active { transform: translateY(1px); }
.tier__btn--primary { color: var(--on-brand); background: var(--brand); border-color: var(--brand); border-radius: 6px; }
.tier__btn--primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
.tier__btn--highlight { background: var(--brand-dark); border-color: var(--brand-dark); }
.tier__btn--secondary { color: var(--text); background: var(--surface); border-color: var(--line-strong); border-radius: 6px; }
.tier__btn--secondary:hover { background: var(--bg-subtle); border-color: var(--text); }
.tier__btn--ghost { min-height: 40px; font-size: 13px; color: var(--text-soft); background: transparent; border-color: var(--line); }
.tier__btn--ghost:hover { background: var(--bg-subtle); border-color: var(--line-strong); color: var(--text); }

.pricing-pro { scroll-margin-top: calc(var(--header-h) + 16px); }
.pro-compare { margin-top: 34px; }
.pro-compare__title { margin: 0 0 12px; font-family: var(--font-sans); font-size: var(--text-xl); font-weight: 600; line-height: 1.25; color: var(--text); }
.pro-compare__scroll { overflow-x: auto; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; box-shadow: var(--shadow-sm); }
.pro-compare__table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
.pro-compare__table th, .pro-compare__table td { padding: 11px 14px; text-align: left; border-bottom: 1px solid var(--line); }
.pro-compare__table thead th {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0.05em;

  color: var(--text-mute);
  background: var(--bg-subtle);
}
.pro-compare__table thead th:not(:first-child), .pro-compare__table td { width: 120px; text-align: center; white-space: nowrap; }
.pro-compare__table tbody th { font-weight: 500; line-height: 1.45; color: var(--text); }
.pro-compare__table tbody td { font-weight: 500; color: var(--text-soft); }
.pro-compare__table tbody tr:last-child th, .pro-compare__table tbody tr:last-child td { border-bottom: none; }

.enterprise {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px 32px;
  margin-top: 40px;
  padding: 18px 22px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--bg-warm);
  box-shadow: var(--shadow-sm);
}
.enterprise__text { flex: 1 1 480px; min-width: 0; }
.enterprise__title { margin: 0 0 6px; font-family: var(--font-sans); font-size: var(--text-xl); font-weight: 600; line-height: 1.2; color: var(--text); }
.enterprise__desc { margin: 0; font-size: 14px; line-height: 1.6; color: var(--text-soft); max-width: 62ch; }
.enterprise__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 20px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  text-decoration: none;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.enterprise__link:hover { background: var(--bg-subtle); border-color: var(--text); }
.pricing-foot { max-width: 760px; margin: 26px 0 0; font-size: 13px; line-height: 1.6; color: var(--text-mute); }

/* ── Модальные окна оплаты ── */
.pr-overlay:not([open]) { display: none; }
.pr-overlay { margin: 0; width: 100%; height: 100%; max-height: none; max-width: none; background: transparent; position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; }
.pr-overlay::before { content: ""; position: absolute; inset: 0; background: var(--text); opacity: 0.55; }
.pr-modal {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 480px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
}
.pr-modal__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 20px 22px 14px; border-bottom: 1px solid var(--line); }
.pr-modal__plan { margin: 0 0 4px; font-family: var(--font-mono); font-size: 10.5px; font-weight: 500; letter-spacing: 0.05em;  color: var(--text-mute); }
.pr-modal__title { margin: 0; font-family: var(--font-sans); font-size: 22px; font-weight: 600; line-height: 1.25; color: var(--text); font-variant-numeric: tabular-nums; }
.pr-modal__close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  font-size: 16px;
  color: var(--text-soft);
  background: transparent;
  border: 1px solid var(--line);
  border-radius: var(--radius-xs);
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.pr-modal__close:hover { background: var(--bg-subtle); border-color: var(--line-strong); color: var(--text); }
.pr-modal__body { display: flex; flex-direction: column; gap: 14px; padding: 18px 22px 22px; }
.pr-modal__desc { margin: 0; font-size: 14px; line-height: 1.6; color: var(--text-soft); }
.pr-modal__error { margin: 4px 0 0; font-size: 13px; line-height: 1.5; color: var(--bad); }
.pr-modal__submit {
  display: flex; align-items: center; justify-content: center; width: 100%;
  min-height: 46px; padding: 12px 16px;
  font-family: var(--font-sans); font-size: 14px; font-weight: 600;
  color: var(--on-brand); background: var(--brand); border: 1px solid var(--brand);
  border-radius: var(--radius-sm); cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.pr-modal__submit:hover:not(:disabled) { background: var(--brand-hover); border-color: var(--brand-hover); }
.pr-modal__submit:disabled { color: var(--text-soft); background: var(--bg-muted); border-color: var(--line); cursor: progress; }
.pr-modal__legal { margin: 0; font-size: 12.5px; line-height: 1.6; color: var(--text-mute); }

.order-summary { display: grid; gap: 8px; margin: 0; }
.order-summary > div { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 8px; font-size: 14px; line-height: 1.45; }
.order-summary dt { color: var(--text-mute); }
.order-summary dd { margin: 0; color: var(--text); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pr-modal__cancel { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 44px; padding: 10px 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-sm); background: transparent; color: var(--text-soft); font: inherit; font-size: 14px; cursor: pointer; }
.pr-modal__link { display: inline-flex; justify-content: center; align-items: center; min-height: 44px; color: var(--brand); text-decoration: underline; font-size: 14px; }
.billing-field { display: flex; flex-direction: column; gap: 6px; }
.billing-label { font-size: 13px; font-weight: 500; color: var(--text-soft); }
.billing-input {
  width: 100%; box-sizing: border-box; height: 44px; padding: 0 12px;
  font-family: var(--font-sans); font-size: 16px; color: var(--text);
  background: var(--bg); border: 1px solid var(--line-strong); border-radius: var(--radius-sm);
  outline: none; transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}
.billing-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-glow); }
.billing-input::placeholder { color: var(--text-mute); }
.billing-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.inv-amount-display { padding: 10px 14px; font-size: 14px; color: var(--text-soft); background: var(--bg-subtle); border: 1px solid var(--line); border-left: 3px solid var(--brass); font-variant-numeric: tabular-nums; }
.inv-amount-display strong { color: var(--text); font-size: 18px; }

@media (max-width: 1100px) {
  .tiers { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .pricing-page { padding: 22px 0 48px; }
  .pricing-head { margin-bottom: 20px; padding: 16px; }
  .pricing-head__title { font-size: clamp(1.8rem, 8vw, 2.3rem); }
  .pricing-head__lead { font-size: 14.5px; }
  .tiers { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .tier, .tier--highlight { padding: 14px 14px 16px; }
  .enterprise { padding: 16px; margin-top: 32px; }
  .enterprise__link { width: 100%; }
  .pricing-foot { margin-top: 20px; }
  .billing-row { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .tier__btn, .pr-modal__submit, .enterprise__link, .pr-modal__close, .tier { transition: none; }
  .tier__btn:active, .tier:hover, .tier__btn:hover { transform: none; box-shadow: none; }
}
.pricing-page { background: var(--desk-surface); }
.pricing-page .pricing-head { background: transparent; padding: 18px 0 0; border: none; box-shadow: none; }
.pricing-head .pricing-head__title { font-size: var(--desk-heading); color: var(--desk-ink); letter-spacing: -.035em; }
.pricing-head .pricing-kicker { text-transform: uppercase; font-size: 13px; }
.compare-link { display: inline-flex; gap: 8px; align-items: center; min-height: 44px; font-weight: 500; color: var(--brand); }
#compare { scroll-margin-top: calc(var(--header-h) + 16px); }
.tiers .tier { border-radius: var(--desk-radius); box-shadow: none; border-color: var(--desk-line); padding: clamp(16px, 1.5vw, 22px); }
.tiers .tier--highlight { border-color: var(--brand); background: var(--surface); box-shadow: inset 0 5px var(--brand); }
.tier .tier__price-num { color: var(--desk-ink); font-size: clamp(28px, 2.45vw, 36px); letter-spacing: -.04em; }
.tier .tier__price-alt { font-size: 12px; font-family: var(--font-sans); }
.tier .tier__badge { font:600 13px/1.3 var(--font-sans); min-height:28px; letter-spacing:normal }
.tier .tier__features { padding-top: 16px; border-top: 1px solid var(--desk-line); }
.tier .tier__btn { min-height: 44px; }
@media (min-width: 641px) { .tier .tier__head { display: grid; grid-template-rows: auto 44px auto 36px auto; align-content: start; } .tier__limit { grid-row: 5; } }
@media (prefers-reduced-motion: no-preference) {
  .tiers .tier:hover { transform: translateY(-2px); border-color: var(--brand); }
  .compare-link .iconify { transition: transform .18s; }
  .compare-link:hover .iconify { transform: translateY(3px); }
}
.pricing-page .pricing-head { max-width: none; margin-bottom: 20px; }
.pricing-head .pricing-head__title { font-family: var(--font-display); }
.price-options { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-top: 24px; }
.period { display: inline-flex; background: white; border: 1px solid var(--desk-field); padding: 3px; border-radius: 6px; }
.period button { min-height: 44px; padding: 0 24px; font-size: 15px; border-radius: 4px; cursor: pointer; }
.period button[aria-pressed=true] { background: var(--desk-ink); color: white; }
.pricing-block .tiers { gap: 1px; border: 1px solid var(--desk-line); background: var(--desk-line); }
.pricing-block .tier { border: 0; border-radius: 0; box-shadow: none; padding-block: 28px; }
.tier .tier__name { font: 600 23px/1.2 var(--font-display); letter-spacing: -.025em; }
.tier .tier__features li, .tier .tier__tagline, .tier .tier__limit { font-size: 14px; }
.tier .tier__btn--primary { background: var(--desk-ink); color: white; }
.pricing-block .tier--highlight { outline:2px solid var(--brand); outline-offset:-2px }
.tier--highlight .tier__badge--rec { color:#075646; background:#ccf7eb; border:0 }
.tier--highlight .tier__btn--primary { background:var(--brand); border-color:var(--brand) }
.tier .tier__btn:hover { color: white; background: var(--brand); }
@media (prefers-reduced-motion: no-preference) {
  .tier__price { animation: price-update .2s ease-out; }
  @keyframes price-update { from { opacity: .5; transform: translateY(5px); } }
}
.estimate { margin-top:26px; display:grid; grid-template-columns:1.2fr 1fr; gap:16px 6%; padding:24px 32px; border-radius:20px; background:var(--desk-ink); color:white; text-align:left }
.estimate-input label,.estimate-output div,.volumes { display:flex; justify-content:space-between; align-items:center; gap:8px }
.estimate-input label,.estimate-output h2 { font:500 18px/1.35 Rubik,var(--font-sans); color:white; margin:0 }
.estimate-input strong { font-size:26px; color:var(--signal) }
.estimate-input input { width:100%; min-height:44px; margin:6px 0; cursor:pointer; accent-color:var(--signal) }
.volumes button { flex:1; min-height:44px; border-radius:10px; background:#2b3a5e; color:white; cursor:pointer; font-weight:500; font-size:14px }
.volumes button:is(:hover,[aria-pressed=true]) { background:var(--signal); color:var(--desk-ink) }
.estimate-output div { margin-top:8px; font-size:15px; font-variant-numeric:tabular-nums }
.estimate-output .best { color:var(--signal) }
.estimate p { grid-column:1/-1; margin:0; color:var(--ink-secondary); font-size:14px; line-height:1.5 }
.pricing-head, .price-links { text-align:center }
.pricing-head__lead a { color:var(--brand); text-decoration:underline; text-underline-offset:3px }
.pricing-head .price-options { justify-content:center; margin:22px 0 32px }
.period button[aria-pressed=true] { background:var(--brand) }
.pricing-block .tiers { grid-template-columns:repeat(3,minmax(0,1fr)); background:transparent; border:0; gap:18px }
.pricing-block .tier { border-radius:14px; padding:24px; border:1px solid var(--line); transition:transform .18s }
.pricing-block .tier__btn { border-radius:8px; min-height:48px; font-size:16px }
.tier .tier__cta { order:1; margin:0 }
.tier .tier__features { order:2; border:0; padding-top:6px; gap:12px }
.tier .tier__check { color:#00745d }
.tier .tier__head { grid-template-rows:auto minmax(48px,auto) auto 24px minmax(48px,auto) }
.tier .tier__limit { border:0; margin:0; padding:0 }
.tier .tier__price-alt { font-size:14px }
.single { display:flex; gap:24px; align-items:center; background:white; padding:20px 24px; border:1px solid var(--line); border-radius:14px; margin:18px 0 12px }
.single h3 { font-size:20px }
.single p { color:var(--text-soft); font-size:14px }
.single strong { margin-left:auto; font-size:26px; white-space:nowrap }
.single .tier__btn { width:auto; padding-inline:24px }
#single, #estimate, #pro { scroll-margin-top:calc(var(--header-h) + 18px) }
@media(max-width:980px) {
  .pricing-block .tiers { gap:10px }
  .pricing-block .tier { padding:16px }
  .tier .tier__head { grid-template-rows:auto 84px auto 42px 62px }
  .tier__badges { min-height:46px }
  .tier .tier__name { font-size:20px }
}
@media(max-width:760px) {
  .pricing-block .tiers { grid-template-columns:minmax(0,1fr); gap:16px }
  .pricing-block .tier { padding:20px }
  .tier .tier__head { display:flex }
  .single { flex-wrap:wrap; padding:18px; gap:12px }
  .single .tier__btn { width:100% }
  .pricing-head .pricing-head__title { font-size:clamp(28px,7vw,36px) }
  .period button { padding-inline:16px }
}
@media(max-width:850px) {
  .estimate { grid-template-columns:minmax(0,1fr); padding:18px }
  .volumes { flex-wrap:wrap }
  .volumes button { flex-basis:26% }
}
</style>
