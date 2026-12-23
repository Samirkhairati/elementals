import { describe, expect, it, vi } from "vitest";
import { filterItems, MenuModel } from "./MenuModel";
import { MenuRegistry } from "./registry";
import type { MenuItem, MenuPage } from "./types";

const action = (id: string, more: Partial<Extract<MenuItem, { kind: "action" }>> = {}): MenuItem => ({ kind: "action", id, label: id, run: () => {}, ...more });

function menu(...pages: MenuPage[]) {
  const registry = new MenuRegistry();
  for (const p of pages) registry.register(p);
  const model = new MenuModel(registry);
  model.open();
  return { registry, model };
}

const fruit: MenuPage = {
  id: "fruit",
  label: "Fruit",
  order: 10,
  search: "Find",
  items: () => [{ kind: "heading", id: "h1", label: "Red" }, action("apple"), action("cherry"), { kind: "heading", id: "h2", label: "Yellow" }, action("banana", { detail: "long" })],
};
const other: MenuPage = { id: "other", label: "Other", order: 20, items: () => [action("one")] };

describe("MenuRegistry", () => {
  it("lists pages by order, then name, without the hidden ones", () => {
    const registry = new MenuRegistry();
    registry.register({ id: "z", label: "Z", items: () => [] });
    registry.register({ id: "a", label: "A", items: () => [] });
    registry.register({ id: "last", label: "Last", order: 90, items: () => [] });
    registry.register({ id: "first", label: "First", order: 1, items: () => [] });
    registry.register({ id: "hidden", label: "Hidden", visible: () => false, items: () => [] });
    expect(registry.pages().map((p) => p.id)).toEqual(["first", "a", "z", "last"]);
  });

  it("replaces a page with the same id, whose old removal then does nothing", () => {
    const registry = new MenuRegistry();
    const removeOld = registry.register({ id: "a", label: "Old", items: () => [] });
    const removeNew = registry.register({ id: "a", label: "New", items: () => [] });
    removeOld();
    expect(registry.pages().map((p) => p.label)).toEqual(["New"]);
    removeNew();
    expect(registry.pages()).toEqual([]);
  });
});

describe("filterItems", () => {
  it("matches every word in the label or detail and drops empty headings", () => {
    const items = fruit.items();
    expect(filterItems(items, "  ").length).toBe(5);
    expect(filterItems(items, "LONG ban").map((i) => i.id)).toEqual(["h2", "banana"]);
    expect(filterItems(items, "kiwi")).toEqual([]);
  });
});

describe("MenuModel", () => {
  it("opens on the list of pages; up and down go round them and show each one", () => {
    const { model } = menu(fruit, other);
    expect([model.focus, model.page?.id]).toEqual(["pages", "fruit"]);
    model.move(1);
    expect(model.page?.id).toBe("other");
    model.move(1);
    expect(model.page?.id).toBe("fruit");
  });

  it("goes into the items, skipping headings and wrapping round", () => {
    const { model } = menu(fruit);
    model.side(1);
    expect([model.focus, model.selected?.id]).toEqual(["items", "apple"]);
    model.move(-1);
    expect(model.selected?.id).toBe("banana");
    model.move(1);
    expect(model.selected?.id).toBe("apple");
  });

  it("starts where the page says", () => {
    expect(menu({ ...fruit, start: () => "cherry" }).model.selected?.id).toBe("cherry");
  });

  it("confirm enters the items first, then hands out the action; a disabled one is not", () => {
    const { model } = menu({ id: "p", label: "P", items: () => [action("go"), action("no", { disabled: true })] });
    expect(model.confirm()).toBeUndefined();
    expect(model.confirm()?.id).toBe("go");
    model.move(1);
    expect(model.confirm()).toBeUndefined();
  });

  it("confirm flips a toggle and steps a choice; left and right set them", () => {
    let on = false;
    let value = "a";
    const options = [{ value: "a", label: "A" }, { value: "b", label: "B" }];
    const { model } = menu({
      id: "p",
      label: "P",
      items: () => [
        { kind: "toggle", id: "t", label: "T", get: () => on, set: (v) => (on = v) },
        { kind: "choice", id: "c", label: "C", options, get: () => value, set: (v) => (value = v) },
      ],
    });
    model.confirm();
    model.confirm();
    expect(on).toBe(true);
    model.side(1);
    expect(on).toBe(true);
    model.side(-1);
    expect(on).toBe(false);
    model.move(1);
    model.side(-1);
    expect(value).toBe("b"); // round at the ends
    model.confirm();
    expect(value).toBe("a");
  });

  it("does not change a disabled value", () => {
    const set = vi.fn();
    const { model } = menu({ id: "p", label: "P", items: () => [{ kind: "toggle", id: "t", label: "T", disabled: true, get: () => false, set }] });
    model.confirm();
    model.confirm();
    model.side(1);
    expect(set).not.toHaveBeenCalled();
  });

  it("left leaves the items from an action; back goes search, pages, out", () => {
    const { model } = menu(fruit);
    model.side(1);
    model.side(-1);
    expect(model.focus).toBe("pages");
    model.setQuery("ban");
    expect([model.focus, model.selected?.id]).toEqual(["items", "banana"]);
    expect(model.back()).toBe(true);
    expect([model.query, model.items.length]).toEqual(["", 5]);
    expect(model.back()).toBe(true);
    expect(model.focus).toBe("pages");
    expect(model.back()).toBe(false);
  });

  it("a search without matches has nothing to confirm and keeps the search", () => {
    const { model } = menu(fruit);
    model.setQuery("kiwi");
    expect(model.selected).toBeUndefined();
    expect(model.confirm()).toBeUndefined();
    model.move(1);
    expect(model.query).toBe("kiwi");
  });

  it("another page forgets the search; opening again keeps the page", () => {
    const { model } = menu(fruit, other);
    model.setQuery("ban");
    model.stepPage(1);
    expect([model.page?.id, model.query, model.focus]).toEqual(["other", "", "pages"]);
    model.open();
    expect(model.page?.id).toBe("other");
  });

  it("moves on when the page or item it is on goes away", () => {
    let left = ["a", "b"];
    const { registry, model } = menu(other);
    const remove = registry.register({ id: "live", label: "Live", order: 30, items: () => left.map((id) => action(id)) });
    model.refresh();
    model.selectPage("live");
    model.selectItem("b");
    left = ["a"];
    model.refresh();
    expect(model.selected?.id).toBe("a");
    left = [];
    model.refresh();
    expect(model.focus).toBe("pages");
    remove();
    model.refresh();
    expect(model.page?.id).toBe("other");
  });
});
