import { process } from 'std-env'

export default defineNuxtConfig({
  compatibilityDate: '2024-12-01',
  devtools: { enabled: true },

  modules: [
    '@nuxt/ui',
  ],

  // Тёмная тема не используется; отключаем модуль color-mode, чтобы сайт
  // работал при запрещённом localStorage/cookies (12.9). Светлая тема
  // принудительно задаётся plugins/force-light-mode.client.ts.
  colorMode: false,
  icon: { clientBundle: { scan: true } },

  css: [
    '~/assets/css/main.css',
  ],

  runtimeConfig: {
    // Серверный URL до gateway — используется в server/utils/admin.ts для валидации Bearer.
    // В docker-compose задаётся как http://apihub-gateway:8080.
    gatewayBase: process.env.GATEWAY_BASE || 'http://localhost:8080',
    public: {
      apiBase: process.env.API_BASE || 'http://localhost:8080',
      // TTL серверного/клиентского кэша карточки /party/[id], секунды (60–300).
      partyCacheTtl: Number(process.env.PARTY_CACHE_TTL || 120),
      // Версия правил в ключе кэша (меняется при изменении состава/правил отчёта).
      partyRulesVersion: process.env.PARTY_RULES_VERSION || 'v1',
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'ru' },
      title: 'ApiHub — проверка контрагентов по ИНН и ОГРН',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0, viewport-fit=cover' },
        { name: 'description', content: 'Проверка контрагентов по ИНН и ОГРН: реквизиты и статус российских юридических лиц по данным ЕГРЮЛ.' },
        { name: 'theme-color', content: '#EDF1F5' },
        { name: 'page-type', content: 'software' },
        { name: 'site-kind', content: 'software' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      ],
    },
  },

  nitro: {
    compressPublicAssets: true,
    // devProxy удалён — /api/** теперь обрабатывается через server/routes/api/[...path].ts
    // Это работает и в dev, и в production Docker через runtimeConfig.gatewayBase
  },
})
