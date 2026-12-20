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

const srcMods = path.join(root, 'mods');
const dstMods = path.join(target, 'mods');
for (const entry of fs.readdirSync(srcMods, { withFileTypes: true })) {
  const from = path.join(srcMods, entry.name);
  const to = path.join(dstMods, entry.name);
  if (fs.existsSync(to)) {
    fs.rmSync(to, { recursive: true, force: true });
  }
  fs.cpSync(from, to, { recursive: true, force: true });
}

const srcKeys = path.join(root, 'keys.json');
const dstKeys = path.join(target, 'keys.json');
if (fs.existsSync(srcKeys)) {
  const incoming = JSON.parse(fs.readFileSync(srcKeys, 'utf8'));
  const existing = fs.existsSync(dstKeys) ? JSON.parse(fs.readFileSync(dstKeys, 'utf8')) : {};
  for (const [scope, bindings] of Object.entries(incoming)) {
    if (bindings && typeof bindings === 'object' && !Array.isArray(bindings)) {
      existing[scope] = { ...(existing[scope] || {}), ...bindings };
    } else {
      existing[scope] = bindings;
    }
  }
  fs.writeFileSync(dstKeys, JSON.stringify(existing, null, 2) + '\n');
}

const stateDir = path.join(target, 'layouts', '.state');
if (fs.existsSync(stateDir)) {
  fs.rmSync(stateDir, { recursive: true, force: true });
}

console.log('Installed in:', target);
