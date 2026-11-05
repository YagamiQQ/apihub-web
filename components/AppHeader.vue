<script setup lang="ts">
import { onClickOutside } from '@vueuse/core'

const { user, isAuth, isAdmin, logout, accessToken, fetchMe } = useAuth()
const { openLogin, openSignup } = useAuthModal()
const route = useRoute()

const catalogRef = ref<HTMLElement | null>(null)
const productsRef = ref<HTMLElement | null>(null)

const { catalog } = useCatalog()
const catalogGroups = computed(() => catalog.value?.groups ?? [])

const products = [
  { slug: 'suggestions',   name: 'Подсказки',         desc: 'Адреса, ФИО, email, телефоны, компании, банки', logo: 'ПД', logoClass: 'suggest' },
  { slug: 'find-party',    name: 'Компания по ИНН',   desc: 'Реквизиты, руководитель, бухотчётность',         logo: 'ИН', logoClass: 'company' },
  { slug: 'email-company', name: 'Компания по email', desc: 'Найти юрлицо по адресу почты сотрудника',         logo: 'EM', logoClass: 'email'   },
]

const productsOpen = ref(false)
let productsCloseTimer: ReturnType<typeof setTimeout> | null = null
function openProducts() {
  if (productsCloseTimer) { clearTimeout(productsCloseTimer); productsCloseTimer = null }
  productsOpen.value = true
}
function scheduleCloseProducts() {
  if (productsCloseTimer) clearTimeout(productsCloseTimer)
  productsCloseTimer = setTimeout(() => { productsOpen.value = false }, 180)
}

function isImageIcon(icon?: string): boolean {
  if (!icon) return false
  return /^https?:\/\//.test(icon) || /^\/\S+\.(svg|png|jpe?g|webp|gif)$/i.test(icon) || /\.(svg|png|jpe?g|webp|gif)$/i.test(icon)
}

const catalogOpen = ref(false)
let catalogCloseTimer: ReturnType<typeof setTimeout> | null = null
function openCatalog() {
  if (catalogCloseTimer) { clearTimeout(catalogCloseTimer); catalogCloseTimer = null }
  catalogOpen.value = true
}
function scheduleCloseCatalog() {
  if (catalogCloseTimer) clearTimeout(catalogCloseTimer)
  catalogCloseTimer = setTimeout(() => { catalogOpen.value = false }, 180)
}

type Overall = 'UP' | 'DEGRADED' | 'DOWN' | null
const overall = ref<Overall>(null)
let statusInterval: ReturnType<typeof setInterval> | null = null

async function refreshOverall() {
  try {
    const r = await fetch('/api/monitoring/health', { cache: 'no-store' })
    if (!r.ok) return
    const d = await r.json()
    overall.value = d.overallStatus || null
  } catch { /* ignore */ }
}

function closeAllDropdowns() {
  catalogOpen.value = false
  productsOpen.value = false
}

onClickOutside(catalogRef, () => { catalogOpen.value = false })
onClickOutside(productsRef, () => { productsOpen.value = false })

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && (catalogOpen.value || productsOpen.value)) {
    closeAllDropdowns()
  }
}

watch(() => route.fullPath, () => closeAllDropdowns())

onMounted(async () => {
  if (accessToken.value && !user.value) await fetchMe()
  refreshOverall()
  statusInterval = setInterval(refreshOverall, 60_000)
  document.addEventListener('keydown', onKeydown)
})
onUnmounted(() => {
  if (statusInterval) clearInterval(statusInterval)
  document.removeEventListener('keydown', onKeydown)
})

const statusDotClass = computed(() => {
  if (overall.value === 'UP') return 'status-dot status-dot--green'
  if (overall.value === 'DEGRADED') return 'status-dot status-dot--yellow'
  if (overall.value === 'DOWN') return 'status-dot status-dot--red'
  return 'status-dot'
})
const statusTitle = computed(() => {
  if (overall.value === 'UP') return 'Все системы в норме'
  if (overall.value === 'DEGRADED') return 'Часть API деградирует'
  if (overall.value === 'DOWN') return 'Серьёзные проблемы'
  return 'Загрузка статуса…'
})
</script>

<template>
  <header class="header">
    <div class="container header__inner">
      <AppLogo />

      <nav class="nav" aria-label="Главное меню">
        <div ref="catalogRef" class="nav-dropdown"
             @mouseenter="openCatalog" @mouseleave="scheduleCloseCatalog">
          <button class="nav-dropdown__trigger" :class="{ active: catalogOpen }"
                  :aria-expanded="catalogOpen"
                  aria-haspopup="true"
                  @click="catalogOpen = !catalogOpen" type="button">
            Каталог API
            <svg class="nav-dropdown__caret" :class="{ open: catalogOpen }"
                 viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
              <path d="M2 4 L6 8 L10 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <Transition name="dropdown">
            <div v-show="catalogOpen" class="nav-dropdown__panel"
                 @mouseenter="openCatalog" @mouseleave="scheduleCloseCatalog">
              <div v-for="group in catalogGroups" :key="group.title" class="catalog-menu">
                <div class="catalog-menu__head">
                  <img v-if="isImageIcon(group.icon)" :src="group.icon" class="catalog-menu__icon-img" :alt="group.title" width="16" height="16" />
                  <span v-else class="catalog-menu__icon">{{ group.icon }}</span>
                  <span class="catalog-menu__title">{{ group.title }}</span>
                </div>
                <div class="catalog-menu__grid">
                  <NuxtLink v-for="item in group.items" :key="item.slug"
                            :to="`/docs/${item.slug}`" class="catalog-menu__item"
                            @click="catalogOpen = false">
                    <span class="catalog-menu__logo" :class="['logo-' + item.logoClass]">{{ item.logo }}</span>
                    <span class="catalog-menu__text">
                      <span class="catalog-menu__name">{{ item.name }}</span>
                      <span class="catalog-menu__desc">{{ item.desc }}</span>
                    </span>
                  </NuxtLink>
                </div>
              </div>
              <div class="catalog-menu__footer">
                <NuxtLink to="/pricing" class="catalog-menu__footer-link" @click="catalogOpen = false">
                  Подробнее о ценах
                  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6h8M6 2l4 4-4 4"/></svg>
                </NuxtLink>
              </div>
            </div>
          </Transition>
        </div>

        <div ref="productsRef" class="nav-dropdown"
             @mouseenter="openProducts" @mouseleave="scheduleCloseProducts">
          <button class="nav-dropdown__trigger" :class="{ active: productsOpen || route.path.startsWith('/products') }"
                  :aria-expanded="productsOpen"
                  aria-haspopup="true"
                  @click="productsOpen = !productsOpen" type="button">
            Продукты
            <svg class="nav-dropdown__caret" :class="{ open: productsOpen }"
                 viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
              <path d="M2 4 L6 8 L10 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
          <Transition name="dropdown">
            <div v-show="productsOpen" class="nav-dropdown__panel nav-dropdown__panel--products"
                 @mouseenter="openProducts" @mouseleave="scheduleCloseProducts">
              <div class="catalog-menu">
                <div class="catalog-menu__grid">
                  <NuxtLink v-for="p in products" :key="p.slug"
                            :to="`/products/${p.slug}`" class="catalog-menu__item"
                            @click="productsOpen = false">
                    <span class="catalog-menu__logo" :class="['logo-' + p.logoClass]">{{ p.logo }}</span>
                    <span class="catalog-menu__text">
                      <span class="catalog-menu__name">{{ p.name }}</span>
                      <span class="catalog-menu__desc">{{ p.desc }}</span>
                    </span>
                  </NuxtLink>
                </div>
              </div>
            </div>
          </Transition>
        </div>

        <NuxtLink to="/pricing" :aria-current="route.path === '/pricing' ? 'page' : undefined" :class="{ active: route.path === '/pricing' }">Цены</NuxtLink>
        <NuxtLink to="/faq" :aria-current="route.path === '/faq' ? 'page' : undefined" :class="{ active: route.path === '/faq' }">FAQ</NuxtLink>
        <NuxtLink v-if="isAdmin" to="/status" class="nav__status" :title="statusTitle">
          <span :class="statusDotClass" aria-hidden="true"></span>
          <span class="visually-hidden">{{ statusTitle }}.</span>
          Статус
        </NuxtLink>
      </nav>

      <div class="header__cta">
        <template v-if="isAuth">
          <NuxtLink v-if="isAdmin" to="/admin/catalog" class="btn btn--ghost btn--sm-cta">
            <UIcon name="i-lucide-settings" class="btn__icon" aria-hidden="true" /> Админ
          </NuxtLink>
          <NuxtLink to="/account" class="btn btn--ghost btn--sm-cta">
            <UIcon name="i-lucide-user" class="btn__icon" aria-hidden="true" />
            {{ user?.email }}
          </NuxtLink>
          <button class="btn btn--primary btn--sm-cta" @click="logout">Выйти</button>
        </template>
        <template v-else>
          <button class="btn btn--ghost btn--sm-cta" type="button" @click="openLogin">Войти</button>
          <button class="btn btn--primary btn--sm-cta" type="button" @click="openSignup">Получить ключ</button>
        </template>
      </div>
    </div>
  </header>
</template>

<style scoped>
.btn__icon {
  width: 14px;
  height: 14px;
  vertical-align: -2px;
  margin-right: 3px;
}

@media (max-width: 760px) {
  .nav__status span:not(.visually-hidden):not(.status-dot) {
    display: none;
  }
}
</style>
