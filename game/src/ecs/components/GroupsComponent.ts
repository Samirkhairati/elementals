/** The groups an entity is in (Godot's groups; the export's `groups`): event nodes and commands find entities by them. */
export class GroupsComponent {
  public readonly groups: ReadonlySet<string>;

  constructor(groups: Iterable<string> = []) {
    this.groups = new Set([...groups].map((g) => g.trim()).filter(Boolean));
  }

  public has(group: string): boolean {
    return this.groups.has(group);
  }
}
