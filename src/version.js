// Is version a newer than version b? Numbers separated by dots, compared one by one, so 1.10.0
// is newer than 1.9.0. A version with a suffix (1.8.0-beta.1) is older than the same numbers
// without one. Anything that is not a version is never "newer".
function parts(v) {
  const s = String(v == null ? '' : v)
    .trim()
    .replace(/^v/i, '');
  const cut = s.search(/[-+]/);
  const nums = (cut < 0 ? s : s.slice(0, cut)).split('.');
  if (!nums.length || nums.some((n) => !/^\d+$/.test(n))) return null;
  return { nums: nums.map(Number), pre: cut >= 0 && s[cut] === '-' };
}
function newer(a, b) {
  const x = parts(a),
    y = parts(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] || 0) - (y.nums[i] || 0);
    if (d) return d > 0;
  }
  return y.pre && !x.pre;
}
module.exports = { newer };
