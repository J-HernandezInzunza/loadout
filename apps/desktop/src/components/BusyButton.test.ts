import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BusyButton from "./BusyButton.vue";

describe("BusyButton", () => {
  it("keeps its label as its text whether busy or not, and is named by the busy label only while busy", async () => {
    const wrapper = mount(BusyButton, { props: { busy: false, busyLabel: "Syncing…" }, slots: { default: "Sync 2 entries" } });
    const button = wrapper.find("button");
    expect([button.text(), button.attributes("aria-busy"), button.attributes("aria-label")]).toEqual(["Sync 2 entries", "false", undefined]);
    expect(wrapper.find(".busy-button__working").classes()).toContain("busy-button__face--hidden");

    await wrapper.setProps({ busy: true });
    expect([button.text(), button.attributes("aria-busy"), button.attributes("aria-label")]).toEqual(["Sync 2 entries", "true", "Syncing…"]);
    expect(wrapper.find(".busy-button__working").attributes("data-label")).toBe("Syncing…");
    expect(wrapper.find(".busy-button__face").classes()).toContain("busy-button__face--hidden");
  });
});
