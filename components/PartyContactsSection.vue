<script setup lang="ts">
import { computed } from 'vue'
import type { PartySection } from '~/utils/party-report'
import { extractContacts } from '~/utils/contacts'

const props = defineProps<{ section: PartySection }>()
const contacts = computed(() => extractContacts(props.section?.data))
</script>

<template>
  <div class="pcs" data-testid="contacts-section">
    <ul v-if="contacts.length" class="pcs__list">
      <li v-for="(item, idx) in contacts" :key="`${item.kind}-${idx}`" class="pcs__item">
        <span class="pcs__label">{{ item.label }}:</span>
        <a v-if="item.href" :href="item.href" class="pcs__link">{{ item.value }}</a>
        <span v-else class="pcs__value">{{ item.value }}</span>
      </li>
    </ul>
    <PartyNoDataNote
      v-else
      text="Контакты не переданы"
      reason="В подтверждённых сведениях источника контактные данные отсутствуют"
    />
  </div>
</template>

<style scoped>
.pcs { min-width: 0; }
.pcs__list { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.pcs__item { display: flex; flex-wrap: wrap; gap: 4px; align-items: baseline; min-width: 0; color: #35383b; font-size: 14px; line-height: 20px; overflow-wrap: anywhere; }
.pcs__label { color: #66656a; font-size: 12px; }
.pcs__link { color: var(--brand); text-decoration: underline; text-underline-offset: 2px; overflow-wrap: anywhere; }
.pcs__value { overflow-wrap: anywhere; }
</style>
