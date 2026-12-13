// electron-builder calls this for every Windows file it signs: EF Komanda.exe, the uninstaller
// and the installer (package.json, build.win.signtoolOptions.sign). The signing itself is EF Opys'
// step, copied unchanged into build/sign.js with its settings in build/signing.json: Microsoft
// Artifact Signing, account eftools-signing, profile eftools-public, timestamped.
//
// It needs a Windows PC with the Artifact Signing tools and a signed-in Azure account ("az login").
// Anywhere else it fails, and the build stops, so no unsigned installer can be published by mistake.
// EF_SIGN=0 builds without signing: only for GitHub's test builds and the Store package, which the
// Store signs itself. Never for a release.
const { signFiles } = require('./sign');

exports.default = async function sign(configuration) {
  // Signed once, with SHA-256 only (signingHashAlgorithms in package.json).
  if (configuration.hash && configuration.hash !== 'sha256') return;
  signFiles([configuration.path]);
};
