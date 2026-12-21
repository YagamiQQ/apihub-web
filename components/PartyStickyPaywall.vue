<template>
  <div
    class="psp"
    role="region"
    aria-label="Уведомление о скрытых данных"
  >
    <div class="psp__inner">
      <p class="psp__text">
        Доступ к части сведений ограничен тарифом.
      </p>
      <NuxtLink to="/pricing" class="psp__cta">Сравнить тарифы</NuxtLink>
    </div>
  </div>
</template>

<style scoped>
.psp {
  position: static;
  background: var(--desk-ink);
  color: #fff;
  font-family: var(--font-sans);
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
  min-height: var(--control-min-height);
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
