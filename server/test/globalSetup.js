import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '..');

export default function setup() {
  execFileSync(process.execPath, [path.join(serverRoot, 'scripts', 'setup-db.js'), '--reset'], {
    cwd: serverRoot,
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  });
}
