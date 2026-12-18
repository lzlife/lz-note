#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
export const PROJECT_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');

export const VERSION_FILES = ['package.json', 'public/plugin.json'];
export const VERSION_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** 去掉首尾空白和可选的 v 前缀 */
export function normalizeVersion(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^v/i, '');
}

/** 校验是否为合法 semver（x.y.z，可带预发布/构建后缀） */
export function isValidVersion(version) {
  return VERSION_PATTERN.test(version);
}

export function readCurrentVersion(rootDir = PROJECT_ROOT) {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  return String(pkg.version || '');
}

/** 只替换单个 JSON 文件里唯一的 version 字段，保留原有缩进与换行风格 */
function replaceVersionText(raw, fileLabel, newVersion) {
  const matches = raw.match(/"version"\s*:\s*"[^"]*"/g) || [];
  if (matches.length !== 1) {
    throw new Error(`${fileLabel} 中应有且仅有一个 version 字段，实际找到 ${matches.length} 个`);
  }
  return raw.replace(/("version"\s*:\s*")[^"]*(")/, `$1${newVersion}$2`);
}

function updatePackageLock(rootDir, newVersion) {
  const lockPath = path.join(rootDir, 'package-lock.json');
  if (!fs.existsSync(lockPath)) {
    return;
  }
  const raw = fs.readFileSync(lockPath, 'utf-8');
  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    console.warn(`package-lock.json 解析失败，已跳过：${error.message}`);
    return;
  }
  if (!data || typeof data !== 'object') {
    return;
  }
  if (typeof data.version === 'string') {
    data.version = newVersion;
  }
  if (data.packages && typeof data.packages === 'object' && data.packages['']) {
    if (typeof data.packages[''].version === 'string') {
      data.packages[''].version = newVersion;
    }
  }
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const trailing = raw.endsWith('\n') ? eol : '';
  const next = JSON.stringify(data, null, 2).replace(/\n/g, eol) + trailing;
  if (next !== raw) {
    fs.writeFileSync(lockPath, next, 'utf-8');
  }
}

/** 把版本号写入 package.json、public/plugin.json（以及存在时的 package-lock.json 根部） */
export function updateVersionFiles(rootDir, newVersion) {
  const updated = [];
  for (const relativePath of VERSION_FILES) {
    const filePath = path.join(rootDir, relativePath);
    const raw = fs.readFileSync(filePath, 'utf-8');
    const next = replaceVersionText(raw, relativePath, newVersion);
    JSON.parse(next); // 写盘前确认仍是合法 JSON
    fs.writeFileSync(filePath, next, 'utf-8');
    updated.push(filePath);
  }
  updatePackageLock(rootDir, newVersion);
  return updated;
}

async function promptForVersion(currentVersion) {
  const rl = createInterface({ input, output });
  rl.on('SIGINT', () => {
    rl.close();
    process.exit(130);
  });
  try {
    while (true) {
      const answer = (await rl.question('请输入新版本号（直接回车保持不变）：')).trim();
      if (!answer) {
        return currentVersion;
      }
      const normalized = normalizeVersion(answer);
      if (isValidVersion(normalized)) {
        return normalized;
      }
      console.log(`版本号格式无效：“${answer}”，请输入形如 2.1.0 或 2.1.0-beta.1 的版本号。`);
    }
  } finally {
    rl.close();
  }
}

async function main() {
  const currentVersion = readCurrentVersion();
  console.log(`当前版本号：${currentVersion}`);

  if (!input.isTTY) {
    console.log('非交互终端，跳过版本号输入，保持当前版本继续构建。');
    return;
  }

  const nextVersion = await promptForVersion(currentVersion);
  if (nextVersion === currentVersion) {
    console.log(`版本号未变化：${currentVersion}`);
    return;
  }
  updateVersionFiles(PROJECT_ROOT, nextVersion);
  console.log(`版本号已更新：${currentVersion} → ${nextVersion}`);
}

const isDirectRun =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(SCRIPT_PATH).href;

if (isDirectRun) {
  await main();
}
