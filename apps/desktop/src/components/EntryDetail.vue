<script setup lang="ts">
import type { EntryDetail, Frontmatter } from "@loadout/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { storeToRefs } from "pinia";
import { computed, ref, watch } from "vue";
import { catalogHue, installStatus, SESSION_TIMING } from "../catalog.ts";
import { useLibrary, useReadablePace } from "../services.ts";
import { useActivityStore } from "../stores/activity.ts";
import { useCatalogStore } from "../stores/catalog.ts";
import { useToastStore } from "../stores/toasts.ts";
import { useViewStore, type EntryStop } from "../stores/views.ts";
import { commitUrl, refPhrase, shortSha } from "../version.ts";
import BusyIndicator from "./BusyIndicator.vue";
import ChipIcon from "./ChipIcon.vue";
import CopyChooser from "./CopyChooser.vue";
import InstalledCopies from "./InstalledCopies.vue";
import PageHeader from "./PageHeader.vue";
import StatusBanner from "./StatusBanner.vue";
import StatusChip from "./StatusChip.vue";

const props = defineProps<{
  stop: EntryStop;
  /** the title of the page Back returns to */
  back: string;
}>();

const library = useLibrary();
const pace = useReadablePace();
const activity = useActivityStore();
const views = useViewStore();
const catalog = useCatalogStore();
const toasts = useToastStore();
const { catalogs } = storeToRefs(catalog);

const detail = ref<EntryDetail | null>(null);
const loading = ref(false);
const failure = ref<string | null>(null);

const frontmatter = ref<Frontmatter | null>(null);
const frontmatterLoading = ref(false);
const frontmatterFailure = ref<string | null>(null);
/** Counts reads started; one that lands after the page moved on, or after a newer read, is dropped. */
let frontmatterRead = 0;

async function readFrontmatter(from: Frontmatter["from"]) {
  const { name, catalog } = props.stop;
  const read = ++frontmatterRead;
  frontmatterLoading.value = true;
  frontmatterFailure.value = null;
  const label = from === "source" ? `fetching ${name}'s frontmatter from its source…` : `reading ${name}'s frontmatter…`;
  // From disk it is instant and opens with the page; a fetch is a check the user asked for, so it is paced.
  const result = await activity.withActivity(label, (signal) => {
    const read = library.frontmatter(name, { catalog, from, signal });
    return from === "source" ? pace(read) : read;
  });
  if (read !== frontmatterRead) return;
  frontmatterLoading.value = false;
  if (result.ok) frontmatter.value = result.value;
  else frontmatterFailure.value = result.error.message;
}

function forgetFrontmatter() {
  frontmatterRead++;
  frontmatter.value = null;
  frontmatterLoading.value = false;
  frontmatterFailure.value = null;
}

/** `quiet` after a write on this page: the page stays up, so the outcome banner on it stays readable. */
async function load(quiet = false) {
  const { name, catalog } = props.stop;
  loading.value = !quiet;
  failure.value = null;
  if (!quiet) detail.value = null;
  forgetFrontmatter();
  const shown = await activity.withActivity(`reading ${name}…`, () => library.show(name, { catalog }));
  loading.value = false;
  if (!shown.ok) {
    failure.value = shown.error.message;
    return;
  }
  detail.value = shown.value;
  // The copy on disk is read without asking, as it needs no network; the source waits for Load from source.
  if (holdsThisCopy(shown.value.entry)) void readFrontmatter("installed");
}

// The catalog too: a name has a copy per catalog, and the list opens the one that was clicked.
watch([() => props.stop.name, () => props.stop.catalog], () => load(), { immediate: true });

async function afterWrite() {
  await Promise.all([load(true), catalog.reload()]);
}

/**
 * Whether the destination holds this page's copy. It is shared by every catalog's copy of the name, so what sits
 * there may be another catalog's: then this copy isn't installed, as the list says of it.
 */
function holdsThisCopy(entry: EntryDetail["entry"]): boolean {
  if (!entry.installed) return false;
  if (entry.receipt) return entry.receipt.catalog.id === entry.catalog;
  // Put there by hand: the copy that wins the name claims it, as in the list.
  return entry.overriddenBy === null;
}

const installedHere = computed(() => !!detail.value && holdsThisCopy(detail.value.entry));

const status = computed(() => {
  const entry = detail.value?.entry;
  if (!entry) return null;
  if (entry.installed && !installedHere.value) return { status: "not installed", tone: "absent" as const };
  return installStatus(entry);
});
const hueOf = (id: string) => catalogHue(catalogs.value.find((c) => c.id === id)?.precedence ?? 1);

const sourceLine = computed(() => {
  const source = detail.value?.source;
  if (!source || source.kind === "unknown" || source.kind === "local") return source?.raw ?? "";
  const host = source.kind === "github" ? "GitHub" : "Bitbucket";
  return `${source.org}/${source.repo} on ${host}`;
});

const catalogEditable = computed(() => catalogs.value.some((c) => c.id === detail.value?.entry.catalog && c.editable));

/** Where the source points and what that means for updates; null for a source with no version. */
const version = computed(() => {
  const source = detail.value?.source;
  if (!source || source.kind === "unknown" || source.kind === "local") return null;
  const { ref } = source;
  const phrase = refPhrase(ref);
  const installedCommit = installedHere.value ? (detail.value?.entry.receipt?.commit ?? null) : null;
  let updates: string;
  let url: string | null = null;
  if (ref.kind === "commit") {
    updates = "None by itself: Sync keeps this commit until the catalog names another.";
    url = commitUrl(source, ref.sha);
  } else {
    updates = `Sync brings the newest commit on ${ref.name}.`;
  }
  return {
    phrase: phrase[0]!.toUpperCase() + phrase.slice(1),
    isHeld: ref.kind === "commit",
    updates,
    installed: installedCommit === null ? null : shortSha(installedCommit),
    url,
  };
});

/** In the real browser rather than the app's WebView. */
async function follow(url: string) {
  try {
    await openUrl(url);
  } catch (e) {
    toasts.notify({ kind: "error", message: `Could not open ${url}.`, detail: String(e) });
  }
}
const sourcePath = computed(() => {
  const source = detail.value?.source;
  return source && source.kind !== "unknown" && source.kind !== "local" ? source.filePath : null;
});

/** What the frontmatter row shows once read: the fields, the text as written when it isn't a mapping, or none. */
const frontmatterShape = computed(() => {
  const read = frontmatter.value;
  if (!read) return null;
  const hasFields = !!read.fields?.length;
  if (hasFields) return "fields";
  const unparsed = read.raw !== null && read.fields === null;
  if (unparsed) return "raw";
  return "none";
});

const frontmatterFrom = computed(() => {
  const read = frontmatter.value;
  if (!read) return "";
  const where = read.from === "installed" ? "From the copy installed on this machine" : "From the source";
  if (read.commit === null) return `${where}.`;
  return `${where}, at ${shortSha(read.commit)}.`;
});

const loadHint = computed(() => {
  const source = detail.value?.source;
  const remote = source && source.kind !== "unknown" && source.kind !== "local";
  if (remote) return `Reads ${source.filename} from ${source.org}/${source.repo}. Nothing is installed.`;
  return "Reads the file at its source. Nothing is installed.";
});

const declared = computed(() => detail.value?.requires.filter((d) => d.direct) ?? []);
const inherited = computed(() => detail.value?.requires.filter((d) => !d.direct) ?? []);
const dependents = computed(() => detail.value?.dependents ?? []);


function brokenBecause(reason: "malformed" | "not_found" | "cycle"): string {
  if (reason === "not_found") return "no catalog defines it";
  if (reason === "malformed") return "not a valid type:name reference";
  return "circular dependency";
}

</script>

<template>
  <section class="view">
    <!-- Titled from the stop, so the header is in place before the read returns. -->
    <PageHeader
      :title="stop.name"
      :back="back"
      @back="views.trail.pop()"
    >
      <template #badges>
        <span
          v-if="detail"
          class="entry-detail__type"
        >{{ detail.entry.type }}</span>
        <span
          v-if="detail && catalogs.length > 1"
          class="entry-detail__origin-badge"
          :style="{ '--catalog-hue': hueOf(detail.entry.catalog) }"
        >
          {{ detail.entry.catalog }}
        </span>
        <!-- As the list row says it, so the page opened from that row reads the same. -->
        <span
          v-if="detail?.entry.overriddenBy"
          class="entry-detail__overridden"
        >
          overridden by {{ detail.entry.overriddenBy }}
        </span>
        <StatusChip
          v-if="status"
          :tone="status.tone"
        >
          {{ status.status }}
        </StatusChip>
      </template>
      <template #actions>
        <!-- The page's main action, in the header: an installed copy only needs a reinstall, so it steps back. -->
        <button
          v-if="detail"
          type="button"
          :class="{ ghost: installedHere }"
          @click="views.installFor = detail.name"
        >
          {{ installedHere ? "Reinstall" : "Install and set up" }}
        </button>
      </template>

      <BusyIndicator
        v-if="loading"
        :label="`Reading ${stop.name}…`"
      />
      <StatusBanner
        v-else-if="failure"
        kind="error"
        :detail="failure"
      />
      <template v-else-if="detail">
        <div class="entry-detail__about">
          <span class="entry-detail__label">Catalog description</span>
          <p class="entry-detail__desc">
            {{ detail.entry.description }}
          </p>
        </div>
        <p
          v-if="detail.entry.disabled"
          class="entry-detail__timing"
        >
          Switched off, so nothing loads it. {{ SESSION_TIMING }}
        </p>

        <h3 class="entry-detail__section stack__heading">
          {{ version ? "Source and version" : "Source" }}
        </h3>
        <div class="card">
          <dl class="entry-detail__version">
            <dt>Source</dt>
            <dd class="entry-detail__source">
              <span class="entry-detail__origin">{{ sourceLine }}</span>
              <span
                v-if="sourcePath"
                class="entry-detail__path"
              >{{ sourcePath }}</span>
            </dd>
            <template v-if="version">
              <dt>Version</dt>
              <dd>
                <strong><ChipIcon
                  v-if="version.isHeld"
                  kind="lock"
                />{{ version.phrase }}</strong>
                <button
                  v-if="version.url"
                  type="button"
                  class="ghost btn-sm"
                  @click="follow(version.url)"
                >
                  View the commit
                </button>
              </dd>
              <dt>Updates</dt>
              <dd>{{ version.updates }}</dd>
              <template v-if="version.installed">
                <dt>This machine</dt>
                <dd>Installed at <code>{{ version.installed }}</code></dd>
              </template>
            </template>
            <dt>Frontmatter</dt>
            <dd class="entry-detail__frontmatter">
              <BusyIndicator
                v-if="frontmatterLoading"
                inline
                label="Reading the frontmatter…"
              />
              <template v-else-if="frontmatter">
                <span class="entry-detail__frontmatter-note">{{ frontmatterFrom }}</span>
                <dl
                  v-if="frontmatterShape === 'fields'"
                  class="entry-detail__fields"
                >
                  <template
                    v-for="field in frontmatter.fields"
                    :key="field.key"
                  >
                    <dt>{{ field.key }}</dt>
                    <dd>{{ field.value }}</dd>
                  </template>
                </dl>
                <template v-else-if="frontmatterShape === 'raw'">
                  <span class="entry-detail__frontmatter-note">It isn't valid YAML, so here it is as written:</span>
                  <pre class="entry-detail__raw">{{ frontmatter.raw }}</pre>
                </template>
                <span v-else>No frontmatter in this file.</span>
              </template>
              <template v-else>
                <span class="entry-detail__line">
                  <button
                    type="button"
                    class="ghost btn-sm"
                    @click="readFrontmatter('source')"
                  >
                    Load from source
                  </button>
                  <span class="entry-detail__frontmatter-note">{{ loadHint }}</span>
                </span>
                <span
                  v-if="frontmatterFailure"
                  class="entry-detail__frontmatter-failure"
                >Couldn't read it: {{ frontmatterFailure }}</span>
              </template>
            </dd>
            <dt>Catalog</dt>
            <dd>
              <button
                v-if="catalogEditable"
                type="button"
                class="ghost btn-sm"
                @click="views.manage = { catalog: detail.entry.catalog, entry: detail.name }"
              >
                Edit this entry
              </button>
              <span>{{ detail.entry.catalog }}</span>
            </dd>
          </dl>
        </div>

        <!-- What you have before what you could do: the page is most often opened about an installed entry. -->
        <InstalledCopies
          class="stack__heading"
          :entry="detail.entry"
          :affected="dependents.filter((d) => d.installed).map((d) => d.name)"
          @changed="afterWrite()"
        />

        <CopyChooser
          class="stack__heading"
          :detail="detail"
          @changed="afterWrite()"
        />

        <template v-if="declared.length">
          <h3 class="entry-detail__section stack__heading">
            Requires ({{ declared.length }})
          </h3>
          <ul class="entry-detail__requires">
            <li
              v-for="dep in declared"
              :key="dep.name"
            >
              <button
                type="button"
                class="entry-detail__dep"
                @click="views.trail.push({ name: dep.name, catalog: dep.catalog })"
              >
                <span class="entry-detail__dep-head">
                  <strong>{{ dep.name }}</strong>
                  <StatusChip :tone="dep.installed ? 'installed' : 'absent'">
                    {{ dep.installed ? "installed" : "not installed" }}
                  </StatusChip>
                </span>
                <span class="entry-detail__req-desc">{{ dep.description }}</span>
              </button>
            </li>
          </ul>
        </template>

        <template v-if="inherited.length">
          <h3 class="entry-detail__section stack__heading">
            Also installed, via those ({{ inherited.length }})
          </h3>
          <ul class="entry-detail__requires">
            <li
              v-for="dep in inherited"
              :key="dep.name"
            >
              <button
                type="button"
                class="entry-detail__dep"
                @click="views.trail.push({ name: dep.name, catalog: dep.catalog })"
              >
                <span class="entry-detail__dep-head">
                  <strong>{{ dep.name }}</strong>
                  <StatusChip :tone="dep.installed ? 'installed' : 'absent'">
                    {{ dep.installed ? "installed" : "not installed" }}
                  </StatusChip>
                </span>
              </button>
            </li>
          </ul>
        </template>

        <template v-if="dependents.length">
          <h3 class="entry-detail__section stack__heading">
            Required by ({{ dependents.length }})
          </h3>
          <ul class="entry-detail__requires">
            <li
              v-for="user in dependents"
              :key="user.name"
            >
              <button
                type="button"
                class="entry-detail__dep"
                @click="views.trail.push({ name: user.name, catalog: user.catalog })"
              >
                <span class="entry-detail__dep-head">
                  <strong>{{ user.name }}</strong>
                  <span
                    v-if="!user.direct"
                    class="entry-detail__indirect"
                  >via another entry</span>
                  <StatusChip :tone="user.installed ? 'installed' : 'absent'">
                    {{ user.installed ? "installed" : "not installed" }}
                  </StatusChip>
                </span>
                <span class="entry-detail__req-desc">{{ user.description }}</span>
              </button>
            </li>
          </ul>
        </template>

        <template v-if="detail.unresolvedRequires.length">
          <h3 class="entry-detail__section entry-detail__section--broken stack__heading">
            Unresolved ({{ detail.unresolvedRequires.length }})
          </h3>
          <ul class="entry-detail__requires">
            <li
              v-for="broken in detail.unresolvedRequires"
              :key="broken.ref"
              class="entry-detail__broken"
            >
              <code>{{ broken.ref }}</code>
              <span class="entry-detail__broken-why">{{ brokenBecause(broken.reason) }}</span>
              <p class="entry-detail__req-desc">
                Required by {{ broken.requiredBy }}. This entry will install without it.
              </p>
            </li>
          </ul>
        </template>
      </template>
    </PageHeader>
  </section>
</template>

<style scoped>
.entry-detail__state,
.entry-detail__none {
  opacity: 0.7;
  font-size: 0.88rem;
}
.entry-detail__type {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  opacity: 0.6;
}
.entry-detail__overridden {
  font-size: 0.7rem;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: var(--status-override-tint);
  color: var(--status-attention-ink);
}
.entry-detail__about {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}
.entry-detail__label {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.6;
}
.entry-detail__desc {
  margin: 0;
  line-height: 1.5;
  opacity: 0.85;
}
.entry-detail__timing {
  padding: 0.5rem 0.75rem;
  border-radius: 8px;
  border-left: 3px solid var(--status-disabled-edge);
  background: var(--status-disabled-tint);
  font-size: 0.82rem;
  line-height: 1.5;
}
.entry-detail__section {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  opacity: 0.5;
}
.entry-detail__path,
.entry-detail__copy-source {
  margin: 0;
  font-size: 0.8rem;
  font-family: ui-monospace, SFMono-Regular, monospace;
  overflow-wrap: anywhere;
  opacity: 0.75;
}
.entry-detail__path {
  opacity: 0.55;
}
.entry-detail__version .entry-detail__source {
  flex-direction: column;
  gap: 0.1rem;
}
.entry-detail__origin {
  overflow-wrap: anywhere;
}
.entry-detail__line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}
.entry-detail__version {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.35rem 1rem;
  align-items: baseline;
  margin: 0.6rem 0 0;
  font-size: 0.82rem;
}
.entry-detail__version dt {
  opacity: 0.6;
}
.entry-detail__version dd {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0;
}
.entry-detail__version .entry-detail__frontmatter {
  flex-direction: column;
  align-items: flex-start;
}
.entry-detail__frontmatter-note {
  opacity: 0.7;
}
.entry-detail__frontmatter-failure {
  color: var(--status-danger-ink);
}
.entry-detail__fields,
.entry-detail__raw {
  align-self: stretch;
  margin: 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--border-hairline);
  border-radius: 6px;
  font-size: 0.8rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.entry-detail__fields {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.3rem 0.75rem;
}
.entry-detail__fields dt {
  font-family: ui-monospace, SFMono-Regular, monospace;
  opacity: 0.6;
}
.entry-detail__fields dd {
  display: block;
  margin: 0;
}
.entry-detail__copies,
.entry-detail__requires {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.entry-detail__copy {
  padding: 0.65rem 0.85rem;
  border-radius: 8px;
  border-left: 3px solid var(--catalog-edge);
  background: var(--surface-raised);
  opacity: 0.7;
}
.entry-detail__copy--wins {
  opacity: 1;
}
.entry-detail__copy-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 0.3rem;
}
.entry-detail__origin-chip {
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  background: var(--catalog-fill);
  color: var(--text-on-accent);
  font-size: 0.7rem;
  font-weight: 600;
}
.entry-detail__origin-chip--muted {
  background: var(--surface-strong);
  color: inherit;
}
.entry-detail__wins {
  font-size: 0.72rem;
  color: var(--status-ok-ink);
  font-weight: 600;
}
/* Tinted rather than just coloured, so a pin reads as something someone chose and a
   precedence win reads as the default it is. */
.entry-detail__origin-badge {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: var(--catalog-fill);
  color: var(--text-on-accent);
  font-size: 0.7rem;
  font-weight: 600;
}
.entry-detail__pinned {
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--status-ok-ink);
  background: var(--status-ok-tint);
}
.entry-detail__copies-lead {
  margin: -0.4rem 0 0.7rem;
  font-size: 0.78rem;
  line-height: 1.5;
  opacity: 0.7;
}
.entry-detail__loses,
.entry-detail__chain {
  margin: 0 0 0.3rem;
  font-size: 0.72rem;
  opacity: 0.7;
}
.entry-detail__requires li {
  border-radius: 8px;
  background: var(--surface-raised);
  font-size: 0.85rem;
}
.entry-detail__dep {
  display: block;
  width: 100%;
  padding: 0.5rem 0.85rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.entry-detail__dep:hover {
  background: var(--surface-hover);
}
.entry-detail__dep-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.entry-detail__indirect {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  opacity: 0.5;
}
.entry-detail__section--broken {
  color: var(--status-danger-ink);
  opacity: 0.85;
}
.entry-detail__broken {
  padding: 0.5rem 0.85rem;
  border-left: 3px solid var(--status-danger-ink);
}
.entry-detail__broken-why {
  margin-left: 0.5rem;
  font-size: 0.75rem;
  color: var(--status-danger-ink);
}
.entry-detail__req-desc {
  margin: 0.25rem 0 0;
  font-size: 0.78rem;
  opacity: 0.7;
}
</style>
