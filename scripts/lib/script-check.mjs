// Library behind scripts/scripts-check.mjs (`npm run scripts:check`): type-checks the project's scripts (`project/scripts/**/*.ts`)
// against the SDK with the TypeScript of the game package, and applies the guard rails a script must keep (docs/game-runtime.md
// "Scripts"): no DOM or network (the `lib` is ES only, so `window`, `document`, `fetch`, `localStorage` ... are not even names),
// no `eval` / `Function`, no dynamic `import()` / `require`, no `globalThis`, and imports only of `elementals` and of the
// project's own scripts and helpers. Writes nothing.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { SDK_ENTRY, listScriptFiles } from './script-meta.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..')

const posix = (p) => p.split(path.sep).join('/')

/** The TypeScript compiler of the game package (every checkout installs it), or null when it is not installed. */
export function loadTypeScript(repoRoot = REPO_ROOT) {
  for (const pkg of ['game', 'editor']) {
    try {
      return createRequire(path.join(repoRoot, pkg, 'package.json'))('typescript')
    } catch {
      /* try the next package */
    }
  }
  return null
}

/** The options the scripts are checked with: those of `project/scripts/tsconfig.json` (what the sync writes), `elementals` = the SDK. */
export function scriptCompilerOptions(ts, scriptsDir) {
  return {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2023.d.ts'],
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    allowImportingTsExtensions: true,
    verbatimModuleSyntax: true,
    erasableSyntaxOnly: true,
    types: [],
    baseUrl: scriptsDir,
    paths: { elementals: [SDK_ENTRY] },
  }
}

/** Calls and names a script may not use, with what to do instead. */
const FORBIDDEN_CALLS = {
  eval: 'eval is not allowed in scripts',
  Function: 'Function() builds code from text; it is not allowed in scripts',
  require: 'require is not available; import from "elementals" or from a file of project/scripts',
}
const FORBIDDEN_NAMES = {
  globalThis: 'globalThis is not allowed in scripts (use this.game, this.node and the SDK)',
}

/**
 * The guard-rail problems of one source file: `[{ line, col, code, message }]` (1-based). `scriptsDir` bounds the relative
 * imports (a script may import its neighbours and helpers, not files outside project/scripts).
 */
export function guardRailProblems(ts, fileName, text, scriptsDir) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS)
  const out = []
  const at = (node, code, message) => {
    const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source))
    out.push({ line: line + 1, col: character + 1, code, message })
  }
  const checkSpecifier = (node, spec) => {
    if (spec === 'elementals') return
    if (!spec.startsWith('./') && !spec.startsWith('../')) return at(node, 'guard-import', `"${spec}" cannot be imported: only "elementals" and files of project/scripts`)
    const target = path.resolve(path.dirname(fileName), spec)
    const rel = path.relative(scriptsDir, target)
    if (rel.startsWith('..') || path.isAbsolute(rel)) at(node, 'guard-import', `"${spec}" is outside project/scripts`)
  }
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) checkSpecifier(node.moduleSpecifier, node.moduleSpecifier.text)
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) at(node, 'guard-dynamic-import', 'a dynamic import() is not allowed in scripts')
    if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && ts.isIdentifier(node.expression) && Object.hasOwn(FORBIDDEN_CALLS, node.expression.text)) {
      at(node, `guard-${node.expression.text.toLowerCase()}`, FORBIDDEN_CALLS[node.expression.text])
    }
    if (ts.isIdentifier(node) && Object.hasOwn(FORBIDDEN_NAMES, node.text)) {
      const p = node.parent
      const isPropertyName = p && ((ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isPropertyAssignment(p) && p.name === node) || ts.isMethodDeclaration(p) || ts.isPropertySignature(p))
      if (!isPropertyName) at(node, 'guard-global', FORBIDDEN_NAMES[node.text])
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return out
}

/**
 * Checks every script below `scriptsDir`: `{ files, problems: [{ file, line, col, code, severity, message }] }` with `file`
 * relative to `baseDir` (posix). Type errors first per file, then guard rails; sorted by file and position.
 */
export function checkScripts(scriptsDir, { ts = loadTypeScript(), baseDir = REPO_ROOT } = {}) {
  if (!ts) throw new Error('TypeScript is not installed (npm install --prefix game)')
  const files = listScriptFiles(scriptsDir)
  const rel = (f) => posix(path.relative(baseDir, f))
  const problems = []
  if (files.length > 0) {
    const program = ts.createProgram(files, scriptCompilerOptions(ts, scriptsDir))
    for (const d of ts.getPreEmitDiagnostics(program)) {
      const message = ts.flattenDiagnosticMessageText(d.messageText, '\n')
      const severity = d.category === ts.DiagnosticCategory.Error ? 'error' : 'warning'
      if (d.file && d.start !== undefined) {
        const { line, character } = d.file.getLineAndCharacterOfPosition(d.start)
        problems.push({ file: rel(d.file.fileName), line: line + 1, col: character + 1, code: `TS${d.code}`, severity, message })
      } else problems.push({ file: '', line: 0, col: 0, code: `TS${d.code}`, severity, message })
    }
    for (const file of files) {
      for (const p of guardRailProblems(ts, file, fs.readFileSync(file, 'utf8'), scriptsDir)) problems.push({ file: rel(file), severity: 'error', ...p })
    }
  }
  problems.sort((a, b) => (a.file === b.file ? a.line - b.line || a.col - b.col : a.file < b.file ? -1 : 1))
  return { files: files.map(rel), problems }
}

/** `file:line:col  error CODE  message`, one per line. */
export function formatProblems(problems) {
  return problems.map((p) => `${p.file ? `${p.file}:${p.line}:${p.col}` : '(project)'}  ${p.severity} ${p.code}  ${p.message.replace(/\n/g, ' ')}`).join('\n')
}
