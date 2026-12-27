import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { bumpManifestFiles, computeNextVersion, type BumpType } from '../../scripts/bump-version';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function createRepo(packageVersion: string, manifestVersion: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'tame-tabs-bump-'));
  tempDirs.push(root);
  await mkdir(join(root, 'public'), { recursive: true });
  await writeFile(
    join(root, 'package.json'),
    `{\n  "name": "tame-tabs",\n  "version": "${packageVersion}",\n  "private": true\n}\n`,
    'utf8',
  );
  await writeFile(
    join(root, 'public', 'manifest.json'),
    `{\n  "manifest_version": 3,\n  "name": "Tame Tabs",\n  "version": "${manifestVersion}",\n  "permissions": ["tabs", "tabGroups", "storage"]\n}\n`,
    'utf8',
  );
  return root;
}

describe('computeNextVersion', () => {
  it('bumps patch, minor, and major versions', () => {
    expect(computeNextVersion('1.2.3', 'patch')).toBe('1.2.4');
    expect(computeNextVersion('1.2.3', 'minor')).toBe('1.3.0');
    expect(computeNextVersion('1.2.3', 'major')).toBe('2.0.0');
    expect(computeNextVersion('0.0.9', 'patch')).toBe('0.0.10');
  });

  it('rejects non-strict SemVer versions', () => {
    for (const invalid of ['1.2', 'v1.2.3', '01.2.3', '1.2.3-beta', '1.2.3+build', '']) {
      expect(() => computeNextVersion(invalid, 'patch')).toThrow(/Invalid SemVer version/);
    }
  });

  it('rejects unknown bump types', () => {
    expect(() => computeNextVersion('1.2.3', 'build' as BumpType)).toThrow(/Invalid bump type/);
  });
});

describe('bumpManifestFiles', () => {
  it('updates both files identically and preserves JSON formatting', async () => {
    const root = await createRepo('1.2.3', '1.2.3');

    const result = await bumpManifestFiles(root, 'minor');

    expect(result).toEqual({ oldVersion: '1.2.3', newVersion: '1.3.0' });
    expect(await readFile(join(root, 'package.json'), 'utf8')).toBe(
      '{\n  "name": "tame-tabs",\n  "version": "1.3.0",\n  "private": true\n}\n',
    );
    expect(await readFile(join(root, 'public', 'manifest.json'), 'utf8')).toBe(
      '{\n  "manifest_version": 3,\n  "name": "Tame Tabs",\n  "version": "1.3.0",\n  "permissions": ["tabs", "tabGroups", "storage"]\n}\n',
    );
  });

  it('rejects mismatched versions without modifying either file', async () => {
    const root = await createRepo('1.2.3', '1.2.4');
    const originalPackage = await readFile(join(root, 'package.json'), 'utf8');
    const originalManifest = await readFile(join(root, 'public', 'manifest.json'), 'utf8');

    await expect(bumpManifestFiles(root, 'patch')).rejects.toThrow(/Version mismatch/);

    expect(await readFile(join(root, 'package.json'), 'utf8')).toBe(originalPackage);
    expect(await readFile(join(root, 'public', 'manifest.json'), 'utf8')).toBe(originalManifest);
  });

  it('rejects non-SemVer versions without modifying either file', async () => {
    const root = await createRepo('1.2', '1.2');
    const originalPackage = await readFile(join(root, 'package.json'), 'utf8');

    await expect(bumpManifestFiles(root, 'patch')).rejects.toThrow(/Invalid SemVer version/);

    expect(await readFile(join(root, 'package.json'), 'utf8')).toBe(originalPackage);
  });
});
