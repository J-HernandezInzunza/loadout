// What stores and views need from main.ts, provided at the app level so they can inject() it and tests can
// hand in a fake instead.
import type { Library } from "@loadout/core";
import { inject, type InjectionKey } from "vue";
import type { AuditLog } from "./host-tauri/audit.ts";

export const libraryKey: InjectionKey<Library> = Symbol("library");
export const auditLogKey: InjectionKey<AuditLog> = Symbol("auditLog");

function required<T>(key: InjectionKey<T>): T {
  const value = inject(key);
  if (value === undefined) throw new Error(`${String(key.description)} was not provided to the app`);
  return value;
}

export const useLibrary = (): Library => required(libraryKey);
export const useAuditLog = (): AuditLog => required(auditLogKey);

/** How long a check's or a write's busy state stays up at least: a fast answer replacing it at once reads as a jump, not a step. */
export const READABLE_MS = 700;
export const readableKey: InjectionKey<number> = Symbol("readable");

/** Wraps a check so its result arrives no sooner than the app's readable minimum; where none is provided, as in most tests, at once. */
export function useReadablePace(): <T>(work: Promise<T>) => Promise<T> {
  const ms = inject(readableKey, 0);
  return async (work) => {
    if (ms <= 0) return work;
    const [result] = await Promise.all([work, new Promise((resolve) => setTimeout(resolve, ms))]);
    return result;
  };
}
