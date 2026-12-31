// Which language the game is in: the one of the page (`?lang=de`), else the one the player picked last time, else the first of
// Game Settings › Languages. Loads the translations; kept in the browser, apart from the saved games.

import type { GameTexts } from "./GameTexts";

const STORAGE_KEY = "elementals:language";

export const translationsUrl = (language: string): string => `data/translations/${language}.json`;

export interface LanguagePorts {
  /** Reads a language's translations file. */
  load(url: string): Promise<unknown>;
  read(): string | null;
  write(language: string): void;
}

export const browserLanguagePorts: LanguagePorts = {
  async load(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status}`);
    return response.json();
  },
  read() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },
  write(language) {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      /* blocked storage: the choice lasts until the page is closed */
    }
  },
};

/** The last language asked for: an older answer that comes later is dropped. */
let asked = 0;

/** Switches the texts to `language`; without its file they show as written. */
export async function useLanguage(texts: GameTexts, language: string, ports: LanguagePorts = browserLanguagePorts): Promise<void> {
  if (!texts.has(language)) return;
  const turn = ++asked;
  let raw: unknown = null;
  try {
    raw = await ports.load(translationsUrl(language));
  } catch (err) {
    console.warn(`[texts] the translations of "${language}" did not load (${err instanceof Error ? err.message : String(err)})`);
  }
  if (turn === asked) texts.use(language, raw);
}

/** The player picks a language: remembered for the next time. */
export function pickLanguage(texts: GameTexts, language: string, ports: LanguagePorts = browserLanguagePorts): Promise<void> {
  ports.write(language);
  return useLanguage(texts, language, ports);
}

/** The language the game starts in. */
export function startLanguage(texts: GameTexts, wanted: string | undefined, ports: LanguagePorts = browserLanguagePorts): Promise<void> {
  const language = [wanted, ports.read()].find((l) => l && texts.has(l)) ?? texts.languages[0].id;
  return useLanguage(texts, language, ports);
}
