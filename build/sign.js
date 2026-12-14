// Signs Windows files with Microsoft Artifact Signing (account and profile in build/signing.json).
// Used by build/afterPack.js (EF Opys.exe) and build/make-installer.js (the uninstaller and the setup file).
// Also works by hand: node build/sign.js "path\to\file.exe" ...
//
// Needs, on the Windows PC that builds:
//   - Artifact Signing Client Tools (winget install Microsoft.Azure.ArtifactSigningClientTools),
//     which bring signtool.exe and the Artifact Signing dlib.
//   - A signed-in Azure account with the "Artifact Signing Certificate Profile Signer" role: run "az login" first.
// Set EF_SIGN=0 to build without signing (for a quick local try only; never send an unsigned build).
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const config = require('./signing.json');

function signingEnabled() {
  return process.env.EF_SIGN !== '0';
}

function findSigntool() {
  if (process.env.SIGNTOOL_PATH) return process.env.SIGNTOOL_PATH;
  const kits = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  const versions = fs.existsSync(kits) ? fs.readdirSync(kits).filter(d => /^10\.\d+\.\d+\.\d+$/.test(d)) : [];
  versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const v of versions) {
    const p = path.join(kits, v, 'x64', 'signtool.exe');
    if (fs.existsSync(p)) return p;
  }
  throw new Error('signtool.exe not found. Install Artifact Signing Client Tools: winget install Microsoft.Azure.ArtifactSigningClientTools');
}

function findDlib() {
  if (process.env.ARTIFACT_SIGNING_DLIB) return process.env.ARTIFACT_SIGNING_DLIB;
  const p = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'MicrosoftArtifactSigningClientTools', 'Azure.CodeSigning.Dlib.dll');
  if (fs.existsSync(p)) return p;
  throw new Error('Azure.CodeSigning.Dlib.dll not found. Install Artifact Signing Client Tools: winget install Microsoft.Azure.ArtifactSigningClientTools');
}

function signFiles(files) {
  if (!files.length) return;
  if (!signingEnabled()) {
    console.warn(`  NOT SIGNED (EF_SIGN=0): ${files.map(f => path.basename(f)).join(', ')}`);
    return;
  }
  if (process.platform !== 'win32') {
    throw new Error('Signing runs only on Windows. Build on Windows, or set EF_SIGN=0 for an unsigned try.');
  }
  const signtool = findSigntool();
  const dlib = findDlib();
  const metadata = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ef-sign-')), 'metadata.json');
  fs.writeFileSync(metadata, JSON.stringify({
    Endpoint: config.endpoint,
    CodeSigningAccountName: config.account,
    CertificateProfileName: config.profile,
    // Sign in with the Azure CLI ("az login"); skip the sign-in kinds that only slow things down on a desktop PC.
    ExcludeCredentials: ['ManagedIdentityCredential', 'WorkloadIdentityCredential', 'SharedTokenCacheCredential',
      'VisualStudioCredential', 'VisualStudioCodeCredential', 'InteractiveBrowserCredential'],
  }, null, 2));
  try {
    for (const file of files) {
      console.log(`  signing ${path.basename(file)}`);
      execFileSync(signtool, ['sign', '/v', '/debug', '/fd', 'SHA256', '/tr', config.timestampUrl, '/td', 'SHA256',
        '/dlib', dlib, '/dmdf', metadata, file], { stdio: ['ignore', 'pipe', 'inherit'] });
      // Check the result: a trusted signature with a timestamp.
      execFileSync(signtool, ['verify', '/pa', '/tw', '/q', file], { stdio: 'inherit' });
    }
  } catch (e) {
    if (e.stdout) process.stdout.write(e.stdout);
    throw new Error(`Signing failed. If Azure sign-in has expired, run "az login" and build again.\n${e.message}`);
  } finally {
    fs.rmSync(path.dirname(metadata), { recursive: true, force: true });
  }
}

// Throws unless the file has a trusted, timestamped signature.
function verifySigned(file) {
  try {
    execFileSync(findSigntool(), ['verify', '/pa', '/tw', '/q', file], { stdio: 'inherit' });
  } catch (e) {
    throw new Error(`${path.basename(file)} is not signed. Run "npm run dist" (with signing on) first.`);
  }
}

module.exports = { signFiles, signingEnabled, verifySigned };

if (require.main === module) {
  const files = process.argv.slice(2).map(f => path.resolve(f));
  if (!files.length) { console.error('Usage: node build/sign.js <file> [more files]'); process.exit(1); }
  try { signFiles(files); } catch (e) { console.error(e.message); process.exit(1); }
}
