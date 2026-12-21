<script setup lang="ts">
type List = {
  id: string; name: string; version: number; selected_keys: string[]; updated_at: string
  filters: Record<string, unknown>; sort?: string; limit?: number; fields?: string[]; criteria_version?: string
  missing_keys?: string[]; item_count?: number
  items?: { name?: string; inn?: string; ogrn?: string }[]
}
const { request, run, busy, error } = useWorkspace()
const emit = defineEmits<{ settled: [] }>()
const lists = ref<List[]>([])
const loaded = ref(false)
const search = ref('')
const sort = ref('date')
const names = reactive<Record<string,string>>({})
const delta = ref<{ list_id: string; added: string[]; removed: string[]; changed: boolean; current_total: number; current_keys: string[] }>()
const filtered = computed(() => lists.value.filter(l =>
  [l.name,...l.selected_keys,...(l.items || []).map(i => i.name)].join(' ').toLowerCase().includes(search.value.toLowerCase())
).sort((a,b) => sort.value === 'name' ? a.name.localeCompare(b.name,'ru') : b.updated_at.localeCompare(a.updated_at)))
async function load() {
  const data = await request('party/lists')
  if (!Array.isArray(data)) throw new Error()
  lists.value = data
  for (const l of lists.value) names[l.id] = l.name
  loaded.value = true
  delta.value = undefined
}
onMounted(async () => {
  await run(load)
  emit('settled')
})
function reconcileRun(data: any) {
  const items = Array.isArray(data?.selection?.items) ? data.selection.items : []
  if (!items.length) return data
  const idKeys = (item: any) => [item?.inn, item?.ogrn].filter(Boolean).map(String)
  const displayKey = (item: any) => String(item.ogrn || item.inn || '')
  const saved = new Set<string>((data.saved_keys || []).map(String))
  const added: string[] = []
  for (const raw of data.added || []) {
    const key = String(raw)
    const item = items.find((i: any) => idKeys(i).includes(key))
    if (item) {
      if (idKeys(item).some(k => saved.has(k))) continue
      const label = displayKey(item)
      if (label && !added.includes(label)) added.push(label)
    } else if (!saved.has(key) && !added.includes(key)) {
      added.push(key)
    }
  }
  const current = new Set(items.flatMap(idKeys))
  const removed = Array.from(new Set<string>((data.removed || []).map(String)))
    .filter(key => !current.has(key))
  return {
    ...data,
    added,
    removed,
    changed: added.length > 0 || removed.length > 0,
    current_keys: items.map(displayKey).filter(Boolean),
  }
}
function edit(l: List, op: 'rename'|'remove'|'delete'|'run', key?: string) {
  if (op === 'delete' && !confirm(`Удалить список «${l.name}»?`)) return
  if (op === 'remove' && !confirm(`Убрать ${key} из списка?`)) return
  run(async () => {
    const url = `party/lists/${l.id}`
    if (op === 'run') {
      delta.value = reconcileRun(await request(`${url}/run`))
      return
    }
    try {
      if (op === 'rename') await request(url, 'PUT', { name: names[l.id], expected_version: l.version })
      else await request(url + (key ? `/items/${key}` : '?confirm=true'), 'DELETE')
    } catch (e: any) {
      if (e?.response?.status === 409) await load()
      throw e
    }
    await load()
  })
}
const filterLabels: Record<string,string> = {
  q: 'Поиск', type: 'Тип', status: 'Статус', region: 'Регион', region_district: 'Район',
  okved: 'ОКВЭД', okved_q: 'Поиск ОКВЭД', is_msp: 'МСП', categories: 'МСП', revenue_year: 'Год',
  revenue_from: 'Выручка от', revenue_to: 'Выручка до', profit_from: 'Прибыль от', profit_to: 'Прибыль до',
  employees_from: 'Сотрудников от', employees_to: 'Сотрудников до', date_from: 'Дата с', date_to: 'Дата по',
  has_phone: 'Телефон', has_email: 'Почта', has_website: 'Сайт',
}
function text(value: unknown): string {
  return Array.isArray(value) ? value.join(', ') : String(value)
}
function filterEntries(l: List) {
  return Object.entries(l.filters || {})
    .filter(([key, value]) => !['sort','order','limit','offset'].includes(key) && value !== null && value !== undefined && text(value) !== '')
    .map(([key, value]) => `${filterLabels[key] || key}: ${text(value)}`)
}
function searchQuery(filters: Record<string, unknown>): Record<string, string> {
  const query: Record<string, string> = {}
  const copy = (key: string, source: unknown) => {
    if (source === null || source === undefined) return
    const value = text(source).trim()
    if (value && value !== 'ALL') query[key] = value
  }
  copy('q', filters.q)
  if (filters.type && String(filters.type).toLowerCase() !== 'all') query.type = String(filters.type).toLowerCase()
  if (filters.status !== undefined) copy('status', Array.isArray(filters.status) ? filters.status.map(v => String(v).toLowerCase()) : String(filters.status).toLowerCase())
  copy('region', filters.region)
  copy('okved', filters.okved)
  copy('okved_q', filters.okved_q)
  if (filters.okved_scope) query.okved_scope = String(filters.okved_scope).toLowerCase()
  copy('date_from', filters.date_from)
  copy('date_to', filters.date_to)
  if (filters.categories !== undefined) copy('categories', filters.categories)
  else if (filters.is_msp !== undefined) query.categories = String(filters.is_msp) === 'true' ? 'micro,small,medium' : 'none'
  copy('revenue_year', filters.revenue_year)
  copy('revenue_from', filters.revenue_from)
  copy('revenue_to', filters.revenue_to)
  copy('profit_from', filters.profit_from)
  copy('profit_to', filters.profit_to)
  copy('employees_from', filters.employees_from)
  copy('employees_to', filters.employees_to)
  if (filters.has_phone === true || filters.has_phone === 'true') query.has_phone = 'true'
  if (filters.has_email === true || filters.has_email === 'true') query.has_email = 'true'
  if (filters.has_website === true || filters.has_website === 'true') query.has_website = 'true'
  if (filters.sort) query.sort = String(filters.sort)
  if (filters.order) query.order = String(filters.order)
  return query
}
function hasFilters(l: List) {
  return Object.entries(l.filters || {}).some(([key, value]) => !['sort','order'].includes(key) && value !== null && value !== undefined && text(value) !== '')
}
function openSearch(l: List) {
  return { path: '/companies', query: searchQuery(l.filters || {}) }
}
const file = ref<File>()
const imported = ref<any>()
const importName = ref('')
const importPage = ref(0)
const statuses: Record<string,string> = { ACCEPTED: 'Принято', ERROR: 'Ошибка', DUPLICATE: 'Повтор', SKIPPED: 'Заголовок' }
let uploadKey = ''
function pick(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
  imported.value = undefined
  importName.value = file.value?.name.slice(0,100) || ''
  uploadKey = crypto.randomUUID()
}
function upload() {
  run(async () => {
    if (!file.value) return
    const body = new FormData()
    body.append('file',file.value)
    imported.value = await request('party/imports','POST',body,uploadKey)
    importPage.value = 0
  })
}
function save() {
  run(async () => {
    await request(`party/imports/${imported.value.id}/list`,'POST',{ name: importName.value })
    search.value = ''
    await load()
    imported.value = undefined
  })
}
</script>

<template>
  <section class="space-y-3 break-words">
    <div class="flex items-center justify-between flex-wrap gap-2">
      <h3 class="font-semibold text-lg">Сохранённые списки</h3>
      <button class="btn btn--ghost" :disabled="busy" @click="run(load)">Обновить списки</button>
    </div>
    <p v-if="busy" role="status">Загружаем…</p>
    <p v-if="error" role="alert" class="text-red-800">{{ error }}</p>
    <p v-if="loaded && !lists.length">Пока нет списков. <NuxtLink class="underline" to="/companies">Выберите компании в подборе</NuxtLink> или загрузите файл.</p>
    <div v-if="lists.length" class="flex flex-wrap gap-2">
      <input v-model.trim="search" type="search" placeholder="Название или номер" aria-label="Поиск по спискам" class="min-w-0 flex-auto border p-2 min-h-11 rounded-lg">
      <select v-model="sort" class="border p-2 rounded-lg min-h-11" aria-label="Сортировка списков"><option value="date">По обновлению</option><option value="name">По названию</option></select>
    </div>
    <p v-if="lists.length && !filtered.length">Списки не найдены.</p>
    <details v-for="l in filtered" :key="l.id" class="border-t">
      <summary class="cursor-pointer font-semibold py-3">{{ l.name }} · {{ l.selected_keys.length }}<span v-if="l.version" class="font-normal text-sm text-slate-600"> · v{{ l.version }}</span></summary>
      <div class="flex flex-wrap gap-2">
        <input v-model.trim="names[l.id]" aria-label="Название списка" maxlength="100" class="min-w-0 flex-auto border p-2 rounded-lg min-h-11">
        <button class="btn btn--ghost" :disabled="busy || !names[l.id] || names[l.id] === l.name" @click="edit(l,'rename')">Переименовать</button>
        <button class="btn btn--ghost" :disabled="busy" @click="edit(l,'delete')">Удалить список</button>
      </div>
      <p v-if="l.criteria_version || l.sort || l.limit || l.fields?.length" class="text-sm text-slate-600">
        <span v-if="l.criteria_version">Правила подбора: {{ l.criteria_version }}</span>
        <span v-if="l.sort"> · сортировка: {{ l.sort }}</span>
        <span v-if="l.limit"> · лимит: {{ l.limit }}</span>
        <span v-if="l.fields?.length"> · полей: {{ l.fields.length }}</span>
      </p>
      <p v-if="filterEntries(l).length" class="text-sm text-slate-600">Сохранённые условия: {{ filterEntries(l).join(' · ') }}</p>
      <p v-if="l.missing_keys?.length" class="text-sm text-amber-800">Не найдено в реестре: {{ l.missing_keys.join(', ') }}</p>
      <NuxtLink v-if="hasFilters(l)" class="btn btn--ghost my-2" :to="openSearch(l)">Открыть поиск с условиями</NuxtLink>
      <ul class="max-h-80 overflow-auto divide-y my-3">
        <li v-for="id in l.selected_keys" :key="id" class="flex items-center justify-between flex-wrap gap-2 py-1">
          <NuxtLink no-prefetch class="underline py-2" :to="`/party/${id}`">{{ l.items?.find(i => i.inn === id || i.ogrn === id)?.name || 'Без названия' }} · {{ id }}</NuxtLink>
          <button class="btn btn--ghost" :disabled="busy" :aria-label="`Убрать ${id}`" @click="edit(l,'remove',id)">Убрать</button>
        </li>
      </ul>
      <button v-if="Object.keys(l.filters || {}).some(k => k !== 'sort')" class="btn btn--ghost" :disabled="busy" @click="edit(l,'run')">Повторить поиск</button>
      <div v-if="delta?.list_id === l.id" role="status" class="space-y-1 py-2">
        <p>Найдено: {{ delta.current_total }}. На полученной странице добавлено: {{ delta.added.length }}, отсутствует из списка: {{ delta.removed.length }}. Сохранённый состав не менялся.</p>
        <p v-if="delta.added.length">Появились в выдаче: <template v-for="(id, index) in delta.added" :key="id"><NuxtLink no-prefetch class="inline-block p-2 underline" :to="`/party/${id}`">{{ id }}</NuxtLink><span v-if="index < delta.added.length - 1">, </span></template></p>
        <p v-if="delta.removed.length">Больше не найдены: <template v-for="(id, index) in delta.removed" :key="id"><span class="inline-block p-2">{{ id }}</span><span v-if="index < delta.removed.length - 1">, </span></template></p>
        <p>Текущая выдача ({{ delta.current_keys.length }}): <template v-for="(id, index) in delta.current_keys" :key="id"><NuxtLink no-prefetch class="inline-block p-3 underline" :to="`/party/${id}`">{{ id }}</NuxtLink><span v-if="index < delta.current_keys.length - 1">, </span></template></p>
      </div>
      <WorkspaceActions v-if="l.selected_keys.length" :key="l.version" :ids="l.selected_keys" :list-id="l.id" :list-name="l.name" />
    </details>
    <details class="border-y">
      <summary class="cursor-pointer font-semibold py-3">Импорт ИНН и ОГРН</summary>
      <fieldset :disabled="busy" class="space-y-3 min-w-0 pb-4">
        <label class="block">CSV или TXT до 2 МБ, не более 10 000 строк
          <input type="file" accept=".csv,.txt" class="block max-w-full py-3" @change="pick">
        </label>
        <p v-if="file && file.size > 2097152" role="alert">Файл больше 2 МБ.</p>
        <button class="btn btn--ghost" :disabled="!file || file.size > 2097152" @click="upload">Проверить файл</button>
        <template v-if="imported">
          <p role="status">{{ imported.status === 'FAILED' ? 'Не удалось обработать файл' : 'Обработка завершена' }}. Строк: {{ imported.total_lines }} · Принято: {{ imported.accepted_count }} · Повторов: {{ imported.duplicate_count }} · Ошибок: {{ imported.error_count }} · Пропущено: {{ imported.skipped_count }}</p>
          <ol class="divide-y divide-slate-200 max-h-96 overflow-auto" tabindex="0" aria-label="Результаты по строкам">
            <li v-for="row in imported.results?.slice(importPage*50,importPage*50+50)" :key="row.line" class="py-2">{{ row.line }}. {{ row.normalized || row.raw }} · {{ statuses[row.status] }}<span v-if="row.status === 'ERROR'" class="text-red-800">: {{ row.message }}</span><span v-else-if="row.duplicate_of_line"> строки {{ row.duplicate_of_line }}</span><span v-else-if="row.status === 'ACCEPTED' && row.identifier_type === 'OGRN'"> по ОГРН</span></li>
          </ol>
          <button v-if="importPage" class="btn btn--ghost" @click="importPage--">Предыдущие строки</button>
          <button v-if="(importPage+1)*50 < imported.total_lines" class="btn btn--ghost" @click="importPage++">Следующие строки</button>
          <template v-if="imported.accepted_count">
            <label class="block">Название нового списка<input v-model.trim="importName" maxlength="100" class="block w-full border p-2 rounded-lg min-h-11"></label>
            <button class="btn btn--primary" :disabled="!importName" @click="save">Сохранить как список</button>
          </template>
        </template>
      </fieldset>
    </details>
  </section>
</template>
