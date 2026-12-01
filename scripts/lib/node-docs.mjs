// Library behind scripts/node-docs.mjs (`npm run docs:nodes`): writes docs/node-reference.md, the reference of every node
// type, component and event node, and of what the installed plugins add (node types, map layers, components, movement
// controllers, event nodes, scripts and autoloads), from the same tables the editor builds its menus and help from
// (shared/nodeTypes.ts, shared/engine/components.ts, shared/engine/eventNodes.ts, the plugin manifests). A test checks the
// file is current (node-docs.test.mjs).
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TYPES } from '../../shared/nodeTypes.ts'
import { COMPONENT_SCHEMAS } from '../../shared/engine/components.ts'
import { EVENT_NODE_DEFS } from '../../shared/engine/eventNodes.ts'
import { INSTALLED_PLUGINS } from '../../shared/plugins/installed.ts'
import { PLUGIN_SCRIPTS } from '../../shared/plugins/installedScripts.ts'
import { moduleMetadata } from '../../shared/script/sdk.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const NODE_REFERENCE_DOC = path.join(HERE, '..', '..', 'docs', 'node-reference.md')

/** One line of table text: no line breaks, pipes escaped. */
const cell = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()
const sentence = (s) => {
  const t = cell(s)
  return t === '' || /[.!?]$/.test(t) ? t : `${t}.`
}

/** "Label (`key`): help" for each field, as a bullet list. */
function fieldList(fields) {
  return fields.filter((f) => !f.custom).map((f) => `  - **${cell(f.label)}** (\`${f.key}\`)${f.help ? `: ${sentence(f.help)}` : ''}`)
}

function section(title, rows) {
  return rows.length > 0 ? [`### ${title}`, '', ...rows, ''] : []
}

function nodeTypes() {
  const out = ['## Node types', '', 'What Add Child Node offers (the Scene panel). The (i) of a node in the Properties panel says the same.', '', '| Node | Type | What it is | How it works |', '|---|---|---|---|']
  for (const info of Object.values(NODE_TYPES)) out.push(`| ${cell(info.label)} | \`${info.type}\` | ${sentence(info.description)} | ${sentence(info.help)} |`)
  return [...out, '']
}

function components() {
  const out = ['## Components', '', 'Added from Properties › Add component (a Node given one becomes an entity); AnimatedSprite, StaticBody and Area are child nodes.', '']
  for (const s of Object.values(COMPONENT_SCHEMAS)) {
    out.push(`### ${cell(s.label)} (\`${s.type}\`)`, '', sentence(s.description), '')
    const fields = fieldList(s.fields)
    if (fields.length > 0) out.push(...fields, '')
  }
  return out
}

function eventNodes(defs, heading) {
  const out = [heading, '']
  for (const def of defs) {
    out.push(`### ${cell(def.label)} (\`${def.type}\`)`, '', sentence(def.description), '')
    const fields = fieldList(def.params ?? [])
    if (fields.length > 0) out.push(...fields, '')
  }
  return out
}

function plugin(m) {
  const scripts = Object.entries(PLUGIN_SCRIPTS[m.id] ?? {})
  const out = [`## Plugin: ${cell(m.name)} (\`${m.id}\`)`, '', sentence(m.description), '']
  out.push(
    ...section(
      'Node types',
      (m.nodeTypes ?? []).flatMap((t) => [`- **${cell(t.label)}** (\`${t.kind}\`, ${t.size.width} × ${t.size.height} tiles): ${sentence(t.description)}${t.help ? ` ${sentence(t.help)}` : ''}`, ...fieldList(t.props)]),
    ),
    ...section('Map layers', (m.layers ?? []).map((l) => `- **${cell(l.label)}** (\`${l.kind}\`): ${sentence(l.description)}${l.help ? ` ${sentence(l.help)}` : ''}`)),
    ...section(
      'Components',
      (m.components ?? []).flatMap((c) => [`- **${cell(c.label)}** (\`${c.kind}\`): ${sentence(c.description)}${c.help ? ` ${sentence(c.help)}` : ''}`, ...fieldList(c.props)]),
    ),
    ...section(
      'Movement controllers',
      (m.controllers ?? []).flatMap((c) => [`- **${cell(c.label)}** (\`${c.id}\`): ${sentence(c.description)}${c.help ? ` ${sentence(c.help)}` : ''}`, ...fieldList(c.props)]),
    ),
    ...section(
      'Event nodes',
      (m.commands ?? []).filter((c) => c.entry).flatMap((c) => [`- **${cell(c.label)}** (\`${c.type}\`): ${sentence(c.description)}`, ...fieldList(c.params ?? [])]),
    ),
    ...section(
      'Scripts',
      scripts.map(([name, def]) => {
        const meta = moduleMetadata({ default: def })
        const parts = [
          meta.props.length > 0 && `properties ${meta.props.map((p) => `\`${p.name}\``).join(', ')}`,
          meta.methods.length > 0 && `methods ${meta.methods.map((x) => `\`${x.name}\``).join(', ')}`,
          meta.signals.length > 0 && `signals ${meta.signals.map((x) => `\`${typeof x === 'string' ? x : x.name}\``).join(', ')}`,
        ].filter(Boolean)
        return `- \`${m.id}:${name}\`${parts.length > 0 ? `: ${parts.join('; ')}` : ''}`
      }),
    ),
    ...section('Autoloads', (m.autoloads ?? []).map((a) => `- \`${a.name}\` runs \`${m.id}:${a.script}\`${a.description ? `: ${sentence(a.description)}` : ''}`)),
  )
  return out
}

/** The whole of docs/node-reference.md. */
export function nodeReferenceMarkdown() {
  const lines = [
    '# Node reference',
    '',
    '<!-- Generated by `npm run docs:nodes` (scripts/lib/node-docs.mjs) from shared/nodeTypes.ts, shared/engine/components.ts,',
    '     shared/engine/eventNodes.ts and the installed plugins. Do not edit by hand; a test fails when it is stale. -->',
    '',
    'Every node type, component and event node of the editor, and what the installed plugins add. The same texts are the (i)',
    'help in the editor.',
    '',
    ...nodeTypes(),
    ...components(),
    ...eventNodes(Object.values(EVENT_NODE_DEFS), '## Event nodes'),
    ...INSTALLED_PLUGINS.flatMap(plugin),
  ]
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`
}
