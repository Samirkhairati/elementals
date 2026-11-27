/**
 * A project script runs on this entity (the Script component, `{ script, props }`): the ScriptSystem keeps one instance per
 * entity that has it. `props` are the node's values of the script's exported properties, as authored (the instance cleans
 * them against the script's definitions).
 */
export class ScriptComponent {
  public readonly script: string;
  public readonly props: Readonly<Record<string, unknown>>;

  constructor(script: string, props: Record<string, unknown> = {}) {
    this.script = script;
    this.props = props;
  }
}
