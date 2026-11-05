<script setup lang="ts">
useHead({ title: 'Компания по ИНН — APIHub' })

const { openSignup } = useAuthModal()
const { api } = useApi()

const query = ref('')
const loading = ref(false)
const result = ref<any>(null)
const errorMsg = ref('')

function statusLabel(status: string) {
  return status === 'ACTIVE' ? 'Действующая' : 'Ликвидирована'
}

async function onSearch() {
  const q = query.value.trim()
  if (!q) return
  loading.value = true
  result.value = null
  errorMsg.value = ''
  try {
    const raw = await api('/v1/find-party/' + encodeURIComponent(q))
    if (!raw?.success || !raw?.data) {
      errorMsg.value = raw?.message ?? 'Компания не найдена'
      return
    }
    // Нормализуем вложенный формат ответа в плоский
    const d = raw.data?.data ?? raw.data
    result.value = {
      name: d?.name?.short_with_opf ?? d?.name?.full ?? raw.data?.value ?? d?.name,
      status: d?.state?.status ?? d?.status,
      inn: d?.inn,
      kpp: d?.kpp,
      ogrn: d?.ogrn,
      okved: d?.okved,
      employee_count: d?.employees?.count ?? d?.employee_count,
      address: d?.address,
      founded_date: d?.state?.registration_date ?? d?.founded_date,
      manager: d?.management ? { name: d.management } : null,
    }
  } catch (e: any) {
    const status = e?.response?.status ?? e?.statusCode
    if (status === 404) {
      errorMsg.value = 'Компания не найдена'
    } else {
      errorMsg.value = 'Ошибка запроса'
    }
  } finally {
    loading.value = false
  }
}

const features = [
  { title: 'Реквизиты',                  desc: 'ИНН, КПП, ОГРН, юридический адрес, дата регистрации, статус.' },
  { title: 'Руководитель и учредители',  desc: 'ФИО, должность, доли. Связанные компании по руководителям.' },
  { title: 'Деятельность',               desc: 'Все коды ОКВЭД, основной и дополнительные. Численность сотрудников.' },
  { title: 'Финансы',                    desc: 'Бухотчётность за последние годы, налоговый режим.' },
  { title: 'Лицензии и реестры',         desc: 'Лицензии, реестр МСП, реестр банкротств.' },
  { title: 'Аффилированность',           desc: 'Связанные компании по руководителям и учредителям, цепочки бенефициаров.' },
]

const apis = [
  { name: 'Поиск по ИНН/ОГРН',     endpoint: 'GET /v1/find-party/{id}',         desc: 'Полная карточка компании или ИП',        inSub: true },
  { name: 'Поиск аффилированных',  endpoint: 'GET /v1/find-affiliated/{inn}',   desc: 'Связанные юрлица по руководителю',       inSub: true },
  { name: 'Бухотчётность',         endpoint: 'GET /v1/buh/{inn}',               desc: 'Финансовая отчётность за годы',          inSub: true },
  { name: 'Реестр банкротств',     endpoint: 'GET /v1/bankrupt/{inn}',          desc: 'Сведения о процедуре банкротства',       inSub: true },
  { name: 'Подсказки по компании', endpoint: 'POST /v1/suggest/party',          desc: 'Автодополнение по названию',             inSub: true },
]
</script>

<template>
  <section class="product-page">
    <div class="container">
      <header class="product-hero">
        <div class="product-hero__tag">Компания по ИНН</div>
        <h1>Контрагенты одним запросом</h1>
        <p class="product-hero__lead">
          Полная карточка компании или ИП по ИНН, ОГРН или названию: реквизиты,
          руководитель, ОКВЭД, бухотчётность, лицензии, аффилированные. Подходит
          для KYC, заполнения договоров и проверки контрагентов.
        </p>
      </header>

      <!-- Виджет -->
      <div class="party-demo">
        <form class="party-demo__bar" @submit.prevent="onSearch">
          <span class="party-demo__lbl">ИНН</span>
          <input
            v-model="query"
            class="party-demo__input"
            type="text"
            placeholder="ИНН, ОГРН или название компании"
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
            <div class="party-demo__status">
              ● {{ statusLabel(result.status) }}
              <template v-if="result.founded_date"> · с {{ result.founded_date.slice(0, 4) }} года</template>
            </div>
            <div class="party-demo__grid">
              <div v-if="result.inn"><span>ИНН</span>{{ result.inn }}</div>
              <div v-if="result.kpp"><span>КПП</span>{{ result.kpp }}</div>
              <div v-if="result.ogrn"><span>ОГРН</span>{{ result.ogrn }}</div>
              <div v-if="result.okved"><span>ОКВЭД</span>{{ result.okved }}</div>
              <div v-if="result.employee_count"><span>Сотрудники</span>{{ result.employee_count.toLocaleString('ru') }}</div>
              <div v-if="result.manager?.name"><span>Руководитель</span>{{ result.manager.name }}<template v-if="result.manager.post">, {{ result.manager.post }}</template></div>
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
            <div class="demo-card__head">GET /v1/find-party/7707083893</div>
            <pre class="demo-card__resp"><code>{
  "name": "ПАО «Сбербанк России»",
  "inn": "7707083893",
  "ogrn": "1027700132195",
  "kpp": "773601001",
  "okved": "64.19",
  "status": "ACTIVE",
  "employee_count": 286700,
  "address": "117997, г Москва, ул Вавилова, 19",
  "manager": {
    "name": "Греф Г. О.",
    "post": "Президент"
  }
}</code></pre>
          </div>
        </div>
      </div>

      <div class="product-apis">
        <h2>API внутри продукта</h2>
        <p class="product-apis__lead">
          Все API включены в подписку. Лимит запросов в день — по выбранному тарифу.
        </p>
        <table class="rate-table">
          <thead>
            <tr><th>API</th><th>Endpoint</th><th>Что делает</th><th>Подписка</th></tr>
          </thead>
          <tbody>
            <tr v-for="a in apis" :key="a.endpoint">
              <td><b>{{ a.name }}</b></td>
              <td><code>{{ a.endpoint }}</code></td>
              <td>{{ a.desc }}</td>
              <td>
                <span class="api-badge api-badge--in">Входит</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="product-cta">
        <h2>Проверяйте контрагентов до сделки</h2>
        <p>В подписку входит и Компания по ИНН, и Подсказки. Регистрация без бумаг.</p>
        <div class="product-cta__row">
          <button type="button" class="btn btn--primary btn--lg" @click="openSignup">Получить API-ключ</button>
          <NuxtLink to="/pricing" class="btn btn--ghost btn--lg">Цены</NuxtLink>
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
