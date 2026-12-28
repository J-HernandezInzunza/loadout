<script setup lang="ts" generic="T">
// A menu the app draws itself. UiSelect opens the system's own menu, outside the page, where a recorded demo can't
// show a choice being made; this one opens in the page, for the menus a demo uses. Focus stays on the button while
// it's open, as in the ARIA select-only combobox. Attributes land on the button, which needs an aria-label.
import { computed, nextTick, onUnmounted, ref, useId, useTemplateRef } from "vue";

defineOptions({ inheritAttrs: false });

const model = defineModel<T>({ required: true });
const props = defineProps<{ options: { value: T; label: string }[] }>();

const id = useId();
const root = useTemplateRef<HTMLElement>("root");
const field = useTemplateRef<HTMLButtonElement>("field");
const list = useTemplateRef<HTMLElement>("list");
const isOpen = ref(false);
/** the choice the keys or the mouse have reached, which Enter picks */
const active = ref(0);
const chosen = computed(() => props.options.findIndex((o) => o.value === model.value));

async function open() {
  isOpen.value = true;
  document.addEventListener("pointerdown", closeOutside);
  // WebKit doesn't focus a button that's clicked, and the keys are read from it.
  field.value?.focus();
  await reach(Math.max(0, chosen.value));
}

function close() {
  isOpen.value = false;
  document.removeEventListener("pointerdown", closeOutside);
}

function closeOutside(event: Event) {
  if (!root.value?.contains(event.target as Node)) close();
}
onUnmounted(close);

function pick(index: number) {
  const option = props.options[index];
  if (option) model.value = option.value;
  close();
}

/** Moves to a choice, scrolling a long list to it. */
async function reach(index: number) {
  active.value = Math.min(Math.max(0, index), props.options.length - 1);
  await nextTick();
  const item = list.value?.children[active.value] as HTMLElement | undefined;
  if (!item || !list.value) return;
  const { scrollTop, clientHeight } = list.value;
  if (item.offsetTop < scrollTop) list.value.scrollTop = item.offsetTop;
  else if (item.offsetTop + item.offsetHeight > scrollTop + clientHeight) list.value.scrollTop = item.offsetTop + item.offsetHeight - clientHeight;
}

let typed = "";
let typedAt = 0;
/** Goes to the first choice that starts with what was just typed. */
function find(letter: string) {
  const isPaused = Date.now() - typedAt > 600;
  typed = (isPaused ? "" : typed) + letter.toLowerCase();
  typedAt = Date.now();
  const index = props.options.findIndex((o) => o.label.toLowerCase().startsWith(typed));
  if (index !== -1) void reach(index);
}

function onKey(event: KeyboardEvent) {
  const { key } = event;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const isLetter = key.length === 1 && key !== " ";
  if (!isOpen.value) {
    // Enter and Space click the button by themselves.
    if (!isLetter && key !== "ArrowDown" && key !== "ArrowUp") return;
    event.preventDefault();
    void open();
    if (isLetter) find(key);
    return;
  }
  // Tab moves on, as it would from any control.
  if (key === "Tab") return close();
  if (key === "Escape") close();
  else if (key === "Enter" || key === " ") pick(active.value);
  else if (key === "ArrowDown") void reach(active.value + 1);
  else if (key === "ArrowUp") void reach(active.value - 1);
  else if (key === "Home") void reach(0);
  else if (key === "End") void reach(props.options.length - 1);
  else if (isLetter) find(key);
  else return;
  event.preventDefault();
}
</script>

<template>
  <!-- A press would take the focus off the button, and with it the keys. -->
  <div
    ref="root"
    class="ui-menu"
    @mousedown.prevent
  >
    <button
      ref="field"
      v-bind="$attrs"
      type="button"
      role="combobox"
      class="ui-menu__field"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="isOpen ? `${id}-${active}` : undefined"
      @click="isOpen ? close() : open()"
      @keydown="onKey"
    >
      <span>{{ options[chosen]?.label }}</span>
      <!-- Every label, unseen, so the button is as wide as the longest and a choice moves nothing beside it. -->
      <span
        v-for="(option, i) in options"
        :key="i"
        class="ui-menu__width"
        :data-label="option.label"
        aria-hidden="true"
      />
    </button>
    <ul
      v-if="isOpen"
      :id="`${id}-list`"
      ref="list"
      class="ui-menu__list"
      role="listbox"
      :aria-label="$attrs['aria-label'] as string"
    >
      <li
        v-for="(option, i) in options"
        :id="`${id}-${i}`"
        :key="i"
        role="option"
        class="ui-menu__option"
        :class="{ 'ui-menu__option--active': i === active }"
        :aria-selected="i === chosen"
        @mousemove="active = i"
        @click="pick(i)"
      >
        {{ option.label }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ui-menu {
  position: relative;
  display: inline-flex;
  min-width: 0;
}
/* Drawn as UiSelect draws its field, so the two read as one control. */
.ui-menu__field {
  position: relative;
  display: inline-grid;
  min-width: 0;
  max-width: 100%;
  padding: 0.3rem 1.8rem 0.3rem 0.6rem;
  border-color: var(--border-control);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
.ui-menu__field:hover:not(:disabled) {
  border-color: var(--control-on);
}
.ui-menu__field:focus-visible {
  outline: 2px solid var(--accent-bright);
  outline-offset: 2px;
}
.ui-menu__field span {
  grid-column: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ui-menu__width {
  height: 0;
  visibility: hidden;
}
.ui-menu__width::after {
  content: attr(data-label);
}
/* The chevron, as on UiSelect. */
.ui-menu__field::after {
  content: "";
  position: absolute;
  right: 0.7rem;
  top: 50%;
  width: 0.35rem;
  height: 0.35rem;
  border: solid currentColor;
  border-width: 0 1.5px 1.5px 0;
  transform: translateY(-70%) rotate(45deg);
  opacity: 0.6;
}
/* Over the list below the toolbar, whose cards go up to 2, and under the app's own bars. */
.ui-menu__list {
  position: absolute;
  z-index: 10;
  top: calc(100% + 0.25rem);
  left: 0;
  box-sizing: border-box;
  min-width: 100%;
  max-height: 18rem;
  margin: 0;
  padding: 0.25rem;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--border-control);
  border-radius: 8px;
  background: var(--surface-page);
  box-shadow: 0 6px 20px var(--shadow-float);
}
.ui-menu__option {
  position: relative;
  padding: 0.35rem 0.8rem 0.35rem 1.5rem;
  border-radius: 5px;
  white-space: nowrap;
  cursor: pointer;
}
.ui-menu__option--active {
  background: var(--surface-hover);
}
/* A tick on the choice in force: two borders of a rotated box, as on UiCheckbox. */
.ui-menu__option[aria-selected="true"]::before {
  content: "";
  position: absolute;
  left: 0.6rem;
  top: 50%;
  width: 0.25rem;
  height: 0.5rem;
  border: solid currentColor;
  border-width: 0 1.5px 1.5px 0;
  transform: translateY(-60%) rotate(45deg);
}
</style>
