<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { type PartyCheck } from '~/utils/party-report'

const props = defineProps<{
  report: PartyCheck
}>()

const { accessToken } = useAuth()
const { openLogin } = useAuthModal()

const TRACK_KEY = 'apihub-tracked-companies-v1'
const tracked = ref(false)
const trackMessage = ref('')

function readTracked(): string[] {
  if (!import.meta.client) return []
  try {
    const raw = window.localStorage.getItem(TRACK_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((v: unknown) => typeof v === 'string') : []
  } catch {
    return []
  }
}

function syncTracked() {
  tracked.value = readTracked().includes(props.report.inn)
}

function toggleTracking() {
  if (!accessToken.value) {
    trackMessage.value = 'Войдите, чтобы отслеживать изменения компании.'
    openLogin()
    return
  }
  const list = readTracked()
  const exists = list.includes(props.report.inn)
  const next = exists ? list.filter(inn => inn !== props.report.inn) : [...list, props.report.inn]
  try {
    window.localStorage.setItem(TRACK_KEY, JSON.stringify(next))
  } catch {
    // localStorage может быть недоступен — состояние всё равно переключаем в UI
  }
  tracked.value = !exists
  trackMessage.value = tracked.value
    ? 'Компания добавлена в отслеживаемые.'
    : 'Отслеживание компании отключено.'
}

onMounted(syncTracked)
watch(() => props.report.inn, syncTracked)

const shortName = computed(() => {
  const name = props.report.identity?.name
  return name?.short_with_opf || name?.full_with_opf || props.report.inn || 'Компания'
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

const statusText = computed(() => {
  const status = props.report.status
  if (!status) return 'Статус не указан'
  if (statusActive.value) return 'Действующая организация'
  return status.label || status.code || 'Статус не указан'
})

const lockedSections = computed(() =>
  Object.values(props.report.sections || {}).filter(section => section?.locked).length,
)
</script>

<template>
  <header id="summary" class="pr-hero" tabindex="-1" aria-labelledby="pr-company-title">
    <div class="pr-hero__head">
      <div class="pr-hero__title-row">
        <h1 id="pr-company-title" class="pr-hero__name">{{ shortName }}</h1>
        <div class="pr-hero__actions">
          <NuxtLink
            v-if="lockedSections > 0"
            to="/pricing"
            class="pr-hero__btn pr-hero__btn--pro"
          >
            <UIcon name="i-lucide-sparkles" aria-hidden="true" />
            Открыть PRO
            <span class="visually-hidden"> — полный доступ к отчёту</span>
          </NuxtLink>
          <button
            type="button"
            class="pr-hero__btn"
            :class="{ 'pr-hero__btn--active': tracked }"
            :aria-pressed="tracked"
            @click="toggleTracking"
          >
            <UIcon :name="tracked ? 'i-lucide-bell-ring' : 'i-lucide-bell'" aria-hidden="true" />
            {{ tracked ? 'Отслеживается' : 'Отслеживать' }}
          </button>
        </div>
      </div>
      <p class="pr-hero__status">
        <span v-if="fullName" class="pr-hero__full">{{ fullName }}</span>
        <span class="pr-hero__state" :class="statusActive ? 'pr-hero__state--ok' : 'pr-hero__state--bad'">
          <UIcon :name="statusActive ? 'i-lucide-check-circle' : 'i-lucide-alert-circle'" aria-hidden="true" />
          {{ statusText }}
        </span>
      </p>
      <p class="pr-hero__track-note" role="status" aria-live="polite">{{ trackMessage }}</p>
    </div>
  </header>
</template>

<style scoped>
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
.pr-hero__track-note:empty { display: none; }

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
}
</style>
