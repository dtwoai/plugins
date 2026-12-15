import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const manifest = JSON.parse(readFileSync(resolve(root, 'dtwo/.claude-plugin/plugin.json'), 'utf8'));

// Anthropic's plugin directory refused v1.3.6 to v1.3.8 for missing listing fields.
describe('Claude plugin directory listing', () => {
  it('keeps the listing URLs Anthropic requires', () => {
    for (const key of ['privacyPolicyUrl', 'termsOfServiceUrl', 'supportUrl']) {
      assert.match(manifest[key] ?? '', /^https:\/\//, key);
    }
  });

  it('points icon at a PNG that exists', () => {
    assert.match(manifest.icon ?? '', /\.png$/);
    const icon = resolve(root, 'dtwo', manifest.icon);
    assert.ok(statSync(icon).isFile());
    assert.deepEqual([...readFileSync(icon).subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });
});
