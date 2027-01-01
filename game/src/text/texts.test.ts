import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlineKey, dialogueLineKey, dialogueChoiceKey, speakerKey, recordKey } from "@shared/text/languages.ts";
import { GAME_TEXTS } from "@shared/text/gameTexts.ts";
import { savePage, settingsPage } from "@/menu/pages";
import type { MenuEntry } from "@/menu/types";
import { settingsStore } from "@/core/SettingsStore";
import { cmd, makeRig, type Rig } from "@/test/rig";
import { GameTexts } from "./GameTexts";
import { pickLanguage, startLanguage, useLanguage, type LanguagePorts } from "./language";

const FILE = {
  version: 1,
  speakers: [{ id: "mia", name: "Mia", color: "#c8323c", portrait: "faces/mia.png" }],
  dialogues: [
    {
      version: 1,
      id: "hello",
      name: "Hello",
      play: "all",
      lines: [
        { id: "l1", speaker: "mia", text: "Hi {player}!" },
        { id: "l2", speaker: "Guard", text: "You have {var:V2} coins." },
      ],
      choices: [
        { id: "yes", label: "Yes" },
        { id: "no", label: "No" },
      ],
      cancel: true,
    },
    { version: 1, id: "chat", name: "Chat", play: "nextStay", lines: [{ id: "a", speaker: "", text: "One" }, { id: "b", speaker: "", text: "Two" }], choices: [] },
  ],
};
const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "de", name: "Deutsch" },
];
const translations = (texts: Record<string, string>) => ({ version: 1, texts });

let rig: Rig;
beforeEach(() => {
  rig = makeRig();
  rig.ui.autoDismiss = true;
  rig.texts.load(FILE);
  rig.texts.setLanguages(LANGUAGES);
});
const run = async (...commands: Parameters<Rig["runCommands"]>[0]) => {
  const result = await (rig.runCommands(commands)?.done ?? Promise.resolve("none"));
  return result;
};

describe("Show Text", () => {
  it("fills in the codes and gives a known speaker their look", async () => {
    rig.runtime.flags.setVar({ scope: "game", type: "text", name: "playerName" }, "test", "", "Robin");
    await run(cmd("showText", { speaker: "mia", text: "{color:red}Hey{/color} {player}, {pause:300}{var:v2}!" }));
    expect(rig.ui.texts).toEqual([
      { speaker: "Mia", speakerColor: "#c8323c", portrait: "faces/mia.png", text: "Hey Robin, 5!", colors: [{ start: 0, end: 3, color: "#c8323c" }], pauses: [{ at: 9, ms: 300 }] },
    ]);
  });

  it("is translated by its words and its note, then the codes are filled in", async () => {
    rig.texts.use("de", translations({ [inlineKey("Bank", "money")]: "Sparkasse", [inlineKey("Bank", "")]: "Sitzbank", [inlineKey("Guard", "")]: "Wache" }));
    await run(cmd("showText", { speaker: "Guard", text: "Bank", context: "money" }), cmd("showText", { speaker: "", text: "Bank" }), cmd("showText", { speaker: "", text: "Not done" }));
    expect(rig.ui.texts.map((t) => [t.speaker, t.text])).toEqual([["Wache", "Sparkasse"], ["", "Sitzbank"], ["", "Not done"]]);
  });

  it("choices too", async () => {
    rig.texts.use("de", translations({ [inlineKey("Yes", "")]: "Ja" }));
    rig.ui.choiceAnswers = [0];
    await run(cmd("showChoices", { options: [{ id: "y", label: "Yes" }, { id: "n", label: "{var:V2}" }] }));
    expect(rig.ui.choices[0].options).toEqual(["Ja", "5"]);
  });
});

describe("Show Dialogue", () => {
  it("says the lines, asks, and goes on at the choice picked", async () => {
    rig.ui.choiceAnswers = [1];
    await run(cmd("showDialogue", { dialogue: "hello" }, { yes: [cmd("setSwitch", { id: "s1", value: true })], no: [cmd("setSwitch", { id: "s2", value: true })] }));
    expect(rig.ui.texts.map((t) => `${t.speaker}: ${t.text}`)).toEqual([`Mia: Hi ${settingsStore.player.name}!`, "Guard: You have 5 coins."]);
    expect(rig.ui.choices).toEqual([{ options: ["Yes", "No"], allowCancel: true }]);
    expect([rig.runtime.flags.getSwitch("s1"), rig.runtime.flags.getSwitch("s2")]).toEqual([false, true]);
  });

  it("cancelled: the Cancelled output", async () => {
    rig.ui.autoCancel = true;
    await run(cmd("showDialogue", { dialogue: "hello" }, { cancel: [cmd("setSwitch", { id: "s1", value: true })] }));
    expect(rig.runtime.flags.getSwitch("s1")).toBe(true);
  });

  it("in another language", async () => {
    rig.texts.use("de", translations({ [dialogueLineKey("hello", "l1")]: "Hallo {player}!", [dialogueChoiceKey("hello", "yes")]: "Ja", [speakerKey("mia")]: "Mia (de)" }));
    rig.ui.choiceAnswers = [0];
    await run(cmd("showDialogue", { dialogue: "hello" }));
    expect(rig.ui.texts[0]).toMatchObject({ speaker: "Mia (de)", text: `Hallo ${settingsStore.player.name}!` });
    expect(rig.ui.texts[1].text).toBe("You have 5 coins.");
    expect(rig.ui.choices[0].options).toEqual(["Ja", "No"]);
  });

  it("another line each time, counted per node and saved", async () => {
    const e = rig.add({ id: "npc" });
    const scope = rig.runtime.textScope("npc");
    const { playDialogue } = await import("./say");
    const say = async (s = scope) => {
      await playDialogue(s, rig.texts.dialogue("chat")!, new AbortController().signal);
      return rig.ui.texts.at(-1)?.text;
    };
    expect(e).toBeDefined();
    expect([await say(), await say(), await say()]).toEqual(["One", "Two", "Two"]);
    expect(await say(rig.runtime.textScope("other"))).toBe("One");
    const saved = JSON.parse(JSON.stringify(rig.runtime.flags.toJSON())) as ReturnType<typeof rig.runtime.flags.toJSON>;
    rig.runtime.flags.reset();
    expect(await say()).toBe("One");
    rig.runtime.flags.load(saved);
    expect(await say()).toBe("Two");
  });

  it("one that does not exist is skipped with a warning", async () => {
    expect(await run(cmd("showDialogue", { dialogue: "gone" }), cmd("setSwitch", { id: "s1", value: true }))).toBe("completed");
    expect(rig.warnings.join()).toContain('no dialogue "gone"');
    expect(rig.runtime.flags.getSwitch("s1")).toBe(true);
  });
});

describe("GameTexts", () => {
  it("translates a table's names and texts, and gives the same list while nothing changes", () => {
    const texts = new GameTexts();
    texts.setLanguages(LANGUAGES);
    const records = [
      { id: "leaf", name: "Leaf", about: "Green", power: 3 },
      { id: "rock", name: "Rock", about: "Grey", power: 4 },
    ];
    const fields = [{ key: "about", label: "About", kind: "textarea" as const, default: "" }];
    expect(texts.table("x.moves", fields, records)).toBe(records);
    texts.use("de", translations({ [recordKey("x.moves", "leaf", "name")]: "Blatt", [recordKey("x.moves", "leaf", "about")]: "Grün" }));
    const out = texts.table("x.moves", fields, records);
    expect(out).toEqual([{ id: "leaf", name: "Blatt", about: "Grün", power: 3 }, records[1]]);
    expect(texts.table("x.moves", fields, records)).toBe(out);
  });

  it("a text called like a property of every object is not taken for a translation", () => {
    expect(new GameTexts().translate("constructor", "constructor")).toBe("constructor");
  });
});

describe("the language", () => {
  const ports = (kept: string | null = null): LanguagePorts & { kept: () => string | null } => ({
    load: async (url) => translations({ [inlineKey("Yes", "")]: url }),
    read: () => kept,
    write: (l) => {
      kept = l;
    },
    kept: () => kept,
  });

  it("starts with the page's, else the player's last one, else the first", async () => {
    await startLanguage(rig.texts, "de", ports("en"));
    expect(rig.texts.language).toBe("de");
    await startLanguage(rig.texts, undefined, ports("de"));
    expect(rig.texts.language).toBe("de");
    await startLanguage(rig.texts, "xx", ports("yy"));
    expect(rig.texts.language).toBe("en");
  });

  it("switches while the game runs, tells who listens and remembers it", async () => {
    const heard = vi.fn();
    rig.texts.subscribe(heard);
    const p = ports();
    await pickLanguage(rig.texts, "de", p);
    expect(rig.texts.inline("Yes")).toBe("data/translations/de.json");
    expect(heard).toHaveBeenCalledOnce();
    expect(p.kept()).toBe("de");
  });

  it("an older answer that comes later is dropped", async () => {
    let answer: (v: unknown) => void = () => {};
    const slow = useLanguage(rig.texts, "de", { ...ports(), load: () => new Promise((r) => (answer = r)) });
    await useLanguage(rig.texts, "en", ports());
    answer(translations({}));
    await slow;
    expect(rig.texts.language).toBe("en");
  });

  it("without its file the texts show as written", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await useLanguage(rig.texts, "de", { ...ports(), load: () => Promise.reject(new Error("404")) });
    expect(rig.texts.language).toBe("de");
    expect(rig.texts.inline("Yes")).toBe("Yes");
    warn.mockRestore();
  });
});

describe("the menu's words", () => {
  it("every one of the Save and Settings pages is on the list to translate", () => {
    const choice = { get: () => "en", set: () => {} };
    const pages = [
      savePage({ saves: { save: async () => true, load: async () => true, peek: () => null }, mapName: (id) => id }),
      settingsPage({ store: settingsStore, refreshView: () => {}, frameRate: { get: () => 0, set: () => {} }, language: { list: LANGUAGES, ...choice }, theme: { list: () => [], get: () => "classic", set: () => {} }, volume: { get: () => 1, set: () => {} }, fullscreen: { get: () => false, set: () => {} } }),
    ];
    const words = pages.flatMap((p) => [
      p.label,
      p.description ?? "",
      ...p.items().flatMap((i) => [i.label, (i as MenuEntry).detail ?? "", ...(i.kind === "choice" && i.id !== "language" ? i.options.map((o) => o.label) : [])]),
    ]);
    expect(words.filter((w) => w && !/^\d+ fps$/.test(w) && !GAME_TEXTS.includes(w))).toEqual([]);
  });
});
