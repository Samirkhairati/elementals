// What the map's Look leaves alone: the things that lie below it in the editor's Scene panel (exported as `mapLook: false` on tile
// layers, picture groups and entities, docs/looks.md). Whatever draws one of them says so here, and LookReach keeps their colours.

/** A drawn object (a Phaser one tells when it is destroyed; the fakes of the tests need not). */
interface Drawn {
  once?: (event: string, listener: () => void) => unknown;
}

const objects = new Set<object>();

export const outsideLook = {
  /** Whether anything on screen is left alone at all. */
  get any(): boolean {
    return objects.size > 0;
  },
  has: (object: object): boolean => objects.has(object),
  /** The map's Look leaves `object` alone, as long as it lives. */
  add(object: object): void {
    objects.add(object);
    (object as Drawn).once?.("destroy", () => objects.delete(object));
  },
};
