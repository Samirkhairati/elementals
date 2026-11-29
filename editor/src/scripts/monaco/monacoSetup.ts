// Monaco for the Scripts page (docs/scripting-v2-plan.md B1): the TypeScript worker checks a script as `npm run scripts:check`
// does: the SDK `elementals` resolves to the sources of shared/ (loaded as extra libs), the lib is ES only (no DOM: `window`,
// `fetch` ... are underlined), and every project script is a model so imports between scripts and helpers resolve.
// Loaded lazily (the page imports ScriptMonaco with React.lazy), so the rest of the editor never pays for it.

import * as monaco from './monacoCore'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker'

/** Where the SDK and the project's scripts live for the worker (URIs; the paths mirror the repo). */
export const SCRIPTS_ROOT = 'file:///project/scripts/'
export const SHARED_ROOT = 'file:///shared/'

export const scriptUri = (id: string) => monaco.Uri.parse(`${SCRIPTS_ROOT}${id}.ts`)

/** The id of a script model's URI (null for anything else). */
export function scriptIdOfUri(uri: monaco.Uri): string | null {
  const s = uri.toString(true)
  return s.startsWith(SCRIPTS_ROOT) && s.endsWith('.ts') ? s.slice(SCRIPTS_ROOT.length, -3) : null
}

let ready: Promise<typeof monaco> | null = null

/** Configures Monaco once (workers, compiler options, the SDK sources) and resolves with it. */
export function setupMonaco(): Promise<typeof monaco> {
  ready ??= (async () => {
    self.MonacoEnvironment = {
      getWorker: (_id, label) => (label === 'typescript' || label === 'javascript' ? new TsWorker() : new EditorWorker()),
    }
    const ts = monaco.typescript.typescriptDefaults
    ts.setCompilerOptions({
      target: monaco.typescript.ScriptTarget.ESNext,
      module: monaco.typescript.ModuleKind.ESNext,
      // 100 = bundler (the enum Monaco declares stops at NodeJs)
      moduleResolution: 100 as monaco.typescript.ModuleResolutionKind,
      lib: ['lib.es2023.d.ts'],
      strict: true,
      noEmit: true,
      allowImportingTsExtensions: true,
      verbatimModuleSyntax: true,
      erasableSyntaxOnly: true,
      types: [],
      baseUrl: SCRIPTS_ROOT,
      paths: { elementals: [`${SHARED_ROOT}script/index.ts`], 'elementals/testing': [`${SHARED_ROOT}script/testing.ts`] },
    })
    ts.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false })
    ts.setEagerModelSync(true)
    // The SDK and what it imports: every source of shared/ (tests are not there), fetched once.
    const sources = import.meta.glob('../../../../shared/**/*.ts', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>
    const loaded = await Promise.all(Object.entries(sources).map(async ([file, load]) => [file, await load()] as const))
    for (const [file, text] of loaded) {
      const rel = file.slice(file.indexOf('/shared/') + '/shared/'.length)
      ts.addExtraLib(text, `${SHARED_ROOT}${rel}`)
    }
    return monaco
  })()
  return ready
}

/**
 * Keeps one model per project script with the given text (a draft when there is one), so imports between them resolve and the
 * worker sees unsaved changes; models of scripts that are gone are disposed. Returns the model of `currentId`.
 */
export function syncScriptModels(m: typeof monaco, files: readonly { id: string; source: string }[], currentId: string): monaco.editor.ITextModel | null {
  const wanted = new Set(files.map((f) => f.id))
  for (const model of m.editor.getModels()) {
    const id = scriptIdOfUri(model.uri)
    if (id !== null && !wanted.has(id)) model.dispose()
  }
  let current: monaco.editor.ITextModel | null = null
  for (const f of files) {
    const uri = scriptUri(f.id)
    let model = m.editor.getModel(uri)
    if (!model) model = m.editor.createModel(f.source, 'typescript', uri)
    // The open script's text is the editor's own; others follow the page (a save, a reload, a rename).
    else if (f.id !== currentId && model.getValue() !== f.source) model.setValue(f.source)
    if (f.id === currentId) current = model
  }
  return current
}

/** The line and column of a 1-based position, kept inside the model. */
export function clampPosition(model: monaco.editor.ITextModel, line: number, col = 1): monaco.IPosition {
  const lineNumber = Math.min(Math.max(1, Math.trunc(line)), model.getLineCount())
  return { lineNumber, column: Math.min(Math.max(1, Math.trunc(col)), model.getLineMaxColumn(lineNumber)) }
}
