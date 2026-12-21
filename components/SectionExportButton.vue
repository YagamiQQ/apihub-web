<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  SECTION_EXPORT_MAX_ROWS,
  buildSectionCsv,
  downloadSectionCsv,
  sectionExportFilename,
  type SectionExportColumn,
} from '~/utils/section-export'

const props = defineProps<{
  sectionId: string
  title: string
  columns: SectionExportColumn[]
  rows: Array<Record<string, any>>
}>()

const route = useRoute()
const { isPro, ready, loading, planLabel } = usePartyPlan()
const notice = ref('')
const noticeTone = ref<'ok' | 'warn'>('ok')

const companyId = computed(() => String(route.params.id || '').trim())
const total = computed(() => props.rows.length)
const canExport = computed(() => total.value > 0 && props.columns.length > 0)

function exportCsv() {
  if (!isPro.value || !canExport.value) return
  const rows = props.rows.slice(0, SECTION_EXPORT_MAX_ROWS)
  const filename = sectionExportFilename(props.sectionId, companyId.value)
  downloadSectionCsv(filename, buildSectionCsv(props.columns, rows))
  if (total.value > SECTION_EXPORT_MAX_ROWS) {
    noticeTone.value = 'warn'
    notice.value = `Выгружены первые ${SECTION_EXPORT_MAX_ROWS} из ${total.value} строк. Уточните фильтры раздела, чтобы выгрузить остальные части.`
  } else {
    noticeTone.value = 'ok'
    notice.value = `Файл ${filename} скачан: ${rows.length} строк, CSV с кодировкой UTF-8 (открывается в Excel).`
  }
}
</script>

<template>
  <div v-if="canExport" class="sec-export">
    <span v-if="loading" class="sec-export__loading" role="status">Проверяем тариф…</span>
    <button
      v-else-if="isPro"
      type="button"
      class="sec-export__btn"
      :aria-label="`Выгрузить в Excel/CSV: ${title}`"
      title="CSV с UTF-8 BOM и разделителем «;» — открывается в Excel. До 200 строк за раз."
      @click="exportCsv"
    >
      <UIcon name="i-lucide-download" aria-hidden="true" />
      <span>Выгрузить в Excel/CSV</span>
    </button>
    <NuxtLink
      v-else
      to="/pricing#pro"
      class="sec-export__lock"
      :aria-label="`Выгрузка в Excel/CSV раздела «${title}» доступна на тарифе PRO — открыть тарифы`"
      :title="`Доступно на PRO Start или PRO Business${planLabel ? ` (сейчас: ${planLabel})` : ''}`"
    >
      <UIcon name="i-lucide-lock" aria-hidden="true" />
      <span>Excel/CSV · PRO</span>
    </NuxtLink>
    <span
      v-if="notice"
      class="sec-export__notice"
      :class="`sec-export__notice--${noticeTone}`"
      role="status"
    >{{ notice }}</span>
  </div>
</template>

<style scoped>
.sec-export {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  min-width: 0;
}
.sec-export__btn,
.sec-export__lock {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: var(--radius-sm, 8px);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
  cursor: pointer;
  touch-action: manipulation;
}
.sec-export__btn {
  border: 1px solid var(--brand, #2c63e6);
  background: var(--brand, #2c63e6);
  color: var(--on-brand, #fff);
}
.sec-export__btn:hover { background: var(--brand-hover, #1f4fc4); }
.sec-export__link,
.sec-export__lock {
  border: 1px solid var(--line-strong, #cbd5e1);
  background: var(--surface, #fff);
  color: var(--text, #1e293b);
}
.sec-export__lock:hover {
  border-color: var(--brand, #2c63e6);
  color: var(--brand, #2c63e6);
}
.sec-export__btn:focus-visible,
.sec-export__lock:focus-visible {
  outline: 2px solid var(--focus-ring, #2c63e6);
  outline-offset: 2px;
}
.sec-export__btn :deep(.iconify),
.sec-export__lock :deep(.iconify),
.sec-export__btn :deep(svg),
.sec-export__lock :deep(svg) {
  width: 15px;
  height: 15px;
  flex: none;
}
.sec-export__loading {
  color: var(--text-mute, #64748b);
  font-size: 12px;
}
.sec-export__notice {
  flex: 1 1 220px;
  min-width: 0;
  font-size: 12px;
  line-height: 1.4;
}
.sec-export__notice--ok { color: var(--ok, #15803d); }
.sec-export__notice--warn { color: #92400e; }
@media (max-width: 480px) {
  .sec-export__btn,
  .sec-export__lock { width: 100%; }
}
</style>
