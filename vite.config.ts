import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function manifestVariantPlugin(variant: string): Plugin {
  return {
    name: 'tidy-tabs-manifest-variant',
    async closeBundle() {
      if (variant !== 'no-tabs') return;
      const manifestPath = resolve(process.cwd(), 'dist/manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
        permissions?: string[];
        host_permissions?: string[];
      };
      manifest.permissions = (manifest.permissions ?? []).filter(
        (permission) => permission !== 'tabs',
      );
      manifest.host_permissions = ['http://*/*', 'https://*/*'];
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'TIDY_TABS_');
  const variant =
    process.env.TIDY_TABS_MANIFEST_VARIANT || env.TIDY_TABS_MANIFEST_VARIANT || 'store';
  if (variant !== 'store' && variant !== 'no-tabs') {
    throw new Error(`Unsupported TIDY_TABS_MANIFEST_VARIANT: ${variant}`);
  }

  return {
    plugins: [react(), tailwindcss(), manifestVariantPlugin(variant)],
    build: {
      rollupOptions: {
        input: {
          popup: 'src/popup/index.html',
          options: 'src/options/index.html',
          background: 'src/background/index.ts',
        },
        output: {
          entryFileNames: (chunk) =>
            chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
        },
      },
    },
  };
});
