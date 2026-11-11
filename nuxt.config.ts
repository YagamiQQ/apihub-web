import { process } from 'std-env'

export default defineNuxtConfig({
  compatibilityDate: '2024-12-01',
  devtools: { enabled: true },

  modules: [
    '@nuxt/ui',
    '@nuxtjs/google-fonts',
  ],

  colorMode: {
    preference: 'light',
    fallback: 'light',
    classSuffix: '',
    storageKey: 'apihub-color-mode-v2',
  },

  css: [
    '~/assets/css/main.css',
  ],

  runtimeConfig: {
    // Серверный URL до gateway — используется в server/utils/admin.ts для валидации Bearer.
    // В docker-compose задаётся как http://apihub-gateway:8080.
    gatewayBase: process.env.GATEWAY_BASE || 'http://localhost:8080',
    public: {
      apiBase: process.env.API_BASE || 'http://localhost:8080',
    },
  },

  googleFonts: {
    families: {
      'Plus Jakarta Sans': [400, 500, 600, 700, 800],
      'JetBrains Mono': [400, 500],
    },
    subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext'],
    display: 'swap',
  },

  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'API Hub — проверка авто, ОСАГО, залогов и штрафов через JSON API',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
        { name: 'description', content: 'API для интеграции с ГИБДД, НСИС, ФГИС Такси, Реестром залогов и VIN-сервисами. JSON-ответ за 1–3 секунды. Uptime 99.8%. От 0.10 ₽/запрос.' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      ],
    },
  },

  nitro: {
    // devProxy удалён — /api/** теперь обрабатывается через server/routes/api/[...path].ts
    // Это работает и в dev, и в production Docker через runtimeConfig.gatewayBase
  },
})
