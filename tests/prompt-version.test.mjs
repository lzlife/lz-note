import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  isValidVersion,
  normalizeVersion,
  readCurrentVersion,
  updateVersionFiles
} from '../scripts/prompt-version.mjs';

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

describe('prompt-version 版本号校验', () => {
  it('接受标准三段 semver，并去掉空白和 v 前缀', () => {
    expect(normalizeVersion('  v2.1.0  ')).toBe('2.1.0');
    expect(isValidVersion('2.0.0')).toBe(true);
    expect(isValidVersion('10.20.30')).toBe(true);
    expect(isValidVersion('2.1.0-beta.1')).toBe(true);
    expect(isValidVersion('2.1.0+build.5')).toBe(true);
  });

  it('拒绝非三段或带非法字符的版本号', () => {
    expect(isValidVersion('2.1')).toBe(false);
    expect(isValidVersion('v2.1.0')).toBe(false);
    expect(isValidVersion('2.1.0.1')).toBe(false);
    expect(isValidVersion('2.1.x')).toBe(false);
    expect(isValidVersion('')).toBe(false);
  });
});

describe('prompt-version 写入版本号', () => {
  let root = '';

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lz-workbench-version-'));
    writeJson(path.join(root, 'package.json'), {
      name: 'lz-workbench',
      version: '2.0.0',
      scripts: { build: 'tsc && vite build' }
    });
    writeJson(path.join(root, 'public', 'plugin.json'), {
      name: 'lz-workbench',
      title: '工作台',
      version: '2.0.0'
    });
    writeJson(path.join(root, 'package-lock.json'), {
      name: 'lz-workbench',
      version: '2.0.0',
      lockfileVersion: 3,
      packages: {
        '': { name: 'lz-workbench', version: '2.0.0' },
        'node_modules/example': { version: '2.0.0' }
      }
    });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('读取当前 package.json 版本', () => {
    expect(readCurrentVersion(root)).toBe('2.0.0');
  });

  it('同步更新 package.json、plugin.json 与 lock 根部，不动依赖自身版本', () => {
    updateVersionFiles(root, '2.1.0');

    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
    const plugin = JSON.parse(fs.readFileSync(path.join(root, 'public', 'plugin.json'), 'utf-8'));
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf-8'));

    expect(pkg.version).toBe('2.1.0');
    expect(plugin.version).toBe('2.1.0');
    expect(lock.version).toBe('2.1.0');
    expect(lock.packages[''].version).toBe('2.1.0');
    expect(lock.packages['node_modules/example'].version).toBe('2.0.0');
  });

  it('没有 package-lock.json 时也能正常更新', () => {
    fs.rmSync(path.join(root, 'package-lock.json'));
    expect(() => updateVersionFiles(root, '2.2.0')).not.toThrow();
    expect(readCurrentVersion(root)).toBe('2.2.0');
  });
});
