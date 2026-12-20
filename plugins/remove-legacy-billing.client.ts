export default defineNuxtPlugin(() => {
  try {
    localStorage.removeItem('apihub:billing')
  } catch {
    // При запрете хранилища профиль по-прежнему читается только с сервера.
  }
})
