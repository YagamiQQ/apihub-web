<script setup lang="ts">
useHead({ title: 'Сброс пароля — ApiHub' })

const route = useRoute()
const token = computed(() => route.query.token as string || '')

const newPassword   = ref('')
const repeatPassword = ref('')
const loading       = ref(false)
const error         = ref('')
const success       = ref(false)
const showNew       = ref(false)
const showRepeat    = ref(false)

const invalidLink = ref(!token.value || typeof token.value !== 'string')

async function submit() {
  if (invalidLink.value || loading.value) return
  error.value = ''
  if (newPassword.value.length < 8) {
    error.value = 'Пароль должен содержать минимум 8 символов'
    return
  }
  if (newPassword.value !== repeatPassword.value) {
    error.value = 'Пароли не совпадают'
    return
  }

  loading.value = true
  try {
    await $fetch('/api/v1/auth/reset-password', {
      method: 'POST',
      body: { token: token.value, newPassword: newPassword.value },
    })
    success.value = true
  } catch (e: any) {
    invalidLink.value = [400, 404, 410].includes(e?.response?.status)
    error.value = 'Не удалось изменить пароль. Повторите попытку.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="rp-page">
    <div class="rp-card">
      <div class="rp-logo">
        <NuxtLink to="/" class="rp-logo__link">ApiHub</NuxtLink>
      </div>

      <template v-if="invalidLink">
        <h1 class="rp-title">Ссылка недействительна или устарела</h1>
        <p class="rp-subtitle">Откройте форму входа и выберите «Забыл пароль?», чтобы запросить новую ссылку.</p>
        <NuxtLink to="/login" class="rp-back__link">Открыть форму входа</NuxtLink>
      </template>
      <template v-else-if="!success">
        <h1 class="rp-title">Новый пароль</h1>
        <p class="rp-subtitle">Введите новый пароль для вашего аккаунта</p>

        <form class="rp-form" @submit.prevent="submit">
          <div class="rp-field">
            <label class="rp-label" for="new-pw">Новый пароль</label>
            <div class="rp-input-wrap">
              <input
                id="new-pw"
                v-model="newPassword"
                :type="showNew ? 'text' : 'password'"
                class="rp-input"
                placeholder="Минимум 8 символов"
                autocomplete="new-password"
                required
              />
              <button
                type="button"
                class="rp-eye"
                :aria-label="showNew ? 'Скрыть пароль' : 'Показать пароль'"
                @click="showNew = !showNew"
              >
                <UIcon :name="showNew ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
              </button>
            </div>
          </div>

          <div class="rp-field">
            <label class="rp-label" for="repeat-pw">Повторите пароль</label>
            <div class="rp-input-wrap">
              <input
                id="repeat-pw"
                v-model="repeatPassword"
                :type="showRepeat ? 'text' : 'password'"
                class="rp-input"
                placeholder="Повторите новый пароль"
                autocomplete="new-password"
                required
              />
              <button
                type="button"
                class="rp-eye"
                :aria-label="showRepeat ? 'Скрыть пароль' : 'Показать пароль'"
                @click="showRepeat = !showRepeat"
              >
                <UIcon :name="showRepeat ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
              </button>
            </div>
          </div>

          <p v-if="error" class="rp-error" role="alert">{{ error }}</p>

          <button type="submit" class="rp-btn" :disabled="loading">
            <span v-if="loading" class="rp-btn__spinner" />
            {{ loading ? 'Сохраняем…' : 'Сохранить пароль' }}
          </button>
        </form>

        <p class="rp-back">
          <NuxtLink to="/" class="rp-back__link">← Вернуться на главную</NuxtLink>
        </p>
      </template>

      <template v-else>
        <div class="rp-success">
          <div class="rp-success__icon">
            <UIcon name="i-lucide-circle-check" />
          </div>
          <h1 class="rp-title">Пароль изменён!</h1>
          <p class="rp-subtitle">Теперь вы можете войти с новым паролем.</p>
          <NuxtLink to="/login" class="rp-btn" style="display:inline-flex;justify-content:center;margin-top:8px;">
            Войти в аккаунт
          </NuxtLink>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.rp-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-subtle);
  padding: 24px 16px;
}

.rp-card {
  width: 100%;
  max-width: 420px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 40px 36px;
  box-shadow: 0 4px 24px rgba(0,0,0,.06);
}

.rp-logo {
  text-align: center;
  margin-bottom: 28px;
}
.rp-logo__link {
  font-size: 20px;
  font-weight: 700;
  color: var(--brand);
  text-decoration: none;
  letter-spacing: -0.5px;
}

.rp-title {
  font-size: 22px;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 6px;
  text-align: center;
}
.rp-subtitle {
  font-size: 14px;
  color: var(--text-mute);
  text-align: center;
  margin: 0 0 28px;
}

.rp-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.rp-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rp-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-soft);
}
.rp-input-wrap {
  position: relative;
}
.rp-input {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 40px 10px 14px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  font-size: 14px;
  color: var(--text);
  outline: none;
  transition: border-color 0.15s;
  background: var(--bg);
}
.rp-input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-glow);
}
.rp-eye {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-mute);
  padding: 4px;
  display: flex;
  align-items: center;
}
.rp-eye:hover { color: var(--text-soft); }

.rp-error {
  font-size: 13px;
  color: var(--bad);
  margin: 0;
  padding: 8px 12px;
  background: var(--bad-bg);
  border-radius: 6px;
  border: 1px solid var(--bad-border);
}

.rp-btn {
  width: 100%;
  padding: 11px 20px;
  background: var(--brand);
  color: var(--on-brand);
  border: none;
  border-radius: 8px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background 0.15s;
  text-decoration: none;
}
.rp-btn:hover:not(:disabled) { background: var(--brand-hover); }
.rp-btn:disabled { opacity: 0.6; cursor: not-allowed; }

.rp-btn__spinner {
  width: 16px;
  height: 16px;
  border: 2px solid var(--brand-soft);
  border-top-color: var(--on-brand);
  border-radius: 50%;
  animation: rp-spin 0.7s linear infinite;
  flex-shrink: 0;
}
@keyframes rp-spin { to { transform: rotate(360deg); } }

.rp-back {
  text-align: center;
  margin-top: 20px;
  font-size: 13px;
}
.rp-back__link {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  color: var(--text-mute);
  text-decoration: none;
}
.rp-back__link:hover { color: var(--brand); }

.rp-success {
  text-align: center;
}
.rp-success__icon {
  font-size: 48px;
  color: var(--brand);
  margin-bottom: 16px;
}
</style>
