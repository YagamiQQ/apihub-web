<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'

const { openSignup } = useAuthModal()

// ==================== STATE ====================
type CodeTab = 'curl' | 'python' | 'js' | 'php' | 'java'
const activeCodeTab = ref<CodeTab>('curl')
const codeTabs: CodeTab[] = ['curl', 'python', 'js', 'php', 'java']

// ==================== DEMO ANIMATIONS ====================
const suggestScenarios = [
  {
    query: 'москва тверская',
    items: [
      { title: 'г Москва, ул Тверская', meta: '125009, ЦАО' },
      { title: 'г Москва, пер Тверской', meta: '125009' },
      { title: 'г Москва, ул Тверская-Ямская', meta: '125047' },
      { title: 'г Москва, ул 1-я Тверская-Ямская', meta: '125047' },
    ],
  },
  {
    query: 'санкт петербург невский',
    items: [
      { title: 'г Санкт-Петербург, Невский пр-кт', meta: '191025, Центральный р-н' },
      { title: 'г Санкт-Петербург, Невский пр-кт, 24', meta: '191186' },
      { title: 'г Санкт-Петербург, Невский пр-кт, 100', meta: '191036' },
      { title: 'г Санкт-Петербург, Невский пр-кт, 172', meta: '191119' },
    ],
  },
]
const suggestScenarioIdx = ref(0)
const suggestTyped = ref('')
const suggestSelected = ref(0)
const suggestItems = computed(() => suggestScenarios[suggestScenarioIdx.value].items)

const partyScenarios = [
  {
    inn: '7707083893',
    name: 'ПАО «Сбербанк России»',
    status: '● Действующая · с 1991 года',
    grid: [
      ['ИНН', '7707083893'],
      ['ОГРН', '1027700132195'],
      ['КПП', '773601001'],
      ['ОКВЭД', '64.19'],
      ['Сотрудники', '286 700'],
      ['Выручка', '4,2 трлн ₽'],
    ],
  },
  {
    inn: '7736207543',
    name: 'ООО «Яндекс»',
    status: '● Действующая · с 2000 года',
    grid: [
      ['ИНН', '7736207543'],
      ['ОГРН', '1027700229193'],
      ['КПП', '770401001'],
      ['ОКВЭД', '62.01'],
      ['Сотрудники', '26 361'],
      ['Выручка', '800 млрд ₽'],
    ],
  },
]
const partyScenarioIdx = ref(0)
const partyTyped = ref('')
const partyData = computed(() => partyScenarios[partyScenarioIdx.value])

const emailScenarios = [
  {
    email: 'manager@sberbank.ru',
    company: 'ПАО «Сбербанк России»',
    info1: 'ИНН 7707083893 · ОГРН 1027700132195',
    info2: '117312, г Москва, ул Вавилова, 19',
  },
  {
    email: 'hr@yandex-team.ru',
    company: 'ООО «Яндекс»',
    info1: 'ИНН 7736207543 · ОГРН 1027700229193',
    info2: '119021, г Москва, ул Льва Толстого, 16',
  },
]
const emailScenarioIdx = ref(0)
const emailTyped = ref('')
const emailData = computed(() => emailScenarios[emailScenarioIdx.value])

let suggestTimer: ReturnType<typeof setInterval> | null = null
let partyTimer: ReturnType<typeof setInterval> | null = null
let emailTimer: ReturnType<typeof setInterval> | null = null

function runTyping(
  getText: () => string,
  setTyped: (value: string) => void,
  onCycleEnd: () => void,
  stepMs = 90,
  holdTicks = 12,
) {
  let pos = 0
  let hold = 0
  return setInterval(() => {
    const text = getText()
    if (pos < text.length) {
      pos += 1
      setTyped(text.slice(0, pos))
      return
    }
    if (hold < holdTicks) {
      hold += 1
      return
    }
    pos = 0
    hold = 0
    setTyped('')
    onCycleEnd()
  }, stepMs)
}

function startDemoAnimations() {
  suggestTimer = runTyping(
    () => suggestScenarios[suggestScenarioIdx.value].query,
    (v) => { suggestTyped.value = v },
    () => {
      suggestScenarioIdx.value = (suggestScenarioIdx.value + 1) % suggestScenarios.length
      suggestSelected.value = 0
    },
    85, 14,
  )
  partyTimer = runTyping(
    () => partyScenarios[partyScenarioIdx.value].inn,
    (v) => { partyTyped.value = v },
    () => { partyScenarioIdx.value = (partyScenarioIdx.value + 1) % partyScenarios.length },
    120, 10,
  )
  emailTimer = runTyping(
    () => emailScenarios[emailScenarioIdx.value].email,
    (v) => { emailTyped.value = v },
    () => { emailScenarioIdx.value = (emailScenarioIdx.value + 1) % emailScenarios.length },
    95, 12,
  )
}

function stopDemoAnimations() {
  if (suggestTimer) clearInterval(suggestTimer)
  if (partyTimer) clearInterval(partyTimer)
  if (emailTimer) clearInterval(emailTimer)
}

onMounted(() => {
  startDemoAnimations()
})

onUnmounted(() => {
  stopDemoAnimations()
})

// Hero code demo tabs
const heroTab = ref<'curl' | 'js' | 'python'>('curl')
const heroCode = computed(() => {
  if (heroTab.value === 'curl') return `curl -s "https://api.apihub.ru/v1/suggest/address" \\
  -H "X-Api-Key: YOUR_KEY" \\
  --data-urlencode "q=москва тверская"`
  if (heroTab.value === 'js') return `const res = await fetch(
  'https://api.apihub.ru/v1/suggest/address?q=москва+тверская',
  { headers: { 'X-Api-Key': 'YOUR_KEY' } }
)
const data = await res.json()`
  return `import requests

r = requests.get(
    'https://api.apihub.ru/v1/suggest/address',
    params={'q': 'москва тверская'},
    headers={'X-Api-Key': 'YOUR_KEY'}
)`
})
</script>

<template>
  <div>
    <!-- ==================== HERO ==================== -->
    <section class="hero-section">
      <div class="container">
        <div class="hero-grid">
          <!-- Left: Value Prop -->
          <div class="hero-left">
            <div class="hero-badge">
              <span class="hero-badge__dot" aria-hidden="true"></span>
              Data API Platform
            </div>

            <h1 class="hero-title">
              Все нужные данные<br>через единый API
            </h1>

            <p class="hero-desc">
              Автозаполнение адресов, проверка компаний по ИНН, геокодирование и десятки реестров —
              один ключ, понятные тарифы, интеграция за день.
            </p>

            <div class="hero-cta">
              <button class="btn btn--primary btn--lg" type="button" @click="openSignup">
                Получить API-ключ бесплатно
              </button>
              <NuxtLink to="/pricing" class="btn btn--outline btn--lg">
                Тарифы
              </NuxtLink>
            </div>

            <div class="hero-stats">
              <div class="hero-stat">
                <span class="hero-stat__value">5+</span>
                <span class="hero-stat__label">источников данных</span>
              </div>
              <div class="hero-stat-divider" aria-hidden="true"></div>
              <div class="hero-stat">
                <span class="hero-stat__value">99.8%</span>
                <span class="hero-stat__label">uptime SLA</span>
              </div>
              <div class="hero-stat-divider" aria-hidden="true"></div>
              <div class="hero-stat">
                <span class="hero-stat__value">от 0.2₽</span>
                <span class="hero-stat__label">за запрос</span>
              </div>
            </div>
          </div>

          <!-- Right: Code Terminal -->
          <div class="hero-right">
            <div class="code-card">
              <div class="code-card__header">
                <div class="code-card__dots" aria-hidden="true">
                  <span></span><span></span><span></span>
                </div>
                <div class="code-card__tabs">
                  <button
                    v-for="t in (['curl', 'js', 'python'] as const)"
                    :key="t"
                    class="code-card__tab"
                    :class="{ 'code-card__tab--active': heroTab === t }"
                    @click="heroTab = t"
                    type="button"
                  >{{ t }}</button>
                </div>
              </div>
              <pre class="code-card__body"><code>{{ heroCode }}</code></pre>
              <div class="code-card__response">
                <div class="code-card__response-label">
                  <span class="code-card__status-dot" aria-hidden="true"></span>
                  200 OK · 142ms
                </div>
                <pre class="code-card__json"><code>{
  "suggestions": [
    {
      "value": "г Москва, ул Тверская",
      "data": {
        "postal_code": "125009",
        "city": "Москва",
        "street": "Тверская",
        "street_type": "ул"
      }
    },
    {
      "value": "г Москва, пер Тверской",
      "data": { "postal_code": "125009" }
    }
  ]
}</code></pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== SECTION DIVIDER ==================== -->
    <div class="section-label container">
      <span>Продукты платформы</span>
    </div>

    <!-- ==================== PRODUCT 1: Подсказки ==================== -->
    <section class="prod-section">
      <div class="container">
        <div class="prod-layout">
          <div class="prod-text">
            <div class="prod-tag prod-tag--teal">
              <UIcon name="i-lucide-map-pin" class="prod-tag__icon" aria-hidden="true" />
              Подсказки
            </div>
            <h2 class="prod-title">Автозаполнение в&nbsp;формах</h2>
            <p class="prod-desc">
              Подсказки адреса по ФИАС, ФИО с определением пола, email и телефона
              с валидацией, компаний и банков. Снижают долю ошибок на&nbsp;80%,
              поднимают конверсию на&nbsp;20%.
            </p>
            <ul class="prod-features">
              <li>
                <UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />
                Адрес, ФИО, email, телефон
              </li>
              <li>
                <UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />
                Компании по ИНН, ОГРН и названию
              </li>
              <li>
                <UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />
                Банки по БИК и SWIFT
              </li>
              <li>
                <UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />
                20+ справочников: ОКВЭД, валюты, страны
              </li>
            </ul>
            <div class="prod-cta">
              <NuxtLink to="/products/suggestions" class="btn btn--primary btn--lg">Попробовать</NuxtLink>
              <NuxtLink to="/docs/suggest-address" class="btn btn--ghost btn--lg">Документация</NuxtLink>
            </div>
          </div>

          <div class="prod-demo">
            <div class="demo-window">
              <div class="demo-window__bar" aria-hidden="true">
                <span class="demo-dot demo-dot--red"></span>
                <span class="demo-dot demo-dot--yellow"></span>
                <span class="demo-dot demo-dot--green"></span>
                <span class="demo-window__label">Форма с подсказками</span>
              </div>
              <div class="demo-body">
                <label class="demo-label">Адрес доставки</label>
                <div class="demo-input">
                  <UIcon name="i-lucide-map-pin" class="demo-input__icon" aria-hidden="true" />
                  <span class="demo-input__text">{{ suggestTyped }}<span class="demo-cursor" aria-hidden="true">|</span></span>
                </div>
                <ul class="demo-suggest" role="listbox" aria-label="Пример подсказок адреса">
                  <li
                    v-for="(item, idx) in suggestItems"
                    :key="item.title"
                    class="demo-suggest__item"
                    :class="{ 'demo-suggest__item--active': idx === suggestSelected }"
                    role="option"
                  >
                    <UIcon name="i-lucide-map-pin" class="demo-suggest__icon" aria-hidden="true" />
                    <span class="demo-suggest__text">
                      <span class="demo-suggest__title">{{ item.title }}</span>
                      <span class="demo-suggest__meta">{{ item.meta }}</span>
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== PRODUCT 2: Компания по ИНН ==================== -->
    <section class="prod-section prod-section--alt">
      <div class="container">
        <div class="prod-layout prod-layout--reverse">
          <div class="prod-text">
            <div class="prod-tag prod-tag--blue">
              <UIcon name="i-lucide-building-2" class="prod-tag__icon" aria-hidden="true" />
              Компания по ИНН
            </div>
            <h2 class="prod-title">Контрагенты одним запросом</h2>
            <p class="prod-desc">
              Реквизиты, руководитель, ОКВЭД, бухотчётность, лицензии и аффилированные лица —
              всё по одному ИНН или ОГРН. Подходит для KYC и заполнения договоров.
              Входит в&nbsp;подписку.
            </p>
            <ul class="prod-features">
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />Реквизиты, адрес, статус, дата регистрации</li>
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />Руководитель, учредители, доли</li>
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />ОКВЭД, численность, налоговый режим</li>
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />Бухотчётность, лицензии, аффилированные</li>
            </ul>
            <div class="prod-cta">
              <NuxtLink to="/products/find-party" class="btn btn--primary btn--lg">Попробовать</NuxtLink>
            </div>
          </div>

          <div class="prod-demo">
            <div class="demo-window">
              <div class="demo-window__bar" aria-hidden="true">
                <span class="demo-dot demo-dot--red"></span>
                <span class="demo-dot demo-dot--yellow"></span>
                <span class="demo-dot demo-dot--green"></span>
                <span class="demo-window__label">Проверка контрагента</span>
              </div>
              <div class="demo-body">
                <label class="demo-label">ИНН организации</label>
                <div class="demo-input">
                  <UIcon name="i-lucide-hash" class="demo-input__icon" aria-hidden="true" />
                  <span class="demo-input__text">{{ partyTyped }}<span class="demo-cursor" aria-hidden="true">|</span></span>
                </div>
                <div class="demo-company">
                  <div class="demo-company__name">{{ partyData.name }}</div>
                  <div class="demo-company__status">
                    <span class="demo-company__status-dot" aria-hidden="true"></span>
                    {{ partyData.status }}
                  </div>
                  <div class="demo-company__grid">
                    <div v-for="([label, value]) in partyData.grid" :key="label" class="demo-company__cell">
                      <span class="demo-company__label">{{ label }}</span>
                      <span class="demo-company__value">{{ value }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== PRODUCT 3: Email → Компания ==================== -->
    <section class="prod-section">
      <div class="container">
        <div class="prod-layout">
          <div class="prod-text">
            <div class="prod-tag prod-tag--violet">
              <UIcon name="i-lucide-mail" class="prod-tag__icon" aria-hidden="true" />
              Компания по email
            </div>
            <h2 class="prod-title">Юрлицо по адресу почты</h2>
            <p class="prod-desc">
              По одному корпоративному email находим связанную компанию в ЕГРЮЛ:
              реквизиты, руководитель, размер бизнеса. Полезно для лидогенерации
              и обогащения CRM. Оплата за каждый запрос.
            </p>
            <ul class="prod-features">
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />ИНН, ОГРН, юридический адрес</li>
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />Руководитель и его должность</li>
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />Категория МСП, численность</li>
              <li><UIcon name="i-lucide-check" class="feat-icon" aria-hidden="true" />5 ₽ за email, без минималки</li>
            </ul>
            <div class="prod-cta">
              <NuxtLink to="/products/email-company" class="btn btn--primary btn--lg">Попробовать</NuxtLink>
            </div>
          </div>

          <div class="prod-demo">
            <div class="demo-window">
              <div class="demo-window__bar" aria-hidden="true">
                <span class="demo-dot demo-dot--red"></span>
                <span class="demo-dot demo-dot--yellow"></span>
                <span class="demo-dot demo-dot--green"></span>
                <span class="demo-window__label">Обогащение CRM</span>
              </div>
              <div class="demo-body">
                <div class="demo-transform">
                  <div class="demo-transform__block demo-transform__block--input">
                    <span class="demo-transform__lbl">Email</span>
                    <span class="demo-transform__val">{{ emailTyped }}<span class="demo-cursor" aria-hidden="true">|</span></span>
                  </div>
                  <div class="demo-transform__arrow" aria-hidden="true">
                    <UIcon name="i-lucide-arrow-down" />
                  </div>
                  <div class="demo-transform__block demo-transform__block--result">
                    <span class="demo-transform__lbl">Компания</span>
                    <span class="demo-transform__company">{{ emailData.company }}</span>
                    <span class="demo-transform__meta">{{ emailData.info1 }}</span>
                    <span class="demo-transform__meta">{{ emailData.info2 }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== CTA BANNER ==================== -->
    <section class="cta-banner-section">
      <div class="container">
        <div class="cta-banner">
          <div class="cta-banner__text">
            <h2 class="cta-banner__title">Готовы начать?</h2>
            <p class="cta-banner__desc">Регистрация за минуту. Тестовый баланс сразу на счёт.</p>
          </div>
          <div class="cta-banner__actions">
            <button class="btn btn--primary btn--lg" type="button" @click="openSignup">Получить API-ключ</button>
            <NuxtLink to="/docs/gibdd-dtp" class="btn btn--outline btn--lg" style="border-color: rgba(255,255,255,0.25); color: #fff;">Читать документацию</NuxtLink>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* ===== HERO ===== */
.hero-section {
  padding: 72px 0 80px;
  background: #fff;
}

.hero-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 56px;
  align-items: center;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--brand-soft);
  background: var(--brand-bg);
  font-size: 12px;
  font-weight: 700;
  color: var(--brand-dark);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-bottom: 20px;
}

.hero-badge__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brand);
  flex-shrink: 0;
  animation: pulseDot 2s ease-in-out infinite;
}

@keyframes pulseDot {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.hero-title {
  font-size: clamp(32px, 4vw, 52px);
  font-weight: 800;
  line-height: 1.08;
  letter-spacing: -0.03em;
  color: var(--text);
  margin-bottom: 18px;
}

.hero-desc {
  font-size: 17px;
  line-height: 1.65;
  color: var(--text-soft);
  max-width: 46ch;
  margin-bottom: 28px;
}

.hero-cta {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 36px;
}

.hero-stats {
  display: flex;
  align-items: center;
  gap: 20px;
}

.hero-stat__value {
  display: block;
  font-size: 20px;
  font-weight: 800;
  color: var(--text);
  letter-spacing: -0.02em;
}

.hero-stat__label {
  display: block;
  font-size: 12px;
  color: var(--text-mute);
  margin-top: 1px;
}

.hero-stat-divider {
  width: 1px;
  height: 32px;
  background: var(--line);
}

/* ===== CODE CARD ===== */
.code-card {
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #0f172a;
  overflow: hidden;
  box-shadow: var(--shadow-lg);
}

.code-card__header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: #1e293b;
  border-bottom: 1px solid #334155;
}

.code-card__dots {
  display: flex;
  gap: 6px;
}

.code-card__dots span {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #475569;
}

.code-card__dots span:nth-child(1) { background: #ef4444; }
.code-card__dots span:nth-child(2) { background: #f59e0b; }
.code-card__dots span:nth-child(3) { background: #22c55e; }

.code-card__tabs {
  display: flex;
  gap: 2px;
  margin-left: 4px;
}

.code-card__tab {
  padding: 3px 10px;
  border-radius: 5px;
  border: none;
  background: transparent;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-family: var(--font-sans);
  transition: background 150ms ease, color 150ms ease;
}

.code-card__tab--active {
  background: #334155;
  color: #e2e8f0;
}

.code-card__tab:hover:not(.code-card__tab--active) {
  background: #1e293b;
  color: #94a3b8;
}

.code-card__body {
  padding: 20px;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.6;
  color: #94a3b8;
  white-space: pre-wrap;
  word-break: break-all;
}

.code-card__body code {
  color: #7dd3fc;
}

.code-card__response {
  border-top: 1px solid #334155;
  background: #0a1628;
}

.code-card__response-label {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 20px;
  font-size: 12px;
  font-weight: 600;
  color: #22c55e;
  border-bottom: 1px solid #1e293b;
}

.code-card__status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #22c55e;
  flex-shrink: 0;
}

.code-card__json {
  padding: 16px 20px;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.65;
  color: #94a3b8;
  white-space: pre;
  overflow-x: auto;
}

.code-card__json code {
  color: #cbd5e1;
}

/* ===== SECTION LABEL ===== */
.section-label {
  padding: 0;
  margin-bottom: 0;
}

.section-label span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.section-label span::before,
.section-label span::after {
  content: '';
  display: block;
  height: 1px;
  background: var(--line);
}

.section-label span::before { width: 0; }
.section-label span::after { flex: 1; }

/* ===== PRODUCT SECTIONS ===== */
.prod-section {
  padding: 80px 0;
  background: #fff;
}

.prod-section--alt {
  background: var(--bg-subtle);
}

.prod-layout {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 64px;
  align-items: center;
}

.prod-layout--reverse {
  direction: rtl;
}

.prod-layout--reverse > * {
  direction: ltr;
}

.prod-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 11px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  margin-bottom: 14px;
}

.prod-tag__icon {
  width: 13px;
  height: 13px;
}

.prod-tag--teal  { color: var(--brand-dark); background: var(--brand-bg); border: 1px solid var(--brand-soft); }
.prod-tag--blue  { color: #1d4ed8; background: #dbeafe; border: 1px solid #bfdbfe; }
.prod-tag--violet{ color: #6d28d9; background: #ede9fe; border: 1px solid #ddd6fe; }

.prod-title {
  font-size: clamp(24px, 3vw, 36px);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.025em;
  color: var(--text);
  margin-bottom: 14px;
}

.prod-desc {
  font-size: 16px;
  line-height: 1.7;
  color: var(--text-soft);
  margin-bottom: 20px;
}

.prod-features {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 24px;
}

.prod-features li {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-soft);
}

.feat-icon {
  width: 16px;
  height: 16px;
  color: var(--brand);
  flex-shrink: 0;
}

.prod-cta {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

/* ===== DEMO WINDOW ===== */
.demo-window {
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fff;
  overflow: hidden;
  box-shadow: var(--shadow-md);
}

.demo-window__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--bg-subtle);
  border-bottom: 1px solid var(--line);
}

.demo-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.demo-dot--red    { background: #ef4444; }
.demo-dot--yellow { background: #f59e0b; }
.demo-dot--green  { background: #22c55e; }

.demo-window__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-mute);
  margin-left: 2px;
}

.demo-body {
  padding: 20px;
}

/* Demo: input */
.demo-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-soft);
  margin-bottom: 6px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.demo-input {
  display: flex;
  align-items: center;
  gap: 9px;
  border: 1.5px solid var(--brand);
  border-radius: 8px;
  padding: 10px 12px;
  background: #fff;
  margin-bottom: 6px;
  box-shadow: 0 0 0 3px var(--brand-glow);
}

.demo-input__icon {
  width: 16px;
  height: 16px;
  color: var(--brand);
  flex-shrink: 0;
}

.demo-input__text {
  font-size: 14px;
  color: var(--text);
  font-weight: 500;
  min-height: 20px;
}

.demo-cursor {
  animation: blinkCaret 1.1s steps(2, end) infinite;
  color: var(--brand);
  font-weight: 300;
}

@keyframes blinkCaret {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

/* Demo: suggest list */
.demo-suggest {
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;
  background: #fff;
  box-shadow: var(--shadow-sm);
}

.demo-suggest__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  cursor: pointer;
  transition: background 120ms ease;
  border-bottom: 1px solid var(--line);
}

.demo-suggest__item:last-child {
  border-bottom: none;
}

.demo-suggest__item--active {
  background: var(--brand-bg);
}

.demo-suggest__item:hover {
  background: var(--bg-subtle);
}

.demo-suggest__item--active:hover {
  background: var(--brand-bg);
}

.demo-suggest__icon {
  width: 14px;
  height: 14px;
  color: var(--text-mute);
  flex-shrink: 0;
}

.demo-suggest__title {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}

.demo-suggest__meta {
  display: block;
  font-size: 11px;
  color: var(--text-mute);
}

/* Demo: company */
.demo-company {
  margin-top: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 14px;
  background: var(--bg-subtle);
}

.demo-company__name {
  font-size: 15px;
  font-weight: 800;
  color: var(--text);
  margin-bottom: 4px;
}

.demo-company__status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ok);
  font-weight: 600;
  margin-bottom: 12px;
}

.demo-company__status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ok);
  flex-shrink: 0;
}

.demo-company__grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 6px;
}

.demo-company__cell {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 8px;
}

.demo-company__label {
  display: block;
  font-size: 10px;
  color: var(--text-mute);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 2px;
}

.demo-company__value {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
}

/* Demo: email → company transform */
.demo-transform {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.demo-transform__block {
  border-radius: 8px;
  padding: 12px 14px;
}

.demo-transform__block--input {
  background: #fff7ed;
  border: 1px solid #fed7aa;
}

.demo-transform__block--result {
  background: var(--brand-bg);
  border: 1px solid var(--brand-soft);
}

.demo-transform__lbl {
  display: block;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-mute);
  margin-bottom: 4px;
}

.demo-transform__val {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  word-break: break-all;
}

.demo-transform__company {
  display: block;
  font-size: 14px;
  font-weight: 800;
  color: var(--text);
  margin-bottom: 4px;
}

.demo-transform__meta {
  display: block;
  font-size: 11px;
  color: var(--text-soft);
  line-height: 1.5;
}

.demo-transform__arrow {
  display: flex;
  justify-content: center;
  align-items: center;
  color: var(--text-mute);
  font-size: 18px;
}

/* ===== CTA BANNER ===== */
.cta-banner-section {
  padding: 72px 0;
  background: #fff;
}

.cta-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 32px;
  background: var(--brand);
  border-radius: 16px;
  padding: 40px 48px;
}

.cta-banner__title {
  font-size: 28px;
  font-weight: 800;
  color: #fff;
  letter-spacing: -0.02em;
  margin-bottom: 6px;
}

.cta-banner__desc {
  font-size: 16px;
  color: var(--brand-soft);
}

.cta-banner__actions {
  display: flex;
  gap: 10px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.cta-banner .btn--primary {
  background: #fff;
  color: var(--brand-dark);
  border-color: transparent;
}

.cta-banner .btn--primary:hover {
  background: var(--brand-bg);
  box-shadow: none;
}

/* ===== RESPONSIVE ===== */
@media (max-width: 1024px) {
  .hero-grid,
  .prod-layout,
  .prod-layout--reverse {
    grid-template-columns: 1fr;
    direction: ltr;
    gap: 40px;
  }

  .hero-right {
    order: -1;
  }

  .prod-layout--reverse > * {
    direction: ltr;
  }

  .cta-banner {
    flex-direction: column;
    text-align: center;
    padding: 32px 24px;
  }

  .cta-banner__actions {
    justify-content: center;
  }
}

@media (max-width: 640px) {
  .hero-section {
    padding: 48px 0 56px;
  }

  .hero-stats {
    gap: 12px;
    flex-wrap: wrap;
  }

  .demo-company__grid {
    grid-template-columns: 1fr 1fr;
  }

  .code-card__json {
    font-size: 11px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-badge__dot,
  .demo-cursor {
    animation: none;
  }
}
</style>
