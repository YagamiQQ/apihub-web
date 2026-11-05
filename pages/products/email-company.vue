<script setup lang="ts">
useHead({ title: 'Компания по email — APIHub' })

const { openSignup } = useAuthModal()
const { api } = useApi()

const email = ref('')
const loading = ref(false)
const result = ref<any>(null)
const errorMsg = ref('')

function statusLabel(status: string) {
  return status === 'ACTIVE' ? 'Действующая' : 'Ликвидирована'
}

async function onSearch() {
  const q = email.value.trim()
  if (!q) return
  loading.value = true
  result.value = null
  errorMsg.value = ''
  try {
    const raw = await api('/v1/find-by-email?email=' + encodeURIComponent(q))
    if (!raw?.success || !raw?.data) {
      errorMsg.value = raw?.message ?? 'Компания не найдена по этому email'
      return
    }
    // Нормализуем вложенный формат ответа в плоский
    const d = raw.data?.data ?? raw.data
    result.value = {
      name: d?.name?.short_with_opf ?? d?.name?.full ?? raw.data?.value ?? d?.name,
      status: d?.state?.status ?? d?.status,
      inn: d?.inn,
      ogrn: d?.ogrn,
      okved: d?.okved,
      employee_count: d?.employees?.count ?? d?.employee_count,
      address: d?.address,
    }
  } catch (e: any) {
    const status = e?.response?.status ?? e?.statusCode
    if (status === 404) {
      errorMsg.value = 'Компания не найдена по этому email'
    } else {
      errorMsg.value = 'Ошибка запроса'
    }
  } finally {
    loading.value = false
  }
}

const features = [
  { title: 'Юрлицо за корпоративным доменом', desc: 'По адресу @company.ru находим связанную компанию в ЕГРЮЛ.' },
  { title: 'Реквизиты',                       desc: 'ИНН, ОГРН, юридический адрес, статус, дата регистрации.' },
  { title: 'Руководитель',                    desc: 'ФИО и должность по последним данным ФНС.' },
  { title: 'Размер бизнеса',                  desc: 'Категория МСП, численность сотрудников.' },
]

const apis = [
  { name: 'Компания по email', endpoint: 'GET /v1/find-by-email?email=...', price: '5 ₽', unit: 'email', inSub: false },
]
</script>

<template>
  <section class="product-page">
    <div class="container">
      <header class="product-hero">
        <div class="product-hero__tag">Компания по email</div>
        <h1>Узнать юрлицо по адресу почты</h1>
        <p class="product-hero__lead">
          По одному корпоративному адресу определяем компанию, к которой он относится:
          реквизиты, руководитель, размер бизнеса. Полезно для лидогенерации и CRM.
        </p>
      </header>

      <!-- Виджет -->
      <div class="party-demo">
        <form class="party-demo__bar" @submit.prevent="onSearch">
          <span class="party-demo__lbl">Email</span>
          <input
            v-model="email"
            class="party-demo__input"
            type="email"
            placeholder="ivan@company.ru"
            autocomplete="off"
          />
          <button type="submit" class="party-demo__btn" :disabled="loading">
            {{ loading ? '…' : 'Найти' }}
          </button>
        </form>

        <!-- Состояние загрузки -->
        <div v-if="loading" class="party-widget__loading">
          <span class="party-widget__spinner"></span> Загрузка…
        </div>

        <!-- Ошибка -->
        <div v-else-if="errorMsg" class="party-widget__error">
          {{ errorMsg }}
        </div>

        <!-- Реальный результат -->
        <template v-else-if="result">
          <div class="party-demo__card">
            <div class="party-demo__name">{{ result.name }}</div>
            <div v-if="result.status" class="party-demo__status">
              ● {{ statusLabel(result.status) }}
            </div>
            <div class="party-demo__grid">
              <div v-if="result.inn"><span>ИНН</span>{{ result.inn }}</div>
              <div v-if="result.ogrn"><span>ОГРН</span>{{ result.ogrn }}</div>
              <div v-if="result.okved"><span>ОКВЭД</span>{{ result.okved }}</div>
              <div v-if="result.employee_count"><span>Сотрудники</span>{{ result.employee_count.toLocaleString('ru') }}</div>
            </div>
            <div v-if="result.address" class="party-demo__addr">{{ result.address }}</div>
          </div>
        </template>

      </div>

      <div class="product-grid">
        <div class="product-grid__text">
          <h2>Что входит в продукт</h2>
          <ul class="feature-list">
            <li v-for="f in features" :key="f.title">
              <b>{{ f.title }}.</b> {{ f.desc }}
            </li>
          </ul>
        </div>
        <div class="product-grid__demo">
          <div class="demo-card">
            <div class="demo-card__head">GET /v1/find-by-email?email=ivan@yandex.ru</div>
            <pre class="demo-card__resp"><code>{
  "email": "ivan@yandex.ru",
  "company": {
    "name": "ООО «Яндекс»",
    "inn": "7736207543",
    "ogrn": "1027700229193",
    "okved": "62.01",
    "status": "ACTIVE",
    "address": "119021, г Москва, ул Льва Толстого, д 16"
  }
}</code></pre>
          </div>
        </div>
      </div>

      <div class="product-apis">
        <h2>API и цена</h2>
        <p class="product-apis__lead">
          Не входит в подписку. Оплата за каждый успешный запрос, без минимального платежа.
        </p>
        <table class="rate-table">
          <thead>
            <tr><th>API</th><th>Endpoint</th><th class="ta-r">За запрос</th><th>Подписка</th></tr>
          </thead>
          <tbody>
            <tr v-for="a in apis" :key="a.endpoint">
              <td><b>{{ a.name }}</b></td>
              <td><code>{{ a.endpoint }}</code></td>
              <td class="ta-r"><b>{{ a.price }}</b> <span style="color:var(--text-mute)">/ {{ a.unit }}</span></td>
              <td><span class="api-badge api-badge--out">Не входит</span></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="product-cta">
        <h2>Обогатите свою CRM</h2>
        <p>Без минимального платежа. Платите только за выполненные запросы.</p>
        <div class="product-cta__row">
          <button type="button" class="btn btn--primary btn--lg" @click="openSignup">Получить API-ключ</button>
          <NuxtLink to="/pricing#email-company" class="btn btn--ghost btn--lg">Цены</NuxtLink>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.party-demo__input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  font-size: inherit;
  color: inherit;
  min-width: 0;
  padding: 0;
}

.party-demo__btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.party-widget__loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 20px;
  color: var(--text-mute, #94a3b8);
  font-size: 14px;
}

.party-widget__spinner {
  display: inline-block;
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.party-widget__error {
  padding: 16px 20px;
  color: #f87171;
  font-size: 14px;
}
</style>
