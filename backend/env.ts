import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const candidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '.env'),
  path.resolve(__dirname, '../.env'),
  path.resolve(__dirname, '../../.env'),
];

const seen = new Set<string>();
for (const envPath of candidates) {
  if (seen.has(envPath)) continue;
  seen.add(envPath);
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}
