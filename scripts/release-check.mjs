#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const MAX_BUFFER = 32 * 1024 * 1024;
const DEFAULT_WORDLIST = path.join('scripts', 'release-check-words.txt');
const ALLOWED_EXIF_GROUPS = new Set(['System', 'File', 'JFIF', 'Composite', 'ExifTool']);

const state = { pass: 0, warn: 0, fail: 0 };

function report(status, name, detail = '') {
  state[status.toLowerCase()]++;
  const suffix = detail ? ` - ${detail}` : '';
  console.log(`[${status}] ${name}${suffix}`);
}

const pass = (name, detail) => report('PASS', name, detail);
const warn = (name, detail) => report('WARN', name, detail);
const fail = (name, detail) => report('FAIL', name, detail);

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: MAX_BUFFER,
    ...options
  });
}

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function exists(relativePath) {
  return fs.existsSync(path.join(ROOT, relativePath));
}

function tail(text, lines = 25) {
  return String(text ?? '')
    .trim()
    .split(/\r?\n/)
    .slice(-lines)
    .join('\n');
}

function stripJsonComments(input) {
  let output = '';
  let inString = false;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    const next = input[index + 1];

    if (lineComment) {
      if (character === '\n') {
        lineComment = false;
        output += character;
      }
      continue;
    }
    if (blockComment) {
      if (character === '*' && next === '/') {
        blockComment = false;
        index++;
      }
      continue;
    }
    if (inString) {
      output += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      output += character;
      continue;
    }
    if (character === '/' && next === '/') {
      lineComment = true;
      index++;
      continue;
    }
    if (character === '/' && next === '*') {
      blockComment = true;
      index++;
      continue;
    }
    output += character;
  }

  return output.replace(/,\s*([}\]])/g, '$1');
}

function getTrackedFiles() {
  const result = run('git', ['ls-files', '-z']);
  if (result.status !== 0) {
    fail('Git repository', tail(result.stderr || result.stdout) || 'git ls-files failed');
    process.exit(1);
  }
  return result.stdout.split('\0').filter(Boolean);
}

function flattenTranslations(value, prefix = '', output = {}) {
  for (const [key, child] of Object.entries(value)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      flattenTranslations(child, nextKey, output);
    } else {
      output[nextKey] = child;
    }
  }
  return output;
}

function placeholders(value) {
  if (typeof value !== 'string') return [];
  return [...value.matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1].trim()).sort();
}

function checkVersionMetadata() {
  const issues = [];
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const expo = JSON.parse(read('app.json')).expo;
  const en = JSON.parse(read('src/i18n/locales/en.json'));
  const de = JSON.parse(read('src/i18n/locales/de.json'));
  const version = pkg.version;

  if (lock.version !== version) issues.push(`package-lock version ${lock.version} != ${version}`);
  if (lock.packages?.['']?.version !== version) issues.push(`package-lock root version ${lock.packages?.['']?.version} != ${version}`);
  if (expo.version !== version) issues.push(`app.json version ${expo.version} != ${version}`);

  const versionCode = expo.android?.versionCode;
  if (!Number.isInteger(versionCode) || versionCode <= 0) {
    issues.push('app.json expo.android.versionCode must be a positive integer');
  }

  if (!String(en.settings?.aboutVersion ?? '').includes(version)) {
    issues.push(`en.json settings.aboutVersion does not include ${version}`);
  }
  if (!String(de.settings?.aboutVersion ?? '').includes(version)) {
    issues.push(`de.json settings.aboutVersion does not include ${version}`);
  }

  const readme = read('README.md');
  for (const expected of [`releases/tag/v${version}`, `releases/download/v${version}`, `Revloguum-v${version}.apk`]) {
    if (!readme.includes(expected)) issues.push(`README.md is missing ${expected}`);
  }

  const appJson = read('app.json');
  if (appJson.includes('RECORD_AUDIO')) issues.push('app.json still mentions RECORD_AUDIO');
  const imagePicker = (expo.plugins ?? []).find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker');
  if (!imagePicker || imagePicker[1]?.microphonePermission !== false) {
    issues.push('app.json expo-image-picker must set microphonePermission: false');
  }

  if (issues.length > 0) fail('Version and release metadata', issues.join('; '));
  else pass('Version and release metadata', `v${version}, Android versionCode ${versionCode}`);
}

function checkJsonFiles(tracked) {
  const errors = [];
  const files = tracked.filter((file) => file.endsWith('.json') || file.endsWith('.jsonc'));

  for (const file of files) {
    try {
      const raw = read(file);
      JSON.parse(file.endsWith('.jsonc') ? stripJsonComments(raw) : raw);
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
    }
  }

  if (errors.length > 0) fail('JSON/JSONC parsing', errors.join('; '));
  else pass('JSON/JSONC parsing', `${files.length} files valid`);
}

function checkLocaleParity() {
  const en = flattenTranslations(JSON.parse(read('src/i18n/locales/en.json')));
  const de = flattenTranslations(JSON.parse(read('src/i18n/locales/de.json')));
  const onlyEn = Object.keys(en).filter((key) => !(key in de));
  const onlyDe = Object.keys(de).filter((key) => !(key in en));
  const placeholderErrors = [];

  for (const key of Object.keys(en)) {
    if (!(key in de)) continue;
    const enPlaceholders = placeholders(en[key]);
    const dePlaceholders = placeholders(de[key]);
    if (enPlaceholders.join(',') !== dePlaceholders.join(',')) {
      placeholderErrors.push(`${key} (en: ${enPlaceholders.join(',') || '-'} / de: ${dePlaceholders.join(',') || '-'})`);
    }
  }

  const issues = [];
  if (onlyEn.length > 0) issues.push(`missing in de: ${onlyEn.join(', ')}`);
  if (onlyDe.length > 0) issues.push(`missing in en: ${onlyDe.join(', ')}`);
  if (placeholderErrors.length > 0) issues.push(`placeholder mismatch: ${placeholderErrors.join('; ')}`);

  if (issues.length > 0) fail('Locale parity', issues.join('; '));
  else pass('Locale parity', `${Object.keys(en).length} keys with matching placeholders`);
}

function checkMarkdownLinks(tracked) {
  const markdownFiles = tracked.filter((file) => file.endsWith('.md'));
  const missing = [];

  for (const file of markdownFiles) {
    const text = read(file);
    const targets = [];
    for (const match of text.matchAll(/\]\(([^)\s]+)(?:\s+['"][^'"]*['"])?\)/g)) targets.push(match[1]);
    for (const match of text.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) targets.push(match[1]);

    for (let target of targets) {
      if (!target || /^(https?:|mailto:|#|data:)/i.test(target)) continue;
      target = target.split('#')[0];
      if (!target) continue;
      const resolved = path.resolve(ROOT, path.dirname(file), target);
      if (!fs.existsSync(resolved)) missing.push(`${file} -> ${target}`);
    }
  }

  if (missing.length > 0) fail('Markdown links and images', missing.join('; '));
  else pass('Markdown links and images', `${markdownFiles.length} files checked`);
}

function checkTrackedArtifacts(tracked) {
  const forbidden = tracked.filter(
    (file) =>
      /^(android|ios|\.expo|node_modules|local)\//.test(file) ||
      file === 'tmp.md' ||
      file.startsWith('modules/backup-service/android/build/') ||
      file.startsWith('modules/backup-service/android/.gradle/')
  );

  if (forbidden.length > 0) fail('No generated/local artifacts tracked', forbidden.join(', '));
  else pass('No generated/local artifacts tracked');
}

function checkWordlist(tracked) {
  const wordlistIndex = process.argv.indexOf('--wordlist');
  const wordlistPath = wordlistIndex >= 0 ? process.argv[wordlistIndex + 1] : DEFAULT_WORDLIST;
  if (!wordlistPath || !exists(wordlistPath)) {
    warn('Wordlist scan', `wordlist not found: ${wordlistPath ?? '(none)'}`);
    return;
  }

  const words = read(wordlistPath)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (words.length === 0) {
    pass('Wordlist scan', 'no terms configured');
    return;
  }

  const ignoredFiles = new Set([path.normalize(wordlistPath), path.normalize('scripts/release-check.mjs')]);
  const matches = [];

  for (const file of tracked) {
    if (ignoredFiles.has(path.normalize(file))) continue;
    const buffer = fs.readFileSync(path.join(ROOT, file));
    if (buffer.includes(0)) continue;
    const text = buffer.toString('utf8');
    const lowerText = text.toLowerCase();

    for (const word of words) {
      const index = lowerText.indexOf(word.toLowerCase());
      if (index < 0) continue;
      const line = text.slice(0, index).split('\n').length;
      matches.push(`${file}:${line}: ${word}`);
    }
  }

  if (matches.length > 0) fail('Wordlist scan', matches.join('; '));
  else pass('Wordlist scan', `${words.length} terms across tracked files`);
}

function checkScreenshots(tracked) {
  const files = tracked.filter((file) => /^assets\/screenshots\/.*\.(jpe?g|png)$/i.test(file));
  if (files.length === 0) {
    warn('Screenshot metadata', 'no screenshots found');
    return;
  }

  const exifVersion = run('exiftool', ['-ver']);
  if (exifVersion.status === 0) {
    const result = run('exiftool', ['-a', '-G1', '-s', ...files]);
    if (result.status !== 0) {
      fail('Screenshot metadata', tail(result.stderr || result.stdout));
      return;
    }

    const unexpected = result.stdout.split(/\r?\n/).filter((line) => {
      const match = /^\[([^\]]+)\]/.exec(line);
      return match && !ALLOWED_EXIF_GROUPS.has(match[1]);
    });

    if (unexpected.length > 0) fail('Screenshot metadata', unexpected.slice(0, 6).join(' | '));
    else pass('Screenshot metadata', `${files.length} images without EXIF/GPS/software metadata`);
    return;
  }

  const forbiddenMarkers = ['Exif\0\0', 'GPSLatitude', 'SamsungCaptureInfo', 'DateTimeOriginal', 'OriginalPath', 'Display P3 Gamut'];
  const matches = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file)).toString('latin1');
    for (const marker of forbiddenMarkers) {
      if (text.includes(marker)) matches.push(`${file}: ${marker}`);
    }
  }

  if (matches.length > 0) fail('Screenshot metadata', matches.join('; '));
  else pass('Screenshot metadata', `${files.length} images without known metadata markers`);
}

function checkGitleaks() {
  const version = run('gitleaks', ['version']);
  if (version.status !== 0) {
    warn('gitleaks secret scan', 'gitleaks is not installed; skipped');
    return;
  }

  const result = run('gitleaks', ['detect', '--no-git', '--source', '.', '--redact', '--no-banner', '--timeout', '180'], {
    timeout: 200000
  });
  if (result.status === 0) pass('gitleaks secret scan');
  else fail('gitleaks secret scan', tail(`${result.stdout}\n${result.stderr}`));
}

function checkTests() {
  const result = run(NPM, ['test'], { timeout: 180000 });
  if (result.status !== 0) {
    fail('Unit tests', tail(`${result.stdout}\n${result.stderr}`));
    return;
  }
  const passed = /# pass (\d+)/.exec(result.stdout)?.[1];
  const failed = /# fail (\d+)/.exec(result.stdout)?.[1];
  if (failed && Number(failed) > 0) fail('Unit tests', `${passed} passed, ${failed} failed`);
  else pass('Unit tests', `${passed ?? '?'} passed`);
}

function checkTypeScript() {
  const tsc = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tsc)) {
    fail('TypeScript', 'node_modules/typescript is missing; install dependencies first');
    return;
  }
  const result = run(process.execPath, [tsc, '--noEmit', '--pretty', 'false'], { timeout: 180000 });
  if (result.status === 0) pass('TypeScript');
  else fail('TypeScript', tail(`${result.stdout}\n${result.stderr}`));
}

function checkExpoDoctor() {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = run(npx, ['--yes', 'expo-doctor'], { timeout: 180000 });
  if (result.status === 0) {
    const summary = /(\d+\/\d+ checks passed\. No issues detected!|\d+\/\d+ checks passed)/.exec(result.stdout)?.[1] ?? 'passed';
    pass('Expo Doctor', summary);
  } else {
    fail('Expo Doctor', tail(`${result.stdout}\n${result.stderr}`));
  }
}

function checkDependencyAudit() {
  const result = run(NPM, ['audit', '--omit=dev', '--json'], { timeout: 120000 });
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch {
    warn('Dependency audit', 'npm audit output could not be parsed; skipped');
    return;
  }
  const counts = data.metadata?.vulnerabilities;
  if (!counts) {
    warn('Dependency audit', 'npm audit returned no vulnerability summary');
    return;
  }
  const summary = `critical ${counts.critical}, high ${counts.high}, moderate ${counts.moderate}, low ${counts.low}`;
  if (counts.critical > 0) fail('Dependency audit', summary);
  else if (counts.high > 0) warn('Dependency audit', `${summary} (review before release)`);
  else pass('Dependency audit', summary);
}

function checkDiffWhitespace() {
  const issues = [];
  for (const args of [['diff', '--check'], ['diff', '--cached', '--check']]) {
    const result = run('git', args);
    if (result.status !== 0 || result.stdout.trim()) issues.push(`${args.join(' ')}: ${tail(result.stdout || result.stderr, 5)}`);
  }
  if (issues.length > 0) fail('Git whitespace check', issues.join(' | '));
  else pass('Git whitespace check');
}

const tracked = getTrackedFiles();

console.log(`Release check for Revloguum (${exists('.git') ? 'git repository' : 'directory'})`);
checkVersionMetadata();
checkJsonFiles(tracked);
checkLocaleParity();
checkMarkdownLinks(tracked);
checkTrackedArtifacts(tracked);
checkWordlist(tracked);
checkScreenshots(tracked);
checkGitleaks();
checkTests();
checkTypeScript();
checkExpoDoctor();
checkDependencyAudit();
checkDiffWhitespace();

const dirty = run('git', ['status', '--porcelain']).stdout.trim();
if (dirty) warn('Working tree', 'has uncommitted changes; commit before tagging a release');

console.log(`\nSummary: ${state.pass} passed, ${state.warn} warnings, ${state.fail} failed`);
process.exit(state.fail > 0 ? 1 : 0);
