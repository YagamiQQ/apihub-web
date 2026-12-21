<script setup lang="ts">
const { request, run, busy, error, download } = useWorkspace()
const { logout } = useAuth()
const enabled = ref<boolean>()
const email = ref('')
const password = ref('')
const code = ref('')
const closingPassword = ref('')
const sent = ref(false)
const message = ref('')
function preferences(save = false) {
  return run(async () => {
    message.value = ''
    const data = await request('account/notifications', save ? 'PUT' : 'GET', save ? { emailEnabled: !enabled.value } : undefined)
    enabled.value = data.emailEnabled
    if (save) message.value = 'Настройки уведомлений сохранены.'
  })
}
onMounted(() => preferences())
function changeEmail() {
  return run(async () => {
    message.value = ''
    if (sent.value) {
      await request('account/email/confirm', 'POST', { newEmail: email.value, code: code.value })
      logout()
    } else {
      await request('account/email/change-request', 'POST', { newEmail: email.value, currentPassword: password.value })
      password.value = ''
      sent.value = true
      message.value = 'Введите код из письма на новый адрес. После подтверждения войдите заново.'
    }
  })
}
function end(close: boolean) {
  if (!confirm(close ? 'Закрыть аккаунт и отключить подписки? Вход будет заблокирован.' : 'Завершить все сеансы, включая текущий?')) return
  run(async () => {
    await request(close ? 'account/close' : 'account/sessions/revoke', 'POST', close ? { password: closingPassword.value, confirm: true } : undefined)
    logout()
  })
}
</script>

<template>
  <fieldset class="space-y-4 border-t pt-5 min-w-0" :disabled="busy">
    <h3 class="font-semibold">Уведомления и доступ</h3>
    <button v-if="enabled != null" class="btn btn--ghost" @click="preferences(true)">
      {{ enabled ? 'Отключить' : 'Включить' }} уведомления по почте
    </button>
    <button v-else class="btn btn--ghost" @click="preferences()">Загрузить настройки писем</button>
    <form class="space-y-3 max-w-md" @submit.prevent="changeEmail">
      <label class="block">Новая почта<input v-model.trim="email" type="email" autocomplete="email" required :readonly="sent" class="block w-full border rounded-lg p-3"></label>
      <label v-if="sent" class="block">Код из письма<input v-model.trim="code" required autocomplete="one-time-code" inputmode="numeric" class="block w-full border rounded-lg p-3"></label>
      <label v-else class="block">Пароль для смены почты<input v-model="password" type="password" required autocomplete="current-password" class="block w-full border rounded-lg p-3"></label>
      <button class="btn btn--primary">{{ sent ? 'Подтвердить смену почты' : 'Получить код' }}</button>
      <button v-if="sent" type="button" class="btn btn--ghost" @click="sent = false; code = ''; message = ''">Изменить адрес</button>
    </form>
    <p v-if="error" role="alert" class="text-red-800">{{ error }}</p>
    <p v-else role="status">{{ busy ? 'Выполняем запрос…' : message }}</p>
    <div class="flex flex-wrap gap-2">
      <button class="btn btn--ghost" @click="end(false)">Завершить все сеансы</button>
      <button class="btn btn--ghost" @click="run(() => download('account/export', 'account.json'))">Скачать свои данные</button>
    </div>
    <details @toggle="!($event.target as HTMLDetailsElement).open && (closingPassword = '')">
      <summary class="cursor-pointer text-red-800 py-3">Закрытие аккаунта</summary>
      <form class="space-y-3 max-w-md" @submit.prevent="end(true)">
        <p>Вход будет заблокирован, подписки отключены. Заказы, документы и записи об оплате сохранятся.</p>
        <label class="block">Пароль для закрытия<input v-model="closingPassword" type="password" required autocomplete="current-password" class="block w-full border rounded-lg p-3"></label>
        <button class="btn btn--ghost">Закрыть аккаунт</button>
      </form>
    </details>
  </fieldset>
</template>
