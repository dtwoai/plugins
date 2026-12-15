#!/usr/bin/env node
/**
 * Copies the shared skills and the logo from dtwo/ into cursor/.
 *
 * The Cursor plugin lives in its own folder because its MCP configuration
 * carries a static OAuth client ID (Cursor does not support CIMD), and
 * Anthropic's plugin directory refuses a plugin folder that holds another
 * tool's MCP list with OAuth fields. The directory scans every file in the
 * submitted dtwo/ folder, so the Cursor files must sit outside it.
 *
 * Cursor's marketplace review rejects manifest paths with `..`, and a symlink
 * to ../dtwo/skills breaks on Windows checkouts and in installs that copy only
 * the plugin folder, so cursor/ holds a real copy. Edit only dtwo/skills and
 * run this script; never edit cursor/skills by hand.
 *
 * Usage:
 *   node scripts/sync-cursor-plugin.mjs           # rewrite the copies in cursor/
 *   node scripts/sync-cursor-plugin.mjs --check   # CI: exit 1 if cursor/ is out of date
 */

import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'dtwo');
const TARGET = join(ROOT, 'cursor');
const COPIED = ['skills', 'assets/logo.svg'];
const IGNORED = new Set(['.DS_Store']);

function listFiles(base, rel) {
  const abs = join(base, rel);
  if (!existsSync(abs)) return [];
  if (!statSync(abs).isDirectory()) return [rel];
  return readdirSync(abs)
    .filter(name => !IGNORED.has(name))
    .flatMap(name => listFiles(base, join(rel, name)));
}

function differences() {
  const problems = [];
  for (const entry of COPIED) {
    const expected = new Set(listFiles(SOURCE, entry));
    const actual = new Set(listFiles(TARGET, entry));
    for (const file of expected) {
      if (!actual.has(file)) problems.push(`missing: cursor/${file}`);
      else if (!readFileSync(join(SOURCE, file)).equals(readFileSync(join(TARGET, file))))
        problems.push(`differs from dtwo/${file}: cursor/${file}`);
    }
    for (const file of actual) if (!expected.has(file)) problems.push(`not in dtwo/: cursor/${file}`);
  }
  return problems;
}

const args = process.argv.slice(2);
if (args.some(a => a !== '--check')) {
  console.error('Usage: node scripts/sync-cursor-plugin.mjs [--check]');
  process.exit(2);
}

if (args.includes('--check')) {
  const problems = differences();
  if (problems.length) {
    console.error(`cursor/ is out of date with dtwo/. Run: node scripts/sync-cursor-plugin.mjs\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log('cursor/ skills and logo match dtwo/.');
} else {
  for (const entry of COPIED) {
    const target = join(TARGET, entry);
    rmSync(target, { recursive: true, force: true });
    cpSync(join(SOURCE, entry), target, {
      recursive: true,
      filter: src => !IGNORED.has(relative(SOURCE, src).split('/').pop()),
    });
  }
  console.log('Copied dtwo/skills and dtwo/assets/logo.svg into cursor/.');
}
