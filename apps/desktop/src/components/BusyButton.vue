<script setup lang="ts">
/**
 * A page's main action that shows its own work. The label and the busy label share one grid cell, so the button
 * keeps the width of the longer one and nothing beside or below it moves when the work starts; and it stays at full
 * strength while busy, since a faded button reads as disabled rather than working. The busy label is drawn by CSS,
 * so the button's text stays its label, and while busy it is named by the busy label instead.
 */
defineProps<{
  busy: boolean;
  /** what the button says while its work runs, such as "Syncing…" */
  busyLabel: string;
}>();
</script>

<template>
  <button
    type="button"
    class="busy-button"
    :aria-busy="busy"
    :aria-label="busy ? busyLabel : undefined"
  >
    <span
      class="busy-button__face"
      :class="{ 'busy-button__face--hidden': busy }"
    ><slot /></span>
    <span
      class="busy-button__face busy-button__working"
      :class="{ 'busy-button__face--hidden': !busy }"
      :data-label="busyLabel"
      aria-hidden="true"
    ><span class="busy-button__spinner" /></span>
  </button>
</template>

<style scoped>
.busy-button {
  display: inline-grid;
}
.busy-button[aria-busy="true"]:disabled {
  opacity: 1;
  cursor: progress;
}
.busy-button__face {
  grid-area: 1 / 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
}
.busy-button__face--hidden {
  visibility: hidden;
}
.busy-button__working::after {
  content: attr(data-label);
}
.busy-button__spinner {
  width: 0.8rem;
  height: 0.8rem;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-top-color: transparent;
  animation: busy-button-spin 0.7s linear infinite;
}

@keyframes busy-button-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .busy-button__spinner {
    animation: none;
    /* Without the spin the ring says nothing, so a filled dot carries the state instead. */
    border-top-color: currentColor;
    background: currentColor;
  }
}
</style>
