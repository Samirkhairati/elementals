// Loads the project's scripts into the game's registry: every `project-scripts/**/*.ts` (copies of `project/scripts`, written
// by `npm run assets:sync`). In dev a change to one of them re-runs this module (it accepts its own update), which puts
// the new definitions into the registry: live instances get the new code and keep their `state`.
import { definitionsOf, projectRegistry } from "./registry";

// (tests of the scripts are not copied here; if one is, it is still left out)
const modules = import.meta.glob(["../project-scripts/**/*.ts", "!../project-scripts/**/*.test.ts"], { eager: true });
const { scripts, resources } = definitionsOf(modules);
projectRegistry.replaceAll(scripts, resources);

if (import.meta.hot) import.meta.hot.accept();

export { projectRegistry };
