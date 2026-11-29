const { app, BrowserWindow, Menu } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');

let mainWindow = null;
let serverProcess = null;

const HOST = '127.0.0.1';
const PORT = Number(process.env.LEDGERCORE_PORT || '4173');
const BASE_URL = `http://${HOST}:${PORT}`;

function waitForHealth(url, timeoutMs = 10000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const probe = () => {
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Server health returned HTTP ${res.statusCode}`));
        } else {
          setTimeout(probe, 150);
        }
      });
      req.on('error', () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error('Timed out waiting for ledgercore server'));
        } else {
          setTimeout(probe, 150);
        }
      });
    };
    probe();
  });
}

function startBackendServer() {
  const entryPath = path.join(__dirname, '..', 'src', 'main.ts');
  const dbPath = path.join(app.getPath('userData'), 'ledgercore.sqlite');
  serverProcess = spawn('node', [entryPath], {
    env: {
      ...process.env,
      HOST,
      PORT: String(PORT),
      LEDGERCORE_DB_PATH: process.env.LEDGERCORE_DB_PATH || dbPath,
    },
    stdio: 'inherit',
  });
}

function stopBackendServer() {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill('SIGTERM');
    serverProcess = null;
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'quit' }],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: 'Ledger',
      submenu: [
        {
          label: 'Refresh Dashboard',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow && mainWindow.reload(),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  startBackendServer();
  await waitForHealth(BASE_URL);
  buildAppMenu();

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 390,
    minHeight: 680,
    title: 'ledgercore — Accounting & Tax ERP',
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  await mainWindow.loadURL(BASE_URL);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('before-quit', () => {
  stopBackendServer();
});

app.on('window-all-closed', () => {
  stopBackendServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
