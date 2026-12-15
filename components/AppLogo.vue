<template>
  <NuxtLink to="/" class="logo" aria-label="ApiHub — на главную">
    <span class="logo__mark" aria-hidden="true">
      <svg viewBox="0 0 28 28" class="logo__mark-icon" fill="none">
        <rect x="1.5" y="1.5" width="25" height="25" stroke="currentColor" stroke-width="1.6" />
        <line x1="8" y1="1.5" x2="8" y2="26.5" stroke="currentColor" stroke-width="1.4" />
        <line x1="12.5" y1="9" x2="22" y2="9" stroke="currentColor" stroke-width="1.8" />
        <line x1="12.5" y1="14" x2="22" y2="14" stroke="currentColor" stroke-width="1.8" />
        <line x1="12.5" y1="19" x2="18.5" y2="19" stroke="currentColor" stroke-width="1.8" />
        <circle cx="4.8" cy="9" r="1.1" fill="currentColor" />
        <circle cx="4.8" cy="14" r="1.1" fill="currentColor" />
        <circle cx="4.8" cy="19" r="1.1" fill="currentColor" />
      </svg>
    </span>
    <span class="logo__text">ApiHub</span>
  </NuxtLink>
</template>

<style scoped>
.logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--text);
  text-decoration: none;
  flex-shrink: 0;
}

.logo__mark {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--brand);
  background: transparent;
  border-radius: 0;
  flex-shrink: 0;
}

.logo__mark-icon {
  width: 28px;
  height: 28px;
}

.logo__text {
  font-family: var(--font-display);
  font-size: 21px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
  color: var(--text);
}

.logo:hover .logo__mark {
  color: var(--brand-hover);
}
</style>
