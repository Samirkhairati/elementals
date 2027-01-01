import { app, BrowserWindow, Menu, shell } from 'electron';

/** `projectDir` is the folder the editor reads and writes; File > Reveal Project Folder opens it. */
export function setupMenu(win: BrowserWindow, projectDir?: string) {
  const isMac = process.platform === 'darwin';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const template: any[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        ...(projectDir
          ? [
              {
                label: 'Reveal Project Folder',
                click: () => {
                  void shell.openPath(projectDir);
                },
              },
              { type: 'separator' },
            ]
          : []),
        // Cmd / Ctrl+W closes the open map tab in the editor (the `tab.close` shortcut); the window closes with Shift.
        isMac ? { role: 'close', accelerator: 'CmdOrCtrl+Shift+W' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Appearance',
          submenu: [
            {
              label: 'Panels',
              submenu: [
                {
                  label: 'Scenes',
                  click: () => win.webContents.send('dockview-toggle-panel', 'maps'),
                },
                {
                  label: 'Scene',
                  click: () => win.webContents.send('dockview-toggle-panel', 'layers'),
                },
                {
                  label: 'Properties',
                  click: () => win.webContents.send('dockview-toggle-panel', 'inspector'),
                },
                {
                  label: 'Graphics',
                  click: () => win.webContents.send('dockview-toggle-panel', 'images'),
                },
                {
                  label: 'Collision',
                  click: () => win.webContents.send('dockview-toggle-panel', 'collision'),
                },
                { type: 'separator' },
                {
                  label: 'Tileset Browser',
                  click: () => win.webContents.send('dockview-toggle-panel', 'tilesets'),
                },
                {
                  label: 'Tileset',
                  click: () => win.webContents.send('dockview-toggle-panel', 'preview'),
                },
                {
                  label: 'Active Selection',
                  click: () => win.webContents.send('dockview-toggle-panel', 'activeSelection'),
                },
                {
                  label: 'Terrains',
                  click: () => win.webContents.send('dockview-toggle-panel', 'terrains'),
                },
                {
                  label: 'Patterns',
                  click: () => win.webContents.send('dockview-toggle-panel', 'patterns'),
                },
                { type: 'separator' },
                {
                  label: 'History',
                  click: () => win.webContents.send('dockview-toggle-panel', 'history'),
                },
                {
                  label: 'Database (switches & variables)',
                  click: () => win.webContents.send('dockview-toggle-panel', 'database'),
                },
              ],
            },
            { type: 'separator' },
            {
              label: 'Reset Layout',
              click: () => win.webContents.send('dockview-reset-layout'),
            },
          ],
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac
          ? [
              { type: 'separator' },
              { role: 'front' },
              { type: 'separator' },
              { role: 'window' },
            ]
          : [{ role: 'close', accelerator: 'CmdOrCtrl+Shift+W' }]),
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
