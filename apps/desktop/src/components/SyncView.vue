<script setup lang="ts">
import { discardsEdits, type Library, type PlanItem } from "@loadout/core";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { describeAmounts, describeSyncState, hasDiff, isUnchanged, listNames, summarizeChanges, syncTone } from "../catalog.ts";
import { useLibrary, useReadablePace } from "../services.ts";
import { useActivityStore } from "../stores/activity.ts";
import { useCatalogStore } from "../stores/catalog.ts";
import { useViewStore } from "../stores/views.ts";
import { planItemVersion, versionLine } from "../version.ts";
import BusyIndicator from "./BusyIndicator.vue";
import PageHeader from "./PageHeader.vue";
import PlanItemDiff from "./PlanItemDiff.vue";
import StatusBanner from "./StatusBanner.vue";
import StatusChip from "./StatusChip.vue";
import TypeDot from "./TypeDot.vue";
import UiCheckbox from "./ui/UiCheckbox.vue";

type Plan = Parameters<Library["applySync"]>[0];
type Report = Extract<Awaited<ReturnType<Library["applySync"]>>, { ok: true }>["value"];

const library = useLibrary();
const pace = useReadablePace();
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
const drifted = computed(() => (plan.value ? discardsEdits(plan.value) : []));
/** Sync is writing: the plan stays on screen with its busy state beside the button, as an install does. */
const applying = ref(false);
const canApply = computed(
  () => !applying.value && [...toUpdate.value, ...loadoutItems.value].some((i) => i.status === "ready") && (!drifted.value.length || acknowledged.value),
);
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

/** What the check would update, the global copies first and then each loadout's; a copy a forced re-fetch found matching is up to date instead. */
const groups = computed(() => {
  const global = { key: "", title: null as string | null, items: toUpdate.value.filter((i) => !isUnchanged(i)) };
  const loadouts = loadoutPlans.value.map((l) => ({ key: l.name, title: `In loadout ${l.name}`, items: l.items.filter((i) => !isUnchanged(i)) }));
  return [global, ...loadouts].filter((g) => g.items.length);
});
const pendingItems = computed(() => groups.value.flatMap((g) => g.items));

const headline = computed(() => {
  if (loading.value) return "Checking every installed entry against its source";
  // A check or a Sync that failed as a whole leaves no plan; per-item failures come back in the report instead.
  if (!plan.value && failure.value) return "Nothing was written";
  if (!pendingItems.value.length) return "Everything is up to date";
  return `Syncing updates ${describeAmounts(pendingItems.value)}`;
});

/** Up to date by the check, and what a forced re-fetch found matching, folded away under one line. */
const upToDateRows = computed(() => {
  const checked = plan.value ? [...plan.value.upToDate, ...plan.value.loadouts.flatMap((l) => l.upToDate)] : [];
  const rows = checked.map((u) => ({ name: u.name, version: versionLine(u.ref, u.commit, u.commit) }));
  return [...rows, ...unchanged.value.map((i) => ({ name: i.name, version: planItemVersion(i) }))];
});

/** How much of the copy changes; nothing for one that isn't there yet, whose chip says new. */
function changeLine(item: PlanItem): string | null {
  if (item.preview.kind !== "files" || item.preview.newInstall) return null;
  return summarizeChanges(item.preview);
}

/** the copies whose local edits the last Sync overwrote, kept for its report */
const overwrote = ref<string[]>([]);

const reportHeadline = computed(() => {
  if (!updated.value.length) return "Nothing changed";
  return `Synced ${describeAmounts(updated.value)}`;
});
const reportTone = computed(() => {
  if (reportedFailed.value || report.value?.missing.length) return "attention";
  return updated.value.length ? "ok" : "quiet";
});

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
  const planned = await activity.withActivity("checking every installed entry against its source…", (signal) => pace(library.planSync({ force, signal })));
  loading.value = false;
  if (planned.ok) plan.value = planned.value;
  else failure.value = planned.error.message;
}

async function apply() {
  const issued = plan.value;
  if (!issued) return;
  overwrote.value = drifted.value.map((i) => i.name);
  applying.value = true;
  const applied = await activity.withActivity("syncing installed entries…", (signal) => pace(library.applySync(issued, { signal })));
  applying.value = false;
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
      <StatusBanner
        v-if="failure"
        kind="error"
        :detail="failure"
      />

      <!-- What Sync will do, before the copies: the check runs by itself, so this is what says nothing is written yet. -->
      <section
        v-if="!report"
        class="sync__summary"
      >
        <h3 class="sync__headline">
          {{ headline }}
        </h3>
        <BusyIndicator
          v-if="loading"
          inline
          label="Contacting each source…"
        />
        <template v-else-if="plan">
          <p class="sync__scope">
            Each installed copy was checked against its source. Nothing has been written yet.
          </p>
          <dl
            v-if="pendingItems.length || upToDateRows.length"
            class="sync__facts"
          >
            <template v-if="pendingItems.length">
              <dt>Updates</dt>
              <dd>{{ listNames(pendingItems.map((i) => i.name)) }}</dd>
            </template>
            <template v-if="drifted.length">
              <dt>Overwrites</dt>
              <dd class="sync__fact--warn">
                local edits in {{ listNames(drifted.map((i) => i.name)) }}, which can't be recovered afterwards
              </dd>
            </template>
            <template v-if="upToDateRows.length">
              <dt>Leaves</dt>
              <dd>{{ upToDateRows.length }} already up to date</dd>
            </template>
          </dl>
        </template>
        <button
          v-else-if="failure"
          type="button"
          class="ghost btn-sm sync__retry"
          @click="check()"
        >
          Re-check
        </button>
      </section>

      <template v-if="plan">
        <div
          v-if="groups.length"
          class="sync__list-head"
        >
          <h4 class="sync__section">
            What gets updated
          </h4>
          <button
            type="button"
            class="ghost btn-sm"
            @click="check()"
          >
            Re-check
          </button>
        </div>
        <section
          v-for="group in groups"
          :key="group.key"
          class="sync__group"
          :class="{ sync__loadout: group.title }"
        >
          <h4
            v-if="group.title"
            class="sync__section"
          >
            {{ group.title }} · {{ group.items.length }}
          </h4>
          <ul class="sync__list">
            <li
              v-for="item in group.items"
              :key="item.dest"
              class="sync__item"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__type"><TypeDot :type="item.type" />{{ item.type }}</span>
                <span
                  v-if="item.requiredBy.length"
                  class="sync__role"
                >dependency</span>
                <StatusChip :tone="syncTone(item)">
                  {{ describeSyncState(item) }}
                </StatusChip>
                <span
                  v-if="changeLine(item)"
                  class="sync__changes"
                >{{ changeLine(item) }}</span>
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

        <details
          v-if="upToDateRows.length"
          class="sync__folded"
        >
          <summary class="sync__folded-summary">
            {{ upToDateRows.length }} already up to date
          </summary>
          <ul class="sync__list">
            <li
              v-for="(row, i) in upToDateRows"
              :key="i"
              class="sync__item"
            >
              <div class="sync__head">
                <span class="sync__name">{{ row.name }}</span>
                <span
                  v-if="row.version"
                  class="sync__version"
                >{{ row.version }}</span>
              </div>
            </li>
          </ul>
        </details>

        <template v-if="plan.unmanaged.length">
          <h4 class="sync__section">
            Left alone · {{ plan.unmanaged.length }}
          </h4>
          <p class="sync__note">
            Loadout didn't install the copies at these destinations, so sync never overwrites them.
          </p>
          <ul class="sync__list">
            <li
              v-for="item in plan.unmanaged"
              :key="item.dest"
              class="sync__item"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__detail">{{ item.dest }}</span>
              </div>
            </li>
          </ul>
        </template>

        <!-- The second check, for when the first looks wrong: said where it is wanted, rather than in a tooltip. -->
        <p class="sync__refetch">
          Checked by comparing each copy's commit with its source. Not what you expected?
          <button
            type="button"
            class="ghost btn-xs"
            @click="check(true)"
          >
            Fetch everything again
          </button>
          downloads every source and compares the files.
        </p>

        <div
          v-if="pendingItems.length"
          class="sync__actions"
        >
          <label
            v-if="drifted.length"
            class="sync__ack"
          >
            <UiCheckbox
              v-model="acknowledged"
            />
            Overwrite {{ drifted.length }} locally edited {{ plural(drifted.length, "copy", "copies") }}, discarding those edits.
          </label>
          <BusyIndicator
            v-if="applying"
            inline
            label="Fetching and writing files…"
          />
          <button
            type="button"
            class="sync__go"
            :disabled="!canApply"
            @click="apply()"
          >
            Sync {{ pendingItems.length }} {{ plural(pendingItems.length, "entry", "entries") }}
          </button>
        </div>
      </template>

      <template v-else-if="report">
        <section
          class="sync__summary"
          :class="`sync__summary--${reportTone}`"
        >
          <h3 class="sync__headline">
            {{ reportHeadline }}
          </h3>
          <dl class="sync__facts">
            <template v-if="updated.length">
              <dt>Updated</dt>
              <dd>{{ listNames(updated.map((i) => i.name)) }}</dd>
            </template>
            <template v-if="overwrote.length && updated.length">
              <dt>Overwrote</dt>
              <dd>local edits in {{ listNames(overwrote) }}</dd>
            </template>
            <template v-if="reportedFailed">
              <dt>Failed</dt>
              <dd class="sync__fact--danger">
                {{ reportedFailed }}, listed below
              </dd>
            </template>
            <template v-if="report.missing.length">
              <dt>Gone from disk</dt>
              <dd class="sync__fact--warn">
                {{ report.missing.length }}, listed below
              </dd>
            </template>
            <dt>Left</dt>
            <dd>{{ reportedUpToDate }} already up to date</dd>
          </dl>
        </section>

        <template v-if="report.failed.length">
          <h4 class="sync__section">
            Failed · {{ report.failed.length }}
          </h4>
          <ul class="sync__list">
            <li
              v-for="item in report.failed"
              :key="item.name"
              class="sync__item sync__item--error"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__flag sync__flag--danger">failed</span>
                <span class="sync__detail">{{ item.reason }}</span>
              </div>
            </li>
          </ul>
        </template>
        <template v-if="report.missing.length">
          <h4 class="sync__section">
            Gone from disk · {{ report.missing.length }}
          </h4>
          <p class="sync__note">
            The record was kept and nothing was deleted. Install one of these again to put a copy back, or uninstall it
            to drop the record.
          </p>
          <ul class="sync__list">
            <li
              v-for="item in report.missing"
              :key="item.dest"
              class="sync__item sync__item--gone"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <StatusChip tone="attention">
                  gone from disk
                </StatusChip>
              </div>
              <p class="sync__path">
                {{ item.dest }}
              </p>
            </li>
          </ul>
        </template>
        <template v-if="syncedChanged.length">
          <h4 class="sync__section">
            What changed
          </h4>
          <ul class="sync__list">
            <li
              v-for="item in syncedChanged"
              :key="item.dest"
              class="sync__item sync__item--changed"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__type"><TypeDot :type="item.type" />{{ item.type }}</span>
                <span class="sync__changes">{{ summarizeChanges(item.preview) }}</span>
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
          class="sync__loadout"
        >
          <h4 class="sync__section">
            Loadout {{ l.name }} · {{ l.synced.length }} synced
          </h4>
          <ul class="sync__list">
            <li
              v-for="item in l.failed"
              :key="`${item.type}:${item.name}`"
              class="sync__item sync__item--error"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__flag sync__flag--danger">failed</span>
                <span class="sync__detail">{{ item.reason }}</span>
              </div>
            </li>
            <li
              v-for="item in l.synced"
              :key="item.dest"
              class="sync__item sync__item--changed"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__type"><TypeDot :type="item.type" />{{ item.type }}</span>
                <span class="sync__changes">{{ summarizeChanges(item.preview) }}</span>
              </div>
            </li>
          </ul>
        </section>
        <template v-if="report.dependencies.length">
          <h4 class="sync__section">
            Also installed · {{ report.dependencies.length }}
          </h4>
          <ul class="sync__list">
            <li
              v-for="item in report.dependencies"
              :key="`${item.type}:${item.name}`"
              class="sync__item"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__detail">was not installed · required by {{ item.requiredBy.join(", ") }}</span>
              </div>
            </li>
          </ul>
        </template>
        <template v-if="report.unmanaged.length">
          <h4 class="sync__section">
            Left alone · {{ report.unmanaged.length }}
          </h4>
          <ul class="sync__list">
            <li
              v-for="item in report.unmanaged"
              :key="item.dest"
              class="sync__item"
            >
              <div class="sync__head">
                <span class="sync__name">{{ item.name }}</span>
                <span class="sync__detail">Loadout didn't install the copy at {{ item.dest }}</span>
              </div>
            </li>
          </ul>
        </template>
        <details
          v-if="unchangedEntries.length"
          class="sync__folded"
        >
          <summary class="sync__folded-summary">
            {{ unchangedEntries.length }} unchanged
          </summary>
          <ul class="sync__list">
            <li
              v-for="item in unchangedEntries"
              :key="`${item.type}:${item.name}`"
              class="sync__item"
            >
              <span class="sync__name">{{ item.name }}</span>
            </li>
          </ul>
        </details>
        <div class="sync__actions">
          <button
            type="button"
            class="sync__go"
            @click="views.sync = false"
          >
            Done
          </button>
        </div>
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
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.9rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--accent-edge);
  background: var(--accent-tint);
}
.sync__summary--ok {
  border-color: var(--status-ok-edge);
  background: var(--status-ok-tint);
}
.sync__summary--attention {
  border-color: var(--status-attention-edge);
  background: var(--status-attention-tint);
}
.sync__summary--quiet {
  border-color: var(--border-hairline);
  background: var(--surface-raised);
}
.sync__headline {
  margin: 0;
  font-size: 1.05rem;
}
.sync__scope {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.5;
}
.sync__facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.35rem 1rem;
  align-items: baseline;
  margin: 0;
  font-size: 0.82rem;
}
.sync__facts dt {
  opacity: 0.65;
}
.sync__facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.sync__fact--warn {
  color: var(--status-attention-ink);
}
.sync__fact--danger {
  color: var(--status-danger-ink);
}
.sync__retry {
  align-self: flex-start;
}
.sync__list-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.sync__list-head .sync__section {
  flex: 1;
  margin: 0;
}
.sync__section {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.5;
}
.sync__note {
  margin: 0 0 0.5rem;
  font-size: 0.8rem;
  line-height: 1.45;
  opacity: 0.75;
}
.sync__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.sync__item {
  padding: 0.6rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border-hairline);
  background: var(--surface-page);
  font-size: 0.85rem;
}
.sync__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.sync__name {
  font-weight: 600;
}
.sync__type {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.72rem;
  opacity: 0.75;
}
.sync__role {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  opacity: 0.6;
}
.sync__changes,
.sync__version {
  font-size: 0.78rem;
  opacity: 0.75;
}
.sync__view {
  margin-left: auto;
}
.sync__detail {
  opacity: 0.75;
  overflow-wrap: anywhere;
}
.sync__flag {
  font-size: 0.7rem;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.sync__flag--danger {
  color: var(--status-danger-ink);
  background: var(--status-danger-tint);
}
.sync__path {
  margin: 0.3rem 0 0;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  opacity: 0.7;
  overflow-wrap: anywhere;
}
.sync__files {
  list-style: none;
  margin: 0.4rem 0 0;
  padding: 0;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  opacity: 0.75;
}
.sync__folded-summary {
  cursor: pointer;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.6;
}
.sync__folded[open] .sync__folded-summary {
  margin-bottom: 0.5rem;
}
.sync__refetch {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.6;
  opacity: 0.8;
}
.sync__actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.9rem;
}
.sync__ack {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  font-size: 0.85rem;
}
</style>
