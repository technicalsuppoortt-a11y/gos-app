import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath } from 'node:url'

// Prune unused icon modules from lucide-react barrel entrypoint during build
// so Rolldown only parses the icons actually referenced in launch-brand/src instead of 1,500+ unused icon files.
function iconBarrelPrunePlugin(): Plugin {
  let used = new Set<string>()
  function collectUsedIdentifiers(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) collectUsedIdentifiers(full)
      else if (/\.[jt]sx?$/.test(entry.name)) {
        const matches = readFileSync(full, 'utf8').match(/\b[A-Z][A-Za-z0-9]*\b/g)
        if (matches) for (const m of matches) used.add(m)
      }
    }
  }
  return {
    name: 'launch-brand-icon-barrel-prune',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      used = new Set<string>()
      collectUsedIdentifiers(resolve(import.meta.dirname, 'src'))
    },
    load(id) {
      const norm = id.split('?')[0].replaceAll('\\', '/')
      if (norm.endsWith('/lucide-react/dist/esm/lucide-react.mjs')) {
        const lines = readFileSync(norm, 'utf8').split(/\r?\n/)
        return lines
          .filter(line => {
            if (line.includes('./icons/index.mjs') || line.includes('index as icons')) return false
            if (!line.includes("from './icons/")) return true
            const names = [...line.matchAll(/\bas\s+([A-Za-z0-9_]+)\b/g)].map(m => m[1]!)
            return names.some(n => used.has(n))
          })
          .join('\n')
      }
      return null
    },
  }
}

// Dev only: serve /launch-brand (no trailing slash), the address Joe Academy opens.
// Firebase Hosting does the same with its /launch-brand rewrite.
function launchBrandWithoutSlash(): Plugin {
  return {
    name: 'launch-brand-without-slash',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === '/launch-brand' || req.url?.startsWith('/launch-brand?')) req.url = req.url.replace('/launch-brand', '/launch-brand/');
        next();
      });
    },
  };
}

// Same plugins and alias as Joe Academy (phoenix-app). Built into gos-app's
// dist/launch-brand so Firebase Hosting serves it at /launch-brand.
export default defineConfig({
  base: '/launch-brand/',
  publicDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [iconBarrelPrunePlugin(), launchBrandWithoutSlash(), react(), tailwindcss()],
  // Tailwind 4 runs through @tailwindcss/vite. Don't pick up gos-app's
  // Tailwind 3 postcss.config.js from the parent folder.
  css: { postcss: { plugins: [] } },
  build: {
    outDir: '../dist/launch-brand',
    emptyOutDir: true,
    sourcemap: false,
    reportCompressedSize: false,
  },
  server: { port: 5175, strictPort: true, hmr: { clientPort: Number(process.env.LB_HMR_PORT) || 5173 } },
})
