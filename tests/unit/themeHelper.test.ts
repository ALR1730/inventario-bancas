import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getNextTheme,
  loadThemePreference,
  parseStoredTheme,
  resolveEffectiveTheme,
  saveThemePreference,
} from '../../src/presentation/themeHelper';

describe('themeHelper (Modo Oscuro — CA-DARK-01 & CA-DARK-02)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('CA-DARK-01: parseStoredTheme acepta valores válidos y cae a system ante nulos o entradas corruptas/maliciosas', () => {
    expect(parseStoredTheme('light')).toBe('light');
    expect(parseStoredTheme('dark')).toBe('dark');
    expect(parseStoredTheme('system')).toBe('system');

    // Casos límite: nulos, vacíos, desconocidos y payloads maliciosos
    expect(parseStoredTheme(null)).toBe('system');
    expect(parseStoredTheme('')).toBe('system');
    expect(parseStoredTheme('   ')).toBe('system');
    expect(parseStoredTheme('blue')).toBe('system');
    expect(parseStoredTheme('<script>')).toBe('system');
    expect(parseStoredTheme('<script>alert(1)</script>')).toBe('system');
    expect(parseStoredTheme('__proto__')).toBe('system');
    expect(parseStoredTheme('dark;color:red')).toBe('system');
  });

  it('CA-DARK-01/02: resolveEffectiveTheme y getNextTheme resuelven todas las combinaciones y alternan light <-> dark', () => {
    // Preferencia 'system' delega en systemPrefersDark
    expect(resolveEffectiveTheme('system', true)).toBe('dark');
    expect(resolveEffectiveTheme('system', false)).toBe('light');

    // Preferencias explícitas prevalecen sobre la configuración del sistema operativo
    expect(resolveEffectiveTheme('dark', false)).toBe('dark');
    expect(resolveEffectiveTheme('dark', true)).toBe('dark');
    expect(resolveEffectiveTheme('light', true)).toBe('light');
    expect(resolveEffectiveTheme('light', false)).toBe('light');

    // Alternancia determinista entre claro y oscuro
    expect(getNextTheme('light')).toBe('dark');
    expect(getNextTheme('dark')).toBe('light');
    expect(getNextTheme(getNextTheme('light'))).toBe('light');
  });

  it('CA-DARK-02: loadThemePreference, saveThemePreference y applyThemeToDocument son seguros en Node/SSR y actualizan DOM/localStorage', () => {
    expect(THEME_STORAGE_KEY).toBe('alr_inv_theme_v1');

    // 1. Entorno Node/SSR sin window, document ni localStorage
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('localStorage', undefined);

    expect(loadThemePreference()).toBe('system');
    expect(() => saveThemePreference('dark')).not.toThrow();
    expect(() => applyThemeToDocument('dark')).not.toThrow();
    expect(() => applyThemeToDocument('light')).not.toThrow();

    // 2. Entorno navegador simulado con stubs limpios
    const storageMap = new Map<string, string>();
    const storageStub = {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storageMap.set(key, value);
      },
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
      clear: () => {
        storageMap.clear();
      },
    };

    const rootClasses = new Set<string>();
    const rootStyle = {
      colorScheme: '',
      setProperty(prop: string, value: string) {
        if (prop === 'color-scheme') {
          this.colorScheme = value;
        }
      },
    };

    let metaThemeColor = '';
    const metaStub = {
      get content() {
        return metaThemeColor;
      },
      set content(value: string) {
        metaThemeColor = value;
      },
      getAttribute(name: string) {
        return name === 'content' ? metaThemeColor : null;
      },
      setAttribute(name: string, value: string) {
        if (name === 'content') {
          metaThemeColor = value;
        }
      },
    };

    const documentStub = {
      documentElement: {
        classList: {
          add: (...tokens: string[]) => {
            tokens.forEach((t) => rootClasses.add(t));
          },
          remove: (...tokens: string[]) => {
            tokens.forEach((t) => rootClasses.delete(t));
          },
          toggle: (token: string, force?: boolean) => {
            if (force === undefined) {
              if (rootClasses.has(token)) {
                rootClasses.delete(token);
                return false;
              }
              rootClasses.add(token);
              return true;
            }
            if (force) {
              rootClasses.add(token);
              return true;
            }
            rootClasses.delete(token);
            return false;
          },
          contains: (token: string) => rootClasses.has(token),
        },
        style: rootStyle,
      },
      querySelector: (selector: string) =>
        selector.includes('theme-color') ? metaStub : null,
    };

    const windowStub = {
      localStorage: storageStub,
      document: documentStub,
    };

    vi.stubGlobal('localStorage', storageStub);
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', windowStub);

    // Estado inicial vacío -> 'system'
    expect(loadThemePreference()).toBe('system');

    // Persistencia y lectura en THEME_STORAGE_KEY
    saveThemePreference('dark');
    expect(storageMap.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(loadThemePreference()).toBe('dark');

    // Valor corrupto en storage -> fallback seguro a 'system'
    storageMap.set(THEME_STORAGE_KEY, '<script>');
    expect(loadThemePreference()).toBe('system');

    saveThemePreference('light');
    expect(storageMap.get(THEME_STORAGE_KEY)).toBe('light');
    expect(loadThemePreference()).toBe('light');

    // Aplicación de modo oscuro al documento
    applyThemeToDocument('dark');
    expect(rootClasses.has('dark')).toBe(true);
    expect(rootStyle.colorScheme).toBe('dark');
    expect(metaThemeColor).toBe(DARK_THEME_COLOR);

    // Aplicación de modo claro al documento (quita clase dark y restaura metadatos)
    applyThemeToDocument('light');
    expect(rootClasses.has('dark')).toBe(false);
    expect(rootStyle.colorScheme).toBe('light');
    expect(metaThemeColor).toBe(LIGHT_THEME_COLOR);

    // Resiliencia si falta <meta name="theme-color"> en el documento
    const documentWithoutMeta = {
      ...documentStub,
      querySelector: () => null,
    };
    vi.stubGlobal('document', documentWithoutMeta);
    vi.stubGlobal('window', { ...windowStub, document: documentWithoutMeta });
    expect(() => applyThemeToDocument('dark')).not.toThrow();
    expect(rootClasses.has('dark')).toBe(true);
    expect(rootStyle.colorScheme).toBe('dark');

    // Resiliencia ante errores de acceso a localStorage (ej. navegación privada)
    const throwingStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    vi.stubGlobal('localStorage', throwingStorage);
    vi.stubGlobal('window', { ...windowStub, localStorage: throwingStorage });
    expect(loadThemePreference()).toBe('system');
    expect(() => saveThemePreference('dark')).not.toThrow();
  });
});
