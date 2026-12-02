<script setup lang="ts">
/** A glyph before a chip's words: a pin for a catalog pin, a lock for a commit the catalog holds. */
defineProps<{ kind: "pin" | "lock" }>();
</script>

<template>
  <svg
    class="chip-icon"
    :class="`chip-icon--${kind}`"
    viewBox="0 0 16 16"
    aria-hidden="true"
  >
    <template v-if="kind === 'pin'">
      <path d="M5 2h6M6.5 2v3.5L4.5 9h7l-2-3.5V2M8 9v5" />
    </template>
    <template v-else>
      <rect
        x="3.5"
        y="7"
        width="9"
        height="7"
        rx="1.5"
      />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </template>
  </svg>
</template>

<style scoped>
.chip-icon {
  width: 0.9em;
  height: 0.9em;
  margin-right: 0.25em;
  vertical-align: -0.08em;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
