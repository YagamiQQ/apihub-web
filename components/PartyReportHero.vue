<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { type PartyCheck, sourceLabel } from '~/utils/party-report'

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

const entityTypeLabel = computed(() =>
  props.report.identity?.type === 'INDIVIDUAL' ? 'Индивидуальный предприниматель' : 'Юридическое лицо',
)

const riskLevel = computed<'low' | 'medium' | 'high' | 'critical' | 'unknown'>(() => {
  const level = props.report.risk_level
  if (level === 'LOW') return 'low'
  if (level === 'MEDIUM') return 'medium'
  if (level === 'HIGH') return 'high'
  return 'unknown'
})

const riskLabel = computed(() => {
  const level = props.report.risk_level
  if (level === 'LOW') return 'Низкий риск'
  if (level === 'MEDIUM') return 'Средний риск'
  if (level === 'HIGH') return 'Высокий риск'
  if (level === 'INFO') return 'Информационный уровень'
  return 'Недостаточно данных'
})

const statusTone = computed<'ok' | 'bad' | 'neutral'>(() => {
  const status = props.report.status
  if (!status) return 'neutral'
  if (status.active) return 'ok'
  if (status.code === 'LIQUIDATED' || status.code === 'BANKRUPT') return 'bad'
  return 'neutral'
})

const scoringLabel = computed(() => {
  const score = props.report.scoring?.score
  const grade = props.report.scoring?.grade
  if (score === null || score === undefined) return grade ? `Оценка ${grade}` : ''
  const scoreText = `${Math.round(Number(score))}/100`
  return grade ? `Оценка ${grade} · ${scoreText}` : `Оценка ${scoreText}`
})

const lockedSections = computed(() =>
  Object.values(props.report.sections || {}).filter(section => section?.locked).length,
)

const address = computed(() => {
  const direct = props.report.identity?.address
  if (direct) return String(direct)
  const egrul = props.report.sections?.egrul as any
  if (egrul?.data?.address) return String(egrul.data.address)
  const pub = Array.isArray(egrul?.public_fields) ? egrul.public_fields : []
  const field = pub.find((f: any) => /^address$/i.test(String(f?.key || '')))
  return field?.value ? String(field.value) : ''
})

const mainOkved = computed(() => {
  const code = props.report.identity?.okved
  const name = props.report.identity?.okved_name
  if (!code) return ''
  return name ? `${code} — ${name}` : String(code)
})
</script>

<template>
  <header id="summary" class="pr-hero" tabindex="-1" aria-labelledby="pr-company-title">
    <div class="pr-hero__masthead">
      <div class="pr-hero__identity">
        <div class="pr-hero__title-row">
          <h1 id="pr-company-title" class="rp-company__name">{{ shortName }}</h1>
          <div class="pr-hero__actions">
            <NuxtLink
              v-if="lockedSections > 0"
              to="/pricing"
              class="pr-btn pr-btn--primary"
            >
              Открыть PRO
              <span class="visually-hidden"> — полный доступ к отчёту</span>
            </NuxtLink>
            <button
              type="button"
              class="pr-btn pr-btn--ghost"
              :class="{ 'pr-btn--ghost-active': tracked }"
              :aria-pressed="tracked"
              @click="toggleTracking"
            >
              <UIcon :name="tracked ? 'i-lucide-bell-ring' : 'i-lucide-bell'" aria-hidden="true" />
              {{ tracked ? 'Отслеживается' : 'Отслеживать' }}
            </button>
          </div>
        </div>
        <p v-if="fullName" class="pr-full">{{ fullName }}</p>
        <p class="pr-meta">
          <span class="pr-meta__status">
            <StatusBadge :label="report.status.label || report.status.code" :tone="statusTone" />
          </span>
          <span class="pr-meta__sep" aria-hidden="true">·</span>
          <span>{{ entityTypeLabel }}</span>
          <template v-if="report.identity.opf"><span>· {{ report.identity.opf }}</span></template>
          <template v-if="report.identity.region"><span>· {{ report.identity.region }}</span></template>
        </p>
        <dl class="pr-idents" aria-label="Идентификаторы компании">
          <div class="pr-idents__item">
            <dt>ИНН</dt>
            <dd>{{ report.identity.inn || report.inn }}</dd>
          </div>
          <div v-if="report.identity.ogrn || report.ogrn" class="pr-idents__item">
            <dt>ОГРН</dt>
            <dd>{{ report.identity.ogrn || report.ogrn }}</dd>
          </div>
          <div v-if="report.identity.kpp" class="pr-idents__item">
            <dt>КПП</dt>
            <dd>{{ report.identity.kpp }}</dd>
          </div>
        </dl>
        <dl v-if="address || mainOkved" class="pr-hero__facts" aria-label="Адрес и основной вид деятельности">
          <div v-if="address" class="pr-hero__fact pr-hero__fact--wide">
            <dt>Юридический адрес</dt>
            <dd>{{ address }}</dd>
          </div>
          <div v-if="mainOkved" class="pr-hero__fact">
            <dt>Основной ОКВЭД</dt>
            <dd>{{ mainOkved }}</dd>
          </div>
        </dl>
      </div>

      <div class="pr-hero__status">
        <div class="pr-hero__status-row">
          <StatusBadge v-if="scoringLabel" :label="scoringLabel" tone="brand" />
          <RiskBadge :level="riskLevel" :label="riskLabel" :score="report.scoring?.score ?? null" />
        </div>
        <SourceBadge
          v-if="report.status.source"
          :source="sourceLabel(report.status.source)"
          :updated-at="report.status.updated_at"
        />
      </div>
    </div>

    <p v-if="lockedSections > 0" class="pr-hero__action-note">
      Часть разделов закрыта по тарифу: {{ lockedSections }}. Доступны только название, реквизиты и сводка.
    </p>
    <p class="pr-hero__track-note" role="status" aria-live="polite">{{ trackMessage }}</p>
  </header>
</template>

<style scoped>
.pr-hero {
  --rp-blue: #346df1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  color: #35383b;
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 19px;
  scroll-margin-top: calc(var(--header-h) + 12px);
}
.pr-hero:focus { outline: none; }

.pr-hero__masthead {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 24px;
  padding: 4px 0 0;
}
.pr-hero__identity { min-width: 0; flex: 1 1 520px; }
.pr-hero__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  min-width: 0;
}
.rp-company__name {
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
}
.pr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 2px;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 400;
  line-height: 16px;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease;
}
.pr-btn :deep(.iconify) { width: 15px; height: 15px; flex: none; }
.pr-btn--primary { border-color: var(--rp-blue); background: var(--rp-blue); color: #fff; font-weight: 500; }
.pr-btn--primary:hover { border-color: #2459d0; background: #2459d0; }
.pr-btn--ghost { border-color: #d9d9d9; background: #fff; color: #555; }
.pr-btn--ghost:hover { border-color: var(--rp-blue); color: #2c63e6; }
.pr-btn--ghost-active { border-color: var(--rp-blue); color: #2c63e6; }
.pr-btn:focus-visible { outline: 2px solid var(--rp-blue); outline-offset: 2px; }

.pr-full {
  margin: 4px 0 0;
  color: #666;
  font-size: 12px;
  line-height: 14px;
  letter-spacing: 0.01em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}
.pr-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  margin: 7px 0 0;
  color: #666;
  font-size: 12px;
  line-height: 16px;
}
.pr-meta__status { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.pr-meta__sep { color: #bbb; }
.pr-idents {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 22px;
  margin: 10px 0 0;
}
.pr-idents__item { display: inline-flex; align-items: baseline; gap: 6px; }
.pr-idents__item dt { color: #666; font-size: 12px; line-height: 16px; }
.pr-idents__item dd {
  margin: 0;
  color: #35383b;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 400;
  line-height: 19px;
  font-variant-numeric: tabular-nums;
}
.pr-hero__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin: 8px 0 0;
}
.pr-hero__fact { min-width: 0; max-width: 100%; }
.pr-hero__fact--wide { flex: 1 1 420px; }
.pr-hero__fact dt { color: #666; font-size: 12px; line-height: 16px; }
.pr-hero__fact dd { margin: 1px 0 0; color: #35383b; font-size: 13px; line-height: 18px; overflow-wrap: anywhere; }
.pr-hero__status { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex: none; min-width: 0; max-width: 100%; }
.pr-hero__status-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; min-width: 0; max-width: 100%; }

.pr-hero__action-note,
.pr-hero__track-note { margin: 0; color: #666; font-size: 12px; line-height: 16px; }
.pr-hero__track-note:empty { display: none; }

@media (max-width: 767px) {
  .rp-company__name { font-size: 18px; line-height: 26px; }
  .pr-hero__masthead { padding: 0; }
  .pr-hero__status { align-items: flex-start; width: 100%; }
  .pr-hero__status-row { justify-content: flex-start; }
  .pr-btn { min-height: 36px; }
}
@media (prefers-reduced-motion: reduce) {
  .pr-btn { transition: none; }
}
</style>
