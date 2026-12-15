<script setup lang="ts">
useHead({ title: 'Цены — APIHub' })

const { isAuth } = useAuth()
const { openSignup } = useAuthModal()
const { api }    = useApi()
const toast      = useToast()
const router     = useRouter()

// ─── Tier data ────────────────────────────────────────────────
type FixedTier = {
  kind: 'fixed'
  name: string
  priceYear: string
  priceYearNum: number
  priceMonth?: string
  priceMonthNum?: number
  highlight?: boolean
  perDay: string
  features: string[]
}
type SelectTier = {
  kind: 'select'
  name: string
  features: string[]
  options: { perDay: string; priceYear: string; priceYearNum: number }[]
}

const fixedTiers: FixedTier[] = [
  {
    kind: 'fixed',
    name: 'Бесплатный',
    priceYear: '0 ₽',
    priceYearNum: 0,
    perDay: '10 000',
    features: [
      'Проверка контрагентов по ИНН',
      'Компания по ИНН: все поля',
      'Реквизиты, риски и финансы',
      'До 10 запросов в секунду',
      'Без подписания бумаг',
    ],
  },
  {
    kind: 'fixed',
    name: 'Лёгкий',
    priceYear: '9 900 ₽',
    priceYearNum: 9900,
    priceMonth: '1 100 ₽',
    priceMonthNum: 1100,
    perDay: '50 000',
    features: [
      'Всё из «Бесплатного»',
      'Без ограничения скорости',
      'Расширенные поля компании',
      'Приоритет поддержки',
    ],
  },
  {
    kind: 'fixed',
    name: 'Расширенный',
    priceYear: '19 900 ₽',
    priceYearNum: 19900,
    priceMonth: '1 990 ₽',
    priceMonthNum: 1990,
    highlight: true,
    perDay: '100 000',
    features: [
      'Всё из «Лёгкого»',
      'Все коды ОКВЭД, численность',
      'Налоговый режим',
      'Бухотчётность за последние годы',
      'Мониторинг изменений',
    ],
  },
]

const maxTier: SelectTier = {
  kind: 'select',
  name: 'Максимальный',
  features: [
    'Всё из «Расширенного»',
    '100 проверок PRO в месяц включено',
    'Учредители и доли',
    'Лицензии и реестр МСП',
    'Аффилированные компании',
    'Реестр банкротств',
    'Приоритет в очереди',
  ],
  options: [
    { perDay: '200 000',   priceYear: '39 900 ₽',  priceYearNum: 39900  },
    { perDay: '300 000',   priceYear: '59 900 ₽',  priceYearNum: 59900  },
    { perDay: '400 000',   priceYear: '79 900 ₽',  priceYearNum: 79900  },
    { perDay: '500 000',   priceYear: '99 900 ₽',  priceYearNum: 99900  },
    { perDay: '600 000',   priceYear: '119 900 ₽', priceYearNum: 119900 },
    { perDay: '700 000',   priceYear: '139 900 ₽', priceYearNum: 139900 },
    { perDay: '1 000 000', priceYear: '199 900 ₽', priceYearNum: 199900 },
    { perDay: '2 000 000', priceYear: '399 900 ₽', priceYearNum: 399900 },
    { perDay: '3 000 000', priceYear: '599 900 ₽', priceYearNum: 599900 },
  ],
}

const selectedMaxIdx = ref(0)
const selectedMax    = computed(() => maxTier.options[selectedMaxIdx.value])

// ─── Проверка контрагента: free / PRO / PAYG ────────────────
type ProTier = {
  kind: 'free' | 'paid' | 'payg'
  name: string
  tagline: string
  price: string
  priceNote: string
  priceYearNum?: number
  priceMonth?: string
  priceMonthNum?: number
  quota: string
  features: string[]
  highlight?: boolean
}

const proTiers: ProTier[] = [
  {
    kind: 'free',
    name: 'Бесплатно',
    tagline: 'Для знакомства и базовой проверки',
    price: '0 ₽',
    priceNote: 'навсегда',
    quota: 'Без PRO-блоков',
    features: [
      'Идентификация, ОГРН, ОКВЭД, регион',
      'Реестр МСП и категория',
      'Финансы 2024–2025 и налоги',
      'Численность и налоговый долг',
      'Базовые риски с источниками',
    ],
  },
  {
    kind: 'paid',
    name: 'PRO Start',
    tagline: 'Для регулярных проверок контрагентов',
    price: '9 900 ₽',
    priceNote: '/ год',
    priceYearNum: 9900,
    priceMonth: '990 ₽ / мес',
    priceMonthNum: 990,
    quota: '100 PRO-проверок в месяц, далее 15 ₽',
    features: [
      'Всё из бесплатной проверки',
      'ЕГРЮЛ-карточка и граф связей',
      'Суды, ФССП, банкротство',
      'Лицензии и контакты',
      'Мониторинг изменений',
    ],
  },
  {
    kind: 'paid',
    name: 'PRO Business',
    tagline: 'Для команд и больших объёмов',
    price: '29 900 ₽',
    priceNote: '/ год',
    priceYearNum: 29900,
    priceMonth: '2 990 ₽ / мес',
    priceMonthNum: 2990,
    quota: '500 PRO-проверок в месяц, далее 10 ₽',
    highlight: true,
    features: [
      'Всё из PRO Start',
      '500 PRO-проверок в месяц',
      'Overage 10 ₽ за проверку',
      'Приоритет в очереди',
      'Выгрузки и мониторинг',
    ],
  },
  {
    kind: 'payg',
    name: 'Pay-as-you-go',
    tagline: 'Разовая проверка без подписки',
    price: '15 ₽',
    priceNote: '/ проверка',
    quota: 'Без минимального платежа',
    features: [
      'Все PRO-блоки в одной проверке',
      'Оплата только за успешные запросы',
      'Без подписки и обязательств',
      'Чек и закрывающие документы',
    ],
  },
]

const proCompare: Array<{ label: string; free: string; pro: string }> = [
  { label: 'Идентификация, МСП, финансы, налоги, численность, долг', free: 'Да', pro: 'Да' },
  { label: 'Базовые риски с источником и evidence', free: 'Да', pro: 'Да' },
  { label: 'ЕГРЮЛ-карточка', free: '—', pro: 'Да' },
  { label: 'Граф связей и аффилированность', free: '—', pro: 'Да' },
  { label: 'Суды, ФССП, банкротство', free: '—', pro: 'Да' },
  { label: 'Лицензии и контакты', free: '—', pro: 'Да' },
  { label: 'Мониторинг изменений и выгрузки', free: '—', pro: 'Да' },
]

// ─── Email-to-payment modal (не авторизован) ─────────────────
const emailModal     = ref(false)
const emailInput     = ref('')
const emailSending   = ref(false)
const emailError     = ref('')

interface PlanSelection { name: string; label: string; amount: number; period: 'year' | 'month' }
const selectedPlan   = ref<PlanSelection | null>(null)

function openEmailModal(plan: PlanSelection) {
  selectedPlan.value = plan
  emailInput.value   = ''
  emailError.value   = ''
  emailModal.value   = true
}

async function submitEmailModal() {
  emailError.value = ''
  const email = emailInput.value.trim()
  if (!email || !email.includes('@')) {
    emailError.value = 'Введите корректный email'
    return
  }
  emailSending.value = true
  try {
    await api('/api/v1/auth/quick-register', {
      method: 'POST',
      body: { email, planName: selectedPlan.value?.name, amount: selectedPlan.value?.amount },
    })
    emailModal.value = false
    toast.add({
      title: 'Аккаунт создан!',
      description: `Логин и временный пароль отправлены на ${email}. Войдите и перейдите к оплате.`,
      color: 'success',
      icon: 'i-lucide-mail',
      duration: 8000,
    })
    router.push('/account')
  } catch (e: any) {
    emailError.value = e?.data?.message || 'Не удалось создать аккаунт, попробуйте позже'
  } finally {
    emailSending.value = false
  }
}

// ─── Invoice modal (авторизован, по счёту) ───────────────────
const invoiceModal   = ref(false)
const invoiceAmount  = ref(9900)
const invoiceForm    = reactive({ orgName: '', inn: '', kpp: '', contact: '', phone: '', address: '' })
const invoiceSending = ref(false)

function openInvoice(amount: number) {
  invoiceAmount.value = amount
  // Предзаполнить из localStorage если есть
  const saved = localStorage.getItem('apihub:billing')
  if (saved) { try { Object.assign(invoiceForm, JSON.parse(saved)) } catch {} }
  invoiceModal.value = true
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
      body: { amount: invoiceAmount.value, ...invoiceForm },
    })
    invoiceModal.value = false
    toast.add({ title: 'Счёт сформирован', description: 'PDF придёт на вашу почту в течение нескольких минут', color: 'success', icon: 'i-lucide-file-text' })
    localStorage.setItem('apihub:billing', JSON.stringify({ ...invoiceForm }))
  } catch {
    toast.add({ title: 'Не удалось сформировать счёт', color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    invoiceSending.value = false
  }
}

// ─── CTA handler ─────────────────────────────────────────────
function buyPlan(name: string, period: 'year' | 'month', amount: number, label: string) {
  if (!isAuth.value) {
    openEmailModal({ name, label, amount, period })
  } else {
    // Авторизован — в будущем настоящая оплата, пока уведомление
    toast.add({
      title: 'Оплата картой',
      description: 'Эквайринг в разработке. Вы можете оплатить по счёту.',
      color: 'neutral',
      icon: 'i-lucide-credit-card',
    })
  }
}

function onPriceCta(tier: FixedTier | null, period: 'year' | 'month', amount: number) {
  const tierName = tier?.name ?? 'Максимальный'
  const label    = period === 'year'
    ? (tier?.priceYear ?? selectedMax.value.priceYear) + ' / год'
    : (tier?.priceMonth ?? '') + ' / мес'

  buyPlan(tierName, period, amount, label)
}

function onProCta(tier: ProTier, period: 'year' | 'month') {
  const amount = period === 'year' ? tier.priceYearNum : tier.priceMonthNum
  if (!amount) return
  const label = period === 'year' ? `${tier.price} / год` : (tier.priceMonth ?? '')
  buyPlan(tier.name, period, amount, label)
}
</script>

<template>
  <section class="pricing-page">
    <div class="container">
      <header class="pricing-head">
        <h1 class="pricing-head__title">Цены</h1>
        <p class="pricing-head__lead">
          Проверка контрагентов по ИНН и через API — по подписке с лимитом в день.
          PRO-блоки подключаются отдельно или пакетом.
        </p>
      </header>

      <!-- ══════ ПОДПИСКА ══════ -->
      <section class="pricing-block">
        <h2 class="block-label">Подписка</h2>
        <p class="block-lead">
          Включает <NuxtLink to="/products/party-check">проверку контрагентов</NuxtLink>
          и доступ к API. Один общий лимит запросов в день.
        </p>

        <div class="tiers">
          <!-- Фиксированные тарифы -->
          <article
            v-for="t in fixedTiers" :key="t.name"
            class="tier"
            :class="{ 'tier--highlight': t.highlight }"
          >
            <div class="tier__badges">
              <span v-if="t.highlight" class="tier__badge tier__badge--rec">Рекомендуем</span>
              <span v-else-if="isAuth && t.priceYearNum === 0" class="tier__badge tier__badge--own">Ваш тариф</span>
            </div>

            <div class="tier__head">
              <h3 class="tier__name">{{ t.name }}</h3>
              <p class="tier__price">
                <span class="tier__price-num">{{ t.priceYear }}</span>
                <span class="tier__price-period">{{ t.priceYearNum > 0 ? '/ год' : 'навсегда' }}</span>
              </p>
              <p class="tier__limit">
                <strong>{{ t.perDay }}</strong>
                <span>запросов в день</span>
              </p>
            </div>

            <ul class="tier__features">
              <li v-for="f in t.features" :key="f">
                <span class="tier__check" aria-hidden="true">✓</span>
                <span>{{ f }}</span>
              </li>
            </ul>

            <div class="tier__cta">
              <!-- Бесплатный: одна янтарная кнопка на странице -->
              <template v-if="t.priceYearNum === 0">
                <button
                  v-if="!isAuth"
                  type="button"
                  class="tier__btn tier__btn--warm"
                  @click="openSignup"
                >Начать бесплатно</button>
                <NuxtLink v-else to="/account" class="tier__btn tier__btn--ghost">
                  Личный кабинет
                </NuxtLink>
              </template>

              <!-- Платные: год — primary, месяц — вторичная -->
              <template v-else>
                <button
                  type="button"
                  class="tier__btn tier__btn--primary"
                  :aria-label="'Оформить за год — тариф «' + t.name + '», ' + t.priceYear"
                  @click="onPriceCta(t, 'year', t.priceYearNum)"
                >Оформить за год</button>
                <button
                  v-if="t.priceMonth"
                  type="button"
                  class="tier__btn tier__btn--secondary"
                  :aria-label="t.priceMonth + ' / мес — тариф «' + t.name + '», помесячная оплата'"
                  @click="onPriceCta(t, 'month', t.priceMonthNum!)"
                >{{ t.priceMonth }} / мес</button>
                <button
                  v-if="isAuth"
                  type="button"
                  class="tier__btn tier__btn--ghost"
                  @click="openInvoice(t.priceYearNum)"
                >По счёту</button>
              </template>
            </div>
          </article>

          <!-- Максимальный с селектором лимита -->
          <article class="tier">
            <div class="tier__badges">
              <span class="tier__badge tier__badge--pro">100 проверок PRO включено</span>
            </div>
            <div class="tier__head">
              <h3 class="tier__name">{{ maxTier.name }}</h3>
              <p class="tier__price">
                <span class="tier__price-num">{{ selectedMax.priceYear }}</span>
                <span class="tier__price-period">/ год</span>
              </p>
              <div class="tier__control">
                <label class="tier__control-label" for="max-quota">Лимит запросов в день</label>
                <select id="max-quota" v-model="selectedMaxIdx" class="tier__select">
                  <option v-for="(opt, i) in maxTier.options" :key="opt.perDay" :value="i">
                    {{ opt.perDay }} — {{ opt.priceYear }} / год
                  </option>
                </select>
              </div>
            </div>

            <ul class="tier__features">
              <li v-for="f in maxTier.features" :key="f">
                <span class="tier__check" aria-hidden="true">✓</span>
                <span>{{ f }}</span>
              </li>
            </ul>

            <div class="tier__cta">
              <button
                type="button"
                class="tier__btn tier__btn--primary"
                :aria-label="'Оформить за год — тариф «' + maxTier.name + '», ' + selectedMax.priceYear + ', ' + selectedMax.perDay + ' запросов в день'"
                @click="onPriceCta(null, 'year', selectedMax.priceYearNum)"
              >Оформить за год</button>
              <button
                v-if="isAuth"
                type="button"
                class="tier__btn tier__btn--ghost"
                @click="openInvoice(selectedMax.priceYearNum)"
              >По счёту</button>
            </div>
          </article>
        </div>
      </section>

      <!-- ══════ ПРОВЕРКА КОНТРАГЕНТА ══════ -->
      <section id="pro" class="pricing-block pricing-pro">
        <h2 class="block-label">Проверка контрагента</h2>
        <p class="block-lead">
          Базовые данные доступны бесплатно и без входа (краткая карточка, МСП).
          PRO-блоки — ЕГРЮЛ, связи, суды, ФССП, банкротство, лицензии и контакты —
          подключаются по подписке PRO.
        </p>

        <div class="tiers tiers--pro">
          <article
            v-for="t in proTiers" :key="t.name"
            class="tier"
            :class="{ 'tier--highlight': t.highlight }"
          >
            <div class="tier__badges">
              <span v-if="t.highlight" class="tier__badge tier__badge--rec">Рекомендуем</span>
              <span v-else-if="t.kind === 'free'" class="tier__badge">Free</span>
              <span v-else class="tier__badge tier__badge--pro">PRO</span>
            </div>

            <div class="tier__head">
              <h3 class="tier__name">{{ t.name }}</h3>
              <p class="tier__tagline">{{ t.tagline }}</p>
              <p class="tier__price">
                <span class="tier__price-num">{{ t.price }}</span>
                <span class="tier__price-period">{{ t.priceNote }}</span>
              </p>
              <p class="tier__limit">
                <strong>{{ t.quota }}</strong>
              </p>
            </div>

            <ul class="tier__features">
              <li v-for="f in t.features" :key="f">
                <span class="tier__check" aria-hidden="true">✓</span>
                <span>{{ f }}</span>
              </li>
            </ul>

            <div class="tier__cta">
              <NuxtLink
                v-if="t.kind === 'free'"
                to="/products/party-check"
                class="tier__btn tier__btn--secondary"
              >Проверить бесплатно</NuxtLink>

              <NuxtLink
                v-else-if="t.kind === 'payg'"
                to="/products/party-check"
                class="tier__btn tier__btn--primary"
              >Проверить за 15 ₽</NuxtLink>

              <template v-else>
                <button
                  type="button"
                  class="tier__btn tier__btn--primary"
                  :aria-label="'Оформить за год — тариф «' + t.name + '», ' + t.price"
                  @click="onProCta(t, 'year')"
                >Оформить за год</button>
                <button
                  v-if="t.priceMonth"
                  type="button"
                  class="tier__btn tier__btn--secondary"
                  :aria-label="t.priceMonth + ' — тариф «' + t.name + '», помесячная оплата'"
                  @click="onProCta(t, 'month')"
                >{{ t.priceMonth }}</button>
              </template>
            </div>
          </article>
        </div>

        <div class="pro-compare">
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

      <!-- ══════ PAY-AS-YOU-GO ══════ -->
      <section class="pricing-block">
        <h2 class="block-label">Pay-as-you-go</h2>
        <p class="block-lead">
          Не входят в подписку. Платите только за успешные запросы, без минимального платежа.
        </p>

        <div class="payg-grid">
          <article id="email-company" class="payg-card">
            <div class="payg-card__tile" aria-hidden="true">EM</div>
            <div class="payg-card__body">
              <h3 class="payg-card__name">Компания по email</h3>
              <p class="payg-card__desc">Найти юрлицо по корпоративному адресу почты сотрудника</p>
              <p class="payg-card__price">
                <span class="payg-card__amount">5 ₽</span>
                <span class="payg-card__unit">/ запрос</span>
              </p>
              <p class="payg-card__endpoint"><code>GET /v1/find-by-email</code></p>
            </div>
            <NuxtLink to="/products/email-company" class="payg-card__link">
              Подробнее
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6h8M6 2l4 4-4 4"/></svg>
            </NuxtLink>
          </article>
        </div>
      </section>

      <!-- Enterprise -->
      <section class="enterprise">
        <div class="enterprise__text">
          <h2 class="enterprise__title">Корпоративный тариф</h2>
          <p class="enterprise__desc">
            Свыше 3 млн запросов в сутки, SLA, on-premise, выделенный менеджер.
            NDA подписываем по запросу.
          </p>
        </div>
        <a href="mailto:support@apihub.ru" class="enterprise__link">Связаться</a>
      </section>

      <p class="pricing-foot">
        Документы — счёт, акт, УПД электронно из личного кабинета.
        Бумажный оригинал с почтой — 1 000 ₽ за документ.
      </p>
    </div>
  </section>

  <!-- ══════ EMAIL MODAL (не авторизован) ══════ -->
  <Teleport to="body">
    <div v-if="emailModal" class="pr-overlay" @click.self="emailModal = false">
      <div class="pr-modal">
        <div class="pr-modal__head">
          <div>
            <p class="pr-modal__plan">{{ selectedPlan?.name }}</p>
            <h2 class="pr-modal__title">{{ selectedPlan?.label }}</h2>
          </div>
          <button type="button" class="pr-modal__close" aria-label="Закрыть" @click="emailModal = false">✕</button>
        </div>

        <div class="pr-modal__body">
          <p class="pr-modal__desc">
            Введите email — мы создадим аккаунт и отправим временный пароль.
            После входа вы перейдёте к оплате.
          </p>

          <div class="billing-field">
            <label class="billing-label" for="quick-register-email">Email *</label>
            <input
              id="quick-register-email"
              v-model="emailInput"
              type="email"
              class="billing-input"
              placeholder="you@company.ru"
              autofocus
              @keydown.enter="submitEmailModal"
            />
            <p v-if="emailError" class="pr-modal__error">{{ emailError }}</p>
          </div>

          <button
            type="button"
            class="pr-modal__submit"
            :disabled="emailSending"
            @click="submitEmailModal"
          >{{ emailSending ? 'Создаём аккаунт…' : 'Зарегистрироваться и перейти к оплате' }}</button>

          <p class="pr-modal__legal">
            Регистрируясь, вы соглашаетесь с условиями использования.
            Пароль можно будет сменить в личном кабинете.
          </p>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- ══════ INVOICE MODAL (авторизован, по счёту) ══════ -->
  <Teleport to="body">
    <div v-if="invoiceModal" class="pr-overlay" @click.self="invoiceModal = false">
      <div class="pr-modal">
        <div class="pr-modal__head">
          <h2 class="pr-modal__title">Счёт на оплату</h2>
          <button type="button" class="pr-modal__close" aria-label="Закрыть" @click="invoiceModal = false">✕</button>
        </div>

        <div class="pr-modal__body">
          <div class="inv-amount-display">
            Сумма: <strong>{{ invoiceAmount.toLocaleString('ru-RU') }} ₽</strong>
          </div>

          <div class="billing-field">
            <label class="billing-label" for="invoice-org">Организация *</label>
            <input id="invoice-org" v-model="invoiceForm.orgName" class="billing-input" placeholder='ООО "Компания"' />
          </div>
          <div class="billing-row">
            <div class="billing-field">
              <label class="billing-label" for="invoice-inn">ИНН *</label>
              <input id="invoice-inn" v-model="invoiceForm.inn" class="billing-input" placeholder="7712345678" maxlength="12" />
            </div>
            <div class="billing-field">
              <label class="billing-label" for="invoice-kpp">КПП</label>
              <input id="invoice-kpp" v-model="invoiceForm.kpp" class="billing-input" placeholder="771201001" maxlength="9" />
            </div>
          </div>
          <div class="billing-field">
            <label class="billing-label" for="invoice-contact">Контактное лицо</label>
            <input id="invoice-contact" v-model="invoiceForm.contact" class="billing-input" placeholder="Иванов Иван Иванович" />
          </div>
          <div class="billing-row">
            <div class="billing-field">
              <label class="billing-label" for="invoice-phone">Телефон</label>
              <input id="invoice-phone" v-model="invoiceForm.phone" class="billing-input" placeholder="+7 (999) 000-00-00" type="tel" />
            </div>
          </div>
          <div class="billing-field">
            <label class="billing-label" for="invoice-address">Адрес доставки документов</label>
            <input id="invoice-address" v-model="invoiceForm.address" class="billing-input" placeholder="г. Москва, ул. Ленина, д. 1" />
          </div>

          <button
            type="button"
            class="pr-modal__submit"
            :disabled="invoiceSending"
            @click="submitInvoice"
          >{{ invoiceSending ? 'Формируем…' : 'Сформировать счёт' }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.pricing-page { padding: 48px 0 72px; }

/* ── Шапка страницы ── */
.pricing-head { max-width: 760px; margin: 0 auto 40px; text-align: center; }
.pricing-head__title {
  margin: 0 0 12px;
  font-size: clamp(2rem, 4vw, 2.75rem);
  line-height: 1.08;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--text);
  text-wrap: balance;
}
.pricing-head__lead {
  margin: 0;
  font-size: 18px;
  line-height: 1.55;
  color: var(--text-soft);
  text-wrap: pretty;
}

/* ── Секции ── */
.pricing-block { margin-bottom: 48px; }
.block-label {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-mute);
}
.block-lead { max-width: 760px; margin: 0 0 20px; font-size: 16px; line-height: 1.6; color: var(--text-soft); }
.block-lead a { color: var(--brand); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; text-decoration-thickness: 1px; }
.block-lead a:hover { color: var(--brand-hover); }

/* ── Сетка тарифов ── */
.tiers { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; align-items: stretch; }

.tier {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 20px 22px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--bg);
  box-shadow: var(--shadow-sm);
  font-variant-numeric: tabular-nums;
}

/* Рекомендуемый: рамка 2px + tint + чип — читается и в градациях серого */
.tier--highlight {
  padding: 15px 19px 21px;
  border: 2px solid var(--brand);
  background: var(--brand-bg);
}

.tier__badges { display: flex; align-items: center; min-height: 24px; }

.tier__badge {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  background: var(--bg-muted);
  color: var(--text-soft);
}
.tier__badge--rec {
  background: var(--brand-soft);
  color: var(--brand-hover);
  border-color: var(--brand);
}
.tier__badge--own {
  background: var(--bg-subtle);
  color: var(--text-soft);
  border-color: var(--line-strong);
}
.tier__badge--pro {
  background: var(--brand-bg);
  color: var(--brand-hover);
  border-color: var(--brand-soft);
}

.tier__tagline {
  margin: -2px 0 0;
  font-size: 14px;
  line-height: 1.45;
  color: var(--text-mute);
}

.tiers--pro .tier__limit {
  align-self: stretch;
  flex-wrap: wrap;
}

.tier__head { display: flex; flex-direction: column; gap: 8px; }

.tier__name {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  line-height: 1.25;
  color: var(--text);
}

.tier__price { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; margin: 0; }
.tier__price-num { font-size: 32px; font-weight: 800; line-height: 1.1; letter-spacing: -0.02em; color: var(--text); }
.tier__price-period { font-size: 14px; font-weight: 600; color: var(--text-mute); }

.tier__limit {
  display: inline-flex;
  align-items: baseline;
  align-self: flex-start;
  gap: 6px;
  margin: 0;
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  background: var(--bg-muted);
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.4;
}
.tier__limit strong { font-weight: 800; color: var(--text); }

.tier__control { display: flex; flex-direction: column; gap: 6px; }
.tier__control-label { font-size: 14px; font-weight: 600; color: var(--text-soft); }
.tier__select {
  width: 100%;
  height: 44px;
  padding: 0 10px;
  font-family: inherit;
  font-size: 14px;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.tier__select:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }

.tier__features {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tier__features li { display: flex; align-items: flex-start; gap: 8px; font-size: 15px; line-height: 1.5; color: var(--text-soft); }
.tier__check { flex: none; width: 14px; color: var(--ok); font-weight: 800; }

/* ── CTA ── */
.tier__cta { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }

.tier__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 16px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.2;
  text-align: center;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}

/* --bg в роли белого текста: 6.7:1 на --brand, 8.7:1 на --brand-hover */
.tier__btn--primary { color: var(--bg); background: var(--brand); border-color: var(--brand); }
.tier__btn--primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }

/* Единственная янтарная кнопка на странице — только «Начать бесплатно» */
.tier__btn--warm { color: var(--on-accent-warm); background: var(--accent-warm); border-color: var(--accent-warm); }
.tier__btn--warm:hover { background: var(--accent-warm-hover); border-color: var(--accent-warm-hover); }

.tier__btn--secondary { color: var(--text); background: var(--bg); border-color: var(--line-strong); }
.tier__btn--secondary:hover { background: var(--bg-subtle); border-color: var(--text); }

.tier__btn--ghost { min-height: 40px; font-size: 14px; color: var(--text-soft); background: transparent; border-color: var(--line); }
.tier__btn--ghost:hover { background: var(--bg-subtle); border-color: var(--line-strong); color: var(--text); }

/* ── Проверка контрагента: PRO ── */
.pricing-pro { scroll-margin-top: 88px; }

.pro-compare { margin-top: 26px; }

.pro-compare__title {
  margin: 0 0 10px;
  font-size: 18px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--text);
}

.pro-compare__scroll {
  overflow-x: auto;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

.pro-compare__table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.pro-compare__table th,
.pro-compare__table td {
  padding: 11px 14px;
  text-align: left;
  border-bottom: 1px solid var(--line);
}

.pro-compare__table thead th {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-mute);
  background: var(--bg-subtle);
}

.pro-compare__table thead th:not(:first-child),
.pro-compare__table td {
  width: 120px;
  text-align: center;
  white-space: nowrap;
}

.pro-compare__table tbody th {
  font-weight: 600;
  line-height: 1.45;
  color: var(--text);
}

.pro-compare__table tbody td {
  font-weight: 700;
  color: var(--text-soft);
}

.pro-compare__table tbody tr:last-child th,
.pro-compare__table tbody tr:last-child td {
  border-bottom: none;
}

/* ── Pay-as-you-go ── */
.payg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 20px; }
.payg-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--bg);
  box-shadow: var(--shadow-sm);
}
.payg-card__tile {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--bg-muted);
  color: var(--text-soft);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.04em;
}
.payg-card__body { flex: 1; display: flex; flex-direction: column; gap: 8px; }
.payg-card__name { margin: 0; font-size: 18px; font-weight: 800; line-height: 1.3; color: var(--text); }
.payg-card__desc { margin: 0; font-size: 15px; line-height: 1.55; color: var(--text-soft); }
.payg-card__price { display: flex; align-items: baseline; gap: 6px; margin: 0; font-variant-numeric: tabular-nums; }
.payg-card__amount { font-size: 28px; font-weight: 800; color: var(--text); }
.payg-card__unit { font-size: 14px; color: var(--text-mute); }
.payg-card__endpoint { margin: 0; }
.payg-card__endpoint code {
  display: inline-block;
  padding: 4px 8px;
  font-family: var(--font-mono);
  font-size: 14px;
  line-height: 1.4;
  color: var(--text-soft);
  background: var(--bg-muted);
  border-radius: var(--radius-xs);
}
.payg-card__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 15px;
  font-weight: 700;
  color: var(--brand);
  text-decoration: none;
  transition: color var(--dur-fast) ease;
}
.payg-card__link:hover { color: var(--brand-hover); text-decoration: underline; text-underline-offset: 2px; }

/* ── Enterprise ── */
.enterprise {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 20px;
  padding: 28px 32px;
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  background: var(--bg-subtle);
}
.enterprise__text { flex: 1 1 480px; min-width: 0; }
.enterprise__title { margin: 0 0 8px; font-size: 22px; font-weight: 800; line-height: 1.25; color: var(--text); }
.enterprise__desc { margin: 0; font-size: 15px; line-height: 1.6; color: var(--text-soft); }
.enterprise__link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 20px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  text-decoration: none;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.enterprise__link:hover { background: var(--bg-muted); border-color: var(--text); }

.pricing-foot {
  max-width: 760px;
  margin: 40px auto 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--text-mute);
  text-align: center;
}

/* ── Модальные окна оплаты ── */
.pr-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
/* Затемнение без сырых цветов: текстовый токен + прозрачность */
.pr-overlay::before {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--text);
  opacity: 0.45;
}
.pr-modal {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 460px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
}
.pr-modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 22px 24px 16px;
  border-bottom: 1px solid var(--line);
}
.pr-modal__plan {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--text-mute);
}
/* Глобальный section{ padding: 80px 0 } на этой странице не нужен: блоки идут подряд */
.pricing-block {
  padding: 0;
  margin-top: 56px;
}

.pr-modal__title { margin: 0; font-size: 22px; font-weight: 800; line-height: 1.25; color: var(--text); font-variant-numeric: tabular-nums; }
.pr-modal__close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  font-size: 16px;
  line-height: 1;
  color: var(--text-soft);
  background: transparent;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}
.pr-modal__close:hover { background: var(--bg-muted); border-color: var(--line-strong); color: var(--text); }
.pr-modal__body { display: flex; flex-direction: column; gap: 14px; padding: 20px 24px 24px; }
.pr-modal__desc { margin: 0; font-size: 15px; line-height: 1.6; color: var(--text-soft); }
.pr-modal__error { margin: 4px 0 0; font-size: 14px; line-height: 1.5; color: var(--bad); }
.pr-modal__submit {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 48px;
  padding: 12px 16px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  color: var(--bg);
  background: var(--brand);
  border: 1px solid var(--brand);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease;
}
.pr-modal__submit:hover:not(:disabled) { background: var(--brand-hover); border-color: var(--brand-hover); }
.pr-modal__submit:disabled { color: var(--text-soft); background: var(--bg-muted); border-color: var(--line); cursor: progress; }
.pr-modal__legal { margin: 0; font-size: 14px; line-height: 1.6; color: var(--text-mute); }

/* Поля счёта и быстрой регистрации */
.billing-field { display: flex; flex-direction: column; gap: 6px; }
.billing-label { font-size: 14px; font-weight: 600; color: var(--text-soft); }
.billing-input {
  width: 100%;
  box-sizing: border-box;
  height: 44px;
  padding: 0 12px;
  font-family: inherit;
  font-size: 16px;
  color: var(--text);
  background: var(--bg);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  outline: none;
  transition: border-color var(--dur-fast) ease, box-shadow var(--dur-fast) ease;
}
.billing-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px var(--brand-soft); }
.billing-input::placeholder { color: var(--text-mute); }
.billing-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

.inv-amount-display {
  padding: 12px 16px;
  font-size: 15px;
  color: var(--text-soft);
  background: var(--bg-subtle);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  font-variant-numeric: tabular-nums;
}
.inv-amount-display strong { color: var(--text); font-size: 18px; }

/* ── Адаптив ── */
@media (max-width: 1024px) {
  .tiers { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .pricing-page { padding: 32px 0 56px; }
  .pricing-head { margin-bottom: 28px; text-align: left; }
  .pricing-head__lead { font-size: 16px; }
  .tiers, .payg-grid { grid-template-columns: minmax(0, 1fr); }
  .tier { gap: 14px; }

  /* На узком экране CTA идёт до списка признаков */
  .tier__head { order: 1; }
  .tier__cta { order: 2; margin-top: 0; }
  .tier__features { order: 3; flex: 0 0 auto; }

  .enterprise { padding: 22px 20px; }
  .enterprise__link { width: 100%; }
  .pricing-foot { margin-top: 32px; text-align: left; }
}

@media (max-width: 480px) {
  .billing-row { grid-template-columns: 1fr; }
}
</style>
