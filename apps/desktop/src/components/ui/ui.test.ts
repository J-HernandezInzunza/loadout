import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { h } from "vue";
import { components } from "../../assets/styleSources.ts";
import UiCheckbox from "./UiCheckbox.vue";
import UiMenu from "./UiMenu.vue";
import UiRadio from "./UiRadio.vue";
import UiSelect from "./UiSelect.vue";

describe("the app's form controls", () => {
  it("leave no native select, checkbox or radio outside components/ui", () => {
    const offenders = components()
      .filter(([path]) => !path.startsWith("components/ui/"))
      .filter(([, source]) => /<select\b|type="(checkbox|radio)"/.test(source.replace(/<style[^>]*>.*?<\/style>/gs, "")))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});

describe("UiCheckbox", () => {
  it("binds a boolean", async () => {
    const box = mount(UiCheckbox, { props: { modelValue: false } });
    const input = box.find("input");
    expect(input.attributes("type")).toBe("checkbox");
    expect((input.element as HTMLInputElement).checked).toBe(false);
    await input.setValue(true);
    expect(box.emitted("update:modelValue")).toEqual([[true]]);
  });

  it("adds and removes its value in a list, as the requires lists use it", async () => {
    const ticked = mount(UiCheckbox, { props: { modelValue: ["skill:lint"], value: "skill:lint" } });
    expect((ticked.find("input").element as HTMLInputElement).checked).toBe(true);
    await ticked.find("input").setValue(false);
    expect(ticked.emitted("update:modelValue")).toEqual([[[]]]);

    const other = mount(UiCheckbox, { props: { modelValue: ["skill:lint"], value: "prompt:style" } });
    await other.find("input").setValue(true);
    expect(other.emitted("update:modelValue")).toEqual([[["skill:lint", "prompt:style"]]]);
  });

  it("passes attributes to the input, not its wrapper, and can be disabled", () => {
    const box = mount(UiCheckbox, { props: { modelValue: false }, attrs: { disabled: true, "aria-label": "Deep check", id: "deep" } });
    const input = box.find("input");
    expect(input.attributes()).toMatchObject({ "aria-label": "Deep check", id: "deep" });
    expect(input.element.hasAttribute("disabled")).toBe(true);
    expect(box.find(".ui-checkbox").attributes("aria-label")).toBeUndefined();
  });
});

describe("UiRadio", () => {
  it("is checked when the model holds its value, and sets it when picked", async () => {
    const off = mount(UiRadio, { props: { modelValue: "existing", value: "remote" }, attrs: { name: "mode" } });
    const input = off.find("input");
    expect(input.attributes()).toMatchObject({ type: "radio", name: "mode" });
    expect((input.element as HTMLInputElement).checked).toBe(false);
    await input.setValue(true);
    expect(off.emitted("update:modelValue")).toEqual([["remote"]]);

    const on = mount(UiRadio, { props: { modelValue: "remote", value: "remote" } });
    expect((on.find("input").element as HTMLInputElement).checked).toBe(true);
  });

  it("can be disabled", () => {
    const radio = mount(UiRadio, { props: { modelValue: "a", value: "b" }, attrs: { disabled: true } });
    expect(radio.find("input").element.hasAttribute("disabled")).toBe(true);
  });
});

describe("UiSelect", () => {
  const options = () => [h("option", { value: "" }, "every catalog"), h("option", { value: "team" }, "team (9)")];

  it("shows the model's option and sets the one picked", async () => {
    const select = mount(UiSelect, { props: { modelValue: "" }, slots: { default: options } });
    const field = select.find("select");
    expect((field.element as HTMLSelectElement).value).toBe("");
    expect(field.findAll("option").map((o) => o.text())).toEqual(["every catalog", "team (9)"]);
    await field.setValue("team");
    expect(select.emitted("update:modelValue")).toEqual([["team"]]);
  });

  it("passes class and attributes to the select, and can be disabled", () => {
    const select = mount(UiSelect, { props: { modelValue: "" }, slots: { default: options }, attrs: { class: "install-preview__source", "aria-label": "From", disabled: true } });
    const field = select.find("select");
    expect(field.classes()).toContain("install-preview__source");
    expect(field.attributes("aria-label")).toBe("From");
    expect(field.element.hasAttribute("disabled")).toBe(true);
  });
});

describe("UiMenu", () => {
  const options = [
    { value: null, label: "every catalog" },
    { value: "personal", label: "personal (3)" },
    { value: "team", label: "team (9)" },
  ];
  const mountMenu = (modelValue: string | null = null) => mount(UiMenu, { props: { modelValue, options }, attrs: { "aria-label": "From" }, attachTo: document.body });
  type Menu = ReturnType<typeof mountMenu>;
  const field = (m: Menu) => m.find("[role=combobox]");
  const items = (m: Menu) => m.findAll("[role=option]");
  const press = async (m: Menu, ...keys: string[]) => {
    for (const key of keys) await field(m).trigger("keydown", { key });
  };
  /** the choice the button tells a screen reader it has reached */
  const reached = (m: Menu) => m.find(`[id="${field(m).attributes("aria-activedescendant")}"]`).text();
  const picked = (m: Menu) => m.emitted("update:modelValue")?.flat();

  it("opens on a click, on the choice in force, and sets the one clicked", async () => {
    const menu = mountMenu("personal");
    expect(field(menu).text()).toBe("personal (3)");
    expect(field(menu).attributes()).toMatchObject({ "aria-label": "From", "aria-expanded": "false" });
    expect(items(menu)).toHaveLength(0);

    await field(menu).trigger("click");
    expect(field(menu).attributes("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(field(menu).element);
    expect(items(menu).map((o) => [o.text(), o.attributes("aria-selected")])).toEqual([["every catalog", "false"], ["personal (3)", "true"], ["team (9)", "false"]]);
    expect(reached(menu)).toBe("personal (3)");

    await items(menu)[2]!.trigger("click");
    expect(picked(menu)).toEqual(["team"]);
    expect(items(menu)).toHaveLength(0);
    menu.unmount();
  });

  it("works by keyboard: arrows, Home and End stop at the ends, and Enter or Space picks", async () => {
    const menu = mountMenu();
    await press(menu, "ArrowDown");
    expect(reached(menu)).toBe("every catalog");
    await press(menu, "ArrowDown", "ArrowDown", "ArrowDown");
    expect(reached(menu)).toBe("team (9)");
    await press(menu, "Home", "ArrowUp");
    expect(reached(menu)).toBe("every catalog");
    await press(menu, "End", "Enter");
    expect(picked(menu)).toEqual(["team"]);
    // It opens again on what was just picked.
    await press(menu, "ArrowDown", "ArrowUp", " ");
    expect(picked(menu)).toEqual(["team", "personal"]);
    menu.unmount();
  });

  it("finds a choice by typing, open or not", async () => {
    const menu = mountMenu();
    await press(menu, "t");
    expect(reached(menu)).toBe("team (9)");
    await press(menu, "Escape");
    expect(items(menu)).toHaveLength(0);
    menu.unmount();
  });

  it("keeps the keys when a press on it is let go elsewhere", async () => {
    const menu = mountMenu();
    await field(menu).trigger("click");
    for (const target of [items(menu)[1]!.element, menu.find("[role=listbox]").element, field(menu).element]) {
      const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      target.dispatchEvent(press);
      // Which is what stops a browser from moving the focus.
      expect(press.defaultPrevented).toBe(true);
    }
    menu.unmount();
  });

  it("closes without choosing on Escape, Tab, a second click and a click elsewhere", async () => {
    const menu = mountMenu();
    const closers = [
      () => press(menu, "ArrowDown", "Escape"),
      () => press(menu, "ArrowDown", "Tab"),
      () => field(menu).trigger("click"),
      async () => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })),
    ];
    for (const close of closers) {
      await field(menu).trigger("click");
      await close();
      await menu.vm.$nextTick();
      expect(items(menu)).toHaveLength(0);
    }
    expect(picked(menu)).toBeUndefined();
    menu.unmount();
  });
});
