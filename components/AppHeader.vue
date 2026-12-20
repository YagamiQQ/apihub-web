<script setup lang="ts">
const { user, isAuth, isAdmin, logout, accessToken, fetchMe } = useAuth()
const { openLogin, openSignup } = useAuthModal()
const route = useRoute()
const lookup = ref('')
const inReport = computed(() => route.path.startsWith('/party/'))
function searchCompany() {
  const q = lookup.value.trim()
  if (q) return navigateTo({ path: '/', query: { q } })
}

const navItems = [
  { label: 'Проверка', to: '/#ls-title', icon: 'i-lucide-shield-check', match: ['/', '/products/party-check', '/products/find-party', '/party'] },
  { label: 'Подбор', to: '/companies', icon: 'i-lucide-building-2', match: ['/companies'] },
  { label: 'Мониторинг', to: '/monitoring', icon: 'i-lucide-bell', match: ['/monitoring'] },
  { label: 'Тарифы', to: '/pricing', icon: 'i-lucide-receipt-text', match: ['/pricing'] },
  { label: 'Помощь', to: '/faq', icon: 'i-lucide-book-open', match: ['/faq'] },
]

const drawerItems = navItems.map((item, i) => ({ ...item, num: `0${i + 1}` }))

function isActive(item: { match?: string[] }) {
  return (item.match || []).some(prefix => route.path === prefix || route.path.startsWith(`${prefix}/`))
}

const menuOpen = ref(false)
const drawerRef = ref<HTMLElement | null>(null)
const burgerRef = ref<HTMLButtonElement | null>(null)

function openMenu() {
  menuOpen.value = true
  nextTick(() => {
    const panel = drawerRef.value
    if (!panel) return
    const first = panel.querySelector<HTMLElement>('a[href], button:not([disabled])')
    first?.focus()
  })
}

function closeMenu(restoreFocus = true) {
  menuOpen.value = false
  if (restoreFocus) burgerRef.value?.focus()
}

function onDrawerKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    closeMenu()
    return
  }
  if (e.key !== 'Tab' || !drawerRef.value) return
  const nodes = Array.from(
    drawerRef.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
  ).filter(el => el.offsetParent !== null)
  if (!nodes.length) return
  const first = nodes[0]
  const last = nodes[nodes.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

function closeAnd(action: () => void) {
  closeMenu(false)
  action()
}

watch(menuOpen, (open) => {
  if (import.meta.client) document.body.style.overflow = open ? 'hidden' : ''
})
watch(() => route.fullPath, () => {
  if (menuOpen.value) closeMenu(false)
})
onMounted(async () => {
  if (accessToken.value && !user.value) await fetchMe()
})
onUnmounted(() => {
  if (import.meta.client) document.body.style.overflow = ''
})
</script>

<template>
  <header class="hd">
    <div class="container hd__inner">
      <div class="hd__brand">
        <AppLogo />
      </div>

      <form v-if="inReport" role="search" class="hd-lookup" @submit.prevent="searchCompany">
        <input v-model="lookup" type="search" required maxlength="250" placeholder="ИНН или название" aria-label="Поиск другой компании">
        <button type="submit" aria-label="Найти компанию"><UIcon name="i-lucide-search" aria-hidden="true" /></button>
      </form>
      <nav class="hd__nav" aria-label="Главное меню">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          :prefetch="item.to !== '/companies'"
          class="hd__link"
          :class="{ 'hd__link--active': isActive(item) }"
          :aria-current="isActive(item) ? 'page' : undefined"
        >
          <span>{{ item.label }}</span>
        </NuxtLink>
      </nav>

      <div class="hd__actions">
        <NuxtLink v-if="!inReport && route.path !== '/'" to="/#ls-title" class="hd__quick" aria-label="Проверить компанию">
          <UIcon name="i-lucide-search" aria-hidden="true" />
          <span>Проверить</span>
        </NuxtLink>
        <template v-if="isAuth">
          <NuxtLink v-if="isAdmin" to="/admin/corrections" class="hd__link hd__link--admin">Обращения</NuxtLink>
          <NuxtLink to="/account" class="hd__link hd__link--account">
            <span class="hd__account-label">Кабинет</span>
            <span v-if="user?.email" class="hd__account-email">{{ user.email }}</span>
          </NuxtLink>
          <button type="button" class="hd__btn hd__btn--outline" @click="logout">Выйти</button>
        </template>
        <template v-else>
          <button type="button" class="hd__btn hd__btn--login" @click="openLogin(route.fullPath)"><UIcon name="i-lucide-circle-user" aria-hidden="true" />Войти</button>
        </template>
      </div>

      <button
        ref="burgerRef"
        type="button"
        class="hd__burger"
        :aria-expanded="menuOpen"
        aria-controls="mobile-menu"
        :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'"
        @click="menuOpen ? closeMenu() : openMenu()"
      >
        <span class="hd__burger-icon" :class="{ 'hd__burger-icon--open': menuOpen }" aria-hidden="true">
          <span></span><span></span><span></span>
        </span>
      </button>
    </div>
  </header>

  <Teleport to="body">
    <Transition name="hd-drawer">
      <div v-if="menuOpen" class="hd-drawer">
        <div class="hd-drawer__backdrop" @click="closeMenu()" />
        <div
          id="mobile-menu"
          ref="drawerRef"
          class="hd-drawer__panel"
          role="dialog"
          aria-modal="true"
          aria-label="Меню сайта"
          @keydown="onDrawerKeydown"
        >
          <div class="hd-drawer__head">
            <AppLogo />
            <button
              type="button"
              class="hd-drawer__close"
              aria-label="Закрыть меню"
              @click="closeMenu()"
            >
              <UIcon name="i-lucide-x" aria-hidden="true" />
            </button>
          </div>

          <p class="hd-drawer__eyebrow">Навигация</p>
          <nav class="hd-drawer__nav" aria-label="Мобильное меню">
            <NuxtLink
              v-for="item in drawerItems"
              :key="item.to"
              :to="item.to"
              :prefetch="item.to !== '/companies'"
              class="hd-drawer__link"
              :class="{ 'hd-drawer__link--active': isActive(item) }"
              :aria-current="isActive(item) ? 'page' : undefined"
              @click="closeMenu(false)"
            >
              <span class="hd-drawer__num" aria-hidden="true">{{ item.num }}</span>
              <UIcon :name="item.icon" class="hd-drawer__icon" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </NuxtLink>
            <NuxtLink
              v-if="isAuth && isAdmin"
              to="/admin/corrections"
              class="hd-drawer__link"
              @click="closeMenu(false)"
            >
              <span class="hd-drawer__num" aria-hidden="true">06</span>
              <span>Обращения</span>
            </NuxtLink>
            <NuxtLink
              v-if="isAuth"
              to="/account"
              class="hd-drawer__link"
              :class="{ 'hd-drawer__link--active': route.path === '/account' }"
              @click="closeMenu(false)"
            >
              <span class="hd-drawer__num" aria-hidden="true">06</span>
              <span>Кабинет</span>
            </NuxtLink>
          </nav>

          <div class="hd-drawer__actions">
            <template v-if="isAuth">
              <button type="button" class="hd__btn hd__btn--outline" @click="closeAnd(logout)">Выйти</button>
            </template>
            <template v-else>
              <button type="button" class="hd__btn hd__btn--primary" @click="closeAnd(() => openLogin(route.fullPath))">Войти</button>
              <button type="button" class="hd__btn hd__btn--outline" @click="closeAnd(() => openSignup(route.fullPath))">Регистрация</button>
            </template>
          </div>

          <p class="hd-drawer__foot">
            Только официальные источники. У каждого факта — источник и дата.
          </p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.hd {
  position: sticky;
  top: 0;
  z-index: 100;
  height: var(--header-h);
  background: var(--surface);
  border-bottom: 1px solid #E7EAF0;
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.04);
  box-sizing: border-box;
}

.hd__inner {
  height: 100%;
  display: flex;
  align-items: center;
  gap: 24px;
}

.hd__brand {
  display: inline-flex;
  align-items: center;
  padding-right: 18px;
  border-right: 1px solid var(--line);
  height: 28px;
}

.hd__nav {
  display: flex;
  align-items: stretch;
  gap: 2px;
  margin-left: auto;
  height: 100%;
}

.hd__link {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 38px;
  padding: 0 11px;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 400;
  line-height: 1.3;
  text-decoration: none;
  transition: color var(--dur-fast) ease;
}
.hd__link:not(.hd__link--active)::after {
  content: "";
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: -1px;
  height: 2px;
  background: var(--brand);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform var(--dur-base) var(--ease-out);
}
.hd__link:not(.hd__link--active):hover::after { transform: scaleX(1); }

.hd__link:hover {
  color: var(--brand);
}
.hd__link-icon {
  width: 15px;
  height: 15px;
  margin-right: 6px;
  color: var(--text-mute);
  transition: color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.hd__link:hover .hd__link-icon, .hd__link--active .hd__link-icon {
  color: currentColor;
  transform: translateY(-1px);
}

.hd__link--active {
  color: var(--brand);
  font-weight: 600;
}

.hd__link--active::after {
  content: "";
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: -1px;
  height: 2px;
  background: var(--brand);
}

.hd__link--admin { color: var(--brand); }
.hd__link--account {
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 1px;
  max-width: 190px;
}

.hd__account-label {
  font-weight: 600;
  color: var(--text);
  line-height: 1.2;
}

.hd__account-email {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 10.5px;
  line-height: 1.2;
}

.hd__admin-link {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  padding: 0 8px;
  color: var(--text-mute);
  font-size: 13px;
  font-weight: 500;
}

.hd__admin-link:hover {
  color: var(--text);
}

.hd__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.hd__quick {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 38px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 400;
  text-decoration: none;
  transition: color var(--dur-fast) ease, background var(--dur-fast) ease;
}
.hd__quick:hover {
  background: var(--brand-bg);
  color: var(--brand);
}
.hd__quick .iconify, .hd__quick :deep(svg) { width: 16px; height: 16px; color: var(--brand); }
.hd-drawer__icon { width: 17px; height: 17px; color: var(--brand); flex: none; }

.hd__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 18px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
  touch-action: manipulation;
}

.hd__btn:active {
  transform: translateY(1px);
}

.hd__btn--primary {
  background: var(--brand);
  border-color: var(--brand);
  color: var(--on-brand);
}

.hd__btn--primary:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
}

.hd__btn--outline {
  background: transparent;
  border-color: var(--line-strong);
  color: var(--text);
}
.hd__btn--login {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 13.5px;
  font-weight: 400;
  cursor: pointer;
  transition: color var(--dur-fast) ease, background var(--dur-fast) ease;
}
.hd__btn--login:hover { background: var(--brand-bg); color: var(--brand); }
.hd__btn--login .iconify, .hd__btn--login :deep(svg) { width: 17px; height: 17px; color: var(--text); }
.hd__btn--login:hover .iconify, .hd__btn--login:hover :deep(svg) { color: var(--brand); }

.hd__btn--outline:hover {
  background: var(--surface);
  border-color: var(--text);
}

.hd__burger {
  display: none;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.hd__burger-icon {
  display: inline-flex;
  flex-direction: column;
  gap: 4px;
  width: 18px;
}
.hd__burger-icon > span {
  height: 2px;
  background: var(--text);
  transition: transform var(--dur-base) var(--ease-out), opacity var(--dur-base) var(--ease-out);
}
.hd__burger-icon--open > span:nth-child(1) { transform: translateY(6px) rotate(45deg); }
.hd__burger-icon--open > span:nth-child(2) { opacity: 0; }
.hd__burger-icon--open > span:nth-child(3) { transform: translateY(-6px) rotate(-45deg); }

@media (max-width: 1100px) {
  .hd__quick span { display: none; }
}
@media (max-width: 960px) {
  .hd__nav,
  .hd__actions {
    display: none;
  }
  .hd__burger {
    display: inline-flex;
    margin-left: auto;
  }
}

/* ═══════════ Mobile drawer ═══════════ */
.hd-drawer {
  position: fixed;
  inset: 0;
  z-index: 200;
}

.hd-drawer__backdrop {
  position: absolute;
  inset: 0;
  background: var(--overlay);
}

.hd-drawer__panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(380px, 90vw);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 16px 20px 24px;
  background: var(--bg);
  border-left: 1px solid var(--line);
  box-shadow: var(--shadow-lg);
}

.hd-drawer-enter-active .hd-drawer__panel,
.hd-drawer-leave-active .hd-drawer__panel {
  transition: transform var(--dur-slow) var(--ease-out);
}
.hd-drawer-enter-from .hd-drawer__panel,
.hd-drawer-leave-to .hd-drawer__panel {
  transform: translateX(100%);
}
.hd-drawer-enter-active .hd-drawer__backdrop,
.hd-drawer-leave-active .hd-drawer__backdrop {
  transition: opacity var(--dur-slow) ease;
}
.hd-drawer-enter-from .hd-drawer__backdrop,
.hd-drawer-leave-to .hd-drawer__backdrop {
  opacity: 0;
}

.hd-drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--line);
}

.hd-drawer__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  font-size: 18px;
  color: var(--text-soft);
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.hd-drawer__eyebrow {
  margin: 20px 0 8px;
  color: var(--text-mute);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.08em;

}

.hd-drawer__nav {
  display: flex;
  flex-direction: column;
}

.hd-drawer__link {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 14px 0;
  border-bottom: 1px solid var(--line);
  color: var(--text);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
}

.hd-drawer__link:hover {
  color: var(--brand);
}

.hd-drawer__link--active {
  color: var(--brand);
}

.hd-drawer__num {
  flex: none;
  color: var(--brass);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.04em;
}

.hd-drawer__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 20px;
}

.hd-drawer__actions .hd__btn {
  min-height: 44px;
}

.hd-drawer__foot {
  margin: auto 0 0;
  padding-top: 28px;
  color: var(--text-mute);
  font-size: 12px;
  line-height: 1.5;
}

@media (prefers-reduced-motion: reduce) {
  .hd__btn,
  .hd__burger-icon > span,
  .hd-drawer-enter-active .hd-drawer__panel,
  .hd-drawer-leave-active .hd-drawer__panel,
  .hd-drawer-enter-active .hd-drawer__backdrop,
  .hd-drawer-leave-active .hd-drawer__backdrop {
    transition: none;
  }
  .hd__btn:active { transform: none; }
}
.hd { border-bottom: 1px solid var(--desk-line); box-shadow: none; }
.hd__inner .hd__link { font-size: 15px; font-weight: 500; }
.hd__inner .hd__btn--login { background: var(--desk-ink); color: white; padding: 0 17px; border-radius: 8px; min-height: 38px; }
.hd__inner .hd__btn--login .iconify { color: inherit; }
.hd__inner .hd__btn--login:hover { background: var(--brand); }
@media (max-width: 1150px) { .hd__inner .hd__link { font-size: 13px; } }
.hd-lookup { display: flex; align-items: center; flex: 1 1 290px; min-width: 0; max-width: 390px; border: 1px solid var(--desk-field); border-radius: 8px; background: var(--desk-surface); }
.hd-lookup input { flex: 1; min-width: 0; width: 100%; padding: 8px 0 8px 12px; font-size: 15px; }
.hd-lookup input::placeholder { color: var(--text-mute); }
.hd-lookup button { display: grid; place-items: center; min-width: 38px; min-height: 38px; color: var(--brand); cursor: pointer; }
.hd-lookup:focus-within { outline: 2px solid var(--brand); }
@media (max-width: 1180px) {
  .hd__inner:has(.hd-lookup) { gap: 12px; }
  .hd-lookup ~ .hd__nav .hd__link-icon { display: none; }
}
@media (max-width: 640px) {
  .hd__inner:has(.hd-lookup) .hd__brand { border: 0; padding: 0; }
  .hd__inner:has(.hd-lookup) :deep(.logo__text) { display: none; }
  .hd-lookup input { font-size: 16px; }
  .hd-lookup button, .hd__burger { flex-shrink: 0; min-width: 44px; min-height: 44px; }
}
.hd { background: var(--desk-ink); border-bottom-color: var(--etch); }
.hd__inner .hd__brand { border: 0; padding-right: 0; }
.hd__brand :deep(.logo) { color: white; }
.hd__brand :deep(.logo .logo__mark) { color: var(--signal); }
.hd__inner .hd__nav { margin: 0 auto 0 8px; gap: 8px; }
.hd__inner .hd__link, .hd__inner .hd__quick { color: white; background: none; }
.hd__inner .hd__quick .iconify, .hd__inner .hd__link:is(:hover,.hd__link--active) { color: var(--signal); }
.hd__inner .hd__link::after { background: var(--signal); }
.hd__inner .hd__btn { border: 1px solid var(--etch); color: white; border-radius: 5px; }
.hd__inner .hd__btn:hover { color: var(--desk-ink); background: var(--signal); }
.hd__inner .hd__burger { background: white; border: 0; }
.hd__inner :is(button,a):focus-visible { outline: 2px solid var(--signal); outline-offset: -2px; }
.hd-lookup input { box-shadow: none; border: 0; background: transparent; }
@media (min-width: 961px) { .hd-lookup { order: 1; } .hd__actions { order: 2; } }
.hd__inner .hd__account-label, .hd__inner .hd__account-email { color: white; }
</style>
