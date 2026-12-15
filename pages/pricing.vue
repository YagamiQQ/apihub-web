<script setup lang="ts">
useHead({
  title: 'Тарифы на проверку контрагентов — ApiHub',
  meta: [
    {
      name: 'description',
      content: 'Тарифы ApiHub: бесплатная проверка компании, PRO Start и PRO Business с прозрачной ценой за месяц или год, разовая проверка за 15 ₽.',
    },
  ],
})

const { isAuth } = useAuth()
const { api } = useApi()
const toast = useToast()
const router = useRouter()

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
      'Мониторинг и API',
    ],
  },
  {
    kind: 'payg',
    name: 'Разовая проверка',
    tagline: 'Одна проверка без подписки',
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
  { label: 'Мониторинг изменений и API', free: '—', pro: 'Да' },
]

// ─── Email-to-payment modal (не авторизован) ─────────────────
const emailModal = ref(false)
const emailInput = ref('')
const emailSending = ref(false)
const emailError = ref('')

interface PlanSelection { name: string; label: string; amount: number; period: 'year' | 'month' }
const selectedPlan = ref<PlanSelection | null>(null)

function openEmailModal(plan: PlanSelection) {
  selectedPlan.value = plan
  emailInput.value = ''
  emailError.value = ''
  emailModal.value = true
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
const invoiceModal = ref(false)
const invoiceAmount = ref(9900)
const invoiceForm = reactive({ orgName: '', inn: '', kpp: '', contact: '', phone: '', address: '' })
const invoiceSending = ref(false)

function openInvoice(amount: number) {
  invoiceAmount.value = amount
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

function buyPlan(name: string, period: 'year' | 'month', amount: number, label: string) {
  if (!isAuth.value) {
    openEmailModal({ name, label, amount, period })
  } else {
    toast.add({
      title: 'Оплата картой',
      description: 'Эквайринг в разработке. Вы можете оплатить по счёту.',
      color: 'neutral',
      icon: 'i-lucide-credit-card',
    })
  }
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
        <p class="pricing-kicker"><span aria-hidden="true" />Доступ к досье</p>
        <h1 class="pricing-head__title">Тарифы</h1>
        <p class="pricing-head__lead">
          Одна понятная сетка: бесплатная базовая проверка, PRO для полного отчёта
          и разовая проверка без подписки. Цена указана за период и единицу
          измерения — без перечёркнутых скидок.
        </p>
      </header>

      <section id="pro" class="pricing-block pricing-pro" aria-labelledby="pricing-pro-title">
        <div class="pricing-block__head">
          <h2 id="pricing-pro-title" class="block-label">Проверка контрагента</h2>
          <p class="block-lead">
            Базовые данные доступны бесплатно и без входа. PRO-разделы — ЕГРЮЛ,
            связи, суды, ФССП, банкротство, лицензии и контакты — открываются по
            подписке PRO или разовой оплатой.
          </p>
        </div>

        <div class="tiers tiers--pro">
          <article
            v-for="t in proTiers"
            :key="t.name"
            class="tier"
            :class="{ 'tier--highlight': t.highlight, 'tier--free': t.kind === 'free' }"
          >
            <div class="tier__badges">
              <span v-if="t.highlight" class="tier__badge tier__badge--rec">Рекомендуем</span>
              <span v-else-if="t.kind === 'free'" class="tier__badge">Free</span>
              <span v-else-if="t.kind === 'payg'" class="tier__badge tier__badge--payg">Без подписки</span>
              <span v-else class="tier__badge tier__badge--pro">PRO</span>
            </div>

            <div class="tier__head">
              <h3 class="tier__name">{{ t.name }}</h3>
              <p class="tier__tagline">{{ t.tagline }}</p>
              <p class="tier__price">
                <span class="tier__price-num">{{ t.price }}</span>
                <span class="tier__price-period">{{ t.priceNote }}</span>
              </p>
              <p v-if="t.kind === 'paid' && t.priceMonth" class="tier__price-alt">
                Или {{ t.priceMonth }} при помесячной оплате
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
                  :class="{ 'tier__btn--highlight': t.highlight }"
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
                <button
                  v-if="isAuth"
                  type="button"
                  class="tier__btn tier__btn--ghost"
                  @click="openInvoice(t.priceYearNum!)"
                >По счёту</button>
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

      <section class="enterprise" aria-labelledby="enterprise-title">
        <div class="enterprise__text">
          <p class="pricing-kicker"><span aria-hidden="true" />Для команд</p>
          <h2 id="enterprise-title" class="enterprise__title">Корпоративный тариф</h2>
          <p class="enterprise__desc">
            Большие объёмы, SLA, on-premise, выделенный менеджер. NDA подписываем по запросу.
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
      <div class="pr-modal" role="dialog" aria-modal="true" aria-labelledby="email-modal-title">
        <div class="pr-modal__head">
          <div>
            <p class="pr-modal__plan">{{ selectedPlan?.name }}</p>
            <h2 id="email-modal-title" class="pr-modal__title">{{ selectedPlan?.label }}</h2>
          </div>
          <button type="button" class="pr-modal__close" aria-label="Закрыть" @click="emailModal = false">
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>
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
            <p v-if="emailError" class="pr-modal__error" role="alert">{{ emailError }}</p>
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
      <div class="pr-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-modal-title">
        <div class="pr-modal__head">
          <h2 id="invoice-modal-title" class="pr-modal__title">Счёт на оплату</h2>
          <button type="button" class="pr-modal__close" aria-label="Закрыть" @click="invoiceModal = false">
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>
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
.pricing-page {
  padding: 44px 0 72px;
  background: var(--bg);
}
.pricing-head {
  max-width: 900px;
  margin: 0 0 36px;
  padding: 26px 28px 24px;
  background: var(--bg-tint);
  border: 1px solid var(--line);
  border-left: 5px solid var(--brand);
  border-bottom: 3px solid var(--brass-bright);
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
  font-family: var(--font-display);
  font-size: clamp(2.2rem, 4.4vw, 3.4rem);
  line-height: 1.04;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--text);
  text-wrap: balance;
}
.pricing-head__lead {
  margin: 0;
  font-size: 17px;
  line-height: 1.58;
  color: var(--text-soft);
  text-wrap: pretty;
}

.pricing-block { margin-top: 0; padding: 0; }
.pricing-block__head { max-width: 760px; margin-bottom: 22px; }
.block-label {
  margin: 0 0 8px;
  font-family: var(--font-display);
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
  gap: 0;
  align-items: stretch;
  border-top: 2px solid var(--text);
  border-bottom: 1px solid var(--line);
}
.tier {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 20px 20px 24px;
  border-right: 1px solid var(--line);
  background: var(--surface);
  font-variant-numeric: tabular-nums;
  transition: transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) ease, background var(--dur-fast) ease;
}
.tier:hover { transform: translateY(-4px); box-shadow: 0 12px 28px rgba(31, 41, 55, 0.12); position: relative; z-index: 1; }
.tier:first-child { padding-left: 0; }
.tier:last-child { border-right: 0; padding-right: 0; }
.tier:nth-child(1) { box-shadow: inset 0 4px 0 var(--teal); }
.tier:nth-child(2) { box-shadow: inset 0 4px 0 var(--brand); }
.tier:nth-child(4) { box-shadow: inset 0 4px 0 var(--coral); }
.tier--highlight {
  background: var(--brand-bg);
  box-shadow: inset 0 4px 0 var(--brand);
  padding-left: 20px;
  padding-right: 20px;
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
.tier__name { margin: 0; font-family: var(--font-display); font-size: 21px; font-weight: 600; line-height: 1.2; color: var(--text); }
.tier__tagline { margin: 0; font-size: 13px; line-height: 1.45; color: var(--text-mute); }
.tier__price { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; margin: 4px 0 0; }
.tier__price-num { font-family: var(--font-display); font-size: clamp(1.8rem, 2.6vw, 2.3rem); font-weight: 600; line-height: 1.05; letter-spacing: -0.02em; color: var(--text); }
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
  min-height: 44px;
  padding: 0 14px;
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
.tier__btn--primary { color: var(--on-brand); background: var(--brand); border-color: var(--brand); }
.tier__btn--primary:hover { background: var(--brand-hover); border-color: var(--brand-hover); }
.tier__btn--highlight { background: var(--brand-dark); border-color: var(--brand-dark); }
.tier__btn--secondary { color: var(--text); background: var(--surface); border-color: var(--line-strong); }
.tier__btn--secondary:hover { background: var(--bg-subtle); border-color: var(--text); }
.tier__btn--ghost { min-height: 40px; font-size: 13px; color: var(--text-soft); background: transparent; border-color: var(--line); }
.tier__btn--ghost:hover { background: var(--bg-subtle); border-color: var(--line-strong); color: var(--text); }

.pricing-pro { scroll-margin-top: calc(var(--header-h) + 16px); }
.pro-compare { margin-top: 34px; }
.pro-compare__title { margin: 0 0 12px; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 600; line-height: 1.25; color: var(--text); }
.pro-compare__scroll { overflow-x: auto; background: var(--surface); border: 1px solid var(--line); border-top: 3px solid var(--teal); border-radius: 0; }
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
  margin-top: 56px;
  padding: 24px 26px;
  border: 1px solid var(--line);
  border-top: 3px solid var(--brass-bright);
  background: var(--bg-warm);
}
.enterprise__text { flex: 1 1 480px; min-width: 0; }
.enterprise__title { margin: 0 0 6px; font-family: var(--font-display); font-size: var(--text-xl); font-weight: 600; line-height: 1.2; color: var(--text); }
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
.pr-overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; }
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
  border-top: 3px solid var(--text);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-lg);
}
.pr-modal__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 20px 22px 14px; border-bottom: 1px solid var(--line); }
.pr-modal__plan { margin: 0 0 4px; font-family: var(--font-mono); font-size: 10.5px; font-weight: 500; letter-spacing: 0.05em;  color: var(--text-mute); }
.pr-modal__title { margin: 0; font-family: var(--font-display); font-size: 22px; font-weight: 600; line-height: 1.25; color: var(--text); font-variant-numeric: tabular-nums; }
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
  .tier:nth-child(2) { border-right: 0; }
  .tier:nth-child(1), .tier:nth-child(3) { padding-left: 0; }
  .tier:nth-child(3), .tier:nth-child(4) { border-top: 1px solid var(--line); }
  .tier--highlight { padding-left: 20px; padding-right: 20px; }
}
@media (max-width: 640px) {
  .pricing-page { padding: 26px 0 56px; }
  .pricing-head { margin-bottom: 24px; padding-bottom: 18px; }
  .pricing-head__title { font-size: clamp(2rem, 9vw, 2.6rem); }
  .pricing-head__lead { font-size: 15px; }
  .tiers { grid-template-columns: minmax(0, 1fr); }
  .tier, .tier:first-child, .tier:last-child, .tier:nth-child(1), .tier:nth-child(3), .tier--highlight {
    padding: 18px 0 20px;
    border-right: 0;
    border-top: 1px solid var(--line);
  }
  .tier:first-child { border-top: 0; }
  .tier--highlight { padding-left: 14px; padding-right: 14px; }
  .enterprise { padding: 20px 16px; margin-top: 40px; }
  .enterprise__link { width: 100%; }
  .pricing-foot { margin-top: 24px; }
  .billing-row { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .tier__btn, .pr-modal__submit, .enterprise__link, .pr-modal__close, .tier { transition: none; }
  .tier__btn:active, .tier:hover, .tier__btn:hover { transform: none; box-shadow: none; }
}
</style>
