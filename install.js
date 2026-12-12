#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(os.homedir(), '.config', 'herdr-app');

fs.mkdirSync(path.join(target, 'layouts'), { recursive: true });
fs.mkdirSync(path.join(target, 'mods'), { recursive: true });

fs.cpSync(path.join(root, 'layouts'), path.join(target, 'layouts'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'mods'), path.join(target, 'mods'), { recursive: true, force: true });

const stateDir = path.join(target, 'layouts', '.state');
if (fs.existsSync(stateDir)) {
  fs.rmSync(stateDir, { recursive: true, force: true });
}

console.log('Installed in:', target);
