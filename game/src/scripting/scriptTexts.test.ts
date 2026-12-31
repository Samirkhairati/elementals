// What scripts say goes through the texts too: `node.say`, toasts, `game.dialogue`, the records of the plugins' tables.
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineScript, type GameApi, type NodeRef } from "@shared/script/index.ts";
import { dialogueLineKey, inlineKey, pluginTextKey, recordKey } from "@shared/text/languages.ts";
import { makeScriptRig, type ScriptRig } from "@/test/scriptRig";
import { gameState } from "@/core/GameState";
import { EventBus, Events } from "@/utils/EventBus";

let rig: ScriptRig;
afterEach(() => rig?.dispose());
let api: { game: GameApi; node: NodeRef };
const grab = defineScript({
  ready() {
    api = { game: this.game, node: this.node };
  },
});

async function start(options: Parameters<typeof makeScriptRig>[0] = {}) {
  rig = makeScriptRig({ scripts: { "t/g": grab }, ...options });
  rig.texts.load({
    speakers: [{ id: "n1", name: "Nia", color: "#2b62c4" }],
    dialogues: [{ version: 1, id: "hi", name: "Hi", play: "all", lines: [{ id: "a", speaker: "n1", text: "Hello from {var:self.home}" }], choices: [{ id: "ok", label: "OK" }], cancel: true }],
  });
  rig.texts.setLanguages([{ id: "en", name: "English" }, { id: "de", name: "Deutsch" }]);
  rig.add({ id: "nia", name: "Nia", sprite: false, collider: false, script: { script: "t/g" } });
  await rig.frames(1);
}

describe("scripts and texts", () => {
  it("say, ask and toasts are translated; a node named like a speaker looks like them", async () => {
    await start();
    rig.texts.use("de", { texts: { [inlineKey("Hello", "")]: "Hallo", [inlineKey("Yes", "")]: "Ja" } });
    rig.ui.autoDismiss = true;
    rig.ui.choiceAnswers = [0];
    await api.node.say("Hello");
    await api.node.ask("Hello", ["Yes", "No"]);
    expect(rig.ui.texts[0]).toEqual({ speaker: "Nia", speakerColor: "#2b62c4", text: "Hallo" });
    expect(rig.ui.choices[0].options).toEqual(["Ja", "No"]);
    const toast = vi.fn();
    EventBus.on(Events.UI_TOAST, toast);
    api.game.ui.toast("Hello");
    EventBus.off(Events.UI_TOAST, toast);
    expect(toast.mock.calls[0][0]).toMatchObject({ text: "Hallo" });
    expect(api.game.language).toBe("de");
  });

  it("game.dialogue plays one with the input locked and gives the choice", async () => {
    await start();
    api.node.vars.home = "the hills";
    rig.ui.choiceAnswers = [0];
    const picked = api.game.dialogue("hi");
    await rig.frames(1);
    expect(gameState.isInputLocked).toBe(true);
    expect(rig.ui.texts[0].text).toBe("Hello from the hills");
    rig.ui.dismiss();
    expect(await picked).toBe("ok");
    expect(gameState.isInputLocked).toBe(false);

    rig.ui.autoDismiss = true;
    rig.ui.autoCancel = true;
    rig.texts.use("de", { texts: { [dialogueLineKey("hi", "a")]: "Hallo" } });
    expect(await api.game.dialogue("hi")).toBeNull();
    expect(rig.ui.texts[1].text).toBe("Hallo");
    expect(await api.game.dialogue("gone")).toBeNull();
    expect(rig.warnings.join()).toContain('no dialogue "gone"');
  });

  it("a plugin's records and its own texts come in the player's language", async () => {
    await start({ plugins: { project: { version: 1, enabled: ["creatures"] }, records: { "creatures.species": { version: 1, records: [{ id: "leaf", name: "Leaf" }] } } } });
    const name = () => api.game.resources("creatures.species")[0].name;
    expect(name()).toBe("Leaf");
    rig.texts.use("de", { texts: { [recordKey("creatures.species", "leaf", "name")]: "Blatt", [pluginTextKey("creatures", "won")]: "Gewonnen!" } });
    expect(name()).toBe("Blatt");
  });
});
