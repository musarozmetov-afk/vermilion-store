import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (!process.env.NO_ENV_FILE) {
  if (!fs.existsSync(envFile)) {
    const pass = crypto.randomBytes(9).toString('base64url');
    const example = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    fs.writeFileSync(envFile, example.replace('ADMIN_PASSWORD=', `ADMIN_PASSWORD=${pass}`));
  }
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
export const env = process.env;
export const DATA = env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true });
