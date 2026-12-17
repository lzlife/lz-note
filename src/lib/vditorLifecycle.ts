import type Vditor from 'vditor';

type VditorInternal = Vditor & { vditor?: unknown };

/** Vditor 的 i18n 脚本是异步加载的：init 完成前实例上的 vditor 还是 undefined */
export function isVditorInitialized(instance: Vditor | null | undefined): boolean {
  return Boolean(instance && (instance as VditorInternal).vditor);
}

/**
 * 安全销毁 Vditor 实例。
 * 构造器里 i18n 通过 addScript 异步加载后才会 init；未 init 就调 destroy() 会抛
 * “Cannot read properties of undefined (reading 'element')”。这里等它 init 完再销毁。
 */
export function destroyVditorSafely(instance: Vditor | null | undefined): void {
  if (!instance) {
    return;
  }
  if (isVditorInitialized(instance)) {
    try {
      instance.destroy();
    } catch (error) {
      console.warn('销毁 Vditor 失败', error);
    }
    return;
  }
  let attempts = 0;
  const tryDestroy = () => {
    if (isVditorInitialized(instance)) {
      try {
        instance.destroy();
      } catch (error) {
        console.warn('销毁 Vditor 失败', error);
      }
      return;
    }
    attempts += 1;
    if (attempts <= 100) {
      window.setTimeout(tryDestroy, 50);
    }
  };
  window.setTimeout(tryDestroy, 50);
}
