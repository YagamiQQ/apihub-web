<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const { isOpen, title, preview, context, missing, close } = usePaywallModal()

const BENEFITS = [
  'Долги, суды, банкротство',
  'Финансы, закупки, проверки',
  'Анализ надежности и рисков',
  'Связи и аффилированные лица',
  'Мониторинг изменений',
]

const dialogRef = ref<HTMLElement | null>(null)
let previouslyFocused: HTMLElement | null = null
let previousOverflow = ''
let previousPaddingRight = ''

const eyebrow = computed(() => [context.value, title.value].filter(Boolean).join(' · '))
const modalTitle = 'Для просмотра полной информации оформите профессиональный доступ'

function getFocusable(): HTMLElement[] {
  const root = dialogRef.value
  if (!root) return []
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter(el => el.offsetParent !== null || el === document.activeElement)
}

function onKeydown(e: KeyboardEvent) {
  if (!isOpen.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    close()
    return
  }
  if (e.key !== 'Tab') return
  const root = dialogRef.value
  const items = getFocusable()
  if (!items.length) {
    e.preventDefault()
    root?.focus()
    return
  }
  const first = items[0]!
  const last = items[items.length - 1]!
  const active = document.activeElement as HTMLElement | null
  const inside = active !== root && !!root && !!active && root.contains(active)
  if (!inside) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
    return
  }
  if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

async function lockScroll() {
  if (!import.meta.client) return
  previousOverflow = document.body.style.overflow
  previousPaddingRight = document.body.style.paddingRight
  const scrollbar = window.innerWidth - document.documentElement.clientWidth
  document.body.style.overflow = 'hidden'
  if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`
}

function unlockScroll() {
  if (!import.meta.client) return
  document.body.style.overflow = previousOverflow
  document.body.style.paddingRight = previousPaddingRight
}

watch(isOpen, async (open) => {
  if (!import.meta.client) return
  if (open) {
    previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await lockScroll()
    document.addEventListener('keydown', onKeydown, true)
    await nextTick()
    dialogRef.value?.focus()
  } else {
    document.removeEventListener('keydown', onKeydown, true)
    unlockScroll()
    await nextTick()
    if (previouslyFocused && document.contains(previouslyFocused)) {
      previouslyFocused.focus({ preventScroll: true })
    }
    previouslyFocused = null
  }
})

onMounted(() => {
  if (import.meta.client && isOpen.value) {
    document.addEventListener('keydown', onKeydown, true)
  }
})

onBeforeUnmount(() => {
  if (import.meta.client) {
    document.removeEventListener('keydown', onKeydown, true)
    if (isOpen.value) {
      unlockScroll()
      isOpen.value = false
    }
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="paywall-fade">
      <div
        v-if="isOpen"
        class="paywall-overlay"
        @click.self="close"
      >
        <div
          ref="dialogRef"
          class="paywall-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="paywall-modal-title"
          aria-describedby="paywall-modal-desc"
          tabindex="-1"
        >
          <button
            type="button"
            class="paywall-close"
            aria-label="Закрыть окно подключения PRO"
            @click="close"
          >
            <UIcon name="i-lucide-x" aria-hidden="true" />
          </button>

          <span class="paywall-icon" aria-hidden="true">
            <UIcon name="i-lucide-lock-keyhole" />
          </span>

          <p v-if="eyebrow" class="paywall-eyebrow">{{ eyebrow }}</p>
          <h2 id="paywall-modal-title" class="paywall-title">{{ modalTitle }}</h2>
          <p id="paywall-modal-desc" class="paywall-text">
            Доступ к полной информации ограничен. <strong>Нажмите</strong>, чтобы подключить профессиональный доступ.
          </p>
          <p v-if="preview" class="paywall-preview" :class="{ 'paywall-preview--missing': missing }">
            {{ preview }}
          </p>
          <p v-if="missing" class="paywall-missing-note">
            У нас пока нет этого поля — появится после подключения источника.
          </p>

          <ul class="paywall-benefits">
            <li v-for="item in BENEFITS" :key="item" class="paywall-benefit">
              <UIcon name="i-lucide-check" class="paywall-benefit__icon" aria-hidden="true" />
              <span>{{ item }}</span>
            </li>
          </ul>

          <div class="paywall-actions">
            <NuxtLink
              to="/pricing#pro"
              class="paywall-cta"
              @click="close"
            >
              Подключить
            </NuxtLink>
            <button type="button" class="paywall-later" @click="close">
              Позже
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.paywall-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(16, 27, 51, 0.55);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.paywall-dialog {
  position: relative;
  width: 100%;
  max-width: 420px;
  padding: 28px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  box-shadow:
    0 0 0 1px rgba(15, 23, 42, 0.04),
    0 24px 64px rgba(15, 23, 42, 0.24);
  color: var(--text);
  font-family: var(--font-sans);
  outline: none;
}

.paywall-dialog:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.paywall-close {
  position: absolute;
  top: 12px;
  right: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--text-mute);
  font-size: 18px;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease, border-color var(--dur-fast) ease;
}

.paywall-close:hover {
  background: var(--bg-subtle);
  border-color: var(--line);
  color: var(--text);
}

.paywall-close:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.paywall-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: 14px;
  border-radius: 10px;
  background: var(--brand-bg);
  color: var(--brand);
  font-size: 22px;
}

.paywall-eyebrow {
  margin: 0 0 6px;
  color: var(--text-mute);
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
  overflow-wrap: anywhere;
}

.paywall-title {
  margin: 0 0 10px;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 20px;
  font-weight: 600;
  line-height: 26px;
}

.paywall-text {
  margin: 0;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 21px;
}

.paywall-text strong {
  color: var(--text);
  font-weight: 700;
}

.paywall-preview {
  margin: 10px 0 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg-subtle);
  color: var(--text-soft);
  font-size: 13px;
  line-height: 19px;
}

.paywall-preview--missing {
  border-color: #f0c36b;
  background: #fff6e0;
  color: #6b4700;
}

.paywall-missing-note {
  margin: 8px 0 0;
  color: #8a5a00;
  font-size: 12.5px;
  line-height: 18px;
}

.paywall-benefits {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 16px 0 0;
  padding: 14px 0 0;
  border-top: 1px solid var(--line);
  list-style: none;
}

.paywall-benefit {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--text);
  font-size: 14px;
  line-height: 20px;
}

.paywall-benefit__icon {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  color: var(--brand);
}

.paywall-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 22px;
}

.paywall-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 46px;
  padding: 0 18px;
  border: 1px solid var(--brand);
  border-radius: 8px;
  background: var(--brand);
  color: var(--on-brand);
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
  text-decoration: none;
  transition: background var(--dur-fast) ease, border-color var(--dur-fast) ease, transform var(--dur-fast) ease;
}

.paywall-cta:hover {
  background: var(--brand-hover);
  border-color: var(--brand-hover);
}

.paywall-cta:active {
  transform: translateY(1px);
}

.paywall-cta:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.paywall-later {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--text-mute);
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}

.paywall-later:hover {
  background: var(--bg-subtle);
  color: var(--text);
}

.paywall-later:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}

.paywall-fade-enter-active,
.paywall-fade-leave-active {
  transition: opacity 180ms ease;
}

.paywall-fade-enter-from,
.paywall-fade-leave-to {
  opacity: 0;
}

.paywall-fade-enter-active .paywall-dialog,
.paywall-fade-leave-active .paywall-dialog {
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}

.paywall-fade-enter-from .paywall-dialog {
  transform: translateY(10px) scale(0.98);
  opacity: 0;
}

.paywall-fade-leave-to .paywall-dialog {
  transform: translateY(6px) scale(0.99);
  opacity: 0;
}

@media (max-width: 560px) {
  .paywall-overlay {
    align-items: flex-end;
    padding: 0;
  }

  .paywall-dialog {
    max-width: none;
    padding: 24px 20px calc(20px + env(safe-area-inset-bottom, 0px));
    border-radius: 16px 16px 0 0;
    border-bottom: 0;
  }

  .paywall-fade-enter-from .paywall-dialog,
  .paywall-fade-leave-to .paywall-dialog {
    transform: translateY(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .paywall-fade-enter-active,
  .paywall-fade-leave-active {
    transition: opacity 80ms linear;
  }

  .paywall-fade-enter-active .paywall-dialog,
  .paywall-fade-leave-active .paywall-dialog,
  .paywall-fade-enter-from .paywall-dialog,
  .paywall-fade-leave-to .paywall-dialog {
    transform: none;
    transition: none;
  }

  .paywall-close,
  .paywall-cta,
  .paywall-later {
    transition: none;
  }

  .paywall-cta:active {
    transform: none;
  }
}
</style>
