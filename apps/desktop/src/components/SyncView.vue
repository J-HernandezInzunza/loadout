<script setup lang="ts">
import { discardsEdits, type Library, type PlanItem } from "@loadout/core";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { describeSyncState, hasDiff, isUnchanged, summarizeChanges, syncTone } from "../catalog.ts";
import { useLibrary } from "../services.ts";
import { useActivityStore } from "../stores/activity.ts";
import { useCatalogStore } from "../stores/catalog.ts";
import { useViewStore } from "../stores/views.ts";
import { planItemVersion, versionLine } from "../version.ts";
import BusyIndicator from "./BusyIndicator.vue";
import PageHeader from "./PageHeader.vue";
import PlanItemDiff from "./PlanItemDiff.vue";
import StatusBanner from "./StatusBanner.vue";
import StatusChip from "./StatusChip.vue";
import UiCheckbox from "./ui/UiCheckbox.vue";

type Plan = Parameters<Library["applySync"]>[0];
type Report = Extract<Awaited<ReturnType<Library["applySync"]>>, { ok: true }>["value"];

const library = useLibrary();
const activity = useActivityStore();
const catalog = useCatalogStore();
const views = useViewStore();

const plan = ref<Plan | null>(null);
const report = ref<Report | null>(null);
const loading = ref(false);
const failure = ref<string | null>(null);
const acknowledged = ref(false);
/** the item whose changes are open in a dialog */
const viewing = ref<PlanItem | null>(null);

const toUpdate = computed(() => plan.value?.items ?? []);
/** each loadout with members to rebuild; its edited copies need no acknowledgement, since only Loadout writes there */
const loadoutPlans = computed(() => plan.value?.loadouts.filter((l) => l.items.length) ?? []);
const loadoutItems = computed(() => loadoutPlans.value.flatMap((l) => l.items));
/** Force re-fetch lists every copy; those whose files match their source count as up to date, not as updates. */
const unchanged = computed(() => [...toUpdate.value, ...loadoutItems.value].filter(isUnchanged));
const pending = computed(() => toUpdate.value.length + loadoutItems.value.length - unchanged.value.length);
const upToDate = computed(
  () => (plan.value?.upToDate.length ?? 0) + (plan.value?.loadouts.reduce((n, l) => n + l.upToDate.length, 0) ?? 0) + unchanged.value.length,
);
const drifted = computed(() => (plan.value ? discardsEdits(plan.value) : []));
const canApply = computed(() => [...toUpdate.value, ...loadoutItems.value].some((i) => i.status === "ready") && (!drifted.value.length || acknowledged.value));
type Synced = Report["synced"][number];
const touched = (i: Synced) => summarizeChanges(i.preview) !== "no changes";
/** each loadout whose members changed or failed; a member re-fetched with no changes is up to date, as at the top */
const loadoutOutcomes = computed(() =>
  (report.value?.loadouts ?? []).map((l) => ({ ...l, synced: l.synced.filter(touched) })).filter((l) => l.synced.length || l.failed.length),
);
const allSynced = computed(() => [...(report.value?.synced ?? []), ...(report.value?.loadouts.flatMap((l) => l.synced) ?? [])]);
/** "updated" means files were touched, not merely that the item ran */
const updated = computed(() => allSynced.value.filter(touched));
const syncedChanged = computed(() => report.value?.synced.filter(touched) ?? []);
/** up to date before the run, and what a forced run re-fetched only to find it matched */
const unchangedEntries = computed(() => [...(report.value?.upToDate ?? []), ...(report.value?.synced.filter((i) => !touched(i)) ?? [])]);
const reportedUpToDate = computed(() => {
  const loadoutUpToDate = report.value?.loadouts.reduce((n, l) => n + l.upToDate.length, 0) ?? 0;
  return (report.value?.upToDate.length ?? 0) + loadoutUpToDate + allSynced.value.length - updated.value.length;
});
const reportedFailed = computed(() => (report.value?.failed.length ?? 0) + (report.value?.loadouts.reduce((n, l) => n + l.failed.length, 0) ?? 0));
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

async function discard() {
  const issued = plan.value;
  plan.value = null;
  viewing.value = null;
  if (issued) await library.discardPlan(issued);
}

/** Checks every installed entry against its source; nothing is written until Sync is pressed. */
async function check(force = false) {
  await discard();
  report.value = null;
  failure.value = null;
  acknowledged.value = false;
  loading.value = true;
  const planned = await activity.withActivity("checking every installed entry against its source…", (signal) => library.planSync({ force, signal }));
  loading.value = false;
  if (planned.ok) plan.value = planned.value;
  else failure.value = planned.error.message;
}

async function apply() {
  const issued = plan.value;
  if (!issued) return;
  loading.value = true;
  const applied = await activity.withActivity("syncing installed entries…", (signal) => library.applySync(issued, { signal }));
  loading.value = false;
  plan.value = null;
  if (!applied.ok) {
    failure.value = applied.error.message;
    return;
  }
  report.value = applied.value;
  await catalog.reload();
}

onMounted(() => check());
onUnmounted(() => void discard());
</script>

<template>
  <section class="view">
    <PageHeader
      title="Sync"
      back="Loadout"
      @back="views.sync = false"
    >
      <template #actions>
        <button
          type="button"
          class="ghost"
          :disabled="loading"
          @click="check()"
        >
          {{ loading ? "Checking…" : "Check again" }}
        </button>
        <button
          type="button"
          class="ghost"
          :disabled="loading"
          @click="check(true)"
        >
          Force re-fetch
        </button>
      </template>

      <BusyIndicator
        v-if="loading"
        label="Checking every installed entry against its source…"
      />
      <StatusBanner
        v-else-if="failure"
        kind="error"
        :detail="failure"
      />

      <template v-else-if="plan">
        <p class="sync__summary fade-in">
          <strong
            v-if="pending"
            class="sync__count"
          >{{ pending }} to update</strong>
          <strong
            v-else
            class="sync__count sync__count--quiet"
          >Everything is up to date</strong>
          <span> · {{ upToDate }} already up to date</span>
          <span> · nothing has been written</span>
        </p>
        <p
          v-if="drifted.length"
          class="sync__warning"
        >
          {{ drifted.map((i) => i.name).join(", ") }} {{ plural(drifted.length, "has", "have") }} local edits; syncing
          replaces them with the catalog's copy.
        </p>
        <ul
          v-if="toUpdate.length"
          class="sync__list fade-in"
        >
          <li
            v-for="item in toUpdate"
            :key="item.dest"
            class="sync__item"
            :class="isUnchanged(item) ? 'sync__item--quiet' : { 'sync__item--changed': true, 'sync__item--drifted': item.state === 'drifted' }"
          >
            <div class="sync__head">
              <span class="sync__name">{{ item.name }}</span>
              <span
                v-if="item.requiredBy.length"
                class="sync__badge"
              >dependency</span>
              <StatusChip :tone="syncTone(item)">
                {{ describeSyncState(item) }}
              </StatusChip>
              <span
                v-if="planItemVersion(item)"
                class="sync__version"
              >{{ planItemVersion(item) }}</span>
              <span
                v-if="item.status !== 'ready'"
                class="sync__detail"
              >can't sync: {{ item.reason }}</span>
              <button
                v-if="hasDiff(item)"
                type="button"
                class="ghost btn-sm sync__view"
                @click="viewing = item"
              >
                View changes
              </button>
            </div>
          </li>
        </ul>
        <section
          v-for="l in loadoutPlans"
          :key="l.name"
          class="sync__loadout stack__heading"
        >
          <h3 class="sync__section">
            In loadout {{ l.name }} · {{ l.items.length }}
          </h3>
          <ul class="sync__list fade-in">
            <li
              v-for="item in l.items"
              :key="item.dest"
              class="sync__item"
              :class="isUnchanged(item) ? 'sync__item--quiet' : 'sync__item--changed'"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <StatusChip :tone="syncTone(item)">
                  {{ describeSyncState(item) }}
                </StatusChip>
                <span
                  v-if="planItemVersion(item)"
                  class="sync__version"
                >{{ planItemVersion(item) }}</span>
                <span
                  v-if="item.status !== 'ready'"
                  class="sync__detail"
                >can't sync: {{ item.reason }}</span>
                <button
                  v-if="hasDiff(item)"
                  type="button"
                  class="ghost btn-sm sync__view"
                  @click="viewing = item"
                >
                  View changes
                </button>
              </div>
            </li>
          </ul>
        </section>
        <template v-if="plan.upToDate.length">
          <h3 class="sync__section stack__heading">
            Already up to date · {{ plan.upToDate.length }}
          </h3>
          <ul class="sync__list">
            <li
              v-for="item in plan.upToDate"
              :key="`${item.type}:${item.name}`"
              class="sync__item sync__item--quiet"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span
                  v-if="versionLine(item.ref, item.commit, item.commit)"
                  class="sync__version"
                >{{ versionLine(item.ref, item.commit, item.commit) }}</span>
              </div>
            </li>
          </ul>
        </template>
        <template v-if="plan.unmanaged.length">
          <h3 class="sync__section stack__heading">
            Left alone · {{ plan.unmanaged.length }}
          </h3>
          <p class="sync__note">
            Loadout didn't install the copies at these destinations, so sync never overwrites them.
          </p>
          <ul class="sync__list">
            <li
              v-for="item in plan.unmanaged"
              :key="item.dest"
              class="sync__item sync__item--quiet"
            >
              <span class="sync__name">{{ item.name }}</span>
              <span class="sync__detail">{{ item.dest }}</span>
            </li>
          </ul>
        </template>
        <label
          v-if="drifted.length"
          class="sync__ack"
        >
          <UiCheckbox
            v-model="acknowledged"
          />
          Overwrite {{ drifted.length }} locally edited {{ plural(drifted.length, "copy", "copies") }}, discarding those edits.
        </label>
        <button
          v-if="pending"
          type="button"
          :disabled="!canApply"
          @click="apply()"
        >
          Sync
        </button>
      </template>

      <template v-else-if="report">
        <p class="sync__summary fade-in">
          <strong
            v-if="updated.length"
            class="sync__count"
          >{{ updated.length }} updated</strong>
          <strong
            v-else
            class="sync__count sync__count--quiet"
          >Nothing changed</strong>
          <span> · {{ reportedUpToDate }} already up to date</span>
          <span
            v-if="reportedFailed"
            class="sync__count--failed"
          > · {{ reportedFailed }} failed</span>
          <span
            v-if="report.missing.length"
            class="sync__count--gone"
          > · {{ report.missing.length }} gone from disk</span>
        </p>
        <template v-if="report.failed.length">
          <h3 class="sync__section sync__section--error stack__heading">
            Failed
          </h3>
          <ul class="sync__list fade-in">
            <li
              v-for="item in report.failed"
              :key="item.name"
              class="sync__item sync__item--error"
            >
              <span class="sync__name">{{ item.name }}</span>
              <span class="sync__detail">{{ item.reason }}</span>
            </li>
          </ul>
        </template>
        <template v-if="report.missing.length">
          <h3 class="sync__section sync__section--gone stack__heading">
            Gone from disk · {{ report.missing.length }}
          </h3>
          <p class="sync__note">
            The record was kept and nothing was deleted. Install one of these again to put a copy back, or uninstall it
            to drop the record.
          </p>
          <ul class="sync__list fade-in">
            <li
              v-for="item in report.missing"
              :key="item.dest"
              class="sync__item sync__item--gone"
            >
              <span class="sync__name">{{ item.name }}</span>
              <p class="sync__path">
                {{ item.dest }}
              </p>
            </li>
          </ul>
        </template>
        <template v-if="syncedChanged.length">
          <h3 class="sync__section sync__section--changed stack__heading">
            Synced · {{ syncedChanged.length }}
          </h3>
          <ul class="sync__list fade-in">
            <li
              v-for="item in syncedChanged"
              :key="item.dest"
              class="sync__item sync__item--changed"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__badge">{{ summarizeChanges(item.preview) }}</span>
              </div>
              <ul
                v-if="item.preview.kind === 'files' && !item.preview.newInstall"
                class="sync__files"
              >
                <li
                  v-for="file in item.preview.modified"
                  :key="`~${file}`"
                  class="sync__file"
                >
                  ~ {{ file }}
                </li>
                <li
                  v-for="file in item.preview.added"
                  :key="`+${file}`"
                  class="sync__file"
                >
                  + {{ file }}
                </li>
                <li
                  v-for="file in item.preview.removed"
                  :key="`-${file}`"
                  class="sync__file"
                >
                  - {{ file }}
                </li>
              </ul>
            </li>
          </ul>
        </template>
        <section
          v-for="l in loadoutOutcomes"
          :key="l.name"
          class="sync__loadout stack__heading"
        >
          <h3 class="sync__section">
            Loadout {{ l.name }} · {{ l.synced.length }} synced
          </h3>
          <ul class="sync__list fade-in">
            <li
              v-for="item in l.failed"
              :key="`${item.type}:${item.name}`"
              class="sync__item sync__item--error"
            >
              <span class="sync__name">{{ item.name }}</span>
              <span class="sync__detail">{{ item.reason }}</span>
            </li>
            <li
              v-for="item in l.synced"
              :key="item.dest"
              class="sync__item sync__item--changed"
            >
              <span class="sync__name">{{ item.name }}</span>
              <span class="sync__badge">{{ summarizeChanges(item.preview) }}</span>
            </li>
          </ul>
        </section>
        <template v-if="report.dependencies.length">
          <h3 class="sync__section sync__section--changed stack__heading">
            Also installed · {{ report.dependencies.length }}
          </h3>
          <ul class="sync__list fade-in">
            <li
              v-for="item in report.dependencies"
              :key="`${item.type}:${item.name}`"
              class="sync__item sync__item--changed"
            >
              <span class="sync__name">{{ item.name }}</span>
              <span class="sync__detail">was not installed · required by {{ item.requiredBy.join(", ") }}</span>
            </li>
          </ul>
        </template>
        <template v-if="report.unmanaged.length">
          <h3 class="sync__section stack__heading">
            Left alone · {{ report.unmanaged.length }}
          </h3>
          <ul class="sync__list">
            <li
              v-for="item in report.unmanaged"
              :key="item.dest"
              class="sync__item sync__item--quiet"
            >
              <span class="sync__name">{{ item.name }}</span>
              <span class="sync__detail">Loadout didn't install the copy at {{ item.dest }}</span>
            </li>
          </ul>
        </template>
        <details
          v-if="unchangedEntries.length"
          class="sync__unchanged stack__heading fade-in"
        >
          <summary class="sync__unchanged-summary">
            {{ unchangedEntries.length }} entries unchanged
          </summary>
          <ul class="sync__list">
            <li
              v-for="item in unchangedEntries"
              :key="`${item.type}:${item.name}`"
              class="sync__item sync__item--quiet"
            >
              <span class="sync__name">{{ item.name }}</span>
            </li>
          </ul>
        </details>
      </template>
    </PageHeader>
    <PlanItemDiff
      v-if="plan && viewing"
      :plan="plan"
      :item="viewing"
      applying="syncing"
      @close="viewing = null"
    />
  </section>
</template>

<style scoped>
.sync__summary {
  font-size: 0.85rem;
  opacity: 0.7;
}
.sync__count {
  font-weight: 600;
  color: var(--accent-bright);
  opacity: 1;
}
.sync__count--quiet {
  color: inherit;
  font-weight: 500;
}
.sync__count--failed {
  color: var(--status-danger-ink);
}
.sync__count--gone {
  color: var(--status-attention-ink);
}
.sync__warning {
  padding: 0.65rem 0.85rem;
  border-radius: 8px;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--status-attention-ink);
  background: var(--status-attention-tint);
}
.sync__section {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.5;
}
.sync__section--error {
  color: var(--status-danger-ink);
  opacity: 0.85;
}
.sync__section--changed {
  color: var(--accent-bright);
  opacity: 0.9;
}
.sync__section--gone {
  color: var(--status-attention-ink);
  opacity: 0.85;
}
.sync__note {
  font-size: 0.8rem;
  line-height: 1.45;
  opacity: 0.7;
}
.sync__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.sync__item {
  padding: 0.55rem 0.85rem;
  border-radius: 8px;
  background: var(--surface-raised);
  font-size: 0.83rem;
}
.sync__item--error {
  border-left: 3px solid var(--status-danger-ink);
}
.sync__item--changed {
  padding: 0.7rem 0.85rem;
  border-left: 3px solid var(--accent-bright);
  background: var(--accent-tint);
}
.sync__item--drifted {
  border-left-color: var(--status-attention-ink);
  background: var(--status-attention-tint);
}
.sync__item--gone {
  border-left: 3px solid var(--status-attention-ink);
  background: var(--status-attention-tint);
}
.sync__item--quiet {
  opacity: 0.6;
}
.sync__path {
  margin: 0.3rem 0 0;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  opacity: 0.7;
  overflow-wrap: anywhere;
}
.sync__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.4rem;
}
.sync__name {
  font-weight: 600;
  margin-right: 0.5rem;
}
.sync__version {
  font-size: 0.78rem;
  opacity: 0.7;
}
.sync__view {
  margin-left: auto;
}
.sync__badge {
  padding: 0.1rem 0.4rem;
  border-radius: 5px;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--accent-ink);
  background: var(--accent-tint);
}
.sync__badge--warn {
  color: var(--status-attention-ink);
  background: var(--status-attention-tint);
}
.sync__detail {
  opacity: 0.7;
  overflow-wrap: anywhere;
}
.sync__files {
  list-style: none;
  margin: 0.4rem 0 0;
  padding: 0;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
}
.sync__glyph {
  display: inline-block;
  width: 0.8rem;
  font-weight: 700;
}
.sync__file--added {
  color: var(--status-ok-ink);
}
.sync__file--modified {
  color: var(--status-attention-ink);
}
.sync__file--removed {
  color: var(--status-danger-ink);
}
.sync__unchanged-summary {
  cursor: pointer;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.5;
  margin-bottom: 0.5rem;
}

.sync__ack {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  font-size: 0.85rem;
}
</style>
