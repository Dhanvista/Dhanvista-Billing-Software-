const { app, BrowserWindow, shell, Menu } = require('electron');
const http = require('http'), fs = require('fs'), path = require('path');

const PORT = 38417;                       // fixed port => localStorage data hamesha same rahega
const ROOT = path.join(__dirname, 'www');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

function startServer() {
  return new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
      const f = path.normalize(path.join(ROOT, p));
      if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
      fs.readFile(f, (e, d) => {
        if (e) { res.writeHead(404); return res.end('Not found'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
        res.end(d);
      });
    });
    s.on('error', () => resolve(false));
    s.listen(PORT, '127.0.0.1', () => resolve(true));
  });
}

async function createWindow() {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1000, minHeight: 640,
    backgroundColor: '#12103a', autoHideMenuBar: true,
    icon: path.join(ROOT, 'logo.png'),
    webPreferences: { contextIsolation: true }
  });
  win.maximize();
  // Print / PDF ke liye about:blank window allow, baaki links (WhatsApp, website) browser me
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if (/^(https?:|mailto:|tel:)/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  const ok = await startServer();
  if (ok) win.loadURL('http://localhost:' + PORT + '/index.html');
  else win.loadFile(path.join(ROOT, 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
