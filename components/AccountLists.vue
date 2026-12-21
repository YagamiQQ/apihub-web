<script setup lang="ts">
type List = {
  id: string; name: string; version: number; selected_keys: string[]; updated_at: string
  filters: Record<string,string>; sort: string; items?: { name?: string; inn?: string; ogrn?: string }[]
}
const { request, run, busy, error } = useWorkspace()
const emit = defineEmits<{ settled: [] }>()
const lists = ref<List[]>([])
const loaded = ref(false)
const search = ref('')
const sort = ref('date')
const names = reactive<Record<string,string>>({})
const delta = ref<{ list_id: string; added: string[]; removed: string[]; current_total: number; current_keys: string[] }>()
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
function edit(l: List, op: 'rename'|'remove'|'delete'|'run', key?: string) {
  if (op === 'delete' && !confirm(`Удалить список «${l.name}»?`)) return
  if (op === 'remove' && !confirm(`Убрать ${key} из списка?`)) return
  run(async () => {
    const url = `party/lists/${l.id}`
    if (op === 'run') {
      delta.value = await request(`${url}/run`)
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
      <summary class="cursor-pointer font-semibold py-3">{{ l.name }} · {{ l.selected_keys.length }}</summary>
      <div class="flex flex-wrap gap-2">
        <input v-model.trim="names[l.id]" aria-label="Название списка" maxlength="100" class="min-w-0 flex-auto border p-2 rounded-lg min-h-11">
        <button class="btn btn--ghost" :disabled="busy || !names[l.id] || names[l.id] === l.name" @click="edit(l,'rename')">Переименовать</button>
        <button class="btn btn--ghost" :disabled="busy" @click="edit(l,'delete')">Удалить список</button>
      </div>
      <ul class="max-h-80 overflow-auto divide-y my-3">
        <li v-for="id in l.selected_keys" :key="id" class="flex items-center justify-between flex-wrap gap-2 py-1">
          <NuxtLink no-prefetch class="underline py-2" :to="`/party/${id}`">{{ l.items?.find(i => i.inn === id || i.ogrn === id)?.name || 'Без названия' }} · {{ id }}</NuxtLink>
          <button class="btn btn--ghost" :disabled="busy" :aria-label="`Убрать ${id}`" @click="edit(l,'remove',id)">Убрать</button>
        </li>
      </ul>
      <button v-if="Object.keys(l.filters || {}).some(k => k !== 'sort')" class="btn btn--ghost" :disabled="busy" @click="edit(l,'run')">Повторить поиск</button>
      <div v-if="delta?.list_id === l.id" role="status">
        <p>Найдено: {{ delta.current_total }}. На полученной странице добавлено: {{ delta.added.length }}, отсутствует из списка: {{ delta.removed.length }}. Сохранённый состав не менялся.</p>
        <NuxtLink v-for="id in delta.current_keys" :key="id" no-prefetch class="inline-block p-3 underline" :to="`/party/${id}`">{{ id }}</NuxtLink>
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
