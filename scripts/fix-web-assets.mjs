import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const oldAssetsNm = path.join(distDir, 'assets', 'node_modules');
const newAssetsVendor = path.join(distDir, 'assets', 'vendor');

if (fs.existsSync(oldAssetsNm)) {
  if (fs.existsSync(newAssetsVendor)) {
    fs.rmSync(newAssetsVendor, { recursive: true, force: true });
  }
  fs.renameSync(oldAssetsNm, newAssetsVendor);
  console.log('Renamed dist/assets/node_modules -> dist/assets/vendor');
}

function rewriteRefs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      rewriteRefs(full);
    } else if (/\.(js|html|css|json)$/i.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      if (content.includes('/assets/node_modules/')) {
        const updated = content.replaceAll('/assets/node_modules/', '/assets/vendor/');
        fs.writeFileSync(full, updated, 'utf8');
        console.log('Rewrote /assets/node_modules/ in', path.relative(distDir, full));
      }
    }
  }
}

if (fs.existsSync(distDir)) {
  rewriteRefs(distDir);
}
