const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { rimraf } = require('rimraf');

// Order matters: if a folder in here is matched, we stop descending into it.
// venv/node_modules etc are "terminal" - nothing inside them is worth scanning.
const TARGETS = [
  'node_modules',
  '.venv',
  'venv',
  'dist',
  'build',
  '__pycache__',
  '.next',
  '.turbo',
  '.expo',
  'target'
];

const PROJECT_MARKERS = ['package.json', 'requirements.txt', 'pyproject.toml', '.git'];

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1000,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'));

  const menu = Menu.buildFromTemplate([
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
        { role: 'zoomIn', accelerator: 'CmdOrCtrl+Plus', visible: false },
        { role: 'zoomOut', accelerator: 'CmdOrCtrl+-' },
        { role: 'resetZoom', accelerator: 'CmdOrCtrl+0' },
        { role: 'reload' },
        { role: 'toggleDevTools' }
      ]
    }
  ]);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

ipcMain.handle('pick-folder', async () => {
  const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  if (result.canceled) return null;
  return result.filePaths[0];
});

function getFolderSize(dirPath) {
  let total = 0;
  let stack = [dirPath];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else {
        try {
          total += fs.statSync(full).size;
        } catch {}
      }
    }
  }
  return total;
}

function findProjectName(matchPath) {
  let dir = path.dirname(matchPath);
  const root = path.parse(dir).root;
  while (dir !== root) {
    for (const marker of PROJECT_MARKERS) {
      if (fs.existsSync(path.join(dir, marker))) {
        return path.basename(dir);
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.basename(path.dirname(matchPath));
}

const TARGET_SET = new Set(TARGETS);

// Manual walk instead of fast-glob: the moment we hit a target folder we
// record it and DO NOT recurse into it. venv/node_modules/__pycache__ can
// contain tens of thousands of files - descending into them is pure waste.
function walkAndCollect(dir, results, depth) {
  if (depth > 15) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);

    if (TARGET_SET.has(entry.name)) {
      results.push(full);
      continue; // pruned - do not descend
    }

    walkAndCollect(full, results, depth + 1);
  }
}

ipcMain.handle('scan', async (event, rootDir) => {
  const matches = [];
  walkAndCollect(rootDir, matches, 0);

  const results = matches.map(m => {
    const folderName = path.basename(m);
    return {
      path: m,
      folderName,
      projectName: findProjectName(m),
      size: getFolderSize(m)
    };
  });

  results.sort((a, b) => b.size - a.size);
  return results;
});

ipcMain.handle('delete-paths', async (event, paths) => {
  const errors = [];
  for (const p of paths) {
    try {
      await rimraf(p);
    } catch (err) {
      errors.push({ path: p, error: err.message });
    }
  }
  return errors;
});
