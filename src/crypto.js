// Encryption helpers. Plain Node crypto only, so nothing extra to install.
const c = require('crypto');
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const b64 = (b) => Buffer.from(b).toString('base64');
const unb64 = (s) => Buffer.from(s, 'base64');

function kdf(secret, salt) {
  return c.scryptSync(String(secret), salt, 32, SCRYPT);
}
function seal(key, data) {
  const iv = c.randomBytes(12);
  const ci = c.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([ci.update(data), ci.final()]);
  return Buffer.concat([iv, ci.getAuthTag(), ct]);
}
function open(key, blob) {
  // Every sealed blob is a 12-byte nonce, a 16-byte tag and then the data. Anything shorter
  // than those 28 bytes is truncated, and should say so rather than surfacing "Invalid
  // authentication tag length". Exactly 28 is legitimate: it is an empty value, sealed.
  // ArrayBuffer.isView, not Buffer.isBuffer: a BLOB column can hand back a plain
  // Uint8Array, which Node's crypto takes quite happily, and rejecting it broke
  // every value read straight out of the database.
  if (!ArrayBuffer.isView(blob) || blob.length < 28) throw new Error('This data is damaged or incomplete.');
  const iv = blob.subarray(0, 12),
    tag = blob.subarray(12, 28),
    ct = blob.subarray(28);
  const d = c.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}
const sealJSON = (key, obj) => seal(key, Buffer.from(JSON.stringify(obj), 'utf8'));
const openJSON = (key, blob) => JSON.parse(open(key, blob).toString('utf8'));

// Wrap the data key with a password or a recovery key.
function wrapKey(dk, secret) {
  const salt = c.randomBytes(16);
  return { salt: b64(salt), blob: b64(seal(kdf(secret, salt), dk)) };
}
function unwrapKey(w, secret) {
  return open(kdf(secret, unb64(w.salt)), unb64(w.blob));
}

// Recovery key: 40 random base32 letters/numbers, shown as 8 groups of 5.
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newRecoveryKey() {
  const raw = c.randomBytes(40);
  let s = '';
  for (let i = 0; i < 40; i++) s += A[raw[i] % 32];
  return s.match(/.{1,5}/g).join('-');
}
// The alphabet above leaves out I, O, 0 and 1 because they are easy to misread, so none of
// them can appear in a real key. Anything outside the alphabet is dropped on the way in,
// which is what lets the dashes and any stray spaces be typed or left out freely.
const cleanKey = (k) =>
  String(k)
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, '')
    .replace(/[IO]/g, '');

// Backup key pair. The public half only locks files.
// Async: a 3072-bit key is a random prime search and can take seconds on a slow machine. Run
// on the thread pool it no longer freezes the window during password setup.
function newKeyPair() {
  return new Promise((res, rej) =>
    c.generateKeyPair(
      'rsa',
      { modulusLength: 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } },
      (err, publicKey, privateKey) => (err ? rej(err) : res({ publicKey, privateKey }))
    )
  );
}
const rsaSeal = (pub, data) => c.publicEncrypt({ key: pub, oaepHash: 'sha256' }, data);
const rsaOpen = (priv, data) => c.privateDecrypt({ key: priv, oaepHash: 'sha256' }, data);
const sha256 = (buf) => c.createHash('sha256').update(buf).digest('hex');
const uuid = () => c.randomUUID();

module.exports = {
  b64,
  unb64,
  seal,
  open,
  sealJSON,
  openJSON,
  wrapKey,
  unwrapKey,
  newRecoveryKey,
  cleanKey,
  newKeyPair,
  rsaSeal,
  rsaOpen,
  sha256,
  uuid,
  randomKey: () => c.randomBytes(32),
};
