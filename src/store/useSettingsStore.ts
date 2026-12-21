import { create } from 'zustand';
import { DEFAULT_FONT_PREFERENCE } from '../core/fonts';
import { DEFAULT_GLOBAL_SETTINGS, mergeGlobalSettings } from '../core/linkDisplay';
import { sanitizeCustomTheme, sanitizeCustomThemes } from '../core/themes';
import type {
  AgentProfile,
  CustomFontRecord,
  GlobalSettings,
  MindMapTheme,
} from '../core/types';
import {
  normalizeLocalePreference,
  readCachedLocalePreference,
  setActiveLocalePreference,
} from '../i18n/core';
import { registerCustomLanguagePacks } from '../i18n/messages';
import type { JotbrinkLanguagePack } from '../i18n/packSchema';
import { loadGlobalSettings, loadStoredSettings, saveGlobalSettings } from './storage';

interface SettingsState {
  settings: GlobalSettings;
  hydrated: boolean;
  configFilePath: string | null;
  diskSynced: boolean;
  /** Wave 3 F3: 已上傳至 ~/.jotbrink/fonts/ 的獨立字體清單（不佔用 settings.json 512KB 上限） */
  customFonts: CustomFontRecord[];
  fontsDir: string | null;
  fontsLoaded: boolean;
  /** 非持久化：自訂色票主題產生器開啟時的畫布即時預覽覆寫 */
  previewTheme: MindMapTheme | null;
  setPreviewTheme: (theme: MindMapTheme | null) => void;
  hydrateSettings: () => Promise<void>;
  hydrateCustomFonts: () => Promise<void>;
  uploadCustomFont: (file: File, customName?: string) => Promise<CustomFontRecord>;
  deleteCustomFont: (fontId: string) => Promise<boolean>;
  updateSettings: (patch: Partial<GlobalSettings>) => void;
  upsertAgentProfile: (profile: AgentProfile) => void;
  setAgentProfiles: (profiles: AgentProfile[], nextActiveId?: string) => void;
  deleteAgentProfile: (profileId: string) => void;
  upsertCustomTheme: (theme: MindMapTheme) => MindMapTheme;
  deleteCustomTheme: (themeId: string) => void;
  importCustomThemes: (themes: MindMapTheme[]) => MindMapTheme[];
  upsertCustomLanguagePack: (pack: JotbrinkLanguagePack, activate?: boolean) => void;
  deleteCustomLanguagePack: (code: string) => void;
  importSettingsObject: (raw: Partial<GlobalSettings>) => void;
  resetSettings: () => void;
}

async function persistSettingsToDisk(next: GlobalSettings): Promise<{
  ok: boolean;
  forbidden?: boolean;
  filePath?: string;
}> {
  if (typeof fetch === 'undefined') return { ok: false };
  try {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(next),
    });
    if (!res.ok) return { ok: false, forbidden: res.status === 403 };
    const data = (await res.json()) as { filePath?: string };
    return { ok: true, filePath: data.filePath };
  } catch {
    return { ok: false };
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const initialLocalePref = readCachedLocalePreference();
  setActiveLocalePreference(initialLocalePref);

  const syncLocale = (next: GlobalSettings) => {
    registerCustomLanguagePacks(next.customLanguagePacks ?? []);
    setActiveLocalePreference(normalizeLocalePreference(next.locale));
  };

  const persistBoth = (next: GlobalSettings) => {
    syncLocale(next);
    void saveGlobalSettings(next);
    // Only a local settings response confirms a writable host configuration.
    const localPath = get().configFilePath;
    if (!localPath) return;
    void persistSettingsToDisk(next).then((res) => {
      if (get().configFilePath !== localPath) return;
      if (res.forbidden) {
        set({ diskSynced: false, configFilePath: null });
      } else if (res.ok) {
        set({ diskSynced: true, configFilePath: res.filePath ?? localPath });
      }
    });
  };

  return {
    settings: mergeGlobalSettings({ ...DEFAULT_GLOBAL_SETTINGS, locale: initialLocalePref }),
    hydrated: false,
    configFilePath: null,
    diskSynced: false,
    customFonts: [],
    fontsDir: null,
    fontsLoaded: false,
    previewTheme: null,

    setPreviewTheme: (theme) => {
      set({ previewTheme: theme });
    },

    hydrateCustomFonts: async () => {
      if (typeof fetch === 'undefined') {
        set({ fontsLoaded: true });
        return;
      }
      try {
        const res = await fetch('/api/fonts');
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            fontsDir?: string | null;
            fonts?: CustomFontRecord[];
          };
          if (Array.isArray(data.fonts)) {
            set({
              customFonts: data.fonts,
              fontsDir: data.fontsDir ?? null,
              fontsLoaded: true,
            });
            return;
          }
        }
      } catch {
        // Offline or non-server mode
      }
      set({ fontsLoaded: true });
    },

    uploadCustomFont: async (file, customName) => {
      const arrayBuf = await file.arrayBuffer();
      const headers: Record<string, string> = {
        'Content-Type': 'application/octet-stream',
        'x-font-filename': encodeURIComponent(file.name),
      };
      if (customName?.trim()) {
        headers['x-font-name'] = encodeURIComponent(customName.trim());
      }
      const res = await fetch('/api/fonts', {
        method: 'POST',
        headers,
        body: arrayBuf,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        font?: CustomFontRecord;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.font) {
        throw new Error(data.error || 'Failed to upload custom font');
      }
      const saved = data.font;
      set((state) => ({
        customFonts: [saved, ...state.customFonts.filter((f) => f.id !== saved.id)],
        fontsLoaded: true,
      }));
      // Automatically activate newly uploaded font
      get().updateSettings({
        fontPreference: `custom:${saved.id}`,
        fontCustomFamilyName: saved.family,
      });
      return saved;
    },

    deleteCustomFont: async (fontId) => {
      let ok = false;
      try {
        const res = await fetch(`/api/fonts/${encodeURIComponent(fontId)}`, {
          method: 'DELETE',
        });
        ok = res.ok;
      } catch {
        ok = false;
      }
      if (!ok) return false;
      set((state) => ({
        customFonts: state.customFonts.filter((f) => f.id !== fontId),
      }));
      if (get().settings.fontPreference === `custom:${fontId}`) {
        get().updateSettings({
          fontPreference: DEFAULT_FONT_PREFERENCE,
          fontCustomFamilyName: '',
        });
      }
      return true;
    },

    hydrateSettings: async () => {
      void get().hydrateCustomFonts();
      // 1. Prefer standalone disk config file (~/.jotbrink/settings.json)
      if (typeof fetch !== 'undefined') {
        try {
          const res = await fetch('/api/settings');
          if (res.ok) {
            const data = (await res.json()) as {
              filePath?: string | null;
              settings?: Partial<GlobalSettings>;
            };
            if (data.settings) {
              // A null path identifies shared, read-only host preferences.
              const remoteSettings = !data.filePath;
              const merged = mergeGlobalSettings(data.settings);
              if (remoteSettings) {
                const stored = await loadStoredSettings();
                if (stored?.uiMode === 'light' || stored?.uiMode === 'dark') {
                  merged.uiMode = stored.uiMode;
                }
              }
              syncLocale(merged);
              set({
                settings: merged,
                hydrated: true,
                configFilePath: data.filePath ?? null,
                diskSynced: !remoteSettings,
              });
              if (!remoteSettings) void saveGlobalSettings(merged);
              return;
            }
          }
        } catch {
          // Fallback to IndexedDB when running purely offline without local server
        }
      }

      const loaded = await loadGlobalSettings();
      const merged = mergeGlobalSettings(loaded);
      syncLocale(merged);
      set({ settings: merged, hydrated: true, diskSynced: false, configFilePath: null });
    },

    updateSettings: (patch) => {
      const next = mergeGlobalSettings({ ...get().settings, ...patch });
      set({ settings: next });
      persistBoth(next);
    },

    upsertAgentProfile: (profile) => {
      const current = get().settings.agentProfiles ?? [];
      const exists = current.some((p) => p.id === profile.id);
      const nextProfiles = exists
        ? current.map((p) => (p.id === profile.id ? profile : p))
        : [...current, profile];
      const next = mergeGlobalSettings({
        ...get().settings,
        agentProfiles: nextProfiles,
        activeAgentProfileId: profile.id,
      });
      set({ settings: next });
      persistBoth(next);
    },

    setAgentProfiles: (profiles, nextActiveId) => {
      const next = mergeGlobalSettings({
        ...get().settings,
        agentProfiles: profiles,
        ...(nextActiveId ? { activeAgentProfileId: nextActiveId } : {}),
      });
      set({ settings: next });
      persistBoth(next);
    },

    deleteAgentProfile: (profileId) => {
      const current = get().settings.agentProfiles ?? [];
      const nextProfiles = current.filter((p) => p.id !== profileId);
      const nextActive =
        get().settings.activeAgentProfileId === profileId
          ? nextProfiles[0]?.id
          : get().settings.activeAgentProfileId;
      const next: GlobalSettings = {
        ...get().settings,
        agentProfiles: nextProfiles,
        activeAgentProfileId: nextActive,
      };
      set({ settings: next });
      persistBoth(next);
    },

    upsertCustomTheme: (rawTheme) => {
      const sanitized = sanitizeCustomTheme(rawTheme) ?? {
        ...rawTheme,
        id: rawTheme.id || `custom-${Date.now().toString(36)}`,
        isCustom: true,
      };
      const now = Date.now();
      const current = get().settings.customThemes ?? [];
      const existing = current.find((t) => t.id === sanitized.id);
      const savedTheme: MindMapTheme = {
        ...sanitized,
        isCustom: true,
        createdAt: existing?.createdAt ?? sanitized.createdAt ?? now,
        updatedAt: now,
      };
      const nextThemes = existing
        ? current.map((t) => (t.id === savedTheme.id ? savedTheme : t))
        : [...current, savedTheme];
      const next = mergeGlobalSettings({
        ...get().settings,
        customThemes: nextThemes,
      });
      set({ settings: next });
      persistBoth(next);
      return savedTheme;
    },

    deleteCustomTheme: (themeId) => {
      const current = get().settings.customThemes ?? [];
      const nextThemes = current.filter((t) => t.id !== themeId);
      const next = mergeGlobalSettings({
        ...get().settings,
        customThemes: nextThemes,
      });
      set({ settings: next });
      persistBoth(next);
    },

    importCustomThemes: (incoming) => {
      const sanitizedIncoming = sanitizeCustomThemes(incoming);
      if (sanitizedIncoming.length === 0) return [];
      const now = Date.now();
      const current = [...(get().settings.customThemes ?? [])];
      const imported: MindMapTheme[] = [];

      for (const item of sanitizedIncoming) {
        const idx = current.findIndex((t) => t.id === item.id);
        const ready: MindMapTheme = {
          ...item,
          isCustom: true,
          createdAt: idx >= 0 ? current[idx].createdAt ?? now : item.createdAt ?? now,
          updatedAt: now,
        };
        if (idx >= 0) {
          current[idx] = ready;
        } else {
          current.push(ready);
        }
        imported.push(ready);
      }

      const next = mergeGlobalSettings({
        ...get().settings,
        customThemes: current,
      });
      set({ settings: next });
      persistBoth(next);
      return imported;
    },

    upsertCustomLanguagePack: (pack, activate = true) => {
      const current = get().settings.customLanguagePacks ?? [];
      const exists = current.some((p) => p.code === pack.code);
      const nextPacks = exists
        ? current.map((p) => (p.code === pack.code ? pack : p))
        : [...current, pack];
      const next = mergeGlobalSettings({
        ...get().settings,
        customLanguagePacks: nextPacks,
        ...(activate ? { locale: pack.code } : {}),
      });
      set({ settings: next });
      persistBoth(next);
    },

    deleteCustomLanguagePack: (code) => {
      const current = get().settings.customLanguagePacks ?? [];
      const nextPacks = current.filter((p) => p.code !== code);
      const nextLocale = get().settings.locale === code ? 'auto' : get().settings.locale;
      const next = mergeGlobalSettings({
        ...get().settings,
        customLanguagePacks: nextPacks,
        locale: nextLocale,
      });
      set({ settings: next });
      persistBoth(next);
    },

    importSettingsObject: (raw) => {
      const next = mergeGlobalSettings(raw);
      set({ settings: next });
      persistBoth(next);
    },

    resetSettings: () => {
      const next = mergeGlobalSettings(null);
      set({ settings: next });
      persistBoth(next);
    },
  };
});
