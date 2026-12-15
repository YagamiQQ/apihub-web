<template>
  <div class="site">
    <a class="skip-link" href="#main">Перейти к содержимому</a>
    <AppHeader />
    <main id="main" tabindex="-1"><slot /></main>
    <AppFooter />
  </div>
</template>

<style scoped>
.site {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.site main {
  flex: 1;
}

.skip-link {
  position: absolute;
  left: 16px;
  top: -72px;
  z-index: 1000;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: 600;
  color: var(--on-brand);
  background: var(--brand);
  border-radius: var(--radius-sm);
  transition: top var(--dur-fast) ease;
}

.skip-link:focus,
.skip-link:focus-visible {
  top: 12px;
  outline: 2px solid var(--on-brand);
  outline-offset: 2px;
}
</style>
