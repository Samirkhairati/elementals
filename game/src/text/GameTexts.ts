// What the player reads, in the language the player picked (docs/dialogues.md "Languages"): the dialogues and speakers of
// data/texts.json and the translations of data/translations/<language>.json. A text without a translation shows as written.

import { findSpeaker, normalizeDialogues, normalizeSpeakers, setLoadedDialogues, type Dialogue, type Speaker } from "@shared/text/dialogues.ts";
import { DEFAULT_LANGUAGES, inlineKey, normalizeTranslations, recordKey, speakerKey, type Language, type Translations } from "@shared/text/languages.ts";
import { GAME_TEXT_NOTE } from "@shared/text/gameTexts.ts";
import { translatedFields } from "@shared/text/collect.ts";
import type { FieldDef } from "@shared/engine/types.ts";
import { isRecord } from "@shared/engine/util.ts";

/** What is known of who says something. */
export interface SpeakerLook {
  name: string;
  /** #rrggbb */
  color?: string;
  /** A graphic of the library. */
  portrait?: string;
}

interface ReadRecord {
  id: string;
  name: string;
  [field: string]: unknown;
}

export class GameTexts {
  private dialogueMap: ReadonlyMap<string, Dialogue> = new Map();
  private speakerList: readonly Speaker[] = [];
  private languageList: readonly Language[] = DEFAULT_LANGUAGES;
  private current = DEFAULT_LANGUAGES[0].id;
  private translations: Translations = {};
  private readonly listeners = new Set<() => void>();
  /** Translated copies of tables, by the table (a table is read often: every step in the grass). */
  private records = new WeakMap<readonly ReadRecord[], readonly ReadRecord[]>();

  /** Takes `data/texts.json`. */
  public load(raw: unknown): void {
    const file = isRecord(raw) ? raw : {};
    const dialogues = normalizeDialogues(file.dialogues);
    this.dialogueMap = new Map(dialogues.map((d) => [d.id, d]));
    this.speakerList = normalizeSpeakers(file);
    setLoadedDialogues(dialogues);
  }

  public setLanguages(languages: readonly Language[]): void {
    this.languageList = languages.length > 0 ? languages : DEFAULT_LANGUAGES;
    if (!this.has(this.current)) this.use(this.languageList[0].id, null);
  }

  public get languages(): readonly Language[] {
    return this.languageList;
  }

  /** The id of the language texts are shown in. */
  public get language(): string {
    return this.current;
  }

  public has(language: string): boolean {
    return this.languageList.some((l) => l.id === language);
  }

  /** Shows texts in `language` from now on; `raw` is its `data/translations/<language>.json`. */
  public use(language: string, raw: unknown): void {
    this.current = language;
    this.translations = normalizeTranslations(raw);
    this.records = new WeakMap();
    for (const l of [...this.listeners]) l();
  }

  /** Called when the language changed. Returns the way to stop. */
  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ── looking up ────────────────────────────────────────────────────────────────────────────────

  public translate(key: string, source: string): string {
    // `Object.hasOwn`: a text may be called "constructor".
    return Object.hasOwn(this.translations, key) ? this.translations[key].text : source;
  }

  /** A text written in place, by its own words (and its translation note). */
  public inline(text: string, note = ""): string {
    return this.translate(inlineKey(text, note), text);
  }

  /** One of the game's own words (shared/text/gameTexts.ts). */
  public ui(text: string): string {
    return this.inline(text, GAME_TEXT_NOTE);
  }

  public dialogue(id: string): Dialogue | undefined {
    return this.dialogueMap.get(id);
  }

  public get speakers(): readonly Speaker[] {
    return this.speakerList;
  }

  /** Who a line names: a speaker of the database (by id, or a name typed that is one's), else the name itself. */
  public speaker(ref: string): SpeakerLook {
    const s = findSpeaker(this.speakerList, ref);
    if (!s) return { name: this.inline(ref) };
    return { name: this.translate(speakerKey(s.id), s.name), ...(s.color ? { color: s.color } : {}), ...(s.portrait ? { portrait: s.portrait } : {}) };
  }

  /** A table's records with the names and texts the player reads translated (the same list when nothing is). */
  public table<T extends ReadRecord>(key: string, fields: readonly FieldDef[], records: readonly T[]): readonly T[] {
    const known = this.records.get(records);
    if (known) return known as readonly T[];
    const keys = ["name", ...translatedFields(fields).map((f) => f.key)];
    let changed = false;
    const out = records.map((r) => {
      const patch: Record<string, unknown> = {};
      for (const k of keys) {
        const source = r[k];
        if (typeof source !== "string" || source === "") continue;
        const text = this.translate(recordKey(key, r.id, k), source);
        if (text !== source) patch[k] = text;
      }
      if (Object.keys(patch).length === 0) return r;
      changed = true;
      return { ...r, ...patch };
    });
    const result = changed ? out : records;
    this.records.set(records, result);
    return result;
  }
}

/** The game's texts; tests make their own. */
export const gameTexts = new GameTexts();
