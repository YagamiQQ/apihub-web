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
      'Подсказки всех типов',
      'Компания по ИНН: все поля',
      'Банки, ФИО, ОКВЭД, Метро',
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
      'Геокодирование адресов',
    ],
  },
]

const maxTier: SelectTier = {
  kind: 'select',
  name: 'Максимальный',
  features: [
    'Всё из «Расширенного»',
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
function onPriceCta(tier: FixedTier | null, period: 'year' | 'month', amount: number) {
  const tierName = tier?.name ?? 'Максимальный'
  const label    = period === 'year'
    ? (tier?.priceYear ?? selectedMax.value.priceYear) + ' / год'
    : (tier?.priceMonth ?? '') + ' / мес'

  if (!isAuth.value) {
    openEmailModal({ name: tierName, label, amount, period })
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
</script>

<template>
  <section class="pricing-page">
    <div class="container">
      <header class="pricing-page__head">
        <h1>Цены</h1>
        <p>
          Подсказки и Компания по ИНН — по подписке с общим лимитом в день.
          Остальные продукты — за каждый запрос, без минимального платежа.
        </p>
      </header>

      <!-- ══════ ПОДПИСКА ══════ -->
      <div class="subs-section">
        <div class="subs-section__label">Подписка</div>
        <p class="subs-section__lead">
          Включает <NuxtLink to="/products/suggestions">Подсказки</NuxtLink>
          и <NuxtLink to="/products/find-party">Компанию по ИНН</NuxtLink>.
          Один общий лимит запросов в день.
        </p>

        <div class="tiers tiers--4">

          <!-- Fixed tiers -->
          <div
            v-for="t in fixedTiers" :key="t.name"
            class="tier"
            :class="{ 'tier--highlight': t.highlight, 'tier--active': isAuth && t.priceYearNum === 0 }"
          >
            <span v-if="t.highlight" class="tier__chip">Рекомендуем</span>
            <span v-else-if="isAuth && t.priceYearNum === 0" class="tier__chip tier__chip--active">Ваш тариф</span>

            <div class="tier__head">
              <div class="tier__name">{{ t.name }}</div>
              <div class="tier__price">
                <span class="tier__price-num">{{ t.priceYear }}</span>
                <span v-if="t.priceYearNum > 0" class="tier__price-period">/ год</span>
                <span v-else class="tier__price-period">навсегда</span>
              </div>
              <div class="tier__quota-line">
                <span class="tier__quota-num">{{ t.perDay }}</span>
                <span class="tier__quota-cap">запросов в день</span>
              </div>
            </div>

            <ul class="tier__features">
              <li v-for="f in t.features" :key="f">
                <span class="tier__check" aria-hidden="true">✓</span>
                <span>{{ f }}</span>
              </li>
            </ul>

            <!-- CTA zone -->
            <div class="tier__cta-zone">
              <!-- Бесплатный: одна кнопка -->
              <template v-if="t.priceYearNum === 0">
                <NuxtLink v-if="isAuth" to="/account" class="tier__btn tier__btn--primary">
                  Личный кабинет
                </NuxtLink>
                <button v-else class="tier__btn tier__btn--primary" @click="openSignup">
                  Начать бесплатно
                </button>
              </template>

              <!-- Платные: год + месяц -->
              <template v-else>
                <button
                  class="tier__btn tier__btn--primary"
                  @click="onPriceCta(t, 'year', t.priceYearNum)"
                >
                  {{ t.priceYear }}&thinsp;/ год
                </button>
                <button
                  v-if="t.priceMonth"
                  class="tier__btn tier__btn--secondary"
                  @click="onPriceCta(t, 'month', t.priceMonthNum!)"
                >
                  {{ t.priceMonth }}&thinsp;/ мес
                </button>
                <!-- Доп. кнопка «По счёту» для авторизованных -->
                <button
                  v-if="isAuth"
                  class="tier__btn tier__btn--invoice"
                  @click="openInvoice(t.priceYearNum)"
                >
                  По счёту
                </button>
              </template>
            </div>
          </div>

          <!-- Максимальный с селектором -->
          <div class="tier tier--max">
            <div class="tier__head">
              <div class="tier__name">{{ maxTier.name }}</div>
              <div class="tier__price">
                <span class="tier__price-num">{{ selectedMax.priceYear }}</span>
                <span class="tier__price-period">/ год</span>
              </div>
              <div class="tier__quota">
                <label for="max-quota">Запросов в день</label>
                <select id="max-quota" v-model="selectedMaxIdx" class="tier__quota-select">
                  <option v-for="(opt, i) in maxTier.options" :key="i" :value="i">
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
            <div class="tier__cta-zone">
              <button
                class="tier__btn tier__btn--primary"
                @click="onPriceCta(null, 'year', selectedMax.priceYearNum)"
              >
                {{ selectedMax.priceYear }}&thinsp;/ год
              </button>
              <button
                v-if="isAuth"
                class="tier__btn tier__btn--invoice"
                @click="openInvoice(selectedMax.priceYearNum)"
              >
                По счёту
              </button>
            </div>
          </div>

        </div>
      </div>

      <!-- ══════ PAY-AS-YOU-GO ══════ -->
      <div class="payg-section">
        <div class="subs-section__label">Pay-as-you-go</div>
        <p class="subs-section__lead">
          Не входят в подписку. Платите только за успешные запросы, без минимального платежа.
        </p>

        <div class="payg-grid">
          <div class="payg-card" id="email-company">
            <div class="payg-card__logo payg-card__logo--email">EM</div>
            <div class="payg-card__body">
              <div class="payg-card__name">Компания по email</div>
              <div class="payg-card__desc">Найти юрлицо по корпоративному адресу почты сотрудника</div>
              <div class="payg-card__price">
                <span class="payg-card__amount">5 ₽</span>
                <span class="payg-card__unit">/ запрос</span>
              </div>
              <div class="payg-card__apis"><code>GET /v1/find-by-email</code></div>
            </div>
            <NuxtLink to="/products/email-company" class="payg-card__link">
              Подробнее
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6h8M6 2l4 4-4 4"/></svg>
            </NuxtLink>
          </div>

        </div>
      </div>

      <!-- Enterprise -->
      <div class="block block--enterprise">
        <h2>Корпоративный тариф</h2>
        <p>Свыше 3 млн запросов в сутки, SLA, on-premise, выделенный менеджер. NDA подписываем по запросу.</p>
        <a href="mailto:support@apihub.ru" class="btn btn--ghost">Связаться</a>
      </div>

      <p class="pricing-page__foot">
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
            <div class="pr-modal__plan">{{ selectedPlan?.name }}</div>
            <h2 class="pr-modal__title">{{ selectedPlan?.label }}</h2>
          </div>
          <button class="pr-modal__close" @click="emailModal = false">✕</button>
        </div>

        <div class="pr-modal__body">
          <p class="pr-modal__desc">
            Введите email — мы создадим аккаунт и отправим временный пароль.
            После входа вы перейдёте к оплате.
          </p>

          <div class="billing-field">
            <label class="billing-label">Email *</label>
            <input
              v-model="emailInput"
              type="email"
              class="billing-input"
              placeholder="you@company.ru"
              @keydown.enter="submitEmailModal"
              autofocus
            />
            <div v-if="emailError" class="pr-modal__error">{{ emailError }}</div>
          </div>

          <button
            class="pr-modal__submit btn btn--primary"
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
          <button class="pr-modal__close" @click="invoiceModal = false">✕</button>
        </div>

        <div class="pr-modal__body">
          <div class="inv-amount-display">
            Сумма: <strong>{{ invoiceAmount.toLocaleString('ru-RU') }} ₽</strong>
          </div>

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
          <div class="billing-row">
            <div class="billing-field">
              <label class="billing-label">Телефон</label>
              <input v-model="invoiceForm.phone" class="billing-input" placeholder="+7 (999) 000-00-00" type="tel" />
            </div>
          </div>
          <div class="billing-field">
            <label class="billing-label">Адрес доставки документов</label>
            <input v-model="invoiceForm.address" class="billing-input" placeholder="г. Москва, ул. Ленина, д. 1" />
          </div>

          <button
            class="pr-modal__submit btn btn--primary"
            :disabled="invoiceSending"
            @click="submitInvoice"
          >{{ invoiceSending ? 'Формируем…' : 'Сформировать счёт' }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.pricing-page__foot { max-width: 820px; margin: 40px auto 0; color: var(--text-mute); font-size: 13px; }

/* ── Section labels ── */
.subs-section { max-width: 1180px; margin: 0 auto 56px; }
.payg-section  { max-width: 1180px; margin: 0 auto 40px; }

.subs-section__label {
  font-size: 11px; letter-spacing: .1em; text-transform: uppercase;
  color: var(--text-mute); font-weight: 700; margin-bottom: 8px;
}
.subs-section__lead { max-width: 760px; color: var(--text-soft); margin-bottom: 20px; }
.subs-section__lead a { color: var(--brand); font-weight: 700; }

/* ── Tier grid ── */
.tiers { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }

.tier {
  padding: 22px;
  display: flex;
  flex-direction: column;
  font-variant-numeric: tabular-nums;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}
.tier--highlight {
  border-color: rgba(29, 78, 216, 0.35);
  background: rgba(219, 234, 254, 0.25);
}
.tier--active {
  border-color: rgba(29, 78, 216, 0.5);
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15), var(--shadow-sm);
}
.tier--max { background: var(--brand-bg); }

.tier__chip {
  align-self: flex-start; margin-bottom: 8px;
  padding: 4px 10px; border-radius: 999px;
  font-size: 11px; font-weight: 700;
  background: var(--brand-soft); color: var(--brand-dark);
  border: 1px solid rgba(59, 130, 246, 0.25);
}
.tier__chip--active {
  background: var(--brand-soft); color: var(--brand-dark);
  border-color: rgba(37, 99, 235, 0.35);
}

.tier__head {
  margin-bottom: 16px; padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}
.tier__name {
  font-size: 11px; text-transform: uppercase;
  letter-spacing: .08em; color: var(--text-mute);
  font-weight: 700; margin-bottom: 8px;
}
.tier__price { display: flex; align-items: baseline; gap: 6px; margin-bottom: 8px; }
.tier__price-num { font-size: 28px; font-weight: 800; color: var(--text); }
.tier__price-period { color: var(--text-mute); font-size: 14px; }

.tier__quota-line {
  display: inline-flex; gap: 6px; padding: 6px 10px;
  border-radius: 8px; background: var(--bg-muted);
  align-items: baseline;
}
.tier__quota-num { font-weight: 800; font-size: 14px; }
.tier__quota-cap { color: var(--text-mute); font-size: 12px; }

.tier__quota label {
  display: block; font-size: 11px; text-transform: uppercase;
  letter-spacing: .08em; color: var(--text-mute); font-weight: 700; margin-bottom: 8px;
}
.tier__quota-select {
  width: 100%; height: 40px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--surface);
  color: var(--text); padding: 0 10px; font-size: 13px;
  font-family: inherit;
}

.tier__features { list-style: none; margin: 0 0 16px; display: grid; gap: 8px; flex: 1; }
.tier__features li { display: flex; align-items: flex-start; gap: 8px; color: var(--text-soft); font-size: 14px; }
.tier__check { color: var(--ok); font-weight: 800; }

/* ── CTA buttons ── */
.tier__cta-zone {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
}

.tier__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 42px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  font-family: var(--font-sans);
  border: none;
  transition: background var(--dur-fast) ease, box-shadow var(--dur-fast) ease, opacity var(--dur-fast) ease;
  text-decoration: none;
}

/* Год — контрастная primary */
.tier__btn--primary {
  background: var(--brand);
  color: #fff;
}
.tier__btn--primary:hover {
  background: var(--brand-hover);
  box-shadow: 0 4px 12px var(--brand-glow);
}

/* Месяц — контрастная secondary (тёмный аутлайн) */
.tier__btn--secondary {
  background: var(--text);
  color: #fff;
}
.tier__btn--secondary:hover { opacity: 0.85; }

/* По счёту — ghost */
.tier__btn--invoice {
  background: transparent;
  color: var(--text-soft);
  border: 1px solid var(--line);
  height: 36px;
  font-size: 13px;
}
.tier__btn--invoice:hover {
  background: var(--bg-subtle);
  border-color: var(--line-strong);
  color: var(--text);
}

/* ── PAYG ── */
.payg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.payg-card {
  display: flex; flex-direction: column; padding: 22px;
  border: 1px solid var(--line); border-radius: var(--radius-lg);
  background: var(--surface); box-shadow: var(--shadow-sm);
}
.payg-card__logo {
  width: 40px; height: 40px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 11px; font-weight: 800; margin-bottom: 14px;
}
.payg-card__logo--email { background: #7c3aed; }
.payg-card__body { flex: 1; }
.payg-card__name { font-size: 16px; font-weight: 800; color: var(--text); margin-bottom: 6px; }
.payg-card__desc { font-size: 13px; color: var(--text-soft); line-height: 1.55; margin-bottom: 14px; }
.payg-card__price { display: flex; align-items: baseline; gap: 4px; margin-bottom: 10px; }
.payg-card__amount { font-size: 24px; font-weight: 800; color: var(--text); font-variant-numeric: tabular-nums; }
.payg-card__unit { font-size: 13px; color: var(--text-mute); }
.payg-card__price-row { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
.payg-card__option-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-mute); margin-bottom: 4px; }
.payg-card__divider { font-size: 11px; color: var(--text-mute); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; }
.payg-card__apis { margin-bottom: 14px; }
.payg-card__apis code { font-size: 12px; font-family: var(--font-mono); background: var(--bg-muted); padding: 3px 8px; border-radius: var(--radius-xs); color: var(--text-soft); }
.payg-card__link {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 13px; font-weight: 700; color: var(--brand);
  margin-top: auto; padding-top: 14px; border-top: 1px solid var(--line);
  width: 100%; transition: color var(--dur-fast) ease;
}
.payg-card__link:hover { color: var(--brand-hover); }

/* ── Enterprise ── */
.block { max-width: 1180px; margin: 0 auto; padding: 28px 32px; }
.block h2 { font-size: 20px; font-weight: 800; margin-bottom: 8px; }
.block p { color: var(--text-soft); margin-bottom: 16px; font-size: 14px; }
.block--enterprise .btn {
  height: 38px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--bg-subtle); color: var(--text); font-size: 14px; font-weight: 700;
  padding: 0 16px; cursor: pointer; display: inline-flex; align-items: center;
  text-decoration: none;
}

/* ── Modals ── */
.pr-overlay {
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45);
  z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px;
}
.pr-modal {
  background: var(--surface); border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg); width: 100%; max-width: 460px; max-height: 90vh; overflow-y: auto;
}
.pr-modal__head {
  display: flex; align-items: flex-start; justify-content: space-between;
  padding: 22px 24px 16px; border-bottom: 1px solid var(--line);
}
.pr-modal__plan { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--text-mute); margin-bottom: 4px; }
.pr-modal__title { font-size: 22px; font-weight: 800; color: var(--text); margin: 0; }
.pr-modal__close {
  background: none; border: none; font-size: 18px; color: var(--text-mute);
  cursor: pointer; padding: 4px 8px; border-radius: var(--radius-sm); line-height: 1; flex-shrink: 0;
  transition: background 0.15s, color 0.15s;
}
.pr-modal__close:hover { background: var(--bg-muted); color: var(--text); }
.pr-modal__body { padding: 20px 24px 24px; display: flex; flex-direction: column; gap: 14px; }
.pr-modal__desc { font-size: 14px; color: var(--text-soft); line-height: 1.6; margin: 0; }
.pr-modal__error { font-size: 13px; color: var(--bad); margin-top: 4px; }
.pr-modal__submit { width: 100%; justify-content: center; padding: 13px !important; font-size: 15px !important; }
.pr-modal__legal { font-size: 12px; color: var(--text-mute); line-height: 1.6; margin: 0; }

/* Billing form reuse */
.billing-field { display: flex; flex-direction: column; gap: 6px; }
.billing-label { font-size: 12px; font-weight: 600; color: var(--text-soft); }
.billing-input {
  width: 100%; padding: 10px 13px; font-size: 14px; color: var(--text);
  background: var(--surface); border: 1px solid var(--line);
  border-radius: var(--radius-md); font-family: inherit; box-sizing: border-box;
  outline: none; transition: border-color 0.15s, box-shadow 0.15s;
  height: auto; min-height: unset; appearance: none;
}
.billing-input:focus { border-color: var(--brand); box-shadow: 0 0 0 3px rgba(29,78,216,0.12); }
.billing-input::placeholder { color: var(--text-mute); }
.billing-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }

.inv-amount-display {
  padding: 12px 16px; background: var(--bg-subtle); border-radius: var(--radius-md);
  font-size: 15px; color: var(--text-soft);
}
.inv-amount-display strong { color: var(--text); font-size: 18px; }

/* ── Responsive ── */
@media (max-width: 1024px) {
  .tiers { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 700px) {
  .tiers, .payg-grid { grid-template-columns: 1fr; }
}
</style>
