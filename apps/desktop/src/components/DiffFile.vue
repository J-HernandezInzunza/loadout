<script setup lang="ts">
import { computed } from "vue";

/**
 * One file of a diff: its name, then its lines coloured by what happens to them. Sync, install and sending
 * edits back all show changes through this, so one change reads the same wherever it is shown.
 */
const props = defineProps<{
  file: string;
  /** a unified diff of this file, from `diffPlanItem` or git; omitted when there is nothing to show line by line */
  diff?: string | undefined;
}>();

type Line = { kind: "hunk" | "add" | "del" | "same"; text: string };

/** From the first hunk on: the header before it (`diff --git`, `index`, `---`, `+++`) repeats the name above. */
const lines = computed<Line[]>(() => {
  const all = props.diff?.split("\n") ?? [];
  const start = all.findIndex((text) => text.startsWith("@@"));
  if (start === -1) return [];
  const body = all.slice(start);
  if (body.at(-1) === "") body.pop();
  return body.map((text) => {
    if (text.startsWith("@@")) return { kind: "hunk", text };
    if (text.startsWith("+")) return { kind: "add", text };
    if (text.startsWith("-")) return { kind: "del", text };
    return { kind: "same", text };
  });
});
</script>

<template>
  <section class="diff-file">
    <h3 class="diff-file__name">
      {{ file }}
      <!-- What happens to the file, such as "modified" or an edited-locally chip. -->
      <slot name="badges" />
    </h3>
    <!-- Why there are no lines, when there aren't any. -->
    <slot />
    <pre
      v-if="lines.length"
      class="diff-file__lines"
    ><span
      v-for="(line, i) in lines"
      :key="i"
      class="diff-file__line"
      :class="`diff-file__line--${line.kind}`"
    >{{ line.text }}</span></pre>
  </section>
</template>

<style scoped>
.diff-file__name {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  margin: 0 0 0.4rem;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.8rem;
  overflow-wrap: anywhere;
}
.diff-file__lines {
  margin: 0;
  padding: 0.4rem 0;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background: var(--surface-raised);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  line-height: 1.5;
}
/* Wrapped, not scrolled: catalog files are prose, and a sideways scroll hides the end of the sentence that changed. */
.diff-file__line {
  display: block;
  padding-inline: 0.6rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.diff-file__line--hunk {
  opacity: 0.55;
}
.diff-file__line--add {
  color: var(--status-ok-ink);
  background: var(--status-ok-tint);
}
.diff-file__line--del {
  color: var(--status-danger-ink);
  background: var(--status-danger-tint);
}
</style>
