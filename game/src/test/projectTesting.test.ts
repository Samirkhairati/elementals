// The bodies of 'elementals/testing' (docs/scripting-v2-plan.md D3): what the tests of the project's scripts run against.
import { describe, expect, it } from "vitest";
import { defineScript, prop } from "@shared/script/index.ts";
import { projectDefinitions, scriptTest } from "./projectTesting";

const greeter = defineScript({
  props: { greeting: prop.text("Hi") },
  vars: { greeted: prop.number(0) },
  state: () => ({ keys: [] as string[] }),
  ready() {
    this.node.connect("interacted", async () => {
      this.vars.greeted = this.vars.greeted + 1;
      const pick = await this.node.ask(this.props.greeting, ["Yes", "No"]);
      await this.node.say(pick === 0 ? "Good" : "Too bad");
    });
    this.game.input.on("Q", () => void this.state.keys.push("Q"));
    this.game.input.on("action", () => void this.state.keys.push("action"));
  },
  methods: {
    switchOn(): boolean {
      return this.game.vars.lamp === true;
    },
    fail(): void {
      throw new Error("broken");
    },
  },
});

describe("projectDefinitions", () => {
  it("reads the project's scripts with the game's ids, and leaves the tests out", () => {
    const { scripts } = projectDefinitions();
    expect(scripts.has("demo/elevator")).toBe(true);
    expect(scripts.has("autoload/clock")).toBe(true);
    expect([...scripts.keys()].some((id) => id.endsWith(".test"))).toBe(false);
  });
});

describe("scriptTest", () => {
  it("places nodes by tile or pixel, with groups and vars; scripts have started", async () => {
    const world = await scriptTest({
      scripts: { "t/greeter": greeter },
      nodes: [
        { id: "a", col: 2, row: 3, script: "t/greeter", groups: ["people"], vars: { greeted: 5 } },
        { id: "b", at: { x: 100, y: 70 } },
      ],
      player: { col: 7, row: 1 },
    });
    expect(world.node("a").tile).toEqual({ col: 2, row: 3 });
    expect(world.node("b").position).toEqual({ x: 100, y: 70 });
    expect(world.game.group("people").map((n) => n.id)).toEqual(["a"]);
    // the node's own declaration keeps its initial value
    expect(world.node("a").vars.greeted).toBe(5);
    expect(world.player?.tile).toEqual({ col: 7, row: 1 });
    expect(world.stateOf("a")).toEqual({ keys: [] });
    expect(world.stateOf("b")).toBeNull();
    expect(() => world.node("nope")).toThrow('no node "nope"');
  });

  it("interact, choose and texts: the player talks to a node", async () => {
    const world = await scriptTest({ scripts: { "t/greeter": greeter }, nodes: [{ id: "a", col: 4, row: 4, script: "t/greeter", area: true }] });
    world.choose(0);
    await world.interact("a");
    await world.frames(3);
    expect(world.texts).toEqual(["a: Hi", "a: Good"]);
    expect(world.player?.tile).toEqual({ col: 4, row: 5 });
    expect(world.player?.facing).toBe("up");
    expect(world.node("a").vars.greeted).toBe(1);
    // no answer left: the menu is cancelled
    await world.interact("a");
    await world.frames(3);
    expect(world.texts.at(-1)).toBe("a: Too bad");
  });

  it("press and hold: keys reach game.input, a held direction walks the player until a wall", async () => {
    const world = await scriptTest({ scripts: { "t/greeter": greeter }, nodes: [{ id: "a", col: 9, row: 9, script: "t/greeter" }], walls: [{ col: 3, row: 0 }] });
    await world.press("q");
    await world.press("action");
    expect(world.stateOf("a")).toEqual({ keys: ["Q", "action"] });
    expect(world.game.input.held("q")).toBe(false);
    await world.hold("right", 60);
    expect(world.player?.tile).toEqual({ col: 2, row: 0 });
  });

  it("switches and variables are set before the scripts start; call settles a method or reports what failed", async () => {
    const world = await scriptTest({ scripts: { "t/greeter": greeter }, nodes: [{ id: "a", script: "t/greeter" }], switches: { lamp: true }, variables: { coins: 3 } });
    expect(await world.call("a", "switchOn")).toBe(true);
    expect(world.game.vars.coins).toBe(3);
    // a method that throws is reported (like the game does) and gives undefined
    expect(await world.call("a", "fail")).toBeUndefined();
    expect(world.errors).toEqual(["t/greeter: method fail: broken"]);
    await expect(world.call("a", "nope")).rejects.toThrow('no method "nope"');
  });

  it("the project's autoloads run (the clock); [] leaves them out", async () => {
    const world = await scriptTest();
    expect(await world.call({ autoload: "clock" }, "time")).toBe("08:00");
    const bare = await scriptTest({ autoloads: [] });
    await expect(bare.call({ autoload: "clock" }, "time")).rejects.toThrow("autoload");
  });

  it("a world without a player cannot interact", async () => {
    const world = await scriptTest({ player: false, nodes: [{ id: "a" }] });
    expect(world.player).toBeNull();
    await expect(world.interact("a")).rejects.toThrow("needs a player");
  });
});
