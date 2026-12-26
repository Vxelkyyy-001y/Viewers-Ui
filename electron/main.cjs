const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');

const APP_ID = 'com.vxelz.uiviewer';
const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

app.setAppUserModelId(APP_ID);

function createWindow() {
  const window = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    title: 'Vxelz UI Viewer',
    backgroundColor: '#111117',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  window.once('ready-to-show', () => window.show());

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    const isLocalFile = url.startsWith('file://');
    const isDevServer = DEV_SERVER_URL && url.startsWith(DEV_SERVER_URL);
    if (!isLocalFile && !isDevServer) event.preventDefault();
  });

  if (DEV_SERVER_URL) {
    void window.loadURL(DEV_SERVER_URL);
  } else {
    void window.loadFile(path.join(__dirname, '..', 'dist', 'index.html')).catch((error) => {
      dialog.showErrorBox(
        'Vxelz UI Viewer gagal dibuka',
        `File aplikasi tidak ditemukan. Coba build ulang aplikasi.\n\n${error.message}`,
      );
    });
  }

  return window;
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
