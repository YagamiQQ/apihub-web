<template>
  <NuxtLink to="/" class="logo" aria-label="ApiHub — на главную">
    <span class="logo__mark" aria-hidden="true">
      <svg viewBox="0 0 28 28" class="logo__mark-icon" fill="none">
        <path fill="currentColor" fill-rule="evenodd" d="M1 7 14 0l13 7v14l-13 7-13-7zm4 2.4v9.2l3 1.7v-9.2l6-3.3 6 3.3v9.2l3-1.7V9.4L14 4.5zm7 4v9l2 1.1 2-1.1v-9l-2-1.1z"/>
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
.logo .logo__text { font: 600 24px/1 Rubik, sans-serif; letter-spacing: -.055em; color: inherit; }
.logo .logo__mark { color: inherit; }
</style>
