#!/usr/bin/env node
/**
 * Validates and merges extension translations (src/assets/locale/ext/*.json) into dist/assets/locale/*.json
 * without modifying tracked core files in src/assets/locale/*.json (zero upstream Git conflicts).
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const coreDir = path.join(root, 'src', 'assets', 'locale');
const extDir = path.join(root, 'src', 'assets', 'locale', 'ext');
const distDir = path.join(root, 'dist', 'assets', 'locale');

const checkOnly = process.argv.includes('--check');
const mergeDist = process.argv.includes('--dist');

for (const lang of ['es', 'en']) {
  const corePath = path.join(coreDir, `${lang}.json`);
  const extPath = path.join(extDir, `${lang}.json`);
  if (!fs.existsSync(extPath)) {
    console.error(`ERROR: Missing extension locale file ${extPath}`);
    process.exit(1);
  }
  const coreJson = JSON.parse(fs.readFileSync(corePath, 'utf8'));
  const extJson = JSON.parse(fs.readFileSync(extPath, 'utf8'));
  const coreKeys = new Set(Object.keys(coreJson.translations || {}));
  const collisions = Object.keys(extJson.translations || {}).filter(k => coreKeys.has(k));
  if (collisions.length > 0) {
    console.error(`ERROR: Translation key collision with core in ${lang}.json: ${collisions.join(', ')}`);
    process.exit(1);
  }

  if (mergeDist && fs.existsSync(distDir)) {
    const targetPath = path.join(distDir, `${lang}.json`);
    if (fs.existsSync(targetPath)) {
      const distJson = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      distJson.translations = { ...(distJson.translations || {}), ...(extJson.translations || {}) };
      fs.writeFileSync(targetPath, JSON.stringify(distJson, null, 2) + '\n', 'utf8');
    }
  }
}

if (checkOnly) {
  console.log('OK: Extension locale files validated with zero core collisions.');
}
