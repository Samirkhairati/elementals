// Project scripts keep their lines in the dev server (docs/scripting-v2-plan.md B3): `src/project-scripts/**/*.ts` (the copies
// of project/scripts) have their types blanked out by Node's own stripper, which keeps every position, instead of being
// reprinted by esbuild. A stack line of a script error then names the line of the source the author wrote
// (scripting/errors.ts `scriptLocationOf`). A file the stripper cannot take (an enum, a type imported without `import type`
// from the SDK) goes through esbuild as before, so the game still runs.

import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { transformWithEsbuild, type Plugin } from 'vite';

/** The copies of the project's scripts. */
export const SCRIPT_FILE = /[\\/]src[\\/]project-scripts[\\/].+\.ts$/;

/** What the SDK exports at run time (functions, constants, classes), read from its sources. */
export function sdkRuntimeExports(sdkDir: string): Set<string> {
  const names = new Set<string>();
  for (const file of fs.readdirSync(sdkDir)) {
    if (!file.endsWith('.ts')) continue;
    const text = fs.readFileSync(path.join(sdkDir, file), 'utf8');
    for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  }
  return names;
}

/** Names imported as values (not `type X`) from `elementals` that the SDK does not export at run time. */
export function missingSdkValues(code: string, runtime: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]elementals['"]/g)) {
    if (m[1]) continue;
    for (const part of m[2].split(',')) {
      const spec = part.trim();
      if (!spec || spec.startsWith('type ')) continue;
      const name = spec.split(/\s+as\s+/)[0].trim();
      if (!runtime.has(name)) out.push(name);
    }
  }
  return out;
}

/** Types stripped in place (null when the stripper refuses the file or it imports an SDK type as a value). */
export function stripKeepingLines(code: string, runtime: ReadonlySet<string>): string | null {
  if (missingSdkValues(code, runtime).length > 0) return null;
  try {
    return stripTypeScriptTypes(code, { mode: 'strip' });
  } catch {
    return null;
  }
}

export function scriptLines(sdkDir: string): Plugin {
  const runtime = sdkRuntimeExports(sdkDir);
  return {
    name: 'elementals-script-lines',
    enforce: 'pre',
    async transform(code, id) {
      const file = id.split('?')[0];
      if (!SCRIPT_FILE.test(file)) return null;
      const stripped = stripKeepingLines(code, runtime);
      if (stripped !== null) return { code: stripped, map: null };
      // esbuild does not see these files (vite.config.ts excludes them), so the fallback runs it here.
      const out = await transformWithEsbuild(code, file, { loader: 'ts', target: 'es2022' });
      return { code: out.code, map: out.map };
    },
  };
}
