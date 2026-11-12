<template>
  <div class="site">
    <a class="skip-link" href="#main">Перейти к содержимому</a>
    <AppHeader />
    <main id="main" tabindex="-1"><slot /></main>
    <AppFooter />
  </div>
</template>

<style scoped>
/* Skip-link: видим только при фокусе с клавиатуры, первым в порядке табуляции. */
.skip-link {
  position: absolute;
  left: 16px;
  top: -60px;
  z-index: 1000;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 600;
  color: #fff;
  background: var(--brand, #1d4ed8);
  border-radius: 8px;
  transition: top 120ms ease;
}

.skip-link:focus,
.skip-link:focus-visible {
  top: 12px;
  outline: 2px solid #fff;
  outline-offset: 2px;
}
</style>
