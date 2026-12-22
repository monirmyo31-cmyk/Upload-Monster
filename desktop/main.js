// Desktop shell: runs the same app as the phone version in its own window,
// with the photo-reading server built in.
// The photo reading key goes in a file named .env in the app's settings folder
// (the app shows the exact path on first run), as: ANTHROPIC_API_KEY=sk-ant-...
const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

async function createWindow() {
  const envFile = path.join(app.getPath('userData'), '.env');
  process.env.UM_ENV_FILE = envFile;
  if (!fs.existsSync(envFile)) {
    fs.mkdirSync(path.dirname(envFile), { recursive: true });
    fs.writeFileSync(envFile, '# Paste your photo reading key after the = sign, save, and restart Upload Monster\nANTHROPIC_API_KEY=\n');
  }
  const { start } = await import(pathToFileURL(path.join(__dirname, 'app', 'server', 'server.mjs')).href);
  // Only this computer can reach the built-in server.
  const server = await start({ port: 0, host: '127.0.0.1', root: path.join(__dirname, 'app') });
  const port = server.address().port;

  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    title: 'Upload Monster', icon: path.join(__dirname, 'app/icons/icon-512.png'),
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  win.removeMenu();
  // Listing sites open in the normal browser, where staff are already signed in.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL(`http://127.0.0.1:${port}/index.html`);

  if (!/ANTHROPIC_API_KEY=\S+/.test(fs.readFileSync(envFile, 'utf8')) && !process.env.ANTHROPIC_API_KEY) {
    dialog.showMessageBox(win, { type: 'info', title: 'Turn on photo reading',
      message: 'To fill in cars from their photos, add your photo reading key.',
      detail: `Open this file, paste the key after ANTHROPIC_API_KEY=, save it, and restart:\n\n${envFile}`, buttons: ['Open the file', 'Later'] })
      .then(r => { if (r.response === 0) shell.openPath(envFile); });
  }
}

app.whenReady().then(createWindow);
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
