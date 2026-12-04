// Write a file whole, or not at all.
//
// Writing straight over the destination means a crash, a full disk or a pulled USB stick
// halfway through leaves a truncated file where a good one used to be. Writing beside it
// and then moving it into place makes the swap a single step, so the old file survives
// right up until the new one is complete.
const fs = require('fs');
const path = require('path');

function writeAtomic(file, data) {
  const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.' + process.pid + '.part');
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* it may never have been created */ }
    throw e;
  }
  return file;
}
module.exports = { writeAtomic };
