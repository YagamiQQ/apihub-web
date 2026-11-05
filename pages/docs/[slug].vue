<script setup lang="ts">
import MarkdownIt from 'markdown-it'
import type { CatalogItem } from '~/composables/useCatalog'

interface ApiDoc extends CatalogItem {
  group: { id: string; title: string; icon: string }
  doc: string
}

const route = useRoute()
const slug = computed(() => route.params.slug as string)

const { data: api, error } = await useFetch<ApiDoc>(() => `/content/catalog/${slug.value}`, {
  key: () => `api-doc-${slug.value}`,
})

const md = new MarkdownIt({ html: false, linkify: true, breaks: false })

const docHtml = computed(() => (api.value?.doc ? md.render(api.value.doc) : ''))

const parsedResponseData = computed(() => {
  const raw = api.value?.responseExample?.trim()
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
})

// ==================== TYPE GENERATION ====================
// Собираем уникальные object-шейпы и печатаем их как классы/интерфейсы под язык.

type Shape = { kind: 'object'; fields: Array<[string, TypeRef]>; name: string }
              | { kind: 'array'; item: TypeRef }
              | { kind: 'scalar'; t: 'string' | 'integer' | 'number' | 'boolean' | 'null' | 'any' }
type TypeRef = Shape

const PY_RESERVED = new Set(['from','class','return','def','import','global','lambda','pass','raise','yield','try','except','finally','while','for','if','else','elif','not','and','or','is','in','as','with','async','await','True','False','None'])
const JAVA_RESERVED = new Set(['abstract','assert','boolean','break','byte','case','catch','char','class','const','continue','default','do','double','else','enum','extends','final','finally','float','for','goto','if','implements','import','instanceof','int','interface','long','native','new','package','private','protected','public','return','short','static','strictfp','super','switch','synchronized','this','throw','throws','transient','try','void','volatile','while','record','var'])

function snake2pascal(s: string): string {
  return s.replace(/(^|[_-])(\w)/g, (_, __, c) => c.toUpperCase())
}
function snake2camel(s: string): string {
  const p = snake2pascal(s); return p.charAt(0).toLowerCase() + p.slice(1)
}
function safePy(name: string): string { return PY_RESERVED.has(name) ? name + '_' : name }
function safeJava(name: string): string { const c = snake2camel(name); return JAVA_RESERVED.has(c) ? c + '_' : c }
function scalarOf(v: any): TypeRef {
  if (v === null) return { kind: 'scalar', t: 'null' }
  if (typeof v === 'boolean') return { kind: 'scalar', t: 'boolean' }
  if (typeof v === 'number') return { kind: 'scalar', t: Number.isInteger(v) ? 'integer' : 'number' }
  if (typeof v === 'string') return { kind: 'scalar', t: 'string' }
  return { kind: 'scalar', t: 'any' }
}

// Дедуп по сигнатуре (набор имён полей).
function analyze(root: any, rootName: string) {
  const shapes = new Map<string, Shape & { kind: 'object' }>()

  function walk(v: any, hint: string): TypeRef {
    if (v === null || typeof v !== 'object') return scalarOf(v)
    if (Array.isArray(v)) {
      const item: TypeRef = v.length > 0
        ? walk(v[0], hint.replace(/s$/, ''))
        : { kind: 'scalar', t: 'any' }
      return { kind: 'array', item }
    }
    const fields: Array<[string, TypeRef]> = Object.entries(v).map(
      ([k, vv]) => [k, walk(vv, k)]
    )
    const sig = fields.map(([k]) => k).sort().join(',')
    let shape = shapes.get(sig)
    if (!shape) {
      shape = { kind: 'object', fields, name: snake2pascal(hint) || 'Object' }
      shapes.set(sig, shape)
    }
    return shape
  }
  walk(root, rootName)
  return Array.from(shapes.values())
}

function tsType(t: TypeRef): string {
  if (t.kind === 'scalar') {
    const m: Record<string, string> = { string: 'string', integer: 'number', number: 'number', boolean: 'boolean', null: 'null', any: 'unknown' }
    return m[t.t] || 'unknown'
  }
  if (t.kind === 'array') return tsType(t.item) + '[]'
  return t.name
}
function pyType(t: TypeRef): string {
  if (t.kind === 'scalar') {
    const m: Record<string, string> = { string: 'str', integer: 'int', number: 'float', boolean: 'bool', null: 'None', any: 'Any' }
    return m[t.t] || 'Any'
  }
  if (t.kind === 'array') return `List[${pyType(t.item)}]`
  return t.name
}
function javaType(t: TypeRef): string {
  if (t.kind === 'scalar') {
    const m: Record<string, string> = { string: 'String', integer: 'long', number: 'double', boolean: 'boolean', null: 'Object', any: 'Object' }
    return m[t.t] || 'Object'
  }
  if (t.kind === 'array') return `List<${javaTypeBoxed(t.item)}>`
  return t.name
}
function javaTypeBoxed(t: TypeRef): string {
  if (t.kind === 'scalar') {
    const m: Record<string, string> = { string: 'String', integer: 'Long', number: 'Double', boolean: 'Boolean', null: 'Object', any: 'Object' }
    return m[t.t] || 'Object'
  }
  return javaType(t)
}
function phpType(t: TypeRef): string {
  if (t.kind === 'scalar') {
    const m: Record<string, string> = { string: 'string', integer: 'int', number: 'float', boolean: 'bool', null: 'null', any: 'mixed' }
    return m[t.t] || 'mixed'
  }
  if (t.kind === 'array') return 'array'
  return t.name
}

function emit(shapes: Array<Shape & { kind: 'object' }>, lang: string): string {
  if (shapes.length === 0) return ''
  if (lang === 'js') {
    return shapes.map(s =>
      `interface ${s.name} {\n${s.fields.map(([k, t]) => `  ${k}: ${tsType(t)};`).join('\n')}\n}`
    ).join('\n\n')
  }
  if (lang === 'python') {
    return `from dataclasses import dataclass\nfrom typing import List, Any\n\n` +
      shapes.map(s =>
        `@dataclass\nclass ${s.name}:\n${s.fields.map(([k, t]) => `    ${safePy(k)}: ${pyType(t)}`).join('\n')}`
      ).join('\n\n')
  }
  if (lang === 'java') {
    return shapes.map(s =>
      `public record ${s.name}(\n${s.fields.map(([k, t]) => `    ${javaType(t)} ${safeJava(k)}`).join(',\n')}\n) {}`
    ).join('\n\n')
  }
  if (lang === 'php') {
    return shapes.map(s =>
      `class ${s.name} {\n${s.fields.map(([k, t]) => `    public ${phpType(t)} $${snake2camel(k)};`).join('\n')}\n}`
    ).join('\n\n')
  }
  return ''
}

const requestCost = computed(() => api.value?.price ? api.value.price.replace(' ₽', '') : '0.00')

// Блок «Ответ» — всегда JSON (полный envelope).
const responseSample = computed(() => {
  const data = parsedResponseData.value
  const inner = data && typeof data === 'object'
    ? JSON.stringify(data, null, 2).replace(/\n/g, '\n  ')
    : '{ ... }'
  return `{\n  "success": true,\n  "requestCost": ${requestCost.value},\n  "data": ${inner}\n}`
})

// Блок «Модели ответа» — типы/классы под каждый язык.
type TypeLang = 'ts' | 'python' | 'php' | 'java'
const typeLangs: Array<{ key: TypeLang; label: string }> = [
  { key: 'ts', label: 'TypeScript' },
  { key: 'python', label: 'Python' },
  { key: 'php', label: 'PHP' },
  { key: 'java', label: 'Java' },
]
const activeTypeLang = ref<TypeLang>('ts')

const classesSample = computed(() => {
  const data = parsedResponseData.value
  if (!data || typeof data !== 'object') {
    return '// Добавь JSON-пример ответа в админке,\n// и тут появятся классы под каждый язык.'
  }
  const shapes = analyze(data, 'Response')
  const langMap: Record<TypeLang, string> = { ts: 'js', python: 'python', php: 'php', java: 'java' }
  return emit(shapes, langMap[activeTypeLang.value]) || '(нет типов)'
})

function isImageIcon(icon?: string): boolean {
  if (!icon) return false
  return /^https?:\/\//.test(icon) || /\.(svg|png|jpe?g|webp|gif)$/i.test(icon)
}

type CodeLang = 'curl' | 'python' | 'js' | 'php' | 'java'
const activeLang = ref<CodeLang>('curl')
const langs: CodeLang[] = ['curl', 'python', 'js', 'php', 'java']

const endpointUrl = computed(() => {
  const ep = api.value?.endpoint || ''
  const path = ep.replace(/^GET\s+/i, '').replace(/\{vin\}/g, 'XTA21099...').replace(/=\s*$/, '=XTA21099...')
  return `https://api.apihub.ru${path.startsWith('/') ? '' : '/'}${path}`
})

useHead(() => ({
  title: api.value ? `${api.value.name} — API Hub` : 'Документация API',
  meta: [
    { name: 'description', content: api.value?.desc || 'JSON API для проверки авто, ОСАГО, залогов и штрафов' },
  ],
}))
</script>

<template>
  <div class="doc-page">
    <div v-if="error" class="container" style="padding:80px 0">
      <h1>API не найден</h1>
      <p><NuxtLink to="/">На главную</NuxtLink></p>
    </div>

    <template v-else-if="api">
      <!-- ==================== HEADER ==================== -->
      <section class="doc-hero">
        <div class="container">
          <div class="doc-hero__breadcrumbs">
            <NuxtLink to="/">Главная</NuxtLink>
            <span>/</span>
            <span class="doc-hero__group">
              <img v-if="isImageIcon(api.group.icon)" :src="api.group.icon" class="doc-hero__group-icon" :alt="api.group.title" />
              <span v-else>{{ api.group.icon }}</span>
              {{ api.group.title }}
            </span>
            <span>/</span>
            <span class="doc-hero__current">{{ api.name }}</span>
          </div>
          <div class="doc-hero__head">
            <span class="catalog-menu__logo" :class="['logo-' + api.logoClass]">{{ api.logo }}</span>
            <div>
              <h1 class="doc-hero__title">{{ api.name }}</h1>
              <p class="doc-hero__desc">{{ api.desc }}</p>
            </div>
            <div class="doc-hero__price">
              <div class="doc-hero__price-value">{{ api.price }}</div>
              <div class="doc-hero__price-label">за запрос</div>
            </div>
          </div>
          <div class="doc-hero__endpoint">
            <span class="doc-hero__method">GET</span>
            <code>{{ api.endpoint.replace(/^GET\s+/i, '') }}</code>
          </div>
        </div>
      </section>

      <!-- ==================== TWO-COLUMN CONTENT (DaData style) ==================== -->
      <section class="doc-body">
        <div class="container doc-body__grid">
          <!-- LEFT: описание -->
          <article class="doc-body__left" v-html="docHtml"></article>

          <!-- RIGHT: примеры кода и ответа -->
          <aside class="doc-body__right">
            <div class="doc-code">
              <div class="doc-code__head">
                <span class="doc-code__label">Запрос</span>
                <div class="doc-code__tabs">
                  <button v-for="l in langs" :key="l"
                          class="tab" :class="{ active: activeLang === l }"
                          @click="activeLang = l">{{ l }}</button>
                </div>
              </div>
              <pre v-if="activeLang === 'curl'" class="code"><code>curl -H "X-API-Key: sk-..." \
     "{{ endpointUrl }}"</code></pre>
              <pre v-else-if="activeLang === 'python'" class="code"><code>import requests

r = requests.get(
    "{{ endpointUrl }}",
    headers={"X-API-Key": "sk-..."},
)
print(r.json())</code></pre>
              <pre v-else-if="activeLang === 'js'" class="code"><code>const res = await fetch(
  "{{ endpointUrl }}",
  {{ '{' }} headers: {{ '{' }} "X-API-Key": "sk-..." {{ '}' }} {{ '}' }}
);
const data = await res.json();</code></pre>
              <pre v-else-if="activeLang === 'php'" class="code"><code>$ch = curl_init("{{ endpointUrl }}");
curl_setopt($ch, CURLOPT_HTTPHEADER, ["X-API-Key: sk-..."]);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
$data = json_decode(curl_exec($ch), true);</code></pre>
              <pre v-else-if="activeLang === 'java'" class="code"><code>var client = HttpClient.newHttpClient();
var req = HttpRequest.newBuilder()
    .uri(URI.create("{{ endpointUrl }}"))
    .header("X-API-Key", "sk-...")
    .build();
var res = client.send(req, BodyHandlers.ofString());</code></pre>
            </div>

            <div class="doc-code doc-code--response">
              <div class="doc-code__head">
                <span class="doc-code__label">Ответ</span>
                <span class="doc-code__status">200 OK</span>
              </div>
              <pre class="code"><code>{{ responseSample }}</code></pre>
            </div>

            <div class="doc-code">
              <div class="doc-code__head">
                <span class="doc-code__label">Модели</span>
                <div class="doc-code__tabs">
                  <button v-for="l in typeLangs" :key="l.key"
                          class="tab" :class="{ active: activeTypeLang === l.key }"
                          @click="activeTypeLang = l.key">{{ l.label }}</button>
                </div>
              </div>
              <pre class="code"><code>{{ classesSample }}</code></pre>
            </div>
          </aside>
        </div>
      </section>
    </template>

    <div v-else class="container" style="padding:80px 0">
      <p style="color: var(--text-2)">Загрузка…</p>
    </div>
  </div>
</template>

<style>
/* ===== PAGE LAYOUT ===== */
.doc-page { min-height: 100vh; background: var(--bg); }

/* ===== HERO ===== */
.doc-hero {
  background: linear-gradient(135deg, var(--brand-bg) 0%, #f0f9ff 100%);
  border-bottom: 1px solid var(--border);
  padding: 32px 0 28px;
}
.doc-hero__breadcrumbs {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-2);
  margin-bottom: 20px;
}
.doc-hero__breadcrumbs a { color: var(--accent); text-decoration: none; }
.doc-hero__breadcrumbs a:hover { text-decoration: underline; }
.doc-hero__group { display: flex; align-items: center; gap: 4px; }
.doc-hero__group-icon { width: 16px; height: 16px; object-fit: contain; }
.doc-hero__current { color: var(--text); font-weight: 500; }

.doc-hero__head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
}
.doc-hero__head .catalog-menu__logo { flex-shrink: 0; }
.doc-hero__head > div { flex: 1; min-width: 0; }
.doc-hero__title { font-size: 26px; font-weight: 700; color: var(--text); margin: 0 0 4px; }
.doc-hero__desc { font-size: 15px; color: var(--text-2); margin: 0; }

.doc-hero__price {
  flex-shrink: 0;
  text-align: right;
  background: white;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 10px 16px;
  box-shadow: var(--shadow-xs);
}
.doc-hero__price-value { font-size: 20px; font-weight: 700; color: var(--accent); }
.doc-hero__price-label { font-size: 12px; color: var(--text-2); margin-top: 2px; }

.doc-hero__endpoint {
  display: flex;
  align-items: center;
  gap: 10px;
  background: white;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 10px 16px;
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--text);
  box-shadow: var(--shadow-xs);
}
.doc-hero__method {
  background: var(--brand);
  color: white;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  padding: 2px 8px;
  border-radius: 4px;
  flex-shrink: 0;
}

/* ===== BODY ===== */
.doc-body { padding: 40px 0 80px; }
.doc-body__grid {
  display: grid;
  grid-template-columns: 1fr 480px;
  gap: 40px;
  align-items: start;
}
@media (max-width: 960px) {
  .doc-body__grid { grid-template-columns: 1fr; }
}

/* ===== MARKDOWN ===== */
.doc-body__left h1 { font-size: 26px; font-weight: 700; margin: 32px 0 16px; }
.doc-body__left h1:first-child { margin-top: 0; }
.doc-body__left h2 { font-size: 20px; font-weight: 600; margin: 28px 0 12px; padding-bottom: 8px; border-bottom: 1px solid var(--border); }
.doc-body__left h3 { font-size: 16px; font-weight: 600; margin: 20px 0 10px; }
.doc-body__left p { color: var(--text-2); margin-bottom: 12px; }
.doc-body__left ul, .doc-body__left ol { margin: 10px 0 14px 20px; color: var(--text-2); }
.doc-body__left li { margin-bottom: 6px; }
.doc-body__left table { width: 100%; border-collapse: collapse; margin: 12px 0 20px; font-size: 14px; }
.doc-body__left th, .doc-body__left td { padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--border); }
.doc-body__left th { color: var(--text); font-weight: 600; background: var(--bg-subtle); }
.doc-body__left td { color: var(--text-2); }
.doc-body__left td code { background: var(--bg-muted); padding: 2px 6px; border-radius: 4px; color: var(--accent); font-size: 13px; }
.doc-body__left pre {
  background: var(--bg-muted);
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--border);
  overflow-x: auto;
  font-size: 13px;
  margin: 12px 0 16px;
}
.doc-body__left code { font-family: 'JetBrains Mono', Menlo, monospace; }

/* ===== CODE BLOCKS (right column) ===== */
.doc-body__right { display: flex; flex-direction: column; gap: 16px; position: sticky; top: 20px; }

.doc-code {
  background: #0f172a;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--shadow-md);
}
.doc-code__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  background: rgba(255,255,255,0.04);
}
.doc-code__label {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255,255,255,0.5);
}
.doc-code__tabs { display: flex; gap: 4px; }
.tab {
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  color: rgba(255,255,255,0.45);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.tab:hover { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.75); }
.tab.active { background: rgba(255,255,255,0.12); color: white; }
.doc-code__status {
  font-size: 12px;
  font-weight: 600;
  color: #34d399;
  background: rgba(52,211,153,0.1);
  padding: 3px 8px;
  border-radius: 5px;
}
.code {
  display: block;
  padding: 16px;
  margin: 0;
  font-family: 'JetBrains Mono', Menlo, monospace;
  font-size: 12.5px;
  line-height: 1.6;
  color: #e2e8f0;
  overflow-x: auto;
  white-space: pre;
}
</style>
