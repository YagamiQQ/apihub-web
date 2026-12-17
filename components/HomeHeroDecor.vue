<template>
  <div class="hhd" aria-hidden="true">
    <div class="hhd__card hhd__card--left">
      <div class="hhd__bar">
        <span class="hhd__dot" />
        <span class="hhd__bar-text">Карточка компании</span>
      </div>
      <div class="hhd__rows">
        <span class="hhd__line hhd__line--strong" />
        <span class="hhd__line hhd__line--wide" />
        <span class="hhd__line" />
      </div>
      <div class="hhd__badges">
        <span class="hhd__badge hhd__badge--ok">Действующая</span>
        <span class="hhd__badge hhd__badge--muted">МСП</span>
      </div>
      <div class="hhd__mini-bars">
        <span style="height: 34%" />
        <span style="height: 52%" />
        <span class="is-accent" style="height: 78%" />
        <span style="height: 46%" />
      </div>
    </div>

    <div class="hhd__card hhd__card--right">
      <div class="hhd__bar">
        <span class="hhd__dot hhd__dot--teal" />
        <span class="hhd__bar-text">Финансы · ГИР БО</span>
      </div>
      <p class="hhd__kpi">185 млн ₽</p>
      <p class="hhd__kpi-note">Выручка · 2025 <span>+14%</span></p>
      <svg class="hhd__spark" viewBox="0 0 190 64" role="presentation">
        <line x1="0" y1="58" x2="190" y2="58" stroke="var(--line)" stroke-width="1" />
        <rect x="16" y="34" width="24" height="24" rx="3" fill="var(--brand-300)" />
        <rect x="74" y="23" width="24" height="35" rx="3" fill="var(--brand-300)" />
        <rect x="132" y="8" width="24" height="50" rx="3" fill="var(--brand)" />
        <path d="M28 28 L86 17 L144 4" fill="none" stroke="var(--teal)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        <circle cx="144" cy="4" r="3.2" fill="var(--surface)" stroke="var(--teal)" stroke-width="1.8" />
      </svg>
    </div>

    <div class="hhd__card hhd__card--bottom">
      <div class="hhd__shield">
        <UIcon name="i-lucide-shield-check" aria-hidden="true" />
      </div>
      <div>
        <p class="hhd__risk">Рисков не выявлено</p>
        <p class="hhd__risk-note">15 источников · 2026.12</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hhd {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
}
.hhd__card {
  position: absolute;
  padding: 12px 13px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: 0 18px 40px var(--overlay-soft), 0 2px 6px var(--overlay-soft);
  will-change: transform;
}
.hhd__card--left {
  top: 96px;
  left: 12px;
  width: 188px;
  transform: rotate(-5deg);
}
.hhd__card--right {
  top: 74px;
  right: 12px;
  width: 212px;
  transform: rotate(4deg);
}
.hhd__card--bottom {
  bottom: 22px;
  left: 6px;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 208px;
  transform: rotate(2deg);
}
.hhd__bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 9px;
}
.hhd__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--brand);
}
.hhd__dot--teal { background: var(--teal); }
.hhd__bar-text {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.hhd__rows {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.hhd__line {
  display: block;
  width: 60%;
  height: 4px;
  border-radius: 2px;
  background: var(--line);
}
.hhd__line--strong {
  width: 82%;
  height: 6px;
  background: var(--text);
  opacity: 0.75;
}
.hhd__line--wide { width: 100%; }
.hhd__badges {
  display: flex;
  gap: 5px;
  margin-top: 10px;
}
.hhd__badge {
  padding: 2px 6px;
  border-radius: 3px;
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 500;
  line-height: 1.4;
}
.hhd__badge--ok {
  background: var(--ok-bg);
  color: var(--text);
  border: 1px solid var(--ok-border);
}
.hhd__badge--muted {
  background: var(--bg-subtle);
  color: var(--text-soft);
  border: 1px solid var(--line);
}
.hhd__mini-bars {
  display: flex;
  align-items: flex-end;
  gap: 5px;
  height: 42px;
  margin-top: 11px;
  padding: 0 2px;
  border-bottom: 1px solid var(--line);
}
.hhd__mini-bars span {
  flex: 1;
  border-radius: 2px 2px 0 0;
  background: var(--brand-200);
}
.hhd__mini-bars .is-accent { background: var(--brand); }
.hhd__kpi {
  margin: 0;
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 21px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.hhd__kpi-note {
  margin: 3px 0 6px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
}
.hhd__kpi-note span { color: var(--ok); }
.hhd__spark {
  display: block;
  width: 100%;
  height: auto;
}
.hhd__shield {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--ok-bg);
  color: var(--ok);
  font-size: 19px;
}
.hhd__risk {
  margin: 0;
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.25;
}
.hhd__risk-note {
  margin: 2px 0 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8.5px;
  line-height: 1.4;
}

@keyframes hhd-left-in {
  from { opacity: 0; transform: translateX(-135%) rotate(-12deg); }
  to { transform: translateX(0) rotate(-5deg); }
}
@keyframes hhd-right-in {
  from { opacity: 0; transform: translateX(135%) rotate(12deg); }
  to { transform: translateX(0) rotate(4deg); }
}
@keyframes hhd-bottom-in {
  from { opacity: 0; transform: translateY(150%) rotate(8deg); }
  to { transform: translateY(0) rotate(2deg); }
}
@keyframes hhd-float {
  from { transform: translateY(0) rotate(var(--rot, 0deg)); }
  to { transform: translateY(-7px) rotate(var(--rot, 0deg)); }
}
@media (prefers-reduced-motion: no-preference) {
  .hhd__card--left {
    --rot: -5deg;
    animation: hhd-left-in 0.85s 0.12s var(--ease-out) both, hhd-float 8s 1.2s ease-in-out infinite alternate;
  }
  .hhd__card--right {
    --rot: 4deg;
    animation: hhd-right-in 0.9s 0.22s var(--ease-out) both, hhd-float 9s 1.4s ease-in-out infinite alternate-reverse;
  }
  .hhd__card--bottom {
    --rot: 2deg;
    animation: hhd-bottom-in 0.85s 0.34s var(--ease-out) both, hhd-float 7s 1.6s ease-in-out infinite alternate;
  }
}
@media (prefers-reduced-motion: reduce) {
  .hhd__card { animation: none; }
}
@media (max-width: 1180px) {
  .hhd__card--left { left: -70px; }
  .hhd__card--right { right: -62px; }
  .hhd__card { opacity: 1 }
}
@media (max-width: 1040px) {
  .hhd { display: none; }
}
</style>
