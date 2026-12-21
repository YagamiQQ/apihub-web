<script setup lang="ts">
useHead({ title: 'Статус сервисов — ApiHub' })

interface Service {
  name: string
  displayName: string
  status: 'UP' | 'DOWN' | 'DEGRADED'
  responseTimeMs: number
  uptimePercent: number
  totalChecks: number
  downChecks: number
  totalDownMs: number
  totalMonitoredMs: number
  lifetimeUptimePercent: number
  totalDownHuman: string
  totalMonitoredHuman: string
  firstCheckedAt?: string
  currentOutageSince?: string
  lastChecked: string
  error?: string
}

interface HealthResponse {
  overallStatus: 'UP' | 'DOWN' | 'DEGRADED'
  servicesUp: number
  servicesTotal: number
  services: Record<string, Service>
}

const data = ref<HealthResponse | null>(null)
const { api } = useApi()
const loading = ref(true)
let timer: ReturnType<typeof setInterval> | null = null

async function load() {
  try {
    data.value = await api<HealthResponse>('/api/monitoring/health', { cache: 'no-store', retry: 0 })
  } catch (error: any) {
    data.value = error?.response?.status === 503 ? error.data : null
  }
  finally { loading.value = false }
}

onMounted(() => {
  load()
  timer = setInterval(load, 30_000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })

const overallLabel = computed(() => {
  if (!data.value?.servicesTotal) return 'Нет данных диагностики'
  const s = data.value?.overallStatus
  if (s === 'UP') return 'Все системы работают'
  if (s === 'DEGRADED') return 'Часть сервисов недоступна'
  return 'Серьёзные проблемы'
})

function fmtDate(iso?: string) {
  if (!iso) return '—'
  try { return new Date(iso).toLocaleString('ru-RU') } catch { return iso }
}

// ==================== SEARCH + PAGINATION ====================
const search = ref('')
const page = ref(1)
const PAGE_SIZE = 50

const servicesList = computed<Service[]>(() => Object.values(data.value?.services ?? {}))

const filteredServices = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return servicesList.value
  return servicesList.value.filter(s =>
    (s.displayName || '').toLowerCase().includes(q) ||
    (s.name || '').toLowerCase().includes(q),
  )
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredServices.value.length / PAGE_SIZE)))

watch([search, () => filteredServices.value.length], () => { page.value = 1 })
watch(totalPages, (n) => { if (page.value > n) page.value = n })

const pagedServices = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE
  return filteredServices.value.slice(start, start + PAGE_SIZE)
})
</script>

<template>
  <section class="status-page">
    <div class="container">
      <!-- Overall banner -->
      <div class="status-head" :class="{
        'status-head--up': data?.overallStatus === 'UP',
        'status-head--deg': data?.overallStatus === 'DEGRADED',
        'status-head--down': data?.overallStatus === 'DOWN',
      }">
        <div>
          <div class="status-head__badge">
            <span class="pulse" :class="{
              'pulse--green': data?.overallStatus === 'UP',
              'pulse--yellow': data?.overallStatus === 'DEGRADED',
              'pulse--red': data?.overallStatus === 'DOWN',
            }"></span>
            Обновляется каждые 30 секунд
          </div>
          <h1>{{ loading && !data ? 'Загрузка…' : overallLabel }}</h1>
          <p v-if="data?.servicesTotal">
            Работает {{ data.servicesUp }} из {{ data.servicesTotal }} источников
          </p>
        </div>
      </div>

      <!-- Search + pagination header -->
      <div class="status-toolbar" v-if="data?.servicesTotal">
        <UInput
          v-model="search"
          type="search"
          icon="i-lucide-search"
          placeholder="Поиск по названию…"
          aria-label="Поиск по названию сервиса"
          size="md"
          class="status-search"
        />
        <div class="status-toolbar__info">
          {{ filteredServices.length }} из {{ servicesList.length }}
          <span v-if="totalPages > 1"> · стр. {{ page }} / {{ totalPages }}</span>
        </div>
      </div>

      <!-- Services list -->
      <div class="status-grid" v-if="data">
        <div v-for="s in pagedServices" :key="s.name" class="status-card" :class="{
          'status-card--down': s.status === 'DOWN',
        }">
          <div class="status-card__head">
            <div>
              <h3>{{ s.displayName }}</h3>
              <div class="status-card__meta">{{ s.name }}</div>
            </div>
            <UBadge
              :color="s.status === 'UP' ? 'success' : s.status === 'DOWN' ? 'error' : 'warning'"
              variant="subtle"
              size="sm"
              :icon="s.status === 'UP' ? 'i-lucide-check-circle-2' : s.status === 'DOWN' ? 'i-lucide-circle-x' : 'i-lucide-circle-alert'"
            >
              {{ s.status }}
            </UBadge>
          </div>

          <div class="status-card__metrics">
            <div class="metric">
              <div class="metric__label">Uptime</div>
              <div class="metric__value">
                <span :class="{ 'text-red': s.lifetimeUptimePercent < 99, 'text-green': s.lifetimeUptimePercent >= 99 }">
                  {{ s.lifetimeUptimePercent }}%
                </span>
              </div>
            </div>
            <div class="metric">
              <div class="metric__label">Downtime (всего)</div>
              <div class="metric__value">{{ s.totalDownHuman }}</div>
            </div>
            <div class="metric">
              <div class="metric__label">Время отклика</div>
              <div class="metric__value">{{ s.responseTimeMs }} ms</div>
            </div>
            <div class="metric">
              <div class="metric__label">Мониторинг</div>
              <div class="metric__value">{{ s.totalMonitoredHuman }}</div>
            </div>
          </div>

          <!-- Incident footer -->
          <div v-if="s.currentOutageSince" class="status-card__incident">
            <UIcon name="i-lucide-circle-alert" class="status-card__incident-icon" />
            <span>Инцидент длится с {{ fmtDate(s.currentOutageSince) }}</span>
          </div>
          <div v-else class="status-card__footer">
            Последняя проверка: {{ fmtDate(s.lastChecked) }}
          </div>
        </div>
      </div>

      <!-- Pagination -->
      <div v-if="data && totalPages > 1" class="status-pagination">
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-chevron-left"
          :disabled="page === 1"
          @click="page--"
        >
          Назад
        </UButton>
        <span class="status-pagination__label">Страница {{ page }} из {{ totalPages }}</span>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          trailing-icon="i-lucide-chevron-right"
          :disabled="page >= totalPages"
          @click="page++"
        >
          Вперёд
        </UButton>
      </div>

      <p v-if="data?.servicesTotal && filteredServices.length === 0" class="status-note">
        Ничего не нашлось по запросу «{{ search }}».
      </p>
      <p class="status-note" v-else-if="data?.servicesTotal">
        Проверки выполняются с интервалом 60 секунд. Время простоя считается кумулятивно
        с момента первого запуска мониторинга.
      </p>
    </div>
  </section>
</template>

<style scoped>
.pulse {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-mute);
}
.pulse--green { background: var(--ok); }
.pulse--yellow { background: var(--warn); }
.pulse--red { background: var(--bad); }

.status-card__incident-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  vertical-align: -3px;
  margin-right: 6px;
  color: var(--red);
}
.status-search {
  flex: 1;
  max-width: 360px;
}
</style>
