// `npm run scripts:test`: the tests of the project's scripts, `project/scripts/**/*.test.ts` (docs/game-runtime.md "Testing
// scripts"). They import 'elementals/testing' (the contract shared/script/testing.ts, the bodies src/test/projectTesting.ts) and
// the scripts themselves; a project without tests passes.
import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: '@', replacement: here('./src') },
      { find: '@shared', replacement: here('../shared') },
      { find: /^elementals\/testing$/, replacement: here('./src/test/projectTesting.ts') },
      { find: /^elementals$/, replacement: here('../shared/script/index.ts') },
    ],
  },
  test: {
    environment: 'node',
    setupFiles: [here('./src/test/setup.ts')],
    dir: here('../project/scripts'),
    include: ['**/*.test.ts'],
    passWithNoTests: true,
  },
})
