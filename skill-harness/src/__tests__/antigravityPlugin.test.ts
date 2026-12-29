import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const json = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

// The Antigravity Marketplace rejects a listing whose manifest lacks any of these.
const MARKETPLACE_FIELDS = ['name', 'displayName', 'description', 'version', 'logo', 'author', 'suggestedPrompts'];

// Antigravity loads only this many bytes of a SKILL.md body, and reads files in pieces of 800 lines or 45 KiB.
const SKILL_BODY_LIMIT = 24_000;
const READ_LINE_LIMIT = 800;
const READ_BYTE_LIMIT = 46_080;

const filesUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = resolve(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

describe('Antigravity plugin package', () => {
  it('matches the Claude manifest and has every Marketplace field', () => {
    const manifest = json('dtwo/.antigravity-plugin/plugin.json');
    const claude = json('dtwo/.claude-plugin/plugin.json');
    assert.equal(manifest.name, claude.name);
    assert.equal(manifest.version, claude.version);
    for (const field of MARKETPLACE_FIELDS) assert.ok(manifest[field], `missing ${field}`);
    assert.ok(manifest.suggestedPrompts.length <= 3);
    // The Marketplace bundle leaves out dot-folders, and its logo must be square and at least 128x128 px.
    assert.doesNotMatch(manifest.logo, /(^|\/)\./);
    const [, width, height] =
      readFileSync(resolve(root, 'dtwo', manifest.logo), 'utf8').match(/<svg[^>]* width="(\d+)" height="(\d+)"/) ?? [];
    assert.equal(width, height);
    assert.ok(Number(width) >= 128, `logo is ${width}px wide`);
  });

  it('connects to the same MCP server as Claude and signs in through CIMD', () => {
    const servers = json('dtwo/mcp_config.json').mcpServers;
    assert.deepEqual(Object.keys(servers), ['dtwo']);
    assert.equal(servers.dtwo.serverUrl, json('dtwo/.mcp.json').mcpServers.dtwo.url);
    // A client ID here would take precedence over CIMD on every Antigravity surface.
    assert.equal(servers.dtwo.oauth, undefined);
  });

  it('keeps every skill within what Antigravity loads', () => {
    const skills = resolve(root, 'dtwo/skills');
    for (const name of readdirSync(skills).filter(n => statSync(resolve(skills, n)).isDirectory())) {
      const text = readFileSync(resolve(skills, name, 'SKILL.md'), 'utf8');
      const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
      assert.ok(Buffer.byteLength(body) <= SKILL_BODY_LIMIT, `${name}/SKILL.md body is over ${SKILL_BODY_LIMIT} bytes`);
      for (const file of filesUnder(resolve(skills, name)).filter(f => f.endsWith('.md'))) {
        const content = readFileSync(file, 'utf8');
        assert.ok(content.split('\n').length <= READ_LINE_LIMIT, `${file} is over ${READ_LINE_LIMIT} lines`);
        assert.ok(Buffer.byteLength(content) <= READ_BYTE_LIMIT, `${file} is over ${READ_BYTE_LIMIT} bytes`);
      }
    }
  });
});
