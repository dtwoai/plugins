import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const skillsDir = fileURLToPath(new URL('../../../dtwo/skills/', import.meta.url));
const skills = readdirSync(skillsDir).filter(name => existsSync(resolve(skillsDir, name, 'SKILL.md')));

// A markdown link whose target is a local .md file, such as [x](references/markers.md) or [x](markers.md).
const LOCAL_MD_LINK = /\]\((?!https?:)([^)#\s]+\.md)(?:#[^)]*)?\)/g;

const referenceFiles = (skill: string): string[] => {
  const dir = resolve(skillsDir, skill, 'references');
  return existsSync(dir) ? readdirSync(dir).filter(name => name.endsWith('.md')) : [];
};

describe('skill references', () => {
  // Clients read a reference file only when SKILL.md sends them there, so an unlinked file never gets read.
  it('links every reference file from its SKILL.md', () => {
    for (const skill of skills) {
      const body = readFileSync(resolve(skillsDir, skill, 'SKILL.md'), 'utf8');
      for (const file of referenceFiles(skill)) {
        assert.ok(body.includes(`](references/${file})`), `${skill}/SKILL.md does not link references/${file}`);
      }
    }
  });

  it('points every SKILL.md link at a file that exists', () => {
    for (const skill of skills) {
      const body = readFileSync(resolve(skillsDir, skill, 'SKILL.md'), 'utf8');
      for (const [, target] of body.matchAll(LOCAL_MD_LINK)) {
        assert.ok(existsSync(resolve(skillsDir, skill, target)), `${skill}/SKILL.md links missing ${target}`);
      }
    }
  });

  it('never links one reference file from another', () => {
    for (const skill of skills) {
      for (const file of referenceFiles(skill)) {
        const text = readFileSync(resolve(skillsDir, skill, 'references', file), 'utf8');
        const links = [...text.matchAll(LOCAL_MD_LINK)].map(([, target]) => target);
        assert.deepEqual(links, [], `${skill}/references/${file} links ${links.join(', ')}`);
      }
    }
  });
});
