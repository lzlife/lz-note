import { useEffect, useRef } from 'react';
import Vditor from 'vditor';
import 'vditor/dist/index.css';
import { useTheme } from 'next-themes';
import { loadMemo, saveMemo } from '@/lib/memoRepository';
import { destroyVditorSafely, isVditorInitialized } from '@/lib/vditorLifecycle';
import { getMemosDir } from '@/lib/workspacePaths';
import { useNoteStore } from '@/store/useNoteStore';

export interface MemoEditorProps {
  date: string;
  variant: 'page' | 'card' | 'compact';
  onSaved?: (content: string) => void;
  /** 删除当前便签时置 true：卸载前不把编辑器内容写回，避免把已删文件重新建出来 */
  skipPersistOnUnmount?: boolean;
}

interface EditorThemeConfig {
  editorTheme: 'dark' | 'classic';
  contentTheme: 'dark' | 'light';
  codeTheme: string;
}

/** 输入停止多久后落盘 */
const SAVE_DEBOUNCE_MS = 600;
/** 便签图片目录（相对 memos/），便签文件里用相对路径引用 */
const MEMO_RESOURCES_DIR_NAME = '.resources';
const MEMO_RESOURCES_RELATIVE_PATH = '.resources/';
const IMAGE_SAFE_NAME_PATTERN = /[^\w.\u4e00-\u9fa5]/g;
const EDITOR_AREA_SELECTOR = '.vditor-wysiwyg, .vditor-ir, .vditor-sv, .vditor-preview';

/** 与 MainEditor 一致：dark → dark/dark/github-dark，否则 classic/light/github */
function getEditorThemeConfig(resolvedTheme?: string): EditorThemeConfig {
  const isDark = resolvedTheme === 'dark';
  return {
    editorTheme: isDark ? 'dark' : 'classic',
    contentTheme: isDark ? 'dark' : 'light',
    codeTheme: isDark ? 'github-dark' : 'github'
  };
}

const PLACEHOLDERS: Record<MemoEditorProps['variant'], string> = {
  page: '记录这一天的想法……',
  card: '记一笔今天的便签……',
  compact: '记一笔……'
};

function getMemoFilePath(workspace: string, date: string): string {
  return window.services.joinPath(getMemosDir(workspace), `${date}.md`);
}

/** 便签文件是否已经存在（用于判断“不要创建空文件”） */
function memoFileExists(workspace: string, date: string): boolean {
  try {
    if (!window.services) {
      return false;
    }
    return window.services.exists(getMemoFilePath(workspace, date));
  } catch (error) {
    console.warn(`检查便签文件失败：${workspace} ${date}`, error);
    return false;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/** 便签里的图片用相对路径存放在 memos/.resources，展示时补成 file:// 绝对路径 */
function resolveMemoImagePaths(container: HTMLElement | null, workspace: string) {
  if (!container || !workspace || !window.services) {
    return;
  }
  try {
    const memosDir = getMemosDir(workspace);
    const areas = container.querySelectorAll(EDITOR_AREA_SELECTOR);
    const targets: Element[] = areas.length > 0 ? Array.from(areas) : [container];
    targets.forEach((area) => {
      area.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src');
        if (!src || src.startsWith('file://') || src.startsWith('http') || src.startsWith('data:')) {
          return;
        }
        const normalizedPath = window.services.joinPath(memosDir, src).replace(/\\/g, '/');
        img.setAttribute(
          'src',
          normalizedPath.startsWith('/') ? `file://${normalizedPath}` : `file:///${normalizedPath}`
        );
      });
    });
  } catch (error) {
    console.warn('解析便签图片路径失败', error);
  }
}

/**
 * 一天一个的便签编辑器（memos/YYYY-MM-DD.md）。
 * 只在用户输入后防抖落盘；切日期 / 换工作区 / 卸载时先把未保存内容 flush 掉。
 */
export function MemoEditor({ date, variant, onSaved, skipPersistOnUnmount = false }: MemoEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const vditorRef = useRef<Vditor | null>(null);
  const onSavedRef = useRef(onSaved);
  const flushRef = useRef<() => void>(() => {});
  const skipPersistOnUnmountRef = useRef(skipPersistOnUnmount);
  const { resolvedTheme } = useTheme();
  const workspace = useNoteStore((state) => state.workspace);

  const themeConfigRef = useRef<EditorThemeConfig>(getEditorThemeConfig(resolvedTheme));
  themeConfigRef.current = getEditorThemeConfig(resolvedTheme);
  onSavedRef.current = onSaved;
  skipPersistOnUnmountRef.current = skipPersistOnUnmount;

  // 实例生命周期：workspace / date / variant 变化时重建（重建前先 flush 旧内容）
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !workspace || !date) {
      return;
    }

    let disposed = false;
    let instanceReady = false;
    let rafId = 0;
    let saveTimer: number | null = null;
    // 挂载时同步读盘（闭包内的可变状态，避免 React 闭包拿到旧值）
    let latestContent = loadMemo(workspace, date);
    let lastSavedContent = latestContent;
    let dirty = false;
    let fileExisted = memoFileExists(workspace, date);

    const clearSaveTimer = () => {
      if (saveTimer !== null) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
      }
    };

    const readLiveContent = () => {
      const current = vditorRef.current;
      if (instanceReady && current && isVditorInitialized(current)) {
        try {
          return current.getValue();
        } catch (error) {
          console.warn('读取便签编辑器内容失败', error);
        }
      }
      return latestContent;
    };

    const persist = () => {
      clearSaveTimer();
      if (!dirty) {
        return;
      }
      const content = readLiveContent();
      latestContent = content;
      if (content === lastSavedContent) {
        dirty = false;
        return;
      }
      // 文件原本不存在 + 内容被清空 → 不落空文件
      if (content.trim().length === 0 && !fileExisted) {
        lastSavedContent = content;
        dirty = false;
        return;
      }
      try {
        saveMemo(workspace, date, content);
        lastSavedContent = content;
        fileExisted = true;
        dirty = false;
        onSavedRef.current?.(content);
      } catch (error) {
        console.warn(`保存便签失败：${workspace} ${date}`, error);
      }
    };

    const scheduleSave = () => {
      clearSaveTimer();
      saveTimer = window.setTimeout(() => {
        saveTimer = null;
        persist();
      }, SAVE_DEBOUNCE_MS);
    };

    flushRef.current = persist;

    const handleFlush = () => {
      flushRef.current();
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        flushRef.current();
      }
    };
    window.addEventListener('blur', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleUpload = async (files: File[]): Promise<string> => {
      try {
        const resourcesDir = window.services.joinPath(getMemosDir(workspace), MEMO_RESOURCES_DIR_NAME);
        window.services.mkdir(resourcesDir);
        for (const file of files) {
          try {
            const safeName = file.name.replace(IMAGE_SAFE_NAME_PATTERN, '_');
            const fileName = `${Date.now()}_${safeName}`;
            const filePath = window.services.joinPath(resourcesDir, fileName);
            const base64 = arrayBufferToBase64(await file.arrayBuffer());
            window.services.writeFileBase64(filePath, base64);
            vditorRef.current?.insertValue(`![${file.name}](${MEMO_RESOURCES_RELATIVE_PATH}${fileName})`);
          } catch (error) {
            console.warn(`写入便签图片失败：${file.name}`, error);
          }
        }
      } catch (error) {
        console.warn('写入便签图片失败', error);
      }
      return '';
    };

    const createInstance = () => {
      if (disposed || vditorRef.current) {
        return;
      }
      const themeConfig = themeConfigRef.current;
      container.innerHTML = '';
      vditorRef.current = new Vditor(container, {
        mode: 'wysiwyg',
        height: '100%',
        cache: { enable: false },
        value: latestContent,
        placeholder: PLACEHOLDERS[variant],
        theme: themeConfig.editorTheme,
        counter: { enable: false },
        preview: {
          theme: { current: themeConfig.contentTheme },
          hljs: { style: themeConfig.codeTheme }
        },
        // 便签统一不要工具栏；Vditor wysiwyg 高亮回调必须提供该函数，否则输入时会报 is not a function
        toolbar: [],
        customWysiwygToolbar: () => {},
        upload: {
          accept: 'image/*',
          multiple: true,
          handler: handleUpload
        },
        input: (value: string) => {
          if (disposed) {
            return;
          }
          latestContent = value;
          if (value === lastSavedContent) {
            dirty = false;
            return;
          }
          dirty = true;
          scheduleSave();
          resolveMemoImagePaths(container, workspace);
        },
        after: () => {
          if (disposed) {
            return;
          }
          instanceReady = true;
          const config = themeConfigRef.current;
          const current = vditorRef.current;
          if (current && isVditorInitialized(current)) {
            current.setTheme(config.editorTheme, config.contentTheme, config.codeTheme);
          }
          resolveMemoImagePaths(container, workspace);
        }
      });
    };

    // 等一帧再建实例，避免容器刚挂载 / 刚销毁旧实例时尺寸还没稳定
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      createInstance();
    });

    return () => {
      disposed = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('blur', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      // 切日期 / 卸载前把还没落盘的改动写完（此时实例还活着，能读到最新内容）；删除当前便签时不写回
      clearSaveTimer();
      if (!skipPersistOnUnmountRef.current) {
        persist();
      }
      instanceReady = false;
      // i18n 脚本异步加载期间直接 destroy 会让 Vditor 内部 this.vditor 为 undefined 报错，
      // 交给 helper 等 init 完成后再销毁
      destroyVditorSafely(vditorRef.current);
      vditorRef.current = null;
      container.innerHTML = '';
      if (flushRef.current === persist) {
        flushRef.current = () => {};
      }
    };
  }, [date, variant, workspace]);

  // 主题切换只换 Vditor 主题，不重建实例
  useEffect(() => {
    const vditor = vditorRef.current;
    if (!vditor || !isVditorInitialized(vditor)) {
      return;
    }
    const config = getEditorThemeConfig(resolvedTheme);
    vditor.setTheme(config.editorTheme, config.contentTheme, config.codeTheme);
  }, [resolvedTheme]);

  return (
    <div
      ref={containerRef}
      className="memo-editor h-full min-h-0 w-full"
      data-memo-variant={variant}
    />
  );
}
