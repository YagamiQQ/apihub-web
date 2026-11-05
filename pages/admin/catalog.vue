<script setup lang="ts">
import MarkdownIt from 'markdown-it'
import type { Catalog, CatalogGroup, CatalogItem } from '~/composables/useCatalog'

definePageMeta({ middleware: ['admin'] })

const { accessToken } = useAuth()
const { refresh: refreshPublic } = useCatalog()

// Админка подтягивает полный каталог (включая disabled) напрямую с авторизацией.
const catalog = ref<Catalog>({ groups: [] })
async function refresh() {
  catalog.value = await $fetch<Catalog>('/content/admin/catalog', {
    headers: { Authorization: `Bearer ${accessToken.value}` },
  })
}
await refresh()

// ==================== STATE ====================
type Tab = 'structure' | 'docs'
const tab = ref<Tab>('structure')

const draft = ref<Catalog>({ groups: [] })
const expanded = ref<Record<string, boolean>>({})

const selectedSlug = ref<string | null>(null)
const docMarkdown = ref<string>('')
const docDirty = ref(false)

const savingCatalog = ref(false)
const savingDoc = ref(false)
const catalogSavedAt = ref<string | null>(null)
const docSavedAt = ref<string | null>(null)
const error = ref<string | null>(null)

watch(catalog, (c) => {
  if (c) {
    draft.value = JSON.parse(JSON.stringify(c))
    // Разворачиваем все группы по умолчанию
    for (const g of draft.value.groups) expanded.value[g.id] = true
  }
}, { immediate: true })

watch(docMarkdown, () => { docDirty.value = true })

// ==================== HELPERS ====================
const md = new MarkdownIt({ html: false, linkify: true, breaks: false })
const docPreviewHtml = computed(() => md.render(docMarkdown.value || '_(пусто — текст появится здесь после ввода слева)_'))

function isImageIcon(icon?: string): boolean {
  if (!icon) return false
  return /^https?:\/\//.test(icon) || /\.(svg|png|jpe?g|webp|gif)$/i.test(icon)
}

const allItems = computed<Array<CatalogItem & { groupId: string; groupTitle: string; groupIcon: string }>>(() =>
  draft.value.groups.flatMap(g => g.items.map(it => ({
    ...it, groupId: g.id, groupTitle: g.title, groupIcon: g.icon,
  }))),
)

const selectedApi = computed(() => allItems.value.find(i => i.slug === selectedSlug.value))

// Ссылка на «живую» запись в draft — для двустороннего биндинга (response_example и пр.)
const selectedDraftItem = computed(() => {
  if (!selectedSlug.value) return null
  for (const g of draft.value.groups) {
    const it = g.items.find(i => i.slug === selectedSlug.value)
    if (it) return it
  }
  return null
})

const logoClassOptions = [
  { value: 'gibdd', label: 'синий' },
  { value: 'nsis',  label: 'зелёный' },
  { value: 'fgis',  label: 'оранжевый' },
  { value: 'zalog', label: 'красный' },
  { value: 'vin',   label: 'фиолетовый' },
  { value: 'nomer', label: 'розовый' },
]

// ==================== STRUCTURE ACTIONS ====================
function addGroup() {
  const id = prompt('ID группы (латиницей, напр. "people"):')?.trim()
  if (!id) return
  if (draft.value.groups.some(g => g.id === id)) { alert('Группа с таким id уже есть'); return }
  draft.value.groups.push({
    id, icon: '📦', title: `API ${id}`,
    sort: draft.value.groups.length + 1, items: [],
  })
  expanded.value[id] = true
}

function removeGroup(g: CatalogGroup) {
  if (g.items.length && !confirm(`Удалить группу "${g.title}" со всеми методами (${g.items.length})?`)) return
  draft.value.groups = draft.value.groups.filter(x => x.id !== g.id)
}

function moveGroup(g: CatalogGroup, dir: -1 | 1) {
  const idx = draft.value.groups.findIndex(x => x.id === g.id)
  const target = idx + dir
  if (target < 0 || target >= draft.value.groups.length) return
  const arr = [...draft.value.groups]
  ;[arr[idx], arr[target]] = [arr[target], arr[idx]]
  arr.forEach((x, i) => x.sort = i + 1)
  draft.value.groups = arr
}

function addItem(g: CatalogGroup) {
  const slug = prompt('Slug метода (латиницей, напр. "fns-inn"):')?.trim()
  if (!slug) return
  if (allItems.value.some(i => i.slug === slug)) { alert('Метод с таким slug уже есть'); return }
  g.items.push({
    slug,
    name: 'Новый метод',
    desc: 'краткое описание',
    logo: slug.slice(0, 3).toUpperCase(),
    logoClass: 'vin',
    endpoint: `GET /v1/${slug}`,
    price: '0.00 ₽',
    enabled: true,
  })
}

function removeItem(g: CatalogGroup, it: CatalogItem) {
  if (!confirm(`Удалить метод "${it.name}"?`)) return
  g.items = g.items.filter(x => x.slug !== it.slug)
  if (selectedSlug.value === it.slug) { selectedSlug.value = null; docMarkdown.value = '' }
}

// ==================== SAVE ====================
async function saveCatalog() {
  error.value = null
  savingCatalog.value = true
  try {
    await $fetch('/content/admin/catalog', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken.value}` },
      body: draft.value,
    })
    await refresh()
    await refreshPublic()
    catalogSavedAt.value = new Date().toLocaleTimeString('ru-RU')
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.statusMessage || 'Ошибка сохранения каталога'
  } finally {
    savingCatalog.value = false
  }
}

async function loadDoc(slug: string) {
  if (docDirty.value && !confirm('У тебя есть несохранённые правки в markdown. Продолжить?')) return
  selectedSlug.value = slug
  try {
    const data = await $fetch<{ doc: string }>(`/content/catalog/${slug}`)
    docMarkdown.value = data.doc || defaultDocTemplate(slug)
    docDirty.value = false
  } catch {
    docMarkdown.value = defaultDocTemplate(slug)
  }
}

function defaultDocTemplate(_slug: string): string {
  return `# Обзор

Краткое описание того, что делает метод: какие данные возвращает, из какого источника.

## Параметры запроса

| Параметр | Тип | Обязательный | Описание |
|---|---|---|---|
| \`vin\` | string | да | пример параметра |

## Поля ответа

Опиши структуру ответа и значения полей.

## Ошибки

| Код | Описание |
|---|---|
| 400 | Неверные параметры |
| 402 | Недостаточно средств |
| 404 | Данные не найдены |

## Ошибки

| Код | Описание |
|---|---|
| 400 | Неверные параметры |
| 402 | Недостаточно средств |
| 404 | Данные не найдены |
`
}

async function saveDoc() {
  if (!selectedSlug.value) return
  error.value = null
  savingDoc.value = true
  try {
    await $fetch(`/content/admin/docs/${selectedSlug.value}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken.value}` },
      body: { markdown: docMarkdown.value },
    })
    docSavedAt.value = new Date().toLocaleTimeString('ru-RU')
    docDirty.value = false
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.statusMessage || 'Ошибка сохранения markdown'
  } finally {
    savingDoc.value = false
  }
}

function insertAtCursor(snippet: string) {
  const el = document.querySelector<HTMLTextAreaElement>('.doc-editor__textarea')
  if (!el) { docMarkdown.value += '\n' + snippet; return }
  const { selectionStart: s, selectionEnd: e, value } = el
  docMarkdown.value = value.slice(0, s) + snippet + value.slice(e)
  nextTick(() => { el.focus(); el.setSelectionRange(s + snippet.length, s + snippet.length) })
}

const snippets = [
  { label: 'Заголовок', md: '\n## Заголовок\n' },
  { label: 'Код', md: '\n```bash\ncurl ...\n```\n' },
  { label: 'JSON-ответ', md: '\n```json\n{\n  "success": true\n}\n```\n' },
  { label: 'Таблица', md: '\n| Столбец | Описание |\n|---|---|\n| — | — |\n' },
  { label: 'Список', md: '\n- пункт 1\n- пункт 2\n' },
  { label: 'Ссылка', md: '[текст](https://example.com)' },
  { label: 'Код `inline`', md: '`код`' },
]
</script>

<template>
  <div class="adm">
    <!-- ==================== HEADER ==================== -->
    <div class="container adm__top">
      <div>
        <h1 class="adm__h1">Админ-панель</h1>
        <p class="adm__hint">
          Здесь ты управляешь каталогом API (шапка сайта) и документацией каждого метода
          (страницы <code>/docs/&lt;slug&gt;</code>).
        </p>
      </div>
      <div class="adm__actions">
        <span v-if="error" class="adm__badge adm__badge--err">{{ error }}</span>
      </div>
    </div>

    <!-- ==================== TABS ==================== -->
    <div class="container adm__tabs">
      <button class="adm-tab" :class="{ active: tab==='structure' }" @click="tab='structure'">
        1. Структура каталога
      </button>
      <button class="adm-tab" :class="{ active: tab==='docs' }" @click="tab='docs'">
        2. Документация API
      </button>
    </div>

    <!-- ==================== TAB 1: STRUCTURE ==================== -->
    <div v-show="tab==='structure'" class="container adm__pane">
      <div class="adm-card adm-card--info">
        <b>Как это работает:</b> группы и их методы — это пункты дропдауна «Каталог API» в шапке.
        Slug метода используется в URL: <code>/docs/&lt;slug&gt;</code>. После правок нажми
        «Сохранить каталог».
      </div>

      <div class="adm__pane-head">
        <button class="btn btn--primary" :disabled="savingCatalog" @click="saveCatalog">
          <UIcon name="i-lucide-save" class="adm-btn-icon" />
          {{ savingCatalog ? 'Сохранение…' : 'Сохранить каталог' }}
        </button>
        <span v-if="catalogSavedAt" class="adm__saved">✓ Сохранено в {{ catalogSavedAt }}</span>
      </div>

      <div v-for="g in draft.groups" :key="g.id" class="adm-group">
        <div class="adm-group__head">
          <button class="adm-icon-btn" :title="expanded[g.id] ? 'Свернуть' : 'Развернуть'"
                  :aria-expanded="expanded[g.id]"
                  @click="expanded[g.id] = !expanded[g.id]">
            <UIcon :name="expanded[g.id] ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" />
          </button>
          <input v-model="g.icon" class="adm-inp adm-inp--icon"
                 placeholder="🚗 или URL картинки" title="Эмодзи (Ctrl+Cmd+Space на Mac) или URL к .svg/.png" />
          <img v-if="isImageIcon(g.icon)" :src="g.icon" class="adm-inp__preview-icon" alt="" />
          <input v-model="g.title" class="adm-inp adm-inp--title" placeholder="Название группы" />
          <span class="adm-count">{{ g.items.length }} метод(ов)</span>
          <div class="adm-row-actions">
            <button class="adm-icon-btn" title="Выше" aria-label="Переместить выше" @click="moveGroup(g, -1)">
              <UIcon name="i-lucide-chevron-up" />
            </button>
            <button class="adm-icon-btn" title="Ниже" aria-label="Переместить ниже" @click="moveGroup(g, 1)">
              <UIcon name="i-lucide-chevron-down" />
            </button>
            <button class="adm-icon-btn adm-icon-btn--danger" title="Удалить группу" aria-label="Удалить группу" @click="removeGroup(g)">
              <UIcon name="i-lucide-x" />
            </button>
          </div>
        </div>

        <div v-if="expanded[g.id]" class="adm-group__body">
          <div v-if="!g.items.length" class="adm-empty">В этой группе пока нет методов.</div>
          <table v-else class="adm-table">
            <thead>
              <tr>
                <th style="width:140px">slug (URL)</th>
                <th>Название</th>
                <th>Описание</th>
                <th style="width:70px">Лого</th>
                <th style="width:120px">Цвет лого</th>
                <th>Endpoint</th>
                <th style="width:90px">Цена</th>
                <th style="width:80px">Активен</th>
                <th style="width:72px"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="it in g.items" :key="it.slug">
                <td><code>{{ it.slug }}</code></td>
                <td><input v-model="it.name" class="adm-inp" /></td>
                <td><input v-model="it.desc" class="adm-inp" /></td>
                <td><input v-model="it.logo" class="adm-inp adm-inp--s" /></td>
                <td>
                  <select v-model="it.logoClass" class="adm-inp adm-inp--s">
                    <option v-for="l in logoClassOptions" :key="l.value" :value="l.value">{{ l.label }}</option>
                  </select>
                </td>
                <td><input v-model="it.endpoint" class="adm-inp" /></td>
                <td><input v-model="it.price" class="adm-inp adm-inp--s" /></td>
                <td style="text-align:center">
                  <input type="checkbox" v-model="it.enabled" />
                </td>
                <td class="adm-row-actions">
                  <button class="adm-icon-btn" title="Редактировать документацию"
                          @click="loadDoc(it.slug); tab='docs'">
                    <UIcon name="i-lucide-file-pen" />
                  </button>
                  <button class="adm-icon-btn adm-icon-btn--danger" title="Удалить" aria-label="Удалить метод" @click="removeItem(g, it)">
                    <UIcon name="i-lucide-x" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
          <button class="btn btn--ghost btn--sm-cta" @click="addItem(g)">+ добавить метод</button>
        </div>
      </div>

      <button class="btn btn--ghost" style="margin-top:16px" @click="addGroup">＋ новая группа</button>
    </div>

    <!-- ==================== TAB 2: DOCS ==================== -->
    <div v-show="tab==='docs'" class="container adm__pane">
      <div class="adm-card adm-card--info">
        <b>Как это работает:</b> выбери API слева — откроется markdown-редактор. Всё что напишешь
        в поле слева появится на странице <code>/docs/&lt;slug&gt;</code> после нажатия
        «Сохранить markdown». Справа — живой предпросмотр.
      </div>

      <div class="docs-grid">
        <!-- ЛЕВО: список API -->
        <aside class="docs-list">
          <div class="docs-list__head">Методы API</div>
          <div v-for="g in draft.groups" :key="g.id">
            <div class="docs-list__group">
              <img v-if="isImageIcon(g.icon)" :src="g.icon" class="docs-list__icon-img" />
              <span v-else>{{ g.icon }}</span>
              {{ g.title }}
            </div>
            <button v-for="it in g.items" :key="it.slug"
                    class="docs-list__item" :class="{ active: selectedSlug === it.slug }"
                    @click="loadDoc(it.slug)">
              <span class="docs-list__name">{{ it.name }}</span>
              <code class="docs-list__slug">{{ it.slug }}</code>
            </button>
          </div>
        </aside>

        <!-- ПРАВО: редактор + предпросмотр -->
        <section class="docs-editor">
          <div v-if="!selectedSlug" class="docs-editor__empty">
            ← выбери метод в списке слева, чтобы редактировать его документацию
          </div>
          <template v-else>
            <div class="docs-editor__head">
              <div>
                <div class="docs-editor__title">
                  {{ selectedApi?.name }}
                  <code class="docs-editor__slug">{{ selectedSlug }}</code>
                </div>
                <div class="docs-editor__path">
                  → публикуется на <a :href="`/docs/${selectedSlug}`" target="_blank"><code>/docs/{{ selectedSlug }}</code></a>
                </div>
              </div>
              <div class="docs-editor__actions">
                <span v-if="docDirty" class="adm__badge adm__badge--warn">есть несохранённые правки</span>
                <span v-else-if="docSavedAt" class="adm__saved">✓ {{ docSavedAt }}</span>
                <button class="btn btn--primary" :disabled="savingDoc || !docDirty" @click="saveDoc">
                  <UIcon name="i-lucide-save" class="adm-btn-icon" />
                  {{ savingDoc ? 'Сохранение…' : 'Сохранить markdown' }}
                </button>
              </div>
            </div>

            <div class="docs-editor__snippets">
              <span>Вставить:</span>
              <button v-for="s in snippets" :key="s.label" class="adm-chip" @click="insertAtCursor(s.md)">
                {{ s.label }}
              </button>
            </div>

            <div class="docs-editor__grid">
              <div class="doc-editor">
                <div class="doc-editor__label">Markdown (редактирование)</div>
                <textarea v-model="docMarkdown" class="doc-editor__textarea" spellcheck="false"
                          placeholder="# Обзор..."></textarea>
              </div>
              <div class="doc-editor">
                <div class="doc-editor__label">Предпросмотр (как увидит пользователь)</div>
                <div class="doc-editor__preview doc-body__left" v-html="docPreviewHtml"></div>
              </div>
            </div>

            <div v-if="selectedDraftItem" class="doc-editor" style="margin-top:24px">
              <div class="doc-editor__label">
                JSON-пример ответа (рендерится в сайдбаре страницы /docs/{{ selectedSlug }} внутри <code>data</code>)
              </div>
              <textarea v-model="selectedDraftItem.responseExample" class="doc-editor__textarea"
                        spellcheck="false" style="min-height:160px; font-family: ui-monospace, monospace;"
                        placeholder='{"plate": "A000AA77", "vin": "XXXXXX..."}'></textarea>
              <p style="color: var(--text-3); font-size: 12px; margin-top:6px">
                Сохраняется при нажатии «💾 Сохранить каталог» на вкладке «Структура каталога».
              </p>
            </div>
          </template>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.adm { padding: 32px 0 80px; }
.adm__top { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 20px; }
.adm__h1 { font-size: 26px; font-weight: 700; margin-bottom: 6px; }
.adm__hint { color: var(--text-2); font-size: 14px; max-width: 720px; }
.adm__hint code { background: var(--bg-3); padding: 1px 6px; border-radius: 4px; color: var(--accent-2); font-size: 13px; }
.adm__actions { display: flex; gap: 12px; align-items: center; }
.adm__badge { padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; }
.adm__badge--err { background: rgba(248, 113, 113, 0.15); color: var(--red); }
.adm__badge--warn { background: rgba(251, 191, 36, 0.15); color: var(--yellow); }
.adm__saved { color: var(--green); font-size: 13px; }

.adm__tabs {
    display: flex;
    gap: 2px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 24px;
}
.adm-tab {
    background: none;
    border: none;
    padding: 12px 20px;
    color: var(--text-2);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    transition: all 0.2s;
}
.adm-tab:hover { color: var(--text); }
.adm-tab.active {
    color: var(--text);
    border-bottom-color: var(--accent);
}

.adm__pane { display: flex; flex-direction: column; gap: 16px; }
.adm__pane-head { display: flex; align-items: center; gap: 16px; }

.adm-card {
    padding: 14px 18px;
    border-radius: 10px;
    font-size: 14px;
    line-height: 1.55;
}
.adm-card--info {
    background: rgba(124, 92, 255, 0.08);
    border: 1px solid rgba(124, 92, 255, 0.25);
    color: var(--text);
}
.adm-card code { background: var(--bg-3); padding: 1px 6px; border-radius: 4px; color: var(--accent-2); font-size: 13px; }

/* Group */
.adm-group {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
}
.adm-group__head {
    display: flex; align-items: center; gap: 8px;
    padding: 10px 14px;
    background: var(--bg-2);
    border-bottom: 1px solid var(--border);
}
.adm-group__body { padding: 12px 14px; }
.adm-empty { color: var(--text-3); font-size: 13px; padding: 6px 0; }
.adm-count {
    font-size: 12px;
    color: var(--text-3);
    padding: 2px 8px;
    background: var(--bg-3);
    border-radius: 100px;
    white-space: nowrap;
}

/* Inputs */
.adm-inp {
    background: var(--bg-3);
    border: 1px solid var(--border);
    color: var(--text);
    padding: 7px 10px;
    border-radius: 6px;
    font: inherit;
    font-size: 13px;
    width: 100%;
    transition: border-color 0.15s;
}
.adm-inp:focus { outline: none; border-color: var(--accent); }
.adm-inp--icon { width: 160px; text-align: left; }
.adm-inp--title { flex: 1; font-weight: 600; }
.adm-inp--s { max-width: 110px; }
.adm-inp__preview-icon { width: 22px; height: 22px; object-fit: contain; border-radius: 4px; }

.adm-icon-btn {
    background: var(--bg-3);
    border: 1px solid var(--border);
    color: var(--text-2);
    padding: 4px 10px;
    border-radius: 6px;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.15s;
}
.adm-icon-btn:hover { color: var(--text); border-color: var(--border-hover); }
.adm-icon-btn--danger:hover { color: var(--red); border-color: var(--red); }
.adm-row-actions { display: inline-flex; gap: 4px; justify-content: flex-end; }

.adm-table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 10px; }
.adm-table th {
    text-align: left;
    padding: 6px 8px;
    color: var(--text-3);
    font-weight: 500;
    border-bottom: 1px solid var(--border);
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
}
.adm-table td { padding: 4px 4px; vertical-align: middle; border-bottom: 1px solid var(--border); }
.adm-table td code { background: var(--bg-3); padding: 2px 6px; border-radius: 4px; color: var(--accent-2); font-size: 12px; }

/* ================= DOCS TAB ================= */
.docs-grid {
    display: grid;
    grid-template-columns: 280px 1fr;
    gap: 20px;
    align-items: flex-start;
    min-height: 600px;
}
@media (max-width: 1024px) { .docs-grid { grid-template-columns: 1fr; } }

.docs-list {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 10px;
    position: sticky;
    top: 84px;
    max-height: calc(100vh - 120px);
    overflow-y: auto;
}
@media (max-width: 1024px) { .docs-list { position: static; } }
.docs-list__head {
    padding: 8px 10px 12px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
    border-bottom: 1px solid var(--border);
    margin-bottom: 6px;
}
.docs-list__group {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-3);
    padding: 12px 10px 6px;
    display: flex; align-items: center; gap: 6px;
}
.docs-list__icon-img { width: 14px; height: 14px; object-fit: contain; }
.docs-list__item {
    display: flex; flex-direction: column; align-items: flex-start;
    gap: 2px;
    padding: 8px 10px;
    background: none;
    border: none;
    color: var(--text-2);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    border-radius: 6px;
    width: 100%;
    text-align: left;
    transition: background 0.15s;
}
.docs-list__item:hover { background: var(--bg-3); color: var(--text); }
.docs-list__item.active { background: rgba(124, 92, 255, 0.12); color: var(--text); }
.docs-list__name { font-weight: 500; }
.docs-list__slug { font-size: 11px; color: var(--text-3); font-family: 'JetBrains Mono', Menlo, monospace; }

.docs-editor {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 18px;
    display: flex; flex-direction: column; gap: 14px;
}
.docs-editor__empty { color: var(--text-3); padding: 40px 16px; text-align: center; font-size: 14px; }
.docs-editor__head {
    display: flex; justify-content: space-between; align-items: flex-start; gap: 16px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--border);
}
.docs-editor__title { font-size: 18px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
.docs-editor__slug {
    font-size: 12px; color: var(--accent-2); background: var(--bg-3);
    padding: 2px 8px; border-radius: 4px; font-family: 'JetBrains Mono', Menlo, monospace;
}
.docs-editor__path { font-size: 12px; color: var(--text-3); margin-top: 4px; }
.docs-editor__path a { color: var(--accent-2); }
.docs-editor__actions { display: flex; gap: 10px; align-items: center; }

.docs-editor__snippets {
    display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
    font-size: 12px; color: var(--text-3);
}
.adm-chip {
    padding: 4px 10px;
    background: var(--bg-3);
    border: 1px solid var(--border);
    border-radius: 100px;
    color: var(--text-2);
    font-size: 12px;
    cursor: pointer;
    font: inherit;
    transition: all 0.15s;
}
.adm-chip:hover { color: var(--text); border-color: var(--accent); }

.docs-editor__grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    min-height: 500px;
}
@media (max-width: 900px) { .docs-editor__grid { grid-template-columns: 1fr; } }

.doc-editor { display: flex; flex-direction: column; gap: 6px; min-height: 0; }
.doc-editor__label {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--text-3);
    font-weight: 600;
}
.doc-editor__textarea {
    flex: 1;
    min-height: 500px;
    background: var(--bg-3);
    border: 1px solid var(--border);
    border-radius: 8px;
    color: var(--text);
    padding: 12px 14px;
    font-family: 'JetBrains Mono', Menlo, monospace;
    font-size: 13px;
    line-height: 1.6;
    resize: vertical;
}
.doc-editor__textarea:focus { outline: none; border-color: var(--accent); }

.doc-editor__preview {
    flex: 1;
    min-height: 500px;
    background: var(--bg-3);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 14px 18px;
    overflow-y: auto;
    font-size: 14px;
}
</style>
