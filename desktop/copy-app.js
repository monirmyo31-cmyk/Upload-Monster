// Copies the shared web app and the photo-reading server (one folder up) into ./app for the desktop build.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true });
for (const item of ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js', 'js', 'icons']) {
  fs.cpSync(path.join(src, item), path.join(dst, item), { recursive: true });
}
fs.mkdirSync(path.join(dst, 'server'), { recursive: true });
fs.copyFileSync(path.join(src, 'server', 'server.mjs'), path.join(dst, 'server', 'server.mjs'));
console.log('Copied web app and server into desktop/app');
