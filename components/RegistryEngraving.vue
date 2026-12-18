<template>
  <div class="engraving" aria-hidden="true">
    <svg viewBox="0 0 1440 460" preserveAspectRatio="xMidYMid slice" fill="none">
      <g stroke="currentColor" stroke-width=".85">
        <path v-for="i in 28" :key="i" :d="`M-30 ${30 + i * 7} C${320 - i * 9} ${-200 + i * 12} ${50 + i * 4} ${430 - i * 9} ${-40 + i * 11} 490`" />
        <path v-for="i in 34" :key="`r${i}`" :d="`M${1050 + i * 11} -25 C${1520 - i * 4} ${30 + i * 6} ${1080 + i * 7} ${580 - i * 15} 1490 ${375 - i * 9}`" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.engraving { position: absolute; inset: 0; overflow: hidden; pointer-events: none; color: var(--etch); }
svg { width: 100%; height: 100%; }
@media (prefers-reduced-motion: no-preference) {
  svg { animation: unfold 1s ease-out; }
  @keyframes unfold { from { opacity: 0; transform: scale(1.09); } }
}
@media (max-width: 900px) { svg { width: 135%; margin-left: -17%; opacity: .4; } }
</style>
