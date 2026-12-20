<script setup lang="ts">
const fields = [
  { key: 'orgName', label: 'Наименование организации', max: 300, type: 'text' },
  { key: 'inn', label: 'ИНН', max: 12, type: 'text' },
  { key: 'kpp', label: 'КПП', max: 9, type: 'text' },
  { key: 'contact', label: 'Контактное лицо', max: 200, type: 'text' },
  { key: 'phone', label: 'Телефон', max: 24, type: 'tel' },
  { key: 'email', label: 'Электронная почта', max: 200, type: 'email' },
  { key: 'address', label: 'Адрес', max: 500, type: 'text' },
] as const
type Field = typeof fields[number]['key']
type Requisites = Record<Field, string>
const emit = defineEmits<{ ready: [value: boolean] }>()
const { api } = useApi()
const { accessToken } = useAuth()
const url = '/api/v1/account/billing-profile'
const form = reactive<Requisites>({ orgName: '', inn: '', kpp: '', contact: '', phone: '', email: '', address: '' })
const errors = ref<Partial<Requisites>>({})
const state = ref<'loading' | 'error' | 'ready' | 'saving'>('loading')
const message = ref('')
const root = ref<HTMLFormElement>()
let version = 0

function populate(values?: Requisites) {
  for (const { key } of fields) form[key] = values?.[key] ?? ''
}
async function load() {
  const seq = ++version
  populate()
  errors.value = {}
  message.value = ''
  emit('ready', false)
  state.value = 'loading'
  if (!accessToken.value) return
  try {
    const data = await api<{ configured: boolean; requisites?: Requisites }>(url, { cache: 'no-store' })
    if (seq !== version) return
    if (typeof data.configured !== 'boolean' || (data.configured && !data.requisites)) throw new Error()
    if (data.configured) populate(data.requisites)
    state.value = 'ready'
    emit('ready', data.configured)
  } catch {
    if (seq === version) state.value = 'error'
  }
}
function validInn(value: string) {
  const matches = (weights: number[]) =>
    weights.reduce((sum, weight, i) => sum + weight * Number(value[i]), 0) % 11 % 10 === Number(value[weights.length])
  if (/^\d{10}$/.test(value)) return matches([2,4,10,3,5,9,4,6,8])
  return /^\d{12}$/.test(value) && matches([7,2,4,10,3,5,9,4,6,8]) && matches([3,7,2,4,10,3,5,9,4,6,8])
}
function validate() {
  const invalid: Partial<Requisites> = {}
  for (const { key, max } of fields) {
    form[key] = form[key].trim()
    if (!form[key] && key !== 'email') invalid[key] = 'Заполните поле'
    if (form[key].length > max) invalid[key] = `Максимум ${max} символов`
  }
  form.kpp = form.kpp.toUpperCase()
  if (!validInn(form.inn)) invalid.inn = 'Проверьте ИНН: 10 или 12 цифр и верная контрольная сумма'
  if (!/^\d{4}[0-9A-Z]{2}\d{3}$/.test(form.kpp)) invalid.kpp = 'Введите 4 цифры, 2 цифры или латинские буквы и 3 цифры'
  if (!/^[0-9+()\s-]{10,24}$/.test(form.phone) || !/^\d{10,15}$/.test(form.phone.replace(/\D/g, ''))) {
    invalid.phone = 'Телефон должен содержать 10–15 цифр'
  }
  if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) invalid.email = 'Проверьте адрес электронной почты'
  errors.value = invalid
  return !Object.keys(invalid).length
}
function focusInvalid() {
  nextTick(() => root.value?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus())
}
async function save() {
  if (state.value !== 'ready' || !accessToken.value) return
  if (!validate()) return focusInvalid()
  const seq = ++version
  state.value = 'saving'
  emit('ready', false)
  try {
    const result = await api<{ success: boolean; requisites: Requisites }>(url, { method: 'PUT', body: { ...form }, retry: 0 })
    if (seq !== version) return
    if (!result.success || !result.requisites) throw new Error()
    populate(result.requisites)
    message.value = 'Реквизиты сохранены'
    emit('ready', true)
  } catch (e: any) {
    if (seq !== version) return
    message.value = 'Не удалось сохранить реквизиты. Проверьте поля и повторите попытку.'
    if (e.data?.error?.code === 'BILLING_REQUISITES_INVALID') {
      for (const { key } of fields) {
        const detail = e.data.error.fields?.[key]
        if (typeof detail === 'string') errors.value[key] = detail
      }
    }
  } finally {
    if (seq === version) {
      state.value = 'ready'
      focusInvalid()
    }
  }
}
function edited(key: Field) {
  delete errors.value[key]
  message.value = ''
  emit('ready', false)
}
onMounted(load)
watch(accessToken, load, { flush: 'sync' })
onBeforeUnmount(() => { version++ })
</script>

<template>
  <section class="space-y-3">
    <h3 class="font-semibold">Платёжные реквизиты</h3>
    <p v-if="state === 'loading'" role="status">Загружаем реквизиты…</p>
    <div v-else-if="state === 'error'" role="alert">
      Не удалось загрузить реквизиты.
      <button class="btn btn--ghost" @click="load">Повторить</button>
    </div>
    <form v-else ref="root" novalidate autocomplete="off" class="space-y-4" @submit.prevent="save">
      <fieldset :disabled="state === 'saving'" class="grid min-w-0 gap-4 sm:grid-cols-2">
        <div v-for="field in fields" :key="field.key" class="min-w-0" :class="{ 'sm:col-span-2': field.key === 'address' }">
          <label :for="`billing-${field.key}`">{{ field.label }}{{ field.key === 'email' ? ' (необязательно)' : ' *' }}</label>
          <input :id="`billing-${field.key}`" v-model="form[field.key]" :type="field.type"
            :required="field.key !== 'email'" :maxlength="field.max" :inputmode="field.key === 'inn' ? 'numeric' : undefined"
            class="block mt-1 p-3 w-full rounded-lg border border-slate-400" :aria-invalid="!!errors[field.key]"
            :aria-describedby="errors[field.key] ? `error-${field.key}` : undefined" @input="edited(field.key)">
          <p v-if="errors[field.key]" :id="`error-${field.key}`" class="text-red-800 text-sm mt-1">{{ errors[field.key] }}</p>
        </div>
      </fieldset>
      <button class="btn btn--primary" :disabled="state === 'saving'">{{ state === 'saving' ? 'Сохраняем…' : 'Сохранить реквизиты' }}</button>
      <p role="status">{{ message }}</p>
    </form>
  </section>
</template>
