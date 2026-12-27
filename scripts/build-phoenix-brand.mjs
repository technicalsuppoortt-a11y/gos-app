// Apply the same color-role conversion used by Phoenix's Upklick preview.
import fs from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import { themeColorValue } from '../src/branding/themeColors.ts';
const files = [];
async function visit(folder) {
  for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
    const name = path.join(folder, entry.name);
    if (entry.isDirectory()) await visit(name);
    else if (name.endsWith('.css') && !name.includes('phoenix-brand')) files.push(name);
  }
}
await visit('src');
const excluded = ':where(.aw-live-preview,.aw-thumbnail,.fb-live-preview-frame,.fn-focused-canvas,.pf-page,.pf-thumb,.pf-renderer,.pf-canvas,.bk-public,.bk-preview-frame,.bk-live-preview,.lp-page,.product-live-preview,.pp-live-preview,.cw-live-preview,.checkout-screen,.landing-page,.lp)';
const dashboardGuard = `:not([data-form-theme]):not([data-form-theme] *):not([data-public-asset]):not([data-public-asset] *):not(${excluded}):not(${excluded} *)`;
const output = [];
// Same rules for browsers with CSS @scope: the exclusions become one scope limit
// per file instead of ~600 characters of :not() on every selector. That file is
// a fraction of the size and much cheaper to match. Specificity is kept equal:
// :scope:is(html) plus four attribute selectors stands for the old html[...] + guard.
const scopedOutput = [];
const scopeRoot = 'html[data-gp-brand="true"]';
const dashboardLimit = excluded.slice(':where('.length, -1).split(',').concat(['[data-form-theme]', '[data-public-asset]']).join(', ');

function shouldMapWhiteForegroundToOnAction(rule) {
  let hasActionBackground = false;
  rule.walkDecls(decl => {
    if (/^background(?:-color|-image)?$/.test(decl.prop)) {
      const converted = themeColorValue(decl.value, decl.prop);
      if (converted.includes('--gp-action-bg') || converted.includes('--gp-primary')) {
        hasActionBackground = true;
      }
    }
  });
  if (hasActionBackground) return true;
  const selector = rule.selector || '';
  if (/\.dark\b/.test(selector) && !/(?:\.(?:is-active|active|primary|solid)\b|\[aria-(?:selected|pressed)=["']?true|cta|launcher)/i.test(selector)) {
    return false;
  }
  return /(?:\.(?:is-active|active|primary|solid)\b|\[aria-(?:selected|pressed)=["']?true|\.layout-plan-cta|\.support-launcher|\.ws-switcher-avatar|\.bl-head-icon|\.adm-primary|\.st-primary)/i.test(selector);
}

function transformRuleDeclarations(rule) {
  const preserveWhiteAsOnAction = shouldMapWhiteForegroundToOnAction(rule);
  rule.walkDecls(declaration => {
    if (!/^(?:color|background(?:-color)?|border(?:-[\w-]+)?|outline(?:-color)?|fill|stroke|stop-color|box-shadow|--[\w-]+)$/.test(declaration.prop)) {
      declaration.remove();
      return;
    }
    const rawTrimmed = declaration.value.trim();
    if (
      preserveWhiteAsOnAction &&
      declaration.prop === 'color' &&
      /^(?:#fff(?:fff)?|white)(?:\s*!important)?$/i.test(rawTrimmed)
    ) {
      declaration.value = 'var(--gp-on-action, #ffffff)';
      declaration.important = true;
      return;
    }
    const themed = themeColorValue(declaration.value, declaration.prop);
    if (themed === declaration.value) declaration.remove();
    else {
      declaration.value = themed;
      declaration.important = true;
    }
  });
}

for (const file of files.sort()) {
  const input = await fs.readFile(file, 'utf8');
  const landing = file === path.join('src', 'pages', 'landing', 'landing.css');
  const guard = landing ? ':not(:where(.lp-native-preview, .lp-native-preview *))' : dashboardGuard;
  const root = file === path.join('src','index.css')
    ? (await postcss([tailwind()]).process(input, { from: file })).root
    : postcss.parse(input);
  root.walkAtRules(rule => { if (!['media', 'supports', 'layer'].includes(rule.name)) rule.remove(); });
  const scopedRoot = root.clone();
  const scopedPrefix = landing ? ':scope:is(html)' : ':scope:is(html)[data-gp-brand][data-gp-brand][data-gp-brand][data-gp-brand]';
  scopedRoot.walkRules(rule => {
    if (rule.selector.includes('data-gp-') || /\.tsm-preview-pill\b/.test(rule.selector)) { rule.remove(); return; }
    transformRuleDeclarations(rule);
    if (!rule.nodes.length) { rule.remove(); return; }
    rule.selectors = rule.selectors.map(selector => /^(?:html|:root)(?=[\s.:[#]|$)/.test(selector) ? selector.replace(/^(html|:root)/, scopedPrefix)
      : selector.startsWith('.dark ') ? `${scopedPrefix}.dark ${selector.slice(6)}` : `${scopedPrefix} ${selector}`);
  });
  root.walkRules(rule => {
    if (rule.selector.includes('data-gp-') || /\.tsm-preview-pill\b/.test(rule.selector)) { rule.remove(); return; }
    transformRuleDeclarations(rule);
    if (!rule.nodes.length) { rule.remove(); return; }
    rule.selectors = rule.selectors.map(selector => {
      const scope = 'html[data-gp-brand="true"]';
      const scoped = /^(?:html|:root)(?=[\s.:[#]|$)/.test(selector) ? selector.replace(/^(html|:root)/, scope)
        : selector.startsWith('.dark ') ? `${scope}.dark ${selector.slice(6)}` : `${scope} ${selector}`;
      const pseudoMatch = scoped.match(/(?<!\\)(?:::|:(?:before|after|first-letter|first-line|placeholder|selection)\b)/);
      const pseudo = pseudoMatch ? pseudoMatch.index : -1;
      return pseudo < 0 ? scoped + guard : scoped.slice(0, pseudo) + guard + scoped.slice(pseudo);
    });
  });
  root.walkComments(comment => comment.remove());
  root.walkRules(rule => { if (!rule.nodes?.length) rule.remove(); });
  root.walkAtRules(rule => { if (!rule.nodes?.length) rule.remove(); });
  const prune = container => {
    for (const node of [...(container.nodes || [])]) {
      if (node.nodes) { prune(node); if (!node.nodes.length) node.remove(); }
    }
  };
  prune(root);
  output.push(root.toString());
  scopedRoot.walkComments(comment => comment.remove());
  scopedRoot.walkRules(rule => { if (!rule.nodes?.length) rule.remove(); });
  scopedRoot.walkAtRules(rule => { if (!rule.nodes?.length) rule.remove(); });
  prune(scopedRoot);
  const css = scopedRoot.toString().trim();
  if (css) scopedOutput.push(`@scope (${scopeRoot}) to (${landing ? '.lp-native-preview' : dashboardLimit}) {\n${css}\n}`);
}
const targetFile = path.join('src', 'context', 'phoenix-brand-generated.css');
const newContent = `/* Generated from Upklick styles with Phoenix color roles. */\n${output.join('\n')}`;

async function writeSafely(target, data, maxRetries = 5) {
  try {
    const existing = await fs.readFile(target, 'utf8');
    if (existing === data) return;
  } catch {
    // target does not exist yet
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await fs.writeFile(target, data);
      return;
    } catch (err) {
      if (attempt === maxRetries) {
        const tmpFile = `${target}.${Date.now()}.tmp`;
        try {
          await fs.writeFile(tmpFile, data);
          try { await fs.unlink(target); } catch {}
          await fs.rename(tmpFile, target);
          return;
        } catch {
          try { await fs.unlink(tmpFile); } catch {}
          try {
            await fs.access(target);
            console.warn(`[build-phoenix-brand] Warning: ${target} is locked by another process. Using existing generated styles.`);
            return;
          } catch {
            throw err;
          }
        }
      }
      await new Promise(r => setTimeout(r, 100 * attempt));
    }
  }
}

await writeSafely(targetFile, newContent);
await writeSafely(path.join('src', 'context', 'phoenix-brand-scoped.css'), `/* Generated from Upklick styles with Phoenix color roles (CSS @scope version). */\n${scopedOutput.join('\n')}`);
console.log(`Generated Phoenix brand colors for ${files.length} stylesheets.`);
