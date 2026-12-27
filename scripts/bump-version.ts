import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type BumpType = 'patch' | 'minor' | 'major';

const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const VERSION_LINE_PATTERN = /^(\s*"version"\s*:\s*")([^"]*)(")/m;

export function computeNextVersion(currentVersion: string, bump: BumpType): string {
  const match = SEMVER_PATTERN.exec(currentVersion);
  if (!match) {
    throw new Error(`Invalid SemVer version "${currentVersion}": expected strict X.Y.Z`);
  }

  const [major, minor, patch] = match.slice(1).map(Number);
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'major') return `${major + 1}.0.0`;
  throw new Error(`Invalid bump type "${String(bump)}": expected patch, minor, or major`);
}

function replaceVersion(source: string, newVersion: string, label: string): string {
  if (!VERSION_LINE_PATTERN.test(source)) {
    throw new Error(`Could not find a top-level "version" property in ${label}`);
  }
  return source.replace(
    VERSION_LINE_PATTERN,
    (_match, prefix: string, _oldVersion: string, suffix: string) =>
      `${prefix}${newVersion}${suffix}`,
  );
}

export interface BumpResult {
  oldVersion: string;
  newVersion: string;
}

export async function bumpManifestFiles(rootDir: string, bump: BumpType): Promise<BumpResult> {
  const packagePath = join(rootDir, 'package.json');
  const manifestPath = join(rootDir, 'public', 'manifest.json');
  const packageSource = await readFile(packagePath, 'utf8');
  const manifestSource = await readFile(manifestPath, 'utf8');

  const packageVersion = (JSON.parse(packageSource) as { version?: unknown }).version;
  const manifestVersion = (JSON.parse(manifestSource) as { version?: unknown }).version;
  if (typeof packageVersion !== 'string' || typeof manifestVersion !== 'string') {
    throw new Error('Both package.json and public/manifest.json must define a string "version"');
  }
  if (packageVersion !== manifestVersion) {
    throw new Error(
      `Version mismatch: package.json has "${packageVersion}" but public/manifest.json has "${manifestVersion}"`,
    );
  }

  const newVersion = computeNextVersion(packageVersion, bump);
  const updatedPackage = replaceVersion(packageSource, newVersion, 'package.json');
  const updatedManifest = replaceVersion(manifestSource, newVersion, 'public/manifest.json');
  await writeFile(packagePath, updatedPackage, 'utf8');
  await writeFile(manifestPath, updatedManifest, 'utf8');
  return { oldVersion: packageVersion, newVersion };
}

async function main(): Promise<void> {
  const bump = process.argv[2];
  if (bump !== 'patch' && bump !== 'minor' && bump !== 'major') {
    throw new Error(`Usage: bump-version.ts <patch|minor|major> (received "${bump ?? ''}")`);
  }

  const result = await bumpManifestFiles(process.cwd(), bump);
  if (process.env.GITHUB_ENV) {
    await appendFile(
      process.env.GITHUB_ENV,
      `OLD_VERSION=${result.oldVersion}\nNEW_VERSION=${result.newVersion}\n`,
      'utf8',
    );
  }
  console.log(`Bumped version from ${result.oldVersion} to ${result.newVersion}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
