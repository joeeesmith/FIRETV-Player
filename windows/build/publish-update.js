// Builds the update the Windows app downloads: node build/publish-update.js <outDir> "<notes>"
const asar = require('@electron/asar'), fs = require('fs'), path = require('path'), crypto = require('crypto');
(async () => {
  const [out, notes] = [process.argv[2], process.argv[3] || ''], root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'upd-'));
  const pkg = require('../package.json');
  for (const d of ['main', 'core', 'renderer', 'package.json']) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
  const file = `halo-play-windows-${pkg.version}.asar`;
  fs.mkdirSync(out, { recursive: true });
  await asar.createPackage(tmp, path.join(out, file));
  const buf = fs.readFileSync(path.join(out, file));
  const latest = { version: pkg.version, file, sha256: crypto.createHash('sha256').update(buf).digest('hex'), electron: +require('electron/package.json').version.split('.')[0], notes };
  fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify(latest, null, 2));
  console.log(latest);
})();
