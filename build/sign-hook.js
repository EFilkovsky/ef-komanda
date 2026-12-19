// electron-builder calls this for every Windows file it signs: EF Komanda.exe, the uninstaller
// and the installer (package.json, build.win.signtoolOptions.sign). The signing itself is EF Opys'
// step, copied unchanged into build/sign.js with its settings in build/signing.json: Microsoft
// Artifact Signing, account eftools-signing, profile eftools-public, timestamped.
//
// It needs a Windows PC with the Artifact Signing tools and a signed-in Azure account ("az login").
// Anywhere else it fails, and the build stops, so no unsigned installer can be published by mistake.
// EF_SIGN=0 builds without signing: only for GitHub's test builds and the Store package, which the
// Store signs itself. Never for a release.
const fs = require('fs');
const path = require('path');
const { signFiles } = require('./sign');

exports.default = async function sign(configuration) {
  // Signed once, with SHA-256 only (signingHashAlgorithms in package.json).
  if (configuration.hash && configuration.hash !== 'sha256') return;
  signFiles([configuration.path]);
  keepUninstaller(configuration.path);
};

// electron-builder makes the uninstaller first, signs it, puts it inside the installer and then
// deletes its own copy. So that Windows' own check can be run on the uninstaller without
// installing anything, a copy of it, as signed, is kept beside it in "uninstaller-as-built"
// (tools\build-1.8.0.ps1 reads it; EF Dubldit's build does the same). Nothing is kept from an
// unsigned build, and failing to keep the copy never stops the build: the build line then says
// the uninstaller could not be checked.
function keepUninstaller(file) {
  if (process.env.EF_SIGN === '0') return;
  if (!/uninstall/i.test(path.basename(file))) return;
  try {
    const dir = path.join(path.dirname(file), 'uninstaller-as-built');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(file, path.join(dir, 'Uninstall EF Komanda.exe'));
  } catch (e) {
    console.warn('  The signed uninstaller could not be copied for its check: ' + ((e && e.code) || 'failed'));
  }
}
exports.keepUninstaller = keepUninstaller;
