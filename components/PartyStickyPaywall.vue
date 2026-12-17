<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const emit = defineEmits<{ (e: 'close'): void }>()

const { openPaywall } = usePaywallModal()
const rootRef = ref<HTMLElement | null>(null)
const ready = ref(false)

function open() {
  openPaywall({
    title: 'Доступ к полной информации ограничен',
    context: 'Полная версия',
  })
}

function onMountedReady() {
  if (!import.meta.client) return
  requestAnimationFrame(() => {
    ready.value = true
  })
}

onMounted(() => {
  ready.value = false
  onMountedReady()
})

onBeforeUnmount(() => {
  ready.value = false
})
</script>

<template>
  <div
    ref="rootRef"
    class="psp"
    :class="{ 'psp--visible': ready }"
    role="region"
    aria-label="Уведомление о скрытых данных"
  >
    <div class="psp__inner">
      <p class="psp__text">
        <UIcon name="i-lucide-lock-keyhole" class="psp__icon" aria-hidden="true" />
        <span>
          <strong>Часть данных на этой странице скрыта.</strong>
          Для просмотра полной информации оформите профессиональный доступ
        </span>
      </p>
      <div class="psp__actions">
        <button type="button" class="psp__cta" @click="open">Подключить</button>
        <button
          type="button"
          class="psp__close"
          aria-label="Закрыть уведомление о скрытых данных"
          @click="emit('close')"
        >
          <UIcon name="i-lucide-x" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.psp {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1080;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  background: #fff;
  border-top: 1px solid #d9e2f2;
  box-shadow: 0 -8px 24px rgba(15, 23, 42, 0.12);
  font-family: var(--font-sans);
  opacity: 0;
  transform: translateY(100%);
  transition: opacity 180ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}

.psp--visible {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}

.psp__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
  max-width: 1440px;
  margin: 0 auto;
}

.psp__text {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  margin: 0;
  color: #35383b;
  font-size: 13.5px;
  line-height: 19px;
}

.psp__text strong {
  color: #0c0e31;
  font-weight: 600;
}

.psp__icon {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  color: var(--brand, #0354d8);
}

.psp__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
}

.psp__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 18px;
  border: 1px solid var(--brand, #0354d8);
  border-radius: 4px;
  background: var(--brand, #0354d8);
  color: #fff;
  font-family: var(--font-sans);
  font-size: 13.5px;
  font-weight: 500;
  line-height: 18px;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease;
}

.psp__cta:hover {
  background: var(--brand-hover, #0243b5);
  border-color: var(--brand-hover, #0243b5);
}

.psp__cta:focus-visible {
  outline: 2px solid var(--brand, #0354d8);
  outline-offset: 2px;
}

.psp__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: #666;
  font-size: 18px;
  cursor: pointer;
  transition: background 160ms ease, color 160ms ease;
}

.psp__close:hover {
  background: #f1f1f1;
  color: #0c0e31;
}

.psp__close:focus-visible {
  outline: 2px solid var(--brand, #0354d8);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .psp {
    padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  }

  .psp__inner {
    align-items: flex-start;
    gap: 8px;
  }

  .psp__actions {
    flex-direction: column-reverse;
  }

  .psp__cta {
    min-height: 42px;
    padding: 0 14px;
  }

  .psp__close {
    width: 34px;
    height: 34px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .psp,
  .psp__cta,
  .psp__close {
    transition: none;
  }

  .psp {
    transform: none;
  }
}
</style>
