<script setup lang="ts">
import type { FileDiff, Library, PlanItem } from "@loadout/core";
import { onMounted, ref } from "vue";
import { useLibrary } from "../services.ts";
import BusyIndicator from "./BusyIndicator.vue";
import DiffFile from "./DiffFile.vue";
import ModalDialog from "./ModalDialog.vue";
import StatusBanner from "./StatusBanner.vue";
import StatusChip from "./StatusChip.vue";

const props = defineProps<{
  plan: Parameters<Library["diffPlanItem"]>[0];
  item: PlanItem;
  /** what applying the plan is called where it is shown, such as "syncing" */
  applying: string;
}>();
const emit = defineEmits<{ close: [] }>();

const library = useLibrary();
const diffs = ref<FileDiff[] | null>(null);
const failure = ref<string | null>(null);

const edited = (file: string) => props.item.preview.kind === "files" && props.item.preview.editedLocally.includes(file);

onMounted(async () => {
  const result = await library.diffPlanItem(props.plan, props.item.dest);
  if (result.ok) diffs.value = result.value;
  else failure.value = result.error.message;
});
</script>

<template>
  <ModalDialog
    :title="`Changes to ${item.name}`"
    @close="emit('close')"
  >
    <div class="plan-diff">
      <p class="plan-diff__lead">
        <template v-if="item.state === 'absent'">
          Nothing is here yet, so every line is what {{ applying }} writes.
        </template>
        <template v-else>
          From the copy on disk (−) to what {{ applying }} writes (+).
        </template>
        <template v-if="item.state === 'drifted'">
          Your local edits are among the − lines and will be lost.
        </template>
        <template v-else-if="item.state === 'unmanaged'">
          Loadout didn't install this copy, so the − lines are what replacing it deletes.
        </template>
      </p>
      <BusyIndicator
        v-if="!diffs && !failure"
        label="Reading both copies…"
      />
      <StatusBanner
        v-else-if="failure"
        kind="error"
        :detail="failure"
      />
      <div
        v-else
        class="plan-diff__files"
      >
        <DiffFile
          v-for="d in diffs"
          :key="d.file"
          :file="d.file"
          :diff="'diff' in d ? d.diff : undefined"
        >
          <template #badges>
            <span class="plan-diff__change">{{ d.change }}</span>
            <StatusChip
              v-if="edited(d.file)"
              tone="attention"
            >
              edited locally
            </StatusChip>
          </template>
          <p
            v-if="'skipped' in d"
            class="plan-diff__skipped"
          >
            {{ d.skipped === "binary" ? "Not text, so there is nothing to show line by line." : "Too large to diff here." }}
          </p>
        </DiffFile>
      </div>
      <div class="plan-diff__actions">
        <button
          type="button"
          class="ghost"
          @click="emit('close')"
        >
          Close
        </button>
      </div>
    </div>
  </ModalDialog>
</template>

<style scoped>
.plan-diff {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.plan-diff__lead {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.45;
  opacity: 0.75;
}
.plan-diff__files {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-height: 60vh;
  overflow: auto;
}
.plan-diff__change {
  font-family: inherit;
  font-weight: 500;
  opacity: 0.6;
}
.plan-diff__skipped {
  margin: 0;
  font-size: 0.8rem;
  opacity: 0.7;
}
.plan-diff__actions {
  display: flex;
  justify-content: flex-end;
}
</style>
