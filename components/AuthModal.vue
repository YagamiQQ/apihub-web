<script setup lang="ts">
import { z } from 'zod'
import { trapDialogFocus } from '~/utils/focus-trap'

const { isOpen, activeTab, close, switchTab } = useAuthModal()
const { login, register, verifyEmail, resendCode, fetchMe, accessToken, refreshToken, returnTo } = useAuth()
const route = useRoute()
async function finish() {
  const target = returnTo.value
  returnTo.value = ''
  close()
  if (target) {
    if (target !== route.fullPath) return navigateTo(target, { replace: true })
    return
  }
  if (!/^\/(party\/\d+|monitoring|pricing|companies)$/.test(route.path)) return navigateTo('/account')
}
const toast = useToast()

// ==================== LOGIN ====================
type LoginStep = 'form' | 'forgot' | 'forgot-sent'
const loginStep = ref<LoginStep>('form')
const loginState = reactive({ email: '', password: '' })
const loginLoading = ref(false)
const loginError = ref<string | null>(null)
const loginFieldErrors = reactive({ email: '', password: '' })
const showLoginPassword = ref(false)

const forgotEmail = ref('')
const forgotLoading = ref(false)
const forgotError = ref<string | null>(null)
const forgotFieldError = ref('')

async function handleForgotSubmit() {
  if (forgotLoading.value) return
  forgotError.value = null
  const email = forgotEmail.value.trim()
  forgotFieldError.value = ''
  forgotError.value = null
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    forgotFieldError.value = 'Введите корректный email'
    return
  }
  forgotLoading.value = true
  try {
    await $fetch('/api/v1/auth/forgot-password', { method: 'POST', body: { email } })
    loginStep.value = 'forgot-sent'
  } catch (e: any) {
    forgotError.value = 'Не удалось отправить письмо, попробуйте позже'
  } finally {
    forgotLoading.value = false
  }
}

function backToLogin() {
  loginStep.value = 'form'
  loginError.value = null
  forgotError.value = null
  forgotFieldError.value = ''
  forgotEmail.value = ''
}

const loginSchema = z.object({
  email: z.string().email('Введите корректный email'),
  password: z.string().min(1, 'Введите пароль'),
})

async function handleLoginSubmit() {
  if (loginLoading.value) return
  loginError.value = null
  loginFieldErrors.email = ''
  loginFieldErrors.password = ''
  const result = loginSchema.safeParse(loginState)
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0]
      if (key === 'email') loginFieldErrors.email = issue.message
      if (key === 'password') loginFieldErrors.password = issue.message
    }
    if (!loginFieldErrors.email && !loginFieldErrors.password) loginError.value = 'Проверьте заполнение полей'
    return
  }
  loginLoading.value = true
  try {
    await login(result.data.email.trim(), result.data.password)
    await finish()
  } catch (err: any) {
    const status = err?.response?.status
    if (status === 403) {
      activeTab.value = 'signup'
      signupState.email = loginState.email.trim()
      signupStep.value = 'code'
      signupError.value = 'Подтвердите email: введите код из письма или запросите его повторно.'
    } else {
      loginError.value = status === 401 ? 'Неверный email или пароль' : 'Не удалось войти. Повторите попытку.'
    }
  } finally {
    loginLoading.value = false
  }
}

// ==================== SIGNUP ====================
type SignupStep = 'form' | 'code'
const signupStep = ref<SignupStep>('form')

const signupState = reactive({ name: '', email: '', password: '' })
const signupLoading = ref(false)
const signupError = ref<string | null>(null)
const signupFieldErrors = reactive({ name: '', email: '', password: '' })
const showSignupPassword = ref(false)

const signupSchema = z.object({
  name: z.string().min(2, 'Введите ваше имя'),
  email: z.string().email('Введите корректный email'),
  password: z.string().min(8, 'Пароль минимум 8 символов'),
})

const codeState = reactive({ code: '' })
const codeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Код — 6 цифр'),
})

async function handleSignupSubmit() {
  if (signupLoading.value) return
  signupError.value = null
  signupFieldErrors.name = ''
  signupFieldErrors.email = ''
  signupFieldErrors.password = ''
  const result = signupSchema.safeParse(signupState)
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path[0]
      if (key === 'name') signupFieldErrors.name = issue.message
      if (key === 'email') signupFieldErrors.email = issue.message
      if (key === 'password') signupFieldErrors.password = issue.message
    }
    if (!signupFieldErrors.name && !signupFieldErrors.email && !signupFieldErrors.password) signupError.value = 'Проверьте заполнение полей'
    return
  }
  signupLoading.value = true
  try {
    const res: any = await register(
      result.data.email.trim(),
      result.data.password,
      { name: result.data.name.trim() },
    )
    if (res?.accessToken) {
      accessToken.value = res.accessToken
      refreshToken.value = res.refreshToken
      if (!await fetchMe()) throw new Error('Профиль недоступен')
      await finish()
      return
    }
    signupStep.value = 'code'
  } catch (err: any) {
    signupError.value = 'Не удалось зарегистрироваться. Проверьте данные и повторите попытку.'
  } finally {
    signupLoading.value = false
  }
}

async function handleVerifySubmit() {
  if (signupLoading.value) return
  signupError.value = null
  const result = codeSchema.safeParse(codeState)
  if (!result.success) {
    signupError.value = result.error.issues[0]?.message ?? 'Введите 6-значный код'
    return
  }
  signupLoading.value = true
  try {
    await verifyEmail(signupState.email.trim(), result.data.code.trim())
    await finish()
  } catch (err: any) {
    signupError.value = 'Не удалось подтвердить адрес. Проверьте код или запросите новый.'
  } finally {
    signupLoading.value = false
  }
}

async function onResendCode() {
  try {
    await resendCode(signupState.email!.trim())
    toast.add({ title: 'Код отправлен повторно', icon: 'i-lucide-mail-check', color: 'success' })
  } catch {
    toast.add({ title: 'Не удалось отправить код', color: 'error', icon: 'i-lucide-circle-alert' })
  }
}

// ==================== UTILITY ====================
function onTabSwitch(tab: 'login' | 'signup') {
  switchTab(tab)
  loginError.value = null
  signupError.value = null
  loginFieldErrors.email = loginFieldErrors.password = ''
  signupFieldErrors.name = signupFieldErrors.email = signupFieldErrors.password = ''
  forgotFieldError.value = ''
  signupStep.value = 'form'
  loginStep.value = 'form'
  forgotError.value = null
  forgotEmail.value = ''
}

function onBackdropClick(e: MouseEvent) {
  if (e.target === e.currentTarget) close()
}

const dialog = ref<HTMLDialogElement>()
watch(isOpen, async (open) => {
  if (open) {
    document.body.style.overflow = 'hidden'
    await nextTick()
    if (isOpen.value) dialog.value?.showModal()
    return
  }
  dialog.value?.close()
  document.body.style.overflow = ''
  Object.assign(loginState, { email: '', password: '' })
  Object.assign(signupState, { name: '', email: '', password: '' })
  loginFieldErrors.email = loginFieldErrors.password = ''
  signupFieldErrors.name = signupFieldErrors.email = signupFieldErrors.password = ''
  forgotFieldError.value = ''
  codeState.code = ''
  showLoginPassword.value = showSignupPassword.value = false
  returnTo.value = ''
  onTabSwitch('login')
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <dialog
        ref="dialog"
        @cancel.prevent="close"
        v-if="isOpen"
        class="modal-backdrop"
        @keydown="trapDialogFocus"
        role="dialog"
        aria-modal="true"
        :aria-label="activeTab === 'login' ? 'Вход в аккаунт' : 'Регистрация'"
        @click="onBackdropClick"
      >
        <div class="modal-card">
          <!-- Close button -->
          <button class="modal-close" @click="close" type="button" aria-label="Закрыть">
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>

          <!-- Logo -->
          <div class="modal-logo">
            <AppLogo />
          </div>

          <!-- Tab switcher -->
          <div class="modal-tabs" role="tablist">
            <button
              id="auth-tab-login"
              role="tab"
              aria-controls="auth-panel"
              :aria-selected="activeTab === 'login'"
              class="modal-tab"
              :class="{ 'modal-tab--active': activeTab === 'login' }"
              @click="onTabSwitch('login')"
              type="button"
            >
              Войти
            </button>
            <button
              id="auth-tab-signup"
              role="tab"
              aria-controls="auth-panel"
              :aria-selected="activeTab === 'signup'"
              class="modal-tab"
              :class="{ 'modal-tab--active': activeTab === 'signup' }"
              @click="onTabSwitch('signup')"
              type="button"
            >
              Регистрация
            </button>
          </div>

          <!-- ===== LOGIN FORM ===== -->
          <div v-if="activeTab === 'login'" id="auth-panel" role="tabpanel" aria-labelledby="auth-tab-login" class="modal-body">

            <!-- Step: login form -->
            <template v-if="loginStep === 'form'">
              <form class="modal-form" novalidate @submit.prevent="handleLoginSubmit">
                <div class="auth-field-group">
                  <label class="auth-label" for="login-email">Email <span class="auth-label__req">*</span></label>
                  <div class="auth-field">
                    <UIcon name="i-lucide-mail" class="auth-field__icon" />
                    <input
                      id="login-email"
                      v-model="loginState.email"
                      type="email"
                      autocomplete="email"
                      placeholder="you@company.ru"
                      class="auth-input"
                      :aria-invalid="!!loginFieldErrors.email"
                      :aria-describedby="loginFieldErrors.email ? 'login-email-error' : undefined"
                      required
                      @input="loginFieldErrors.email = ''"
                    />
                  </div>
                  <p v-if="loginFieldErrors.email" id="login-email-error" class="modal-field-error" role="alert">{{ loginFieldErrors.email }}</p>
                </div>

                <div class="auth-field-group">
                  <div class="auth-label-row">
                    <label class="auth-label" for="login-password">Пароль <span class="auth-label__req">*</span></label>
                    <button type="button" class="forgot-link" @click="loginStep = 'forgot'; forgotEmail = loginState.email">
                      Забыл пароль?
                    </button>
                  </div>
                  <div class="auth-field">
                    <UIcon name="i-lucide-lock" class="auth-field__icon" />
                    <input
                      id="login-password"
                      v-model="loginState.password"
                      :type="showLoginPassword ? 'text' : 'password'"
                      autocomplete="current-password"
                      placeholder="Ваш пароль"
                      class="auth-input auth-input--padded-right"
                      :aria-invalid="!!loginFieldErrors.password"
                      :aria-describedby="loginFieldErrors.password ? 'login-password-error' : undefined"
                      required
                      @input="loginFieldErrors.password = ''"
                    />
                    <button
                      type="button"
                      class="auth-field__trailing"
                      :aria-label="showLoginPassword ? 'Скрыть пароль' : 'Показать пароль'"
                      @click="showLoginPassword = !showLoginPassword"
                    >
                      <UIcon :name="showLoginPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
                    </button>
                  </div>
                  <p v-if="loginFieldErrors.password" id="login-password-error" class="modal-field-error" role="alert">{{ loginFieldErrors.password }}</p>
                </div>

                <div v-if="loginError" class="modal-error" role="alert">
                  <UIcon name="i-lucide-circle-alert" class="modal-error__icon" aria-hidden="true" />
                  {{ loginError }}
                </div>

                <UButton
                  type="submit"
                  color="primary"
                  size="xl"
                  block
                  :loading="loginLoading"
                  :disabled="loginLoading"
                >
                  {{ loginLoading ? 'Входим…' : 'Войти' }}
                </UButton>
              </form>

              <p class="modal-switch">
                Нет аккаунта?
                <button type="button" class="modal-switch__link" @click="onTabSwitch('signup')">
                  Зарегистрироваться
                </button>
              </p>
            </template>

            <!-- Step: forgot password form -->
            <template v-else-if="loginStep === 'forgot'">
              <div class="verify-block">
                <div class="verify-block__icon" aria-hidden="true">
                  <UIcon name="i-lucide-key-round" />
                </div>
                <p class="verify-block__title">Восстановление пароля</p>
                <p class="verify-block__desc">Введите email — мы отправим ссылку для сброса пароля</p>
              </div>
              <form class="modal-form" novalidate @submit.prevent="handleForgotSubmit">
                <div class="auth-field-group">
                  <label class="auth-label" for="forgot-email">Email <span class="auth-label__req">*</span></label>
                  <div class="auth-field">
                    <UIcon name="i-lucide-mail" class="auth-field__icon" />
                    <input
                      id="forgot-email"
                      v-model="forgotEmail"
                      type="email"
                      autocomplete="email"
                      placeholder="you@company.ru"
                      class="auth-input"
                      :aria-invalid="!!forgotFieldError"
                      :aria-describedby="forgotFieldError ? 'forgot-email-error' : undefined"
                      required
                      @input="forgotFieldError = ''"
                    />
                  </div>
                  <p v-if="forgotFieldError" id="forgot-email-error" class="modal-field-error" role="alert">{{ forgotFieldError }}</p>
                </div>

                <div v-if="forgotError" class="modal-error" role="alert">
                  <UIcon name="i-lucide-circle-alert" class="modal-error__icon" aria-hidden="true" />
                  {{ forgotError }}
                </div>

                <UButton
                  type="submit"
                  color="primary"
                  size="xl"
                  block
                  :loading="forgotLoading"
                  :disabled="forgotLoading"
                >
                  {{ forgotLoading ? 'Отправляем…' : 'Отправить ссылку' }}
                </UButton>
              </form>
              <p class="modal-switch">
                <button type="button" class="modal-switch__link" @click="backToLogin">
                  ← Вернуться ко входу
                </button>
              </p>
            </template>

            <!-- Step: forgot-sent confirmation -->
            <template v-else>
              <div class="verify-block">
                <div class="verify-block__icon" aria-hidden="true">
                  <UIcon name="i-lucide-mail-check" />
                </div>
                <p class="verify-block__title">Письмо отправлено</p>
                <p class="verify-block__desc">
                  Проверьте почту<br>
                  <strong>{{ forgotEmail }}</strong><br>
                  и перейдите по ссылке в письме
                </p>
              </div>
              <p class="modal-switch" style="margin-top: 8px">
                <button type="button" class="modal-switch__link" @click="backToLogin">
                  ← Вернуться ко входу
                </button>
              </p>
            </template>

          </div>

          <!-- ===== SIGNUP FORM ===== -->
          <div v-else id="auth-panel" role="tabpanel" aria-labelledby="auth-tab-signup" class="modal-body">
            <!-- Step: form -->
            <template v-if="signupStep === 'form'">
              <form class="modal-form" novalidate @submit.prevent="handleSignupSubmit">
                <div class="auth-field-group">
                  <label class="auth-label" for="signup-name">Ваше имя <span class="auth-label__req">*</span></label>
                  <div class="auth-field">
                    <UIcon name="i-lucide-user" class="auth-field__icon" />
                    <input
                      id="signup-name"
                      v-model="signupState.name"
                      type="text"
                      autocomplete="name"
                      placeholder="Иван Иванов"
                      class="auth-input"
                      :aria-invalid="!!signupFieldErrors.name"
                      :aria-describedby="signupFieldErrors.name ? 'signup-name-error' : undefined"
                      required
                      @input="signupFieldErrors.name = ''"
                    />
                  </div>
                  <p v-if="signupFieldErrors.name" id="signup-name-error" class="modal-field-error" role="alert">{{ signupFieldErrors.name }}</p>
                </div>

                <div class="auth-field-group">
                  <label class="auth-label" for="signup-email">Email <span class="auth-label__req">*</span></label>
                  <div class="auth-field">
                    <UIcon name="i-lucide-mail" class="auth-field__icon" />
                    <input
                      id="signup-email"
                      v-model="signupState.email"
                      type="email"
                      autocomplete="email"
                      placeholder="you@company.ru"
                      class="auth-input"
                      :aria-invalid="!!signupFieldErrors.email"
                      :aria-describedby="signupFieldErrors.email ? 'signup-email-error' : undefined"
                      required
                      @input="signupFieldErrors.email = ''"
                    />
                  </div>
                  <p v-if="signupFieldErrors.email" id="signup-email-error" class="modal-field-error" role="alert">{{ signupFieldErrors.email }}</p>
                </div>

                <div class="auth-field-group">
                  <label class="auth-label" for="signup-password">Пароль <span class="auth-label__req">*</span></label>
                  <div class="auth-field">
                    <UIcon name="i-lucide-lock" class="auth-field__icon" />
                    <input
                      id="signup-password"
                      v-model="signupState.password"
                      :type="showSignupPassword ? 'text' : 'password'"
                      autocomplete="new-password"
                      placeholder="Минимум 8 символов"
                      class="auth-input auth-input--padded-right"
                      minlength="8"
                      :aria-invalid="!!signupFieldErrors.password"
                      :aria-describedby="signupFieldErrors.password ? 'signup-password-error' : undefined"
                      required
                      @input="signupFieldErrors.password = ''"
                    />
                    <button
                      type="button"
                      class="auth-field__trailing"
                      :aria-label="showSignupPassword ? 'Скрыть пароль' : 'Показать пароль'"
                      @click="showSignupPassword = !showSignupPassword"
                    >
                      <UIcon :name="showSignupPassword ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
                    </button>
                  </div>
                  <p v-if="signupFieldErrors.password" id="signup-password-error" class="modal-field-error" role="alert">{{ signupFieldErrors.password }}</p>
                </div>

                <div v-if="signupError" class="modal-error" role="alert">
                  <UIcon name="i-lucide-circle-alert" class="modal-error__icon" aria-hidden="true" />
                  {{ signupError }}
                </div>

                <UButton
                  type="submit"
                  color="primary"
                  size="xl"
                  block
                  :loading="signupLoading"
                  :disabled="signupLoading"
                >
                  {{ signupLoading ? 'Создаём аккаунт…' : 'Зарегистрироваться' }}
                </UButton>

                <p class="modal-legal">
                  Регистрируясь, вы принимаете
                  <NuxtLink to="/legal#oferta" @click="close">условия использования</NuxtLink>
                </p>
              </form>
            </template>

            <!-- Step: code verification -->
            <template v-else>
              <div class="verify-block">
                <div class="verify-block__icon" aria-hidden="true">
                  <UIcon name="i-lucide-mail-check" />
                </div>
                <p class="verify-block__title">Подтвердите email</p>
                <p class="verify-block__desc">
                  Мы отправили 6-значный код на<br>
                  <strong>{{ signupState.email }}</strong>
                </p>
              </div>

              <form class="modal-form" novalidate @submit.prevent="handleVerifySubmit">
                <div class="auth-field-group">
                  <label class="auth-label" for="verify-code">Код из письма <span class="auth-label__req">*</span></label>
                  <input
                    id="verify-code"
                    v-model="codeState.code"
                    type="text"
                    inputmode="numeric"
                    autocomplete="one-time-code"
                    placeholder="000 000"
                    maxlength="6"
                    class="auth-input auth-input--code"
                    required
                  />
                </div>

                <div v-if="signupError" class="modal-error" role="alert">
                  <UIcon name="i-lucide-circle-alert" class="modal-error__icon" aria-hidden="true" />
                  {{ signupError }}
                </div>

                <UButton
                  type="submit"
                  color="primary"
                  size="xl"
                  block
                  :loading="signupLoading"
                  :disabled="signupLoading"
                >
                  {{ signupLoading ? 'Проверяем…' : 'Подтвердить и войти' }}
                </UButton>

                <div class="verify-actions">
                  <button type="button" class="modal-switch__link" @click="onResendCode">
                    Отправить код ещё раз
                  </button>
                  <span class="verify-actions__sep" aria-hidden="true">·</span>
                  <button type="button" class="modal-switch__link" @click="signupStep = 'form'">
                    Изменить email
                  </button>
                </div>
              </form>
            </template>

            <p class="modal-switch">
              Уже есть аккаунт?
              <button type="button" class="modal-switch__link" @click="onTabSwitch('login')">
                Войти
              </button>
            </p>
          </div>
        </div>
      </dialog>
    </Transition>
  </Teleport>
</template>

<style scoped>
dialog.modal-backdrop { margin: 0; width: 100%; height: 100%; max-width: none; max-height: none; border: 0; }
dialog.modal-backdrop::backdrop { background: transparent; }
/* ===== BACKDROP ===== */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  padding: 16px;
}

/* ===== CARD ===== */
.modal-card {
  position: relative;
  width: 100%;
  max-width: 420px;
  background: var(--bg);
  border-radius: 16px;
  box-shadow:
    0 0 0 1px rgba(15, 23, 42, 0.06),
    0 20px 60px rgba(15, 23, 42, 0.2);
  overflow: hidden;
}

/* ===== CLOSE ===== */
.modal-close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--text-mute);
  font-size: 16px;
  transition: background 150ms ease, color 150ms ease, border-color 150ms ease;
  z-index: 1;
}

.modal-close:hover {
  background: var(--bg-muted);
  color: var(--text);
  border-color: var(--line-strong);
}

/* ===== LOGO ===== */
.modal-logo {
  display: flex;
  justify-content: center;
  padding: 28px 28px 0;
}

/* ===== TABS ===== */
.modal-tabs {
  display: flex;
  margin: 20px 28px 0;
  border-bottom: 1px solid var(--line);
  gap: 0;
}

.modal-tab {
  flex: 1;
  padding: 10px 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--text-mute);
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  cursor: pointer;
  transition: color 150ms ease, border-color 150ms ease;
  font-family: var(--font-sans);
}

.modal-tab:hover {
  color: var(--text-soft);
}

.modal-tab--active {
  color: var(--brand);
  border-bottom-color: var(--brand);
}

/* ===== BODY ===== */
.modal-body {
  padding: 24px 28px 28px;
}

/* ===== FORM ===== */
.modal-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 16px;
}

/* ===== ERROR ===== */
.modal-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--bad-bg);
  border: 1px solid var(--bad-border);
  color: var(--bad);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
}

.modal-error__icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  margin-top: 1px;
}

/* ===== SWITCH / LEGAL ===== */
.modal-switch {
  text-align: center;
  font-size: 13px;
  color: var(--text-mute);
  margin-top: 8px;
}

.modal-switch__link {
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  color: var(--brand);
  font-size: 13px;
  font-weight: 700;
  font-family: var(--font-sans);
  transition: opacity 120ms ease;
}

.modal-switch__link:hover {
  opacity: 0.75;
  text-decoration: underline;
}

.modal-legal {
  text-align: center;
  font-size: 12px;
  color: var(--text-mute);
}

.modal-legal a {
  color: var(--brand);
  font-weight: 600;
}

.modal-field-error {
  margin: 4px 0 0;
  color: var(--bad);
  font-size: 12.5px;
  line-height: 1.4;
}

/* ===== FIELD GROUP ===== */
.auth-field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.auth-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.forgot-link {
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-mute);
  font-family: var(--font-sans);
  transition: color 120ms ease;
}

.forgot-link:hover {
  color: var(--brand);
}

.auth-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
}

.auth-label__req {
  color: var(--bad);
  margin-left: 1px;
}

/* ===== FIELD WRAPPER (icon + input) ===== */
.auth-field {
  position: relative;
  display: flex;
  align-items: center;
}

.auth-field__icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  color: var(--text-mute);
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.auth-field__trailing {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-mute);
  font-size: 18px;
  padding: 0;
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  transition: color 120ms ease;
}

.auth-field__trailing:hover {
  color: var(--text);
}

/* ===== NATIVE INPUT ===== */
.auth-input {
  width: 100%;
  height: 44px;
  padding: 0 14px 0 40px;
  font-family: var(--font-sans);
  font-size: 15px;
  line-height: 1.5;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  outline: none;
  transition: border-color 150ms ease, box-shadow 150ms ease;
  appearance: none;
  -webkit-appearance: none;
  box-sizing: border-box;
}

.auth-input:focus {
  border-color: var(--brand);
  box-shadow: 0 0 0 3px var(--brand-glow);
}

.auth-input::placeholder {
  color: var(--text-mute);
}

/* Input без иконки слева — напрямую в auth-field-group, не внутри .auth-field */
.auth-field-group > .auth-input {
  padding-left: 14px;
}

/* Input с кнопкой показа пароля справа */
.auth-input--padded-right {
  padding-right: 44px;
}

/* Код верификации — центрированный моноширинный */
.auth-input--code {
  padding: 0 14px;
  text-align: center;
  font-size: 24px;
  letter-spacing: 0.2em;
  font-family: var(--font-mono);
  font-weight: 700;
}

/* ===== VERIFY BLOCK ===== */
.verify-block {
  text-align: center;
  margin-bottom: 20px;
}

.verify-block__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: var(--brand-bg);
  color: var(--brand);
  font-size: 24px;
  margin-bottom: 12px;
}

.verify-block__title {
  font-size: 17px;
  font-weight: 800;
  color: var(--text);
  margin-bottom: 6px;
}

.verify-block__desc {
  font-size: 14px;
  color: var(--text-soft);
  line-height: 1.5;
}

.verify-block__desc strong {
  color: var(--text);
}

.verify-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: -4px;
}

.verify-actions__sep {
  color: var(--text-mute);
}

/* ===== AUTH SUBMIT BUTTON — явное увеличение, т.к. UButton size="xl" зависит от Tailwind утилит ===== */
.modal-form :deep(button[type="submit"]) {
  min-height: 52px;
  font-size: 16px !important;
  font-weight: 700 !important;
  padding-top: 14px !important;
  padding-bottom: 14px !important;
}

/* ===== ANIMATION ===== */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 200ms ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

.modal-fade-enter-active .modal-card,
.modal-fade-leave-active .modal-card {
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
}

.modal-fade-enter-from .modal-card {
  transform: translateY(12px) scale(0.97);
  opacity: 0;
}

.modal-fade-leave-to .modal-card {
  transform: translateY(8px) scale(0.98);
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .modal-fade-enter-active,
  .modal-fade-leave-active {
    transition: opacity 100ms ease;
  }

  .modal-fade-enter-active .modal-card,
  .modal-fade-leave-active .modal-card {
    transition: none;
  }

  .modal-fade-enter-from .modal-card,
  .modal-fade-leave-to .modal-card {
    transform: none;
  }
}

@media (max-width: 480px) {
  .modal-card {
    max-width: 100%;
    border-radius: 16px 16px 0 0;
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
  }

  .modal-backdrop {
    align-items: flex-end;
    padding: 0;
  }

  .modal-fade-enter-from .modal-card {
    transform: translateY(100%);
  }
}
</style>
