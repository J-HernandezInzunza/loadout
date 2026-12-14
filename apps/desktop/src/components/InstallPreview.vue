<script setup lang="ts">
import { discardsEdits, parseRepoLink, type Library, type PlanItem } from "@loadout/core";
import { storeToRefs } from "pinia";
import { computed, nextTick, onUnmounted, ref, useTemplateRef, watch } from "vue";
import { describeDestState, describeInstallAction, destTone, hasDiff, replacedCatalog, summarizeChanges } from "../catalog.ts";
import { useLibrary } from "../services.ts";
import { useActivityStore } from "../stores/activity.ts";
import { useCatalogStore } from "../stores/catalog.ts";
import { useViewStore } from "../stores/views.ts";
import { planItemVersion } from "../version.ts";
import BusyIndicator from "./BusyIndicator.vue";
import PlanItemDiff from "./PlanItemDiff.vue";
import StatusBanner from "./StatusBanner.vue";
import StatusChip from "./StatusChip.vue";
import UiCheckbox from "./ui/UiCheckbox.vue";
import TypeDot from "./TypeDot.vue";
import UiSelect from "./ui/UiSelect.vue";

type Plan = Parameters<Library["applyInstall"]>[0];
type Report = Extract<Awaited<ReturnType<Library["applyInstall"]>>, { ok: true }>["value"];

const props = defineProps<{
  name: string;
  /** the catalog of the copy the page was opened from, if any */
  fromCatalog?: string | null;
}>();

const library = useLibrary();
const activity = useActivityStore();
const catalog = useCatalogStore();
const views = useViewStore();
const { entries } = storeToRefs(catalog);

const plan = ref<Plan | null>(null);
const report = ref<Report | null>(null);
const loading = ref(false);
const installing = ref(false);
const failure = ref<string | null>(null);
const notice = ref<string | null>(null);
const acknowledged = ref(false);
/** destinations holding content Loadout didn't install that the user agreed to replace, each asked on its own */
const replacing = ref<string[]>([]);
/** the destination whose replacement is being asked about */
const asking = ref<string | null>(null);
/** the item whose changes are open in a dialog */
const viewing = ref<PlanItem | null>(null);
const confirmReplace = useTemplateRef<HTMLButtonElement[]>("confirmReplace");

/** Opened from a copy another catalog overrides: start on that copy, the one that page was about. */
function startingSource(): string {
  const from = props.fromCatalog;
  if (!from) return "";
  const overridden = entries.value.some((e) => e.name === props.name && e.catalog === from && e.overriddenBy !== null);
  return overridden ? from : "";
}

/** "" installs whatever resolves; another catalog installs that copy, once. */
const source = ref(startingSource());
/** pin the chosen catalog before installing, so the next sync keeps it */
const remember = ref(false);

/** The catalogs holding the name, in resolution order; a picker only when there is a choice. */
const sources = computed(() => entries.value.filter((e) => e.name === props.name));
const resolving = computed(() => sources.value.find((e) => e.overriddenBy === null)?.catalog ?? "");
const overriding = computed(() => source.value !== "" && source.value !== resolving.value);
const installed = computed(() => sources.value.some((e) => e.installed));

const items = computed(() => plan.value?.items ?? []);
const drifted = computed(() => (plan.value ? discardsEdits(plan.value) : []));
/** content Loadout didn't install sits at a destination; installing there needs the user's say-so for each */
const unmanaged = computed(() => items.value.filter((i) => i.status === "ready" && i.needsConsent));
const unconsented = computed(() => unmanaged.value.filter((i) => !replacing.value.includes(i.dest)));
const action = computed(() => describeInstallAction(items.value));
const destinationOnly = computed(() => items.value.some((i) => i.preview.kind === "destination-only"));
const canInstall = computed(
  () => !!plan.value && !installing.value && !unconsented.value.length && items.value.some((i) => i.status === "ready") && (!drifted.value.length || acknowledged.value),
);

/** The entry this page installs, as against the dependencies it brings. */
const subject = computed(() => items.value.find((i) => i.name === props.name && !i.requiredBy.length) ?? null);

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function listed(parts: string[]): string {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

const headline = computed(() => {
  if (!plan.value) return installed.value ? `Refresh ${props.name}` : `Install ${props.name}`;
  const replaced = subject.value ? replacedCatalog(subject.value) : null;
  if (subject.value && replaced) return `Installing replaces ${replaced}'s ${props.name} with ${subject.value.catalog}'s`;
  const ready = items.value.filter((i) => i.status === "ready");
  if (!ready.length) return `${props.name} can't be installed`;
  const types = (["skill", "agent", "prompt"] as const).map((type) => ({ type, n: ready.filter((i) => i.type === type).length }));
  const what = listed(types.filter((t) => t.n > 0).map((t) => counted(t.n, t.type)));
  const verb = action.value.label === "Reinstall" ? "Reinstalling refreshes" : "Installing puts";
  return `${verb} ${what} in your Claude directory`;
});

/** A one-off install from a catalog that doesn't win the name lasts until Sync, unless it is pinned. */
const afterwards = computed(() => {
  const oneOff = overriding.value && !remember.value;
  if (!oneOff) return "Listed on this machine, brought up to date by Sync, removable any time.";
  const winner = resolving.value || "the default catalog";
  return `Listed on this machine. Sync puts ${winner}'s copy back unless you tick Always use ${source.value}.`;
});

/** The source repository, or a local source's path, with the version the install brings. */
const from = computed(() => {
  const item = subject.value;
  if (!item) return "";
  const repo = parseRepoLink(item.source);
  const where = repo ? `${repo.org}/${repo.name}` : item.source;
  const version = planItemVersion(item);
  if (version === null) return where;
  return `${where}, ${version}`;
});

/** How much of the copy changes: every file of a new install, or what differs from the copy there. */
function changeLine(item: PlanItem): string | null {
  if (item.status !== "ready" || item.preview.kind !== "files") return null;
  if (!item.preview.newInstall) return summarizeChanges(item.preview);
  if (!item.fetched) return null;
  return counted(Object.keys(item.fetched.files).length, "file");
}

async function discard() {
  const issued = plan.value;
  plan.value = null;
  viewing.value = null;
  if (issued) await library.discardPlan(issued);
}

/** Counts previews started; a plan that lands after a newer one started, or after the page closed, is thrown away. */
let latest = 0;

async function preview() {
  const issue = ++latest;
  await discard();
  loading.value = true;
  failure.value = null;
  report.value = null;
  acknowledged.value = false;
  replacing.value = [];
  asking.value = null;
  const planned = await activity.withActivity(`checking what installing ${props.name} would change…`, (signal) =>
    library.planInstall({ names: [props.name], ...(overriding.value && { catalog: source.value }), signal }),
  );
  const superseded = issue !== latest;
  if (superseded) {
    if (planned.ok) await library.discardPlan(planned.value);
    return;
  }
  loading.value = false;
  if (planned.ok) plan.value = planned.value;
  else failure.value = planned.error.message;
}

async function install() {
  const issued = plan.value;
  if (!issued) return;
  installing.value = true;
  failure.value = null;
  notice.value = null;
  try {
    // Pinned first, so a refused pin stops the install before any file is written.
    if (remember.value && overriding.value) {
      const pin = await activity.withActivity(`pinning ${props.name} to ${source.value}…`, async () => {
        const planned = await library.planPin({ name: props.name, catalog: source.value });
        return planned.ok ? library.applyPin(planned.value, { switchInstalled: false }) : planned;
      });
      if (!pin.ok) {
        failure.value = pin.error.message;
        return;
      }
      remember.value = false;
    }
    const overwrite = replacing.value.length ? { overwrite: { unmanaged: replacing.value } } : {};
    const applied = await activity.withActivity(`installing ${props.name}…`, (signal) => library.applyInstall(issued, { signal, ...overwrite }));
    if (!applied.ok && applied.error.code === "STALE_PLAN") {
      notice.value = "Something changed since the preview, so here is a fresh one.";
      await preview();
      return;
    }
    plan.value = null;
    if (!applied.ok) {
      failure.value = applied.error.message;
      return;
    }
    report.value = applied.value;
    await catalog.reload();
  } finally {
    installing.value = false;
  }
}

async function ask(dest: string) {
  asking.value = dest;
  await nextTick();
  confirmReplace.value?.[0]?.focus();
}

function answer(dest: string, replace: boolean) {
  asking.value = null;
  replacing.value = replace ? [...replacing.value, dest] : replacing.value.filter((d) => d !== dest);
}

// Opening the page is the request to install, so the preview starts without a click, and again for another source.
watch(
  source,
  () => {
    if (!overriding.value) remember.value = false;
    void preview();
  },
  { immediate: true },
);

onUnmounted(() => {
  latest++;
  void discard();
});
</script>

<template>
  <section class="install-preview">
    <div class="install-preview__body">
      <StatusBanner
        v-if="failure"
        kind="error"
        :detail="failure"
      />
      <StatusBanner
        v-if="notice"
        kind="warning"
      >
        {{ notice }}
      </StatusBanner>

      <!-- Only when there is a choice: a picker with one option is a setting you are failing to use. -->
      <div
        v-if="sources.length > 1"
        class="install-preview__sources"
      >
        <label class="install-preview__field">
          <span class="install-preview__label">Install from</span>
          <UiSelect
            v-model="source"
            class="install-preview__source"
          >
            <option
              v-for="option in sources"
              :key="option.catalog"
              :value="option.overriddenBy === null ? '' : option.catalog"
            >
              {{ option.catalog }}{{ option.overriddenBy === null ? (option.pinned ? " · default, pinned" : " · default") : "" }}
            </option>
          </UiSelect>
        </label>
        <label
          v-if="overriding"
          class="install-preview__remember"
        >
          <UiCheckbox
            v-model="remember"
          />
          <span>
            Always use {{ source }} for {{ name }}. Without this the choice applies to this install only, and the next
            refresh goes back to {{ resolving || "whatever the catalog order resolves" }}.
          </span>
        </label>
      </div>

      <!-- What Install will do, before the files: the preview runs by itself, so this is what says it's a preview. -->
      <section
        v-if="!report"
        class="install-preview__summary"
      >
        <h3 class="install-preview__headline">
          {{ headline }}
        </h3>
        <BusyIndicator
          v-if="loading"
          inline
          label="Fetching and comparing files…"
        />
        <template v-else-if="plan">
          <p class="install-preview__scope">
            Every project on this machine can use what's there. Nothing has been written yet.
          </p>
          <dl
            v-if="subject"
            class="install-preview__facts"
          >
            <dt>From</dt>
            <dd>{{ from }}</dd>
            <dt>Into</dt>
            <dd><code>{{ subject.dest }}</code></dd>
            <dt>Afterwards</dt>
            <dd>{{ afterwards }}</dd>
          </dl>
        </template>
        <button
          v-else-if="failure"
          type="button"
          class="ghost btn-sm install-preview__retry"
          @click="preview()"
        >
          Re-check
        </button>
      </section>

      <template v-if="plan">
        <p
          v-if="action.caution"
          class="install-preview__caution"
        >
          {{ action.caution }}
        </p>
        <p
          v-if="drifted.length"
          class="install-preview__warning"
        >
          Installing overwrites local edits that Loadout did not make. The edited copies are marked below; they cannot
          be recovered afterwards.
        </p>
        <p
          v-if="destinationOnly"
          class="install-preview__warning"
        >
          Couldn't fetch the source, so only the destinations are shown, not which files would change.
        </p>
        <div class="install-preview__list-head">
          <h4 class="install-preview__label">
            What gets written
          </h4>
          <button
            type="button"
            class="ghost btn-sm"
            @click="preview()"
          >
            Re-check
          </button>
        </div>
        <ul class="install-preview__plan fade-in">
          <li
            v-for="item in items"
            :key="item.dest"
            class="install-preview__item"
            :class="{ 'install-preview__item--drifted': item.state === 'drifted' }"
          >
            <span class="install-preview__item-head">
              <strong>{{ item.name }}</strong>
              <span class="install-preview__type"><TypeDot :type="item.type" />{{ item.type }}</span>
              <span
                v-if="item.requiredBy.length"
                class="install-preview__role"
              >dependency</span>
              <span
                v-if="item.state === 'installed' && replacedCatalog(item)"
                class="install-preview__replaces"
              >{{ replacedCatalog(item) }}'s copy</span>
              <StatusChip
                v-else
                :tone="destTone(item.state)"
              >
                {{ describeDestState(item.state) }}
              </StatusChip>
              <span
                v-if="changeLine(item)"
                class="install-preview__changes"
              >{{ changeLine(item) }}</span>
              <span
                v-if="planItemVersion(item)"
                class="install-preview__version"
              >{{ planItemVersion(item) }}</span>
              <button
                v-if="hasDiff(item)"
                type="button"
                class="ghost btn-sm install-preview__view"
                @click="viewing = item"
              >
                View changes
              </button>
            </span>
            <code class="install-preview__dest">{{ item.dest }}</code>
            <p
              v-if="item.status !== 'ready'"
              class="install-preview__warning"
            >
              Can't install: {{ item.reason }}
            </p>
            <div
              v-else-if="item.needsConsent"
              class="install-preview__consent"
            >
              <template v-if="replacing.includes(item.dest)">
                <p class="install-preview__warning">
                  Installing deletes what is here now and puts the catalog's copy in its place.
                </p>
                <button
                  type="button"
                  class="ghost btn-sm"
                  @click="answer(item.dest, false)"
                >
                  Keep it
                </button>
              </template>
              <template v-else-if="asking === item.dest">
                <p class="install-preview__warning">
                  This deletes what is at {{ item.dest }}, which Loadout didn't install, and puts the catalog's copy
                  there. Anything in it that the catalog's copy doesn't have is lost.
                </p>
                <button
                  ref="confirmReplace"
                  type="button"
                  class="danger btn-sm"
                  @click="answer(item.dest, true)"
                >
                  Replace it
                </button>
                <button
                  type="button"
                  class="ghost btn-sm"
                  @click="answer(item.dest, false)"
                >
                  Keep it
                </button>
              </template>
              <template v-else>
                <p class="install-preview__warning">
                  This holds a copy Loadout didn't install, so Loadout leaves it alone unless you replace it.
                </p>
                <button
                  type="button"
                  class="ghost btn-sm"
                  @click="ask(item.dest)"
                >
                  Replace with the catalog's copy
                </button>
              </template>
            </div>
            <ul
              v-else-if="item.preview.kind === 'files' && !item.preview.newInstall"
              class="install-preview__files"
            >
              <li
                v-for="file in item.preview.modified"
                :key="`~${file}`"
              >
                ~ {{ file }}<span
                  v-if="item.preview.editedLocally.includes(file)"
                  class="install-preview__edited"
                > · you edited this</span>
              </li>
              <li
                v-for="file in item.preview.added"
                :key="`+${file}`"
              >
                + {{ file }}
              </li>
              <li
                v-for="file in item.preview.removed"
                :key="`-${file}`"
              >
                - {{ file }}
              </li>
            </ul>
          </li>
        </ul>
        <label
          v-if="drifted.length"
          class="install-preview__ack"
        >
          <UiCheckbox
            v-model="acknowledged"
          />
          Overwrite {{ drifted.length }} locally edited {{ drifted.length === 1 ? "copy" : "copies" }}, discarding those
          edits.
        </label>
        <div class="install-preview__actions">
          <button
            type="button"
            class="install-preview__go"
            :disabled="!canInstall"
            @click="install()"
          >
            {{ action.label }} {{ name }}
          </button>
        </div>
        <BusyIndicator
          v-if="installing"
          inline
          label="Fetching and writing files…"
        />
      </template>

      <template v-if="report">
        <StatusBanner
          v-if="report.stopped"
          kind="error"
          :detail="report.stopped.reason"
        >
          Stopped at {{ report.stopped.name }}; what installed before it stays installed.
        </StatusBanner>
        <StatusBanner
          v-else-if="report.aborted"
          kind="warning"
        >
          Cancelled; what installed before that stays installed.
        </StatusBanner>
        <p class="install-preview__done fade-in">
          Installed {{ report.installed.length }} {{ report.installed.length === 1 ? "item" : "items" }}.
        </p>
        <ul class="install-preview__plan fade-in">
          <li
            v-for="item in report.installed"
            :key="item.dest"
            class="install-preview__item"
          >
            <span class="install-preview__item-head">
              <strong>{{ item.name }}</strong>
              <span class="install-preview__changes">{{ summarizeChanges(item.preview) }}</span>
            </span>
            <code class="install-preview__dest">{{ item.dest }}</code>
            <ul
              v-if="item.preview.kind === 'files' && !item.preview.newInstall"
              class="install-preview__files"
            >
              <li
                v-for="file in item.preview.modified"
                :key="`~${file}`"
              >
                ~ {{ file }}
              </li>
              <li
                v-for="file in item.preview.added"
                :key="`+${file}`"
              >
                + {{ file }}
              </li>
              <li
                v-for="file in item.preview.removed"
                :key="`-${file}`"
              >
                - {{ file }}
              </li>
            </ul>
          </li>
        </ul>
        <button
          type="button"
          class="install-preview__go"
          @click="views.finishInstall()"
        >
          Done
        </button>
      </template>
    </div>
    <PlanItemDiff
      v-if="plan && viewing"
      :plan="plan"
      :item="viewing"
      applying="installing"
      @close="viewing = null"
    />
  </section>
</template>

<style scoped>
.install-preview__caution {
  margin: 0.5rem 0 0;
  font-size: 0.78rem;
  line-height: 1.45;
  opacity: 0.75;
}
.install-preview__consent {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}
.install-preview__consent .install-preview__warning {
  flex-basis: 100%;
}
.install-preview__warning {
  margin: 0.75rem 0 0;
  padding: 0.65rem 0.85rem;
  border-radius: 8px;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--status-attention-ink);
  background: var(--status-attention-tint);
}
.install-preview__body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.install-preview__summary {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.9rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--accent-edge);
  background: var(--accent-tint);
}
.install-preview__headline {
  margin: 0;
  font-size: 1.05rem;
}
.install-preview__scope {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.5;
}
.install-preview__facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.35rem 1rem;
  align-items: baseline;
  margin: 0;
  font-size: 0.82rem;
}
.install-preview__facts dt {
  opacity: 0.65;
}
.install-preview__facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.install-preview__facts code {
  font-family: ui-monospace, SFMono-Regular, monospace;
}
.install-preview__retry {
  align-self: flex-start;
}
.install-preview__list-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.install-preview__list-head .install-preview__label {
  flex: 1;
  margin: 0;
}
.install-preview__type {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.72rem;
  opacity: 0.75;
}
.install-preview__replaces {
  font-size: 0.7rem;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: var(--status-override-tint);
  color: var(--status-attention-ink);
}
.install-preview__actions {
  display: flex;
  justify-content: flex-end;
}
.install-preview__sources {
  margin-bottom: 0.9rem;
}
.install-preview__field {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.install-preview__remember {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  margin-top: 0.55rem;
  font-size: 0.76rem;
  line-height: 1.45;
  opacity: 0.85;
}
.install-preview__label {
  margin: 0.6rem 0 0.2rem;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.5;
}
.install-preview__plan {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.install-preview__item {
  padding: 0.6rem 0.85rem;
  border-radius: 8px;
  border: 1px solid var(--border-hairline);
  background: var(--surface-page);
}
.install-preview__item--drifted {
  border-left: 3px solid var(--status-attention-ink);
}
.install-preview__item-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.85rem;
}
.install-preview__view {
  margin-left: auto;
}
.install-preview__role {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  opacity: 0.55;
}
.install-preview__version,
.install-preview__changes {
  font-size: 0.78rem;
  opacity: 0.7;
}
.install-preview__dest {
  display: block;
  margin-top: 0.25rem;
  font-size: 0.78rem;
  opacity: 0.65;
  overflow-wrap: anywhere;
}
.install-preview__files {
  list-style: none;
  margin: 0.35rem 0 0;
  padding: 0;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 0.75rem;
  opacity: 0.6;
}
.install-preview__ack {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  margin: 0.75rem 0 0;
  font-size: 0.82rem;
  line-height: 1.4;
}
.install-preview__go {
  margin-top: 0.75rem;
}
.install-preview__done {
  margin: 0.75rem 0 0.5rem;
  font-size: 0.85rem;
  color: var(--status-ok-ink);
  font-weight: 600;
}
.install-preview__edited {
  color: var(--status-attention-ink);
}
</style>
