// Small helpers for writing a plugin manifest (summaries, select options). Manifests import these instead of
// shared/engine/commands.ts, which itself reads the installed manifests (importing it from one would be a cycle).
// Pure.

import type { SummaryContext } from '../engine/types.ts';
import type { PluginManifest } from './types.ts';

/** Identity: gives a manifest literal its type (and a place to hang checks later). */
export function definePlugin(manifest: PluginManifest): PluginManifest {
  return manifest;
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function trunc(text: string, max = 48): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

/** `[value, label]` pairs as select options. */
export function opts(...pairs: [string, string][]): { label: string; value: string }[] {
  return pairs.map(([value, label]) => ({ label, value }));
}

/** The name of a record for a summary (`"Sproutle"`), its id when the name is not known, `(none)` when empty. */
export function recordLabel(ctx: SummaryContext | undefined, collection: string, id: unknown): string {
  const value = str(id);
  if (!value) return '(none)';
  return ctx?.recordName?.(collection, value) ?? value;
}
