<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  defaultInn?: string
  defaultOgrn?: string
  endpoint?: string
  submitLabel?: string
}>(), {
  defaultInn: '',
  defaultOgrn: '',
  endpoint: '/api/v1/party/corrections',
  submitLabel: 'Отправить обращение',
})

const emit = defineEmits<{
  (e: 'submitted', correction: Record<string, any>): void
}>()

const FIELD_OPTIONS = [
  { value: 'shortName', label: 'Краткое наименование', max: 500 },
  { value: 'fullName', label: 'Полное наименование', max: 500 },
  { value: 'name', label: 'Наименование', max: 500 },
  { value: 'address', label: 'Адрес', max: 1000 },
  { value: 'status', label: 'Статус', max: 500 },
  { value: 'statusCode', label: 'Код статуса', max: 64 },
  { value: 'statusDate', label: 'Дата статуса', max: 32 },
  { value: 'kpp', label: 'КПП', max: 9 },
  { value: 'okved', label: 'ОКВЭД', max: 32 },
  { value: 'okvedText', label: 'Наименование вида деятельности', max: 500 },
  { value: 'inn', label: 'ИНН', max: 12 },
  { value: 'ogrn', label: 'ОГРН', max: 15 },
] as const

type FieldKey = 'inn' | 'ogrn' | 'field' | 'correctedValue' | 'basis' | 'legacyStorageKey'
const form = reactive({
  inn: props.defaultInn || '',
  ogrn: props.defaultOgrn || '',
  field: 'shortName',
  correctedValue: '',
  basis: '',
})
const errors = ref<Partial<Record<FieldKey, string>>>({})
const sending = ref(false)
const notice = ref('')
const lastKey = ref('')
const result = ref<Record<string, any> | null>(null)
const { api } = useApi()
const { expire, accessToken } = useAuth()

watch(() => props.defaultInn, value => { if (value && !form.inn) form.inn = value })
watch(() => props.defaultOgrn, value => { if (value && !form.ogrn) form.ogrn = value })

const selectedField = computed(() => FIELD_OPTIONS.find(option => option.value === form.field) || FIELD_OPTIONS[0])
const maxCorrected = computed(() => selectedField.value.max)

function digitCount(value: string): number {
  return value.replace(/\D/g, '').length
}

function validInn(value: string): boolean {
  const digits = value.replace(/\s/g, '')
  if (/^\d{10}$/.test(digits)) {
    return [2, 4, 10, 3, 5, 9, 4, 6, 8]
      .reduce((sum, weight, i) => sum + weight * Number(digits[i]), 0) % 11 % 10 === Number(digits[9])
  }
  if (!/^\d{12}$/.test(digits)) return false
  const first = [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]
    .reduce((sum, weight, i) => sum + weight * Number(digits[i]), 0) % 11 % 10
  const second = [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]
    .reduce((sum, weight, i) => sum + weight * Number(digits[i]), 0) % 11 % 10
  return first === Number(digits[10]) && second === Number(digits[11])
}

function validOgrn(value: string): boolean {
  const digits = value.replace(/\s/g, '')
  if (!/^\d{13}$|^\d{15}$/.test(digits)) return false
  try {
    if (digits.length === 13) {
      return Number((BigInt(digits.slice(0, 12)) % 11n) % 10n) === Number(digits[12])
    }
    return Number((BigInt(digits.slice(0, 14)) % 13n) % 10n) === Number(digits[14])
  } catch {
    return false
  }
}

function resetKey() {
  lastKey.value = ''
  result.value = null
  notice.value = ''
}

function validate(): boolean {
  const next: Partial<Record<FieldKey, string>> = {}
  form.inn = form.inn.replace(/\s/g, '')
  form.ogrn = form.ogrn.replace(/\s/g, '')
  form.correctedValue = form.correctedValue.trim()
  form.basis = form.basis.trim()
  if (!form.inn && !form.ogrn) next.inn = 'Укажите ИНН или ОГРН компании'
  if (form.inn && !validInn(form.inn)) next.inn = 'ИНН должен быть корректным 10- или 12-значным номером'
  if (form.ogrn && !validOgrn(form.ogrn)) next.ogrn = 'ОГРН должен быть корректным 13- или 15-значным номером'
  if (!form.field) next.field = 'Выберите поле'
  if (!form.basis) next.basis = 'Опишите основание исправления'
  if (form.basis.length > 2000) next.basis = 'Максимум 2000 символов'
  if (form.correctedValue.length > maxCorrected.value) {
    next.correctedValue = `Максимум ${maxCorrected.value} символов`
  }
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(form.correctedValue) || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(form.basis)) {
    next.correctedValue = 'Недопустимые управляющие символы'
  }
  if (form.correctedValue) {
    if (form.field === 'inn' && !validInn(form.correctedValue)) next.correctedValue = 'ИНН в исправлении некорректен'
    if (form.field === 'ogrn' && !validOgrn(form.correctedValue)) next.correctedValue = 'ОГРН в исправлении некорректен'
    if (form.field === 'kpp' && !/^\d{4}[0-9A-Z]{2}\d{3}$/.test(form.correctedValue.toUpperCase())) {
      next.correctedValue = 'КПП должен состоять из 9 символов'
    }
  }
  errors.value = next
  return Object.keys(next).length === 0
}

function newKey(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `corr-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function submit() {
  if (sending.value) return
  resetKey()
  if (!validate()) return
  if (!lastKey.value) lastKey.value = newKey()
  sending.value = true
  try {
    const body: Record<string, string> = { field: form.field, basis: form.basis, correctedValue: form.correctedValue }
    if (form.inn) body.inn = form.inn
    if (form.ogrn) body.ogrn = form.ogrn
    const data = await api<any>(props.endpoint, {
      method: 'POST',
      body,
      headers: { 'X-Idempotency-Key': lastKey.value },
    })
    const correction = data?.data?.correction || data?.data || data
    result.value = correction
    notice.value = `Обращение № ${correction?.id || '—'} принято. Статус: ${correction?.status || 'RECEIVED'}.`
    emit('submitted', correction)
  } catch (e: any) {
    if (e?.response?.status === 401) {
      expire()
      errors.value = { basis: 'Сессия истекла. Войдите снова и отправьте обращение.' }
      return
    }
    const fields = e?.data?.error?.fields || e?.data?.data?.fields
    if (fields && typeof fields === 'object') {
      const mapped: Partial<Record<FieldKey, string>> = {}
      for (const [key, value] of Object.entries(fields)) {
        if (typeof value === 'string') mapped[key as FieldKey] = value
      }
      errors.value = mapped
      if (e?.data?.error?.code === 'IDEMPOTENCY_CONFLICT') {
        lastKey.value = ''
        notice.value = 'Параметры обращения изменились — отправьте форму ещё раз.'
      }
    } else if (e?.response?.status === 409) {
      lastKey.value = ''
      notice.value = 'Ключ отправки уже использован с другими параметрами. Повторите отправку.'
    } else {
      notice.value = 'Не удалось отправить обращение. Проверьте подключение и повторите попытку.'
    }
  } finally {
    sending.value = false
  }
}

function onEdit() {
  // Любое изменение параметров после ошибки требует нового ключа идемпотентности.
  if (!result.value) resetKey()
}
</script>

<template>
  <form class="crf" novalidate @submit.prevent="submit">
    <div class="crf__grid">
      <div class="crf__field">
        <label for="correction-inn">ИНН компании</label>
        <input id="correction-inn" v-model="form.inn" type="text" inputmode="numeric" autocomplete="off"
          maxlength="12" :aria-invalid="!!errors.inn" :aria-describedby="errors.inn ? 'correction-inn-error' : undefined"
          @input="onEdit">
        <p v-if="errors.inn" id="correction-inn-error" class="crf__error" role="alert">{{ errors.inn }}</p>
      </div>
      <div class="crf__field">
        <label for="correction-ogrn">ОГРН компании</label>
        <input id="correction-ogrn" v-model="form.ogrn" type="text" inputmode="numeric" autocomplete="off"
          maxlength="15" :aria-invalid="!!errors.ogrn" :aria-describedby="errors.ogrn ? 'correction-ogrn-error' : undefined"
          @input="onEdit">
        <p v-if="errors.ogrn" id="correction-ogrn-error" class="crf__error" role="alert">{{ errors.ogrn }}</p>
      </div>
      <div class="crf__field crf__field--wide">
        <label for="correction-field">Какое поле исправить</label>
        <select id="correction-field" v-model="form.field" :aria-invalid="!!errors.field" @change="onEdit">
          <option v-for="option in FIELD_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
        <p v-if="errors.field" class="crf__error" role="alert">{{ errors.field }}</p>
      </div>
      <div class="crf__field crf__field--wide">
        <label for="correction-value">Новое значение (оставьте пустым для удаления/ограничения)</label>
        <input id="correction-value" v-model="form.correctedValue" type="text" autocomplete="off"
          :maxlength="maxCorrected" :aria-invalid="!!errors.correctedValue"
          :aria-describedby="errors.correctedValue ? 'correction-value-error' : undefined" @input="onEdit">
        <p v-if="errors.correctedValue" id="correction-value-error" class="crf__error" role="alert">{{ errors.correctedValue }}</p>
      </div>
      <div class="crf__field crf__field--wide">
        <label for="correction-basis">Основание исправления</label>
        <textarea id="correction-basis" v-model="form.basis" rows="3" maxlength="2000"
          :aria-invalid="!!errors.basis" :aria-describedby="errors.basis ? 'correction-basis-error' : undefined"
          @input="onEdit" />
        <p v-if="errors.basis" id="correction-basis-error" class="crf__error" role="alert">{{ errors.basis }}</p>
      </div>
    </div>
    <button type="submit" class="btn btn--primary" :disabled="sending">
      {{ sending ? 'Отправляем…' : submitLabel }}
    </button>
    <p v-if="notice" class="crf__notice" role="status">{{ notice }}</p>
    <p v-if="errors.legacyStorageKey" class="crf__error" role="alert">{{ errors.legacyStorageKey }}</p>
  </form>
</template>

<style scoped>
.crf { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.crf__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.crf__field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.crf__field--wide { grid-column: 1 / -1; }
.crf__field label { font-size: 13px; font-weight: 600; color: var(--text-soft); }
.crf__field input, .crf__field select, .crf__field textarea {
  width: 100%; min-height: 44px; padding: 9px 11px; border: 1px solid var(--line-strong);
  border-radius: 8px; background: var(--surface); color: var(--text); font: inherit; font-size: 15px;
}
.crf__field textarea { resize: vertical; }
.crf__field [aria-invalid="true"] { border-color: var(--bad); }
.crf__error { margin: 0; color: var(--bad); font-size: 12.5px; line-height: 1.4; }
.crf__notice { margin: 0; font-size: 13px; color: var(--text-soft); }
@media (max-width: 560px) { .crf__grid { grid-template-columns: minmax(0, 1fr); } }
</style>
