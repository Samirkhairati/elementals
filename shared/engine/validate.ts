// Entity validation for editor and CLI. Never throws; returns a flat list of issues.

import type { EntityIssue, FieldDef, IssueSeverity, ValidationContext } from './types.ts';
import { COMPONENT_SCHEMAS, isComponentType } from './components.ts';
import { isPluginOn, pluginName, validateCommands, validateConditions } from './commands.ts';
import { pluginComponentType } from '../plugins/components.ts';
import { pluginOfScript } from '../plugins/scripts.ts';
import { isPluginController, pluginControllerType } from '../plugins/controllers.ts';
import { validateGraph } from './graph.ts';
import { isFacing } from './constants.ts';
import { isLegacyComponentType } from './migrate.ts';
import { isRecord } from './util.ts';

/** `[2, 'then', 0]` -> `commands[2].branches.then[0]`. */
export function formatCommandPath(path: (string | number)[], root = 'commands'): string {
  let out = root;
  let expectBranch = false;
  for (const part of path) {
    if (typeof part === 'number') {
      out += `[${part}]`;
      expectBranch = true;
    } else {
      out += expectBranch ? `.branches.${part}` : `.${part}`;
      expectBranch = false;
    }
  }
  return out;
}

function checkField(field: FieldDef, value: unknown, path: string, add: (s: IssueSeverity, code: string, msg: string, p?: string) => void): void {
  const bad = (what: string) => add('error', 'bad-prop', `${field.label}: ${what}`, path);
  switch (field.kind) {
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return bad('must be a number');
      if (field.min !== undefined && value < field.min) add('warning', 'out-of-range', `${field.label}: ${value} is below the minimum ${field.min}`, path);
      if (field.max !== undefined && value > field.max) add('warning', 'out-of-range', `${field.label}: ${value} is above the maximum ${field.max}`, path);
      return;
    case 'boolean':
      if (typeof value !== 'boolean') bad('must be true or false');
      return;
    case 'select':
      if (typeof value !== 'string' || (field.options && !field.options.some((o) => o.value === value))) bad(`"${String(value)}" is not a valid choice`);
      return;
    case 'facing':
      if (!isFacing(value)) bad(`"${String(value)}" is not a direction`);
      return;
    case 'flags':
      if (!Array.isArray(value) || value.some((v) => !field.options?.some((o) => o.value === v))) bad('must be a list of the listed choices');
      return;
    case 'color':
      if (typeof value !== 'string' || (value !== '' && !/^#[0-9a-fA-F]{6}$/.test(value))) bad('must be empty or a #rrggbb colour');
      return;
    default:
      if (typeof value !== 'string') bad('must be text');
  }
}

// A component a plugin adds (`creatures.trainerTeam`): the game ignores it while its plugin is off.
function validatePluginComponent(type: string, props: unknown, base: string, ctx: ValidationContext, add: (s: IssueSeverity, code: string, msg: string, p?: string) => void): void {
  const def = pluginComponentType(type);
  if (!def) {
    add('warning', 'unknown-component', `No installed plugin defines the component "${type}" (the game ignores it)`, base);
    return;
  }
  if (!isPluginOn(def.plugin, ctx.enabledPlugins)) add('warning', 'plugin-off', `"${def.label}" needs the ${pluginName(def.plugin)} plugin, which is off (the game ignores it)`, base);
  if (!isRecord(props)) {
    add('error', 'bad-component', `Component ${type} must be an object`, base);
    return;
  }
  for (const field of def.props) {
    if (!SIMPLE_FIELD_KINDS.includes(field.kind) || !Object.hasOwn(props, field.key)) continue;
    checkField(field, props[field.key], `${base}.${field.key}`, add);
  }
}

const SIMPLE_FIELD_KINDS: readonly FieldDef['kind'][] = ['number', 'boolean', 'select', 'color'];

/** Validates one entity (canonical components expected; legacy ones are reported as warnings). */
export function validateEntity(entity: unknown, ctx: ValidationContext = {}): EntityIssue[] {
  const issues: EntityIssue[] = [];
  if (!isRecord(entity)) {
    return [{ entityId: '', path: '', severity: 'error', code: 'bad-entity', message: 'Entity is not an object' }];
  }
  const entityId = typeof entity.id === 'string' ? entity.id : '';
  const add = (severity: IssueSeverity, code: string, message: string, path = '', nodeId?: string) => {
    const issue: EntityIssue = { entityId, path, severity, message, code };
    if (nodeId) issue.nodeId = nodeId;
    issues.push(issue);
  };

  if (entityId === '') add('error', 'bad-id', 'Entity id must be a non-empty string', 'id');
  if (typeof entity.name !== 'string') add('error', 'bad-name', 'Entity name must be a string', 'name');
  const hasPosition = typeof entity.x === 'number' && Number.isFinite(entity.x) && typeof entity.y === 'number' && Number.isFinite(entity.y);
  if (!hasPosition) add('error', 'bad-position', 'Entity x/y must be finite numbers', 'x');

  if (!isRecord(entity.components)) {
    add('error', 'bad-components', 'Entity components must be an object', 'components');
    return issues;
  }
  const components = entity.components;

  if (components.Transform === undefined) add('error', 'missing-transform', 'Entity has no Transform component', 'components.Transform');

  for (const [type, props] of Object.entries(components)) {
    const base = `components.${type}`;
    if (isLegacyComponentType(type)) {
      add('warning', 'legacy-component', `Legacy component ${type} (it is converted on load/export)`, base);
      continue;
    }
    if (type.indexOf('.') > 0) {
      validatePluginComponent(type, props, base, ctx, add);
      continue;
    }
    if (!isComponentType(type)) {
      add('error', 'unknown-component', `Unknown component type "${type}"`, base);
      continue;
    }
    if (!isRecord(props)) {
      add('error', 'bad-component', `Component ${type} must be an object`, base);
      continue;
    }

    const schema = COMPONENT_SCHEMAS[type];
    // A plugin's controller is no option of the core select: its plugin is checked below instead.
    const pluginController = type === 'Movement' && isPluginController(props.controller) ? props.controller : null;
    for (const field of schema.fields) {
      if (pluginController && field.key === 'controller') continue;
      if (Object.hasOwn(props, field.key)) checkField(field, props[field.key], `${base}.${field.key}`, add);
    }
    if (pluginController) {
      const def = pluginControllerType(pluginController);
      if (!def) add('warning', 'unknown-controller', `Movement: no installed plugin has the controller "${pluginController}" (it stands still)`, `${base}.controller`);
      else if (ctx.enabledPlugins && !ctx.enabledPlugins.includes(def.plugin)) add('warning', 'plugin-off', `Movement: the controller "${def.label}" belongs to the plugin "${def.plugin}", which is off (it stands still)`, `${base}.controller`);
    }
    if (type !== 'Event') {
      const known = new Set(schema.fields.map((f) => f.key));
      // Several Areas (or painted tiles / shapes) are listed in `areas` beside the box around them (engine/triggerAreas.ts).
      if (type === 'Area' || type === 'Collider') known.add('areas');
      // A Patrol path is a list of points (its own editor), not a schema field.
      if (type === 'Movement') {
        known.add('path');
        known.add('controllerProps');
      }
      // What of a bridge's deck blocks is written by the export.
      if (type === 'Bridge') known.add('solids');
      // The old line / cone of a Sight is still read (normalizeSight), not a mistake.
      if (type === 'Sight') known.add('shape');
      // A script's property values are its own (cleaned against the script's definitions).
      if (type === 'Script') known.add('props');
      for (const key of Object.keys(props)) {
        if (!known.has(key)) add('warning', 'unknown-prop', `${type} has an unknown property "${key}"`, `${base}.${key}`);
      }
    }

    if (type === 'Transform' && hasPosition && typeof props.x === 'number' && typeof props.y === 'number') {
      if (props.x !== entity.x || props.y !== entity.y) {
        add('warning', 'transform-mismatch', `Transform (${props.x}, ${props.y}) differs from the entity position (${String(entity.x)}, ${String(entity.y)})`, base);
      }
    }

    if (type === 'Script') {
      const scriptPlugin = typeof props.script === 'string' ? pluginOfScript(props.script) : null;
      if (typeof props.script !== 'string' || props.script === '') add('warning', 'no-script', 'The Script component has no script picked', `${base}.script`);
      // A script a plugin ships (`weather:lamp`): it runs while its plugin is on.
      else if (scriptPlugin && ctx.enabledPlugins && !ctx.enabledPlugins.includes(scriptPlugin)) add('warning', 'plugin-off', `Script "${props.script}" belongs to the plugin "${scriptPlugin}", which is off: it does not run`, `${base}.script`);
      else if (ctx.scriptIds && !ctx.scriptIds.includes(props.script)) add('error', 'missing-script', `Script "${props.script}" does not exist`, `${base}.script`);
      else {
        const nodeProps = ctx.scriptNodeProps?.[props.script] ?? [];
        const values = isRecord(props.props) ? props.props : {};
        for (const name of nodeProps) {
          const id = values[name];
          if (typeof id === 'string' && id !== '' && ctx.entityIds && !ctx.entityIds.includes(id)) add('warning', 'missing-node', `Script property "${name}" names a node that is not on this map ("${id}")`, `${base}.props.${name}`);
        }
      }
    }

    if (type === 'Sprite' && typeof props.asset === 'string' && props.asset !== '' && ctx.spriteIds && !ctx.spriteIds.includes(props.asset)) {
      add('warning', 'dangling-sprite', `Sprite asset "${props.asset}" does not exist`, `${base}.asset`);
    }

    if (type === 'Sound' || type === 'SoundZone') {
      if (type === 'Sound' && !props.sound) add('warning', 'no-sound', 'The Sound component has no sound picked', `${base}.sound`);
      if ((type === 'SoundZone' || props.from === 'area') && !isRecord(components.Area)) add('warning', 'needs-area', `The ${type === 'Sound' ? 'Sound comes from' : 'Sound Zone works in'} the node's Areas, but it has none: add one with Add Child Node › Area`, base);
      for (const key of ['sound', 'music', 'ambience']) {
        const id = props[key];
        if (typeof id === 'string' && id !== '' && ctx.soundIds && !ctx.soundIds.includes(id)) add('warning', 'unknown-sound', `There is no sound "${id}" (Database › Audio)`, `${base}.${key}`);
      }
    }

    if (type === 'Event') validateEvent(props, base, { ...ctx, ...(ctx.hasArea === undefined ? { hasArea: isRecord(components.Area) } : {}), ...(ctx.hasSight === undefined ? { hasSight: isRecord(components.Sight) } : {}) }, add);
  }

  return issues;
}

function validateEvent(
  props: Record<string, unknown>,
  base: string,
  ctx: ValidationContext,
  add: (s: IssueSeverity, code: string, msg: string, p?: string, nodeId?: string) => void,
): void {
  if (!Array.isArray(props.states) || props.states.length === 0) {
    add('error', 'no-states', 'Event needs at least one state', `${base}.states`);
    return;
  }
  const stateIds = new Set<string>();
  props.states.forEach((state: unknown, i: number) => {
    const pp = `${base}.states[${i}]`;
    if (!isRecord(state)) {
      add('error', 'bad-state', `State ${i + 1} is not an object`, pp);
      return;
    }
    if (typeof state.id !== 'string' || state.id === '') add('error', 'bad-state', `State ${i + 1} has no id`, `${pp}.id`);
    else if (stateIds.has(state.id)) add('error', 'duplicate-state-id', `State id "${state.id}" is used more than once`, `${pp}.id`);
    else stateIds.add(state.id);

    // A schema 9 state (its `trigger`) is converted into an event node on load; nothing to check here.
    if (state.solid !== undefined && state.solid !== null && typeof state.solid !== 'boolean') {
      add('error', 'bad-state', `State ${i + 1}: solid must be true, false or null`, `${pp}.solid`);
    }

    for (const issue of validateConditions(state.conditions ?? [], ctx)) {
      add(issue.severity, issue.code, `State ${i + 1}: ${issue.message}`, issue.index >= 0 ? `${pp}.conditions[${issue.index}]` : `${pp}.conditions`);
    }

    if (isRecord(state.appearance) && typeof state.appearance.asset === 'string' && state.appearance.asset !== '' && ctx.spriteIds && !ctx.spriteIds.includes(state.appearance.asset)) {
      add('warning', 'dangling-sprite', `State ${i + 1}: appearance sprite "${state.appearance.asset}" does not exist`, `${pp}.appearance.asset`);
    }

    if (isRecord(state.graph)) {
      for (const issue of validateGraph(state.graph, ctx)) {
        add(issue.severity, issue.code, `State ${i + 1}: ${issue.message}`, issue.nodeId ? `${pp}.graph.nodes[${issue.nodeId}]${issue.port ? `.out.${issue.port}` : ''}` : `${pp}.graph`, issue.nodeId || undefined);
      }
    } else if (Array.isArray(state.commands)) {
      // A command tree from before schemaVersion 4 (not migrated yet): still checked.
      for (const issue of validateCommands(state.commands as never, ctx)) {
        add(issue.severity, issue.code, `State ${i + 1}: ${issue.message}`, formatCommandPath(issue.path, `${pp}.commands`), issue.commandId);
      }
    } else {
      add('error', 'bad-state', `State ${i + 1}: graph must be an object`, `${pp}.graph`);
    }
  });
}

/** Validates a list of entities, including duplicate ids. */
export function validateEntities(entities: unknown, ctx: ValidationContext = {}): EntityIssue[] {
  if (!Array.isArray(entities)) {
    return [{ entityId: '', path: 'entities', severity: 'error', code: 'bad-entities', message: 'entities must be an array' }];
  }
  const issues: EntityIssue[] = [];
  const seen = new Set<string>();
  for (const entity of entities) {
    issues.push(...validateEntity(entity, ctx));
    if (isRecord(entity) && typeof entity.id === 'string' && entity.id !== '') {
      if (seen.has(entity.id)) {
        issues.push({ entityId: entity.id, path: 'id', severity: 'error', code: 'duplicate-id', message: `Duplicate entity id "${entity.id}"` });
      }
      seen.add(entity.id);
    }
  }
  return issues;
}
