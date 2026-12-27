import { readFileSync } from 'node:fs';

const files = [...readFileSync(new URL('../src/liveApp.tsx', import.meta.url), 'utf8').matchAll(/^import '\.\/(.+\.css)';/gm)].map(([, file]) => `/src/${file}`);
if (!files.some(file => file.endsWith('theme-controls.css'))) throw new Error('No style sheets found in src/liveApp.tsx');

/** The style sheets of the real app, in its own order, as import lines. A page tested without them can look right here and wrong there. */
export const appStyles = files.map(file => `import '${file}';`).join(' ');
/** The same for a page that only needs them in some cases. */
export const appStylesLater = files.map(file => `await import('${file}');`).join(' ');
