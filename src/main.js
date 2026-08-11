const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const fg = require('fast-glob');
const { rimraf } = require('rimraf');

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
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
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

ipcMain.handle('scan', async (event, rootDir) => {
  const pattern = TARGETS.map(t => `**/${t}`);
  const matches = await fg(pattern, {
    cwd: rootDir,
    onlyDirectories: true,
    absolute: true,
    deep: 12,
    ignore: TARGETS.map(t => `**/${t}/**/${t}`)
  });

  // dedupe + strip nested matches (e.g. dist inside node_modules)
  const filtered = matches.filter(m => {
    return !matches.some(other => other !== m && m.startsWith(other + path.sep));
  });

  const results = filtered.map(m => {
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
