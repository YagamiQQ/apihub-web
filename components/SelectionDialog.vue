<script setup lang="ts">
defineProps<{ title: string }>()
defineEmits<{ cancel: [] }>()
const panel = ref<HTMLDialogElement>()
onMounted(() => {
  panel.value?.showModal()
  panel.value?.querySelector('input')?.focus()
})
onBeforeUnmount(() => panel.value?.close())
</script>

<template>
  <dialog ref="panel" class="picker" :aria-label="title" @cancel.prevent="$emit('cancel')" @click.self="$emit('cancel')">
    <div class="picker-content" @keydown.enter="($event.target as HTMLElement).tagName === 'INPUT' && $event.preventDefault()">
      <header>
        <h3>{{ title }}</h3>
        <button type="button" aria-label="Закрыть без сохранения" @click="$emit('cancel')">×</button>
      </header>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
:global(html:has(dialog.picker[open])) { overflow:hidden }
.picker { margin:auto; padding:0; border:0; width:min(800px, 94vw); max-width:none; max-height:none; border-radius:14px; color:var(--text); box-shadow:var(--shadow-lg) }
.picker::backdrop { background:rgb(12 23 51 / 42%) }
.picker-content { display:flex; flex-direction:column; gap:12px; height:min(730px, 90dvh); padding:0 22px 16px; overflow:auto }
header { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-block:12px; border-bottom:1px solid var(--line) }
h3 { font-size:clamp(18px, 3vw, 23px); line-height:1.2 }
header button { flex:none; width:44px; height:44px; cursor:pointer; font-size:26px; color:var(--text-soft); border-radius:8px }
header button:hover { background:var(--bg) }
.picker-content > :deep(:not(.csf__tree-scroll)) { flex-shrink:0 }
@media(max-width:640px) {
  .picker { width:100%; border-radius:0 }
  .picker-content { height:100dvh; padding:0 14px max(12px, env(safe-area-inset-bottom)); gap:8px }
  header { padding-block:6px }
}
</style>
