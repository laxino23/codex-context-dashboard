import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const lifetime = 15 * 60 * 1000;
const digest = key => createHash('sha256').update(key).digest();

export function previewAccess(port, directory = path.join(os.homedir(), '.codex'), now = Date.now) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');
  const file = path.join(directory, 'dashboard-preview-' + port + '.json');
  return {
    issue() {
      const key = randomBytes(32).toString('base64url');
      const tmp = file + '.' + randomBytes(12).toString('hex');
      const grant = { digest: digest(key).toString('hex'), expires: now() + lifetime };
      fs.writeFileSync(tmp, JSON.stringify(grant), {flag:'wx',mode:0o600});
      fs.renameSync(tmp, file);
      return key;
    },
    accepts(authorization) {
      const match = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(authorization || '');
      if (!match) return false;
      let fd;
      try {
        fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        const stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size > 512 || stat.uid !== process.getuid() || (stat.mode & 0o077)) return false;
        const grant = JSON.parse(fs.readFileSync(fd,'utf8'));
        const left = grant.expires - now();
        return left > 0 && left <= lifetime &&
          timingSafeEqual(digest(match[1]), Buffer.from(grant.digest,'hex'));
      } catch { return false; }
      finally { if (fd !== undefined) fs.closeSync(fd); }
    },
  };
}
