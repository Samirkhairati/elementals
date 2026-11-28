import { ipcMain, shell } from 'electron';
import { errorMessage } from './result.js';
import { scriptPath } from './scriptStore.js';

/** Script channels that need the desktop (open a file in the author's own editor). The pure ones live in projectApi.ts. */
export function registerScriptHandlers(projectDir: string): void {
  ipcMain.handle('open-script-file', async (_event, id: string) => {
    try {
      const failure = await shell.openPath(scriptPath(projectDir, id));
      return failure ? { success: false, error: failure } : { success: true };
    } catch (error: unknown) {
      return { success: false, error: errorMessage(error) };
    }
  });
}
