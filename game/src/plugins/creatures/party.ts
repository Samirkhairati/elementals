import { isRecord } from "@shared/engine/index.ts";
import type { PluginRecord } from "@shared/plugins/index.ts";
import { maxHpFor } from "@shared/plugins/creatures/battle.ts";

/** One creature the player owns. */
export interface OwnedCreature {
  /** Unique within the save (`c1`, `c2` ...). */
  uid: string;
  species: string;
  /** '' = called by its species name. */
  nickname: string;
  level: number;
  hp: number;
  maxHp: number;
}

export interface PartyState {
  version: 1;
  party: OwnedCreature[];
  storage: OwnedCreature[];
  nextUid: number;
}

export { maxHpFor };

const int = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback);

/**
 * The player's creatures: the party they carry (at most `size`) and storage for the rest. Plain data, so it saves as
 * JSON; it knows species only through the records handed to it.
 */
export class Party {
  public party: OwnedCreature[] = [];
  public storage: OwnedCreature[] = [];
  private nextUid = 1;
  private readonly listeners = new Set<() => void>();
  private readonly limits: () => { size: number; levelCap: number };

  constructor(limits: () => { size: number; levelCap: number }) {
    this.limits = limits;
  }

  /** Adds a creature: to the party while it has room, else to storage. */
  public give(species: PluginRecord, level: number, nickname = ""): { creature: OwnedCreature; to: "party" | "storage" } {
    const { size, levelCap } = this.limits();
    const lv = Math.max(1, Math.min(levelCap, Math.round(level)));
    const maxHp = maxHpFor(int(species.hp, 45), lv);
    const creature: OwnedCreature = { uid: `c${this.nextUid++}`, species: species.id, nickname: nickname.trim(), level: lv, hp: maxHp, maxHp };
    const to = this.party.length < size ? "party" : "storage";
    (to === "party" ? this.party : this.storage).push(creature);
    this.changed();
    return { creature, to };
  }

  /** Every party member back to full HP. */
  public healAll(): void {
    for (const c of this.party) c.hp = c.maxHp;
    this.changed();
  }

  /** A party member's HP after a battle (kept between 0 and its max). */
  public setHp(uid: string, hp: number): void {
    const c = this.party.find((m) => m.uid === uid);
    if (!c) return;
    c.hp = Math.max(0, Math.min(c.maxHp, Math.round(hp)));
    this.changed();
  }

  /** Whether a party member can still fight. */
  public canFight(): boolean {
    return this.party.some((c) => c.hp > 0);
  }

  /** Party members of a species ('' = any). */
  public count(species = ""): number {
    return species ? this.party.filter((c) => c.species === species).length : this.party.length;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public toJSON(): PartyState {
    return { version: 1, party: this.party.map((c) => ({ ...c })), storage: this.storage.map((c) => ({ ...c })), nextUid: this.nextUid };
  }

  /** Puts a saved state back; anything unreadable is dropped. */
  public load(raw: unknown): void {
    const src = isRecord(raw) ? raw : {};
    const read = (list: unknown): OwnedCreature[] =>
      (Array.isArray(list) ? list : []).filter(isRecord).flatMap((c) => {
        if (typeof c.uid !== "string" || typeof c.species !== "string") return [];
        const level = Math.max(1, int(c.level, 1));
        const maxHp = Math.max(1, int(c.maxHp, 1));
        return [{ uid: c.uid, species: c.species, nickname: typeof c.nickname === "string" ? c.nickname : "", level, maxHp, hp: Math.max(0, Math.min(maxHp, int(c.hp, maxHp))) }];
      });
    this.party = read(src.party);
    this.storage = read(src.storage);
    const highest = [...this.party, ...this.storage].reduce((n, c) => Math.max(n, Number(c.uid.slice(1)) || 0), 0);
    this.nextUid = Math.max(int(src.nextUid, 1), highest + 1);
    this.changed();
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }
}
