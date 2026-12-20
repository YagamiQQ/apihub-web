<script setup lang="ts">
type Row = { year: number; source?: string; revenue?: number | null; profit?: number | null; expenses?: number | null; debt?: number | null }
const props = defineProps<{ years: Row[] }>()
const metrics = [
  { key: 'revenue', name: 'Выручка', color: '#758aff' },
  { key: 'profit', name: 'Прибыль', color: '#30e1b4' },
  { key: 'expenses', name: 'Расходы', color: '#ffb65c' },
  { key: 'debt', name: 'Долги', color: '#ff799b' },
] as const
const rows = computed(() => props.years.filter(r => Number.isInteger(r.year) && r.year >= 1000 && r.year <= 9999).sort((a,b) => a.year-b.year))
const available = computed(() => metrics.filter(m => rows.value.some(r => Number.isFinite(r[m.key]))))
const hidden = ref<string[]>([])
const active = computed(() => available.value.filter(m => !hidden.value.includes(m.key)))
const picked = ref<number>()
const recent = ref(false)
const start = computed(() => recent.value ? Math.max(rows.value.length-3,0) : 0)
const periods = computed(() => {
  const list = rows.value.slice(start.value)
  return list.map((r,i) => ({ ...r, missing: i > 0 && list[i-1].year < r.year-1 }))
})
const current = computed(() => periods.value.find(r => r.year === picked.value) ?? periods.value.at(-1))
const previous = computed(() => rows.value.find(r => r.year === (current.value?.year ?? 0)-1))
const scale = computed(() => {
  const values = periods.value.flatMap(r => active.value.map(m => r[m.key] ?? 0))
  const hi = Math.max(0,...values), lo = Math.min(0,...values)
  const raw = (hi-lo || 1)/4
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = ([1,2,2.5,5,10].find(n => n*power >= raw) ?? 10) * power
  const max = Math.ceil(hi/step)*step || (lo ? 0 : 1)
  const min = Math.floor(lo/step)*step
  return { max, min, ticks: Array.from({length: Math.round((max-min)/step)+1}, (_,i) => max-i*step) }
})
function y(value: number) {
  const { max,min } = scale.value
  return 100*(max-value)/(max-min)
}
const money = new Intl.NumberFormat('ru-RU',{ maximumFractionDigits: 2 })
const compact = new Intl.NumberFormat('ru-RU',{ notation:'compact',maximumFractionDigits:1 })
function amount(v: number | null | undefined, full = false) {
  return v == null ? '—' : `${(full ? money : compact).format(v)} ₽`
}
function change(key: typeof metrics[number]['key']) {
  if (current.value?.source !== previous.value?.source) return ''
  const a = current.value?.[key], b = previous.value?.[key]
  if (a == null || !b) return ''
  return ((a-b)/Math.abs(b)).toLocaleString('ru-RU',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'})
}
function metricName(metric: typeof metrics[number], row?: Row) {
  if (row?.source !== 'revexp') return metric.name
  if (metric.key === 'revenue') return 'Доходы'
  if (metric.key === 'profit') return 'Расчётная разница'
  return metric.name
}
function toggle(key: string) {
  if (hidden.value.includes(key)) hidden.value = hidden.value.filter(k => k !== key)
  else if (active.value.length > 1) hidden.value.push(key)
}
function move(event: KeyboardEvent, index: number) {
  const buttons = (event.currentTarget as HTMLElement).parentElement!.querySelectorAll('button')
  const next = ({ArrowRight:index+1,ArrowLeft:index-1,Home:0,End:buttons.length-1} as Record<string,number>)[event.key]
  if (next == null) return
  event.preventDefault()
  buttons[Math.max(0, Math.min(next,buttons.length-1))].focus()
}
</script>

<template>
  <section v-if="current && available.length" class="compare" aria-label="Сравнение финансов по годам" @keydown.esc="picked = undefined">
    <header>
      <h2>Финансы <span>{{ current.year }}</span></h2>
      <div v-if="rows.length > 3" class="range">
        <button :aria-pressed="!recent" @click="recent=false; picked=undefined">Все годы</button>
        <button :aria-pressed="recent" @click="recent=true; picked=undefined">Последние 3</button>
      </div>
    </header>
    <div class="series">
      <button v-for="m in available" :key="m.key" :style="{ '--series':m.color }"
        :aria-pressed="!hidden.includes(m.key)" :aria-disabled="active.length===1 && active[0].key===m.key"
        @click="toggle(m.key)">
        <span><i />{{ metricName(m, current) }}</span>
        <strong>{{ amount(current[m.key]) }}</strong>
        <small v-if="change(m.key)">{{ change(m.key) }} к {{ current.year-1 }}</small>
      </button>
    </div>
    <div class="plot" @mouseleave="picked=undefined">
      <div v-for="t in scale.ticks" :key="t" class="tick" :class="{zero:!t}" :style="{top:y(t)+'%'}">
        <span>{{ compact.format(t) }}</span>
      </div>
      <div class="years">
        <button v-for="(r,index) in periods" :key="r.year" class="period" :class="{chosen:r.year===picked, gap:r.missing}"
          :aria-label="[r.year,...active.map(m=>`${metricName(m, r)} ${amount(r[m.key],true)}`)].join(', ')"
          @keydown="move($event,index)" @focus="picked=r.year" @blur="picked=undefined" @mouseenter="picked=r.year" @click="picked=r.year">
          <svg width="100%" height="100%" aria-hidden="true">
            <template v-for="(m,j) in active" :key="m.key">
              <rect v-if="r[m.key]!=null" :x="`${13+j*76/active.length}%`" :width="`${68/active.length}%`"
                :y="`${Math.min(y(0),y(r[m.key] ?? 0))}%`" :height="`${Math.abs(y(r[m.key] ?? 0)-y(0))}%`"
                :fill="m.color" rx="3" :style="{animationDelay:`${index*38}ms`}" />
            </template>
          </svg>
          <span v-if="periods.length<=8 || index%Math.ceil(periods.length/7)===0">{{ r.year }}</span>
        </button>
      </div>
      <div v-if="picked != null" class="details" :class="{right:periods.findIndex(r=>r.year===picked)<periods.length/2}">
        <b>{{ current.year }}</b>
        <div v-for="m in active" :key="m.key"><span>{{ metricName(m, current) }}</span> {{ amount(current[m.key],true) }}</div>
      </div>
    </div>
    <footer><span>{{ periods.some(r=>r.missing) ? 'Пунктир между годами — пропуск отчётности' : 'Выберите год для точных сумм' }}</span><slot /></footer>
  </section>
</template>

<style scoped>
.compare { container-type:inline-size; min-width:0; background:#141e3b; color:white; padding:clamp(16px,2vw,28px); border-radius:22px; font: 400 14px/1.35 var(--font-sans); font-variant-numeric:tabular-nums; }
header,footer,.details div { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap }
h2 { font:500 22px/1.2 Rubik,sans-serif; color:white; margin:0 }
h2 span,footer,small { color:#b9c9e7 }
button { cursor:pointer; color:inherit; border:0; background:none; padding:0 }
button:focus-visible { outline:2px solid white; outline-offset:2px }
.range { background:#283555; padding:3px; border-radius:12px }
.range button { min-height:44px; padding:0 12px; font-size:13px; border-radius:9px }
.range [aria-pressed=true] { background:white;color:#141e3b }
.series { display:flex; gap:12px; margin:22px 0 32px; flex-wrap:wrap }
.series button { text-align:left; flex:1 1 98px; transition:transform .18s }
.series button:hover { transform:translateY(-2px) }
.series span { display:flex; align-items:center; gap:7px; color:#e1e9fa }
i { width:11px; height:11px; border-radius:3px; background:var(--series) }
[aria-pressed=false] i { background:none; border:1px solid var(--series) }
.series [aria-pressed=false] span { text-decoration:line-through }
strong,small { display:block }
strong { font:500 clamp(18px,4cqw,29px)/1.4 Rubik,sans-serif; letter-spacing:-.04em }
small { font-size:12px }
.plot { position:relative; height:clamp(164px,32cqw,310px); margin:0 0 42px 62px }
.tick { position:absolute; width:100%; border-top:1px dashed #354363 }
.tick.zero { border-top:1px solid #8190ac }
.tick span { position:absolute; right:calc(100% + 6px); white-space:nowrap; transform:translateY(-55%); color:#c1cde3; font-size:12px }
.years { display:flex; height:100% }
.period { position:relative; min-width:0; flex:1; height:100%; border-radius:6px; transition:background .15s }
.period.chosen { background:#ffffff16 }
.period.gap { border-left:1px dashed #fbc472 }
.period svg { max-width:110px; margin:auto; display:block }
.period span { position:absolute; top:calc(100% + 9px); left:50%; transform:translateX(-50%); font-size:13px; color:#e4ebff }
.details { position:absolute; top:4px; left:0; padding:12px; border-radius:12px; color:#141e3b; background:white; pointer-events:none; font-weight:600; box-shadow:0 5px 16px #09102838; font-size:13px }
.details.right { left:auto; right:0 }
.details div { margin-top:5px }
.details span { font-weight:400 }
footer { font-size:13px }
@container (max-width:480px) {
  .series { gap:8px }
  .series button { flex-basis:78px }
  .series span,small { font-size:12px }
  .period span { font-size:11px }
  .plot { margin-left:51px }
  .tick span { font-size:10px }
  .details { top:auto;bottom:100%;font-size:12px }
}
@media(prefers-reduced-motion:no-preference) {
  rect { transform-box:fill-box; transform-origin:bottom; animation:grow .48s cubic-bezier(.2,.8,.2,1) backwards }
  @keyframes grow { from { transform:scaleY(0) } }
}
</style>
