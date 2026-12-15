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
  { slug: 'party-check',   name: 'Проверка контрагента', desc: 'Риски, финансы, налоги и долг по ИНН',        logo: 'ПК', logoClass: 'check'   },
  { slug: 'email-company', name: 'Компания по email', desc: 'Найти юрлицо по адресу почты сотрудника',         logo: 'EM', logoClass: 'email'   },
]

const menuOpen = ref(false)
const drawerRef = ref<HTMLElement | null>(null)
const burgerRef = ref<HTMLButtonElement | null>(null)

function openMenu() {
  menuOpen.value = true
  nextTick(() => {
    const first = drawerRef.value?.querySelector<HTMLElement>('a[href], button:not([disabled]), summary')
    first?.focus()
  })
}
function closeMenu() {
  menuOpen.value = false
  burgerRef.value?.focus()
}
function onDrawerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return }
  if (e.key !== 'Tab' || !drawerRef.value) return
  const nodes = Array.from(
    drawerRef.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), summary')
  ).filter(el => el.offsetParent !== null)
  if (!nodes.length) return
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
}
watch(menuOpen, (open) => { document.body.style.overflow = open ? 'hidden' : '' })
watch(() => route.fullPath, () => { menuOpen.value = false })
onUnmounted(() => { document.body.style.overflow = '' })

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
        <NuxtLink to="/monitoring" :aria-current="route.path === '/monitoring' ? 'page' : undefined" :class="{ active: route.path === '/monitoring' }">Мониторинг</NuxtLink>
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

      <button
        ref="burgerRef"
        type="button"
        class="header__burger"
        :aria-expanded="menuOpen"
        aria-controls="mobile-menu"
        :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'"
        @click="menuOpen ? closeMenu() : openMenu()"
      >
        <span class="header__burger-icon" :class="{ 'header__burger-icon--open': menuOpen }" aria-hidden="true">
          <span></span><span></span><span></span>
        </span>
      </button>
    </div>
  </header>

  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="menuOpen" class="drawer">
        <div class="drawer__backdrop" @click="closeMenu" />
        <div
          id="mobile-menu"
          ref="drawerRef"
          class="drawer__panel"
          role="dialog"
          aria-modal="true"
          aria-label="Меню сайта"
          @keydown="onDrawerKeydown"
        >
          <div class="drawer__head">
            <AppLogo />
            <button type="button" class="drawer__close" aria-label="Закрыть меню" @click="closeMenu">✕</button>
          </div>

          <nav class="drawer__nav" aria-label="Мобильное меню">
            <details class="drawer__group">
              <summary class="drawer__summary">Каталог API</summary>
              <div class="drawer__sub">
                <template v-for="group in catalogGroups" :key="group.title">
                  <p class="drawer__subtitle">{{ group.title }}</p>
                  <NuxtLink
                    v-for="item in group.items"
                    :key="item.slug"
                    :to="`/docs/${item.slug}`"
                    class="drawer__link"
                    @click="menuOpen = false"
                  >{{ item.name }}</NuxtLink>
                </template>
              </div>
            </details>

            <details class="drawer__group">
              <summary class="drawer__summary">Продукты</summary>
              <div class="drawer__sub">
                <NuxtLink
                  v-for="p in products"
                  :key="p.slug"
                  :to="`/products/${p.slug}`"
                  class="drawer__link"
                  @click="menuOpen = false"
                >{{ p.name }}</NuxtLink>
              </div>
            </details>

            <NuxtLink to="/pricing" class="drawer__link drawer__link--top" @click="menuOpen = false">Цены</NuxtLink>
            <NuxtLink to="/faq" class="drawer__link drawer__link--top" @click="menuOpen = false">FAQ</NuxtLink>
            <NuxtLink to="/monitoring" class="drawer__link drawer__link--top" @click="menuOpen = false">Мониторинг</NuxtLink>
            <NuxtLink v-if="isAdmin" to="/status" class="drawer__link drawer__link--top" @click="menuOpen = false">Статус сервисов</NuxtLink>

            <div class="drawer__actions">
              <template v-if="isAuth">
                <NuxtLink to="/account" class="btn btn--ghost" @click="menuOpen = false">Личный кабинет</NuxtLink>
                <button type="button" class="btn btn--primary" @click="closeMenu(); logout()">Выйти</button>
              </template>
              <template v-else>
                <button type="button" class="btn btn--ghost" @click="closeMenu(); openLogin()">Войти</button>
                <button type="button" class="btn btn--primary" @click="closeMenu(); openSignup()">Получить ключ</button>
              </template>
            </div>
          </nav>
        </div>
      </div>
    </Transition>
  </Teleport>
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

/* ═══════════ Burger + mobile drawer ═══════════ */
.header__burger {
  display: none;
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.header__burger-icon {
  display: inline-flex;
  flex-direction: column;
  gap: 4px;
  width: 18px;
}
.header__burger-icon > span {
  height: 2px;
  background: var(--text);
  border-radius: 2px;
  transition: transform 0.18s var(--ease-out), opacity 0.18s var(--ease-out);
}
.header__burger-icon--open > span:nth-child(1) { transform: translateY(6px) rotate(45deg); }
.header__burger-icon--open > span:nth-child(2) { opacity: 0; }
.header__burger-icon--open > span:nth-child(3) { transform: translateY(-6px) rotate(-45deg); }

@media (max-width: 1100px) {
  .header__burger { display: inline-flex; }
}

.drawer {
  position: fixed;
  inset: 0;
  z-index: 200;
}
.drawer__backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
}
.drawer__panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(360px, 88vw);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 16px;
  background: var(--surface);
  border-left: 1px solid var(--line);
  box-shadow: var(--shadow-lg);
}
.drawer-enter-active .drawer__panel,
.drawer-leave-active .drawer__panel { transition: transform 0.2s var(--ease-out); }
.drawer-enter-from .drawer__panel,
.drawer-leave-to .drawer__panel { transform: translateX(100%); }
.drawer-enter-active .drawer__backdrop,
.drawer-leave-active .drawer__backdrop { transition: opacity 0.2s ease; }
.drawer-enter-from .drawer__backdrop,
.drawer-leave-to .drawer__backdrop { opacity: 0; }

.drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.drawer__close {
  width: 36px;
  height: 36px;
  font-size: 15px;
  color: var(--text-soft);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.drawer__nav { display: flex; flex-direction: column; }
.drawer__group { border-bottom: 1px solid var(--line); }
.drawer__summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 4px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  list-style: none;
  cursor: pointer;
}
.drawer__summary::-webkit-details-marker { display: none; }
.drawer__summary::after { content: '⌄'; color: var(--text-mute); }
.drawer__group[open] .drawer__summary::after { color: var(--brand); }
.drawer__sub { display: flex; flex-direction: column; padding: 0 0 10px 4px; }
.drawer__subtitle {
  padding: 8px 4px 2px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-mute);
}
.drawer__link {
  display: block;
  padding: 9px 4px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-soft);
  text-decoration: none;
  border-radius: var(--radius-sm);
}
.drawer__link:hover { color: var(--text); background: var(--bg-subtle); }
.drawer__link--top {
  padding: 13px 4px;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  border-bottom: 1px solid var(--line);
  border-radius: 0;
}
.drawer__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
}

@media (prefers-reduced-motion: reduce) {
  .header__burger-icon > span,
  .drawer-enter-active .drawer__panel,
  .drawer-leave-active .drawer__panel,
  .drawer-enter-active .drawer__backdrop,
  .drawer-leave-active .drawer__backdrop { transition: none; }
}
</style>
