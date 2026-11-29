// Library behind scripts/scripts-check.mjs (`npm run scripts:check`): type-checks the project's scripts (`project/scripts/**/*.ts`)
// against the SDK with the TypeScript of the game package, and applies the guard rails a script must keep (docs/game-runtime.md
// "Scripts"): no DOM or network (the `lib` is ES only, so `window`, `document`, `fetch`, `localStorage` ... are not even names),
// no `eval` / `Function`, no dynamic `import()` / `require`, no `globalThis`, and imports only of `elementals` and of the
// project's own scripts and helpers. Writes nothing.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { SDK_ENTRY, SDK_TESTING_ENTRY, isScriptTestFile, listScriptFiles } from './script-meta.mjs'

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
    paths: { elementals: [SDK_ENTRY], 'elementals/testing': [SDK_TESTING_ENTRY] },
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
    if (spec === 'elementals/testing') {
      if (!isScriptTestFile(fileName)) at(node, 'guard-import', '"elementals/testing" is for the tests of scripts (a file named <name>.test.ts)')
      return
    }
    if (!spec.startsWith('./') && !spec.startsWith('../')) return at(node, 'guard-import', `"${spec}" cannot be imported: only "elementals" and files of project/scripts`)
    const target = path.resolve(path.dirname(fileName), spec)
    const rel = path.relative(scriptsDir, target)
    if (rel.startsWith('..') || path.isAbsolute(rel)) at(node, 'guard-import', `"${spec}" is outside project/scripts`)
    else if (/\.test(\.ts)?$/.test(spec) && !isScriptTestFile(fileName)) at(node, 'guard-import', `"${spec}" is a test: the game does not have it (only tests import tests)`)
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

/** Whether a function body uses `this` of its own (nested ordinary functions have their own `this`; arrows share it). */
function usesThis(ts, body) {
  let found = false
  const visit = (node) => {
    if (found) return
    if (node.kind === ts.SyntaxKind.ThisKeyword) return void (found = true)
    if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node) || ts.isClassLike(node) || ts.isAccessor(node)) return
    ts.forEachChild(node, visit)
  }
  if (body) ts.forEachChild(body, visit)
  return found
}

/**
 * The `methods-untyped` warnings of a script file: TypeScript cannot work out the types of a script's methods when one of
 * them uses `this` and has no return type (its type would depend on itself), and then `this.<method>()` and
 * `game.autoload<typeof X>()` give `unknown` (shared/script/types.ts `BoundMethods`). Only reported when that happened:
 * names each method to give a return type.
 */
export function untypedMethodProblems(ts, checker, source) {
  const out = []
  const at = (node, message) => {
    const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source))
    out.push({ line: line + 1, col: character + 1, code: 'methods-untyped', severity: 'warning', message })
  }
  for (const stmt of source.statements) {
    if (!ts.isExportAssignment(stmt) || !ts.isCallExpression(stmt.expression)) continue
    const call = stmt.expression
    const arg = call.arguments[0]
    if (!ts.isIdentifier(call.expression) || call.expression.text !== 'defineScript' || !arg || !ts.isObjectLiteralExpression(arg)) continue
    const methods = arg.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(source) === 'methods')
    if (!methods || !ts.isObjectLiteralExpression(methods.initializer) || methods.initializer.properties.length === 0) continue
    const symbol = checker.getTypeAtLocation(call).getProperty('methods')
    const type = symbol && checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(symbol, call))
    if (!type || !checker.getIndexInfoOfType(type, ts.IndexKind.String)) continue
    const culprits = []
    for (const m of methods.initializer.properties) {
      const name = m.name?.getText(source) ?? '?'
      if (ts.isMethodDeclaration(m) && !m.type && usesThis(ts, m.body)) culprits.push([m.name, name])
      if (ts.isPropertyAssignment(m) && ts.isObjectLiteralExpression(m.initializer)) {
        const run = m.initializer.properties.find((r) => ts.isMethodDeclaration(r) && r.name.getText(source) === 'run')
        if (run && !run.type && usesThis(ts, run.body)) culprits.push([run.name, `${name}.run`])
      }
    }
    // Hooks written before `methods` that use `this` are read in the same pass (move them below `methods`, or type them).
    const hooks = arg.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(source) === 'hooks')
    if (hooks && ts.isObjectLiteralExpression(hooks.initializer)) {
      for (const h of hooks.initializer.properties) {
        if (ts.isMethodDeclaration(h) && !h.type && usesThis(ts, h.body)) culprits.push([h.name, h.name.getText(source).replace(/^['"]|['"]$/g, '')])
      }
    }
    const why = "it uses `this`, so TypeScript cannot work out the types of this script's methods without one (this.<method>() and game.autoload<typeof ...>() give unknown)"
    if (culprits.length === 0) at(methods.name, `The methods of this script are not typed: give the methods that use \`this\` a return type`)
    for (const [node, name] of culprits) at(node, `Give "${name}" a return type (\`${name.split('.').pop()}(...): number\`, \`: void\`, \`: Promise<void>\` for an async one): ${why}`)
  }
  return out
}

/**
 * Checks every script below `scriptsDir`: `{ files, problems: [{ file, line, col, code, severity, message }] }` with `file`
 * relative to `baseDir` (posix). Type errors first per file, then guard rails; sorted by file and position.
 */
export function checkScripts(scriptsDir, { ts = loadTypeScript(), baseDir = REPO_ROOT } = {}) {
  if (!ts) throw new Error('TypeScript is not installed (npm install --prefix game)')
  const files = listScriptFiles(scriptsDir, { tests: true })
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
    const checker = program.getTypeChecker()
    for (const file of files) {
      for (const p of guardRailProblems(ts, file, fs.readFileSync(file, 'utf8'), scriptsDir)) problems.push({ file: rel(file), severity: 'error', ...p })
      const source = program.getSourceFile(file)
      if (source) for (const p of untypedMethodProblems(ts, checker, source)) problems.push({ file: rel(file), ...p })
    }
  }
  problems.sort((a, b) => (a.file === b.file ? a.line - b.line || a.col - b.col : a.file < b.file ? -1 : 1))
  return { files: files.map(rel), problems }
}

/** `file:line:col  error CODE  message`, one per line. */
export function formatProblems(problems) {
  return problems.map((p) => `${p.file ? `${p.file}:${p.line}:${p.col}` : '(project)'}  ${p.severity} ${p.code}  ${p.message.replace(/\n/g, ' ')}`).join('\n')
}
