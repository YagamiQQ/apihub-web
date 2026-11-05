export default defineNuxtPlugin({
  enforce: 'pre',
  setup() {
    try {
      localStorage.removeItem('nuxt-color-mode')
      localStorage.setItem('apihub-color-mode-v2', 'light')
    } catch {}
    document.documentElement.classList.remove('dark')
    document.documentElement.classList.add('light')
    document.documentElement.style.colorScheme = 'light'
  },
})
