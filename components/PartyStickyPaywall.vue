<script setup lang="ts">
import { onMounted, ref } from 'vue'

defineEmits<{ (e: 'close'): void }>()

const rootRef = ref<HTMLElement | null>(null)
const ready = ref(false)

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
        Часть данных на этой странице скрыта. Для просмотра полной информации
        оформите профессиональный&nbsp;доступ
      </p>
      <NuxtLink to="/pricing" class="psp__cta">Подключить</NuxtLink>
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
  background: var(--desk-ink);
  color: #fff;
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
  justify-content: center;
  gap: 24px;
  box-sizing: border-box;
  max-width: 1440px;
  min-height: 64px;
  margin: 0 auto;
  padding: 14px 12px;
}

.psp__text {
  margin: 0;
  color: #fff;
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}

.psp__cta {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 0 16px;
  border: 0;
  border-radius: 4px;
  background: var(--signal);
  color: var(--desk-ink);
  font-family: var(--font-sans);
  font-size: 16px;
  font-weight: 500;
  line-height: 16px;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background 160ms ease;
}

.psp__cta:hover {
  background: var(--brand-hover);
  color: #fff;
}

.psp__cta:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 2px;
}

@media (max-width: 767px) {
  .psp__inner {
    flex-wrap: wrap;
    gap: 10px 12px;
    padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  }

  .psp__text {
    flex: 1 1 100%;
    font-size: 14px;
    line-height: 20px;
    text-align: center;
  }

  .psp__cta {
    min-height: 36px;
    font-size: 15px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .psp { transition: none; }
}
</style>
