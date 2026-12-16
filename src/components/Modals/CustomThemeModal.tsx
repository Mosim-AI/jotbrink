import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  CURATED_PALETTES,
  deriveThemeFromPalette,
  evaluateThemeContrast,
  exportThemesToJson,
  getCuratedPalettePresets,
  getThemeVariantPresets,
  hexToRgba,
  normalizeHex,
  parsePaletteInput,
  repairThemeContrast,
  type ThemeVariantMode,
} from '../../core/themeGenerator';
import { parseImportedThemesJson, type MindMapTheme } from '../../core/themes';
import { getActiveSheet } from '../../core/treeOps';
import { useI18n } from '../../i18n';
import { downloadTextFile } from '../../io/exportSvg';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface CustomThemeModalProps {
  open: boolean;
  theme: MindMapTheme;
  initialEditThemeId?: string | null;
  onClose: () => void;
}

const DEFAULT_PALETTE = CURATED_PALETTES[0].colors;

function slugifyThemeName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'custom-theme';
}

export const CustomThemeModal: React.FC<CustomThemeModalProps> = ({
  open,
  theme,
  initialEditThemeId = null,
  onClose,
}) => {
  const { t, locale } = useI18n();
  const importInputRef = useRef<HTMLInputElement>(null);

  const customThemes = useSettingsStore((s) => s.settings.customThemes ?? []);
  const configFilePath = useSettingsStore((s) => s.configFilePath);
  const diskSynced = useSettingsStore((s) => s.diskSynced);
  const upsertCustomTheme = useSettingsStore((s) => s.upsertCustomTheme);
  const deleteCustomTheme = useSettingsStore((s) => s.deleteCustomTheme);
  const importCustomThemes = useSettingsStore((s) => s.importCustomThemes);
  const setPreviewTheme = useSettingsStore((s) => s.setPreviewTheme);

  const workbook = useWorkbookStore((s) => s.workbook);
  const setTheme = useWorkbookStore((s) => s.setTheme);
  const showToast = useWorkbookStore((s) => s.showToast);

  const activeSheet = getActiveSheet(workbook);

  const curatedPalettes = useMemo(() => getCuratedPalettePresets(locale), [locale]);
  const variantPresets = useMemo(() => getThemeVariantPresets(locale), [locale]);
  const defaultStarterName =
    curatedPalettes[0]?.label ?? t('themeModal.customPaletteDefaultName');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [themeName, setThemeName] = useState(() => defaultStarterName);
  const [isDarkBase, setIsDarkBase] = useState(false);
  const [protectContrast, setProtectContrast] = useState(true);
  const [paletteColors, setPaletteColors] = useState<string[]>(DEFAULT_PALETTE);
  const [paletteInput, setPaletteInput] = useState(DEFAULT_PALETTE.join(', '));
  const [anchorIndex, setAnchorIndex] = useState<number | undefined>(undefined);
  const [variantIndex, setVariantIndex] = useState<number>(0);
  const [hasManualTokenEdits, setHasManualTokenEdits] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [actionPulse, setActionPulse] = useState(false);
  const [liveCanvasPreview, setLiveCanvasPreview] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const activeVariantPreset = variantPresets[variantIndex % variantPresets.length];

  const triggerPulse = () => {
    setActionPulse(true);
    window.setTimeout(() => setActionPulse(false), 380);
  };

  const [draftTheme, setDraftTheme] = useState<MindMapTheme>(() =>
    deriveThemeFromPalette({
      palette: DEFAULT_PALETTE,
      isDark: false,
      name: defaultStarterName,
      protectContrast: true,
    })
  );

  // Helper to load an existing custom theme into the studio
  const loadExistingTheme = (target: MindMapTheme) => {
    const src =
      target.sourcePalette && target.sourcePalette.length > 0
        ? target.sourcePalette
        : [target.rootBg, ...target.branchColors].slice(0, 6);
    setEditingId(target.id);
    setThemeName(target.name);
    setIsDarkBase(target.isDark);
    setPaletteColors(src);
    setPaletteInput(src.join(', '));
    setAnchorIndex(undefined);
    setVariantIndex(0);
    setHasManualTokenEdits(false);
    setParseFeedback(null);
    setDraftTheme({ ...target, branchColors: [...target.branchColors] });
  };

  // Helper to start a brand-new custom theme from a palette
  const startNewTheme = (
    palette = DEFAULT_PALETTE,
    name = t('themeModal.customPaletteDefaultName'),
    dark = false
  ) => {
    const nextId = `custom-${Date.now().toString(36)}`;
    setEditingId(null);
    setThemeName(name);
    setIsDarkBase(dark);
    setPaletteColors(palette);
    setPaletteInput(palette.join(', '));
    setAnchorIndex(undefined);
    setVariantIndex(0);
    setHasManualTokenEdits(false);
    setParseFeedback(null);
    setDraftTheme(
      deriveThemeFromPalette({
        id: nextId,
        palette,
        isDark: dark,
        name,
        protectContrast,
      })
    );
  };

  // Initialize state whenever modal opens
  useEffect(() => {
    if (!open) {
      setPreviewTheme(null);
      return;
    }
    if (initialEditThemeId) {
      const existing = customThemes.find((ct) => ct.id === initialEditThemeId);
      if (existing) {
        loadExistingTheme(existing);
        return;
      }
    }
    // Start fresh with classic Mediterranean palette example
    startNewTheme(DEFAULT_PALETTE, defaultStarterName, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialEditThemeId]);

  // Sync live canvas preview behind modal while open
  useEffect(() => {
    if (open && liveCanvasPreview) {
      setPreviewTheme(draftTheme);
    } else {
      setPreviewTheme(null);
    }
    return () => {
      setPreviewTheme(null);
    };
  }, [open, liveCanvasPreview, draftTheme, setPreviewTheme]);

  // Escape to close cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewTheme(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, setPreviewTheme]);

  const contrastReport = useMemo(
    () => evaluateThemeContrast(draftTheme, locale),
    [draftTheme, locale]
  );

  if (!open) return null;

  const isDarkUi = theme.isDark;
  const panelCls = isDarkUi
    ? 'border-slate-700 mf-surface text-slate-100'
    : 'border-slate-200 mf-surface text-slate-800';
  const cardCls = isDarkUi
    ? 'border-slate-800 bg-slate-950/65'
    : 'border-slate-200/85 bg-slate-50/75';
  const inputCls = isDarkUi
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500 focus:border-indigo-400'
    : 'border-slate-300 bg-white text-slate-800 placeholder:text-slate-400 focus:border-indigo-500';
  const subtleBtnCls = isDarkUi
    ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100';

  const recomputeFromPalette = (
    nextPalette: string[],
    nextDark = isDarkBase,
    nextName = themeName,
    nextAnchor = anchorIndex,
    nextProtect = protectContrast,
    nextVariant: ThemeVariantMode = activeVariantPreset.id
  ) => {
    const derived = deriveThemeFromPalette({
      id: editingId ?? draftTheme.id,
      palette: nextPalette,
      isDark: nextDark,
      name: nextName,
      anchorIndex: nextAnchor,
      variant: nextVariant,
      protectContrast: nextProtect,
    });
    setHasManualTokenEdits(false);
    setDraftTheme(derived);
  };

  const handleCycleVariant = () => {
    const nextVarIdx = (variantIndex + 1) % variantPresets.length;
    const preset = variantPresets[nextVarIdx];
    setVariantIndex(nextVarIdx);
    // Reset fixed anchor when cycling to vibrant/reversed so the variant's own style shines
    const nextAnchor = preset.id === 'balanced' ? anchorIndex : undefined;
    setAnchorIndex(nextAnchor);
    recomputeFromPalette(
      paletteColors,
      isDarkBase,
      themeName,
      nextAnchor,
      protectContrast,
      preset.id
    );
    setParseFeedback(
      t('themeModal.feedback.variantSwitched', {
        label: preset.label,
        current: nextVarIdx + 1,
        total: variantPresets.length,
        desc: preset.description,
      })
    );
    triggerPulse();
  };

  const handleParsePaletteText = (rawText?: string) => {
    const text = rawText ?? paletteInput;
    const parsed = parsePaletteInput(text);
    if (parsed.length === 0) {
      setParseFeedback(t('themeModal.feedback.parseError'));
      return;
    }

    const isSamePalette =
      !rawText &&
      parsed.length === paletteColors.length &&
      parsed.every((hex, i) => hex === paletteColors[i]);

    if (isSamePalette) {
      if (hasManualTokenEdits) {
        recomputeFromPalette(
          parsed,
          isDarkBase,
          themeName,
          anchorIndex,
          protectContrast,
          activeVariantPreset.id
        );
        setParseFeedback(
          t('themeModal.feedback.reappliedReset', {
            count: parsed.length,
            label: activeVariantPreset.label,
          })
        );
        triggerPulse();
        return;
      }
      // Clicking again with identical palette cycles to the next visual variation so the button ALWAYS responds!
      handleCycleVariant();
      return;
    }

    setPaletteColors(parsed);
    setPaletteInput(parsed.join(', '));
    setAnchorIndex(undefined);
    setVariantIndex(0);
    setParseFeedback(
      t('themeModal.feedback.parsedColors', {
        count: parsed.length,
        label: variantPresets[0].label,
      })
    );
    recomputeFromPalette(parsed, isDarkBase, themeName, undefined, protectContrast, 'balanced');
    triggerPulse();
  };

  const handleToggleBaseMode = (nextDark: boolean) => {
    setIsDarkBase(nextDark);
    recomputeFromPalette(
      paletteColors,
      nextDark,
      themeName,
      anchorIndex,
      protectContrast,
      activeVariantPreset.id
    );
  };

  const handleRotateAnchor = () => {
    if (paletteColors.length <= 1) return;
    const nextIdx =
      anchorIndex === undefined ? 1 % paletteColors.length : (anchorIndex + 1) % paletteColors.length;
    setAnchorIndex(nextIdx);
    recomputeFromPalette(
      paletteColors,
      isDarkBase,
      themeName,
      nextIdx,
      protectContrast,
      activeVariantPreset.id
    );
    setParseFeedback(
      t('themeModal.feedback.rotatedAnchor', {
        index: nextIdx + 1,
        color: paletteColors[nextIdx],
      })
    );
    triggerPulse();
  };

  const handleUpdateSwatch = (index: number, rawColor: string) => {
    const norm = normalizeHex(rawColor);
    if (!norm) return;
    const next = paletteColors.map((c, idx) => (idx === index ? norm : c));
    setPaletteColors(next);
    setPaletteInput(next.join(', '));
    recomputeFromPalette(next, isDarkBase, themeName, anchorIndex, protectContrast);
  };

  const handleAddSwatch = () => {
    if (paletteColors.length >= 10) return;
    const fallbackPalette = ['#6366F1', '#14B8A6', '#F59E0B', '#EC4899', '#3B82F6', '#10B981'];
    const candidate =
      fallbackPalette.find((c) => !paletteColors.includes(c)) ?? '#6366F1';
    const next = [...paletteColors, candidate];
    setPaletteColors(next);
    setPaletteInput(next.join(', '));
    recomputeFromPalette(next, isDarkBase, themeName, anchorIndex, protectContrast);
  };

  const handleRemoveSwatch = (index: number) => {
    if (paletteColors.length <= 1) return;
    const next = paletteColors.filter((_, idx) => idx !== index);
    setPaletteColors(next);
    setPaletteInput(next.join(', '));
    const nextAnchor =
      anchorIndex !== undefined && anchorIndex >= next.length ? 0 : anchorIndex;
    setAnchorIndex(nextAnchor);
    recomputeFromPalette(next, isDarkBase, themeName, nextAnchor, protectContrast);
  };

  const handlePatchToken = <K extends keyof MindMapTheme>(key: K, value: MindMapTheme[K]) => {
    setHasManualTokenEdits(true);
    setDraftTheme((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'canvasBg' && typeof value === 'string') {
        const norm = normalizeHex(value);
        if (norm) {
          next.canvasBg = norm;
          next.canvasDotColor = hexToRgba(
            prev.isDark ? '#94A3B8' : '#64748B',
            prev.isDark ? 0.18 : 0.28
          );
        }
      }
      return next;
    });
  };

  const handleUpdateBranchColor = (idx: number, rawColor: string) => {
    const norm = normalizeHex(rawColor);
    if (!norm) return;
    setHasManualTokenEdits(true);
    setDraftTheme((prev) => ({
      ...prev,
      branchColors: prev.branchColors.map((c, i) => (i === idx ? norm : c)),
    }));
  };

  const handleAddBranchColor = () => {
    if (draftTheme.branchColors.length >= 10) return;
    setHasManualTokenEdits(true);
    setDraftTheme((prev) => ({
      ...prev,
      branchColors: [...prev.branchColors, prev.selectionRing || '#4F46E5'],
    }));
  };

  const handleRemoveBranchColor = (idx: number) => {
    if (draftTheme.branchColors.length <= 1) return;
    setDraftTheme((prev) => ({
      ...prev,
      branchColors: prev.branchColors.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveTheme = (applyImmediately: boolean) => {
    const finalName =
      themeName.trim() ||
      t(isDarkBase ? 'theme.default.customDark' : 'theme.default.customLight');
    const finalId = editingId || `custom-${Date.now().toString(36)}`;
    const themeToSave: MindMapTheme = {
      ...draftTheme,
      id: finalId,
      name: finalName,
      isDark: isDarkBase,
      isCustom: true,
      sourcePalette: paletteColors,
    };
    const saved = upsertCustomTheme(themeToSave);
    setEditingId(saved.id);
    setDraftTheme(saved);
    if (applyImmediately) {
      setTheme(saved.id);
      setPreviewTheme(null);
      showToast(t('themeModal.toast.savedAndApplied', { name: saved.name }));
      onClose();
    } else {
      showToast(t('themeModal.toast.savedToDisk', { name: saved.name }));
    }
  };

  const handleDeleteSaved = (target: MindMapTheme) => {
    deleteCustomTheme(target.id);
    if (activeSheet.themeId === target.id) {
      setTheme('rainbow-light');
    }
    if (editingId === target.id) {
      startNewTheme(DEFAULT_PALETTE, defaultStarterName, false);
    }
    showToast(t('themeModal.toast.deleted', { name: target.name }));
  };

  const handleDuplicateSaved = (target: MindMapTheme) => {
    const copy: MindMapTheme = {
      ...target,
      id: `custom-${Date.now().toString(36)}`,
      name: t('themeModal.copyName', { name: target.name }),
      branchColors: [...target.branchColors],
      isCustom: true,
    };
    const saved = upsertCustomTheme(copy);
    loadExistingTheme(saved);
    showToast(t('themeModal.toast.duplicated', { name: saved.name }));
  };

  const handleExportSingle = () => {
    const payload: MindMapTheme = {
      ...draftTheme,
      name: themeName.trim() || draftTheme.name,
      sourcePalette: paletteColors,
      isCustom: true,
    };
    const filename = `jotbrink-theme-${slugifyThemeName(payload.name)}.json`;
    downloadTextFile(
      exportThemesToJson([payload]),
      filename,
      'application/json;charset=utf-8'
    );
    showToast(t('themeModal.toast.exportedSingle', { filename }));
  };

  const handleExportAll = () => {
    if (customThemes.length === 0) {
      handleExportSingle();
      return;
    }
    downloadTextFile(
      exportThemesToJson(customThemes),
      'jotbrink-custom-themes.json',
      'application/json;charset=utf-8'
    );
    showToast(t('themeModal.toast.exportedAll', { count: customThemes.length }));
  };

  const handleCopyJson = async () => {
    const payload: MindMapTheme = {
      ...draftTheme,
      name: themeName.trim() || draftTheme.name,
      sourcePalette: paletteColors,
      isCustom: true,
    };
    try {
      await navigator.clipboard.writeText(exportThemesToJson([payload]));
      showToast(t('themeModal.toast.copiedJson'));
    } catch {
      showToast(t('themeModal.toast.copyJsonFailed'));
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { themes: parsedThemes, warnings } = parseImportedThemesJson(text, locale);
      if (parsedThemes.length === 0) {
        showToast(warnings[0] || t('themeModal.toast.importInvalid'));
        return;
      }
      const saved = importCustomThemes(parsedThemes);
      if (saved.length > 0) {
        loadExistingTheme(saved[0]);
        showToast(
          saved.length === 1
            ? t('themeModal.toast.importedOne', { name: saved[0].name })
            : t('themeModal.toast.importedMany', { count: saved.length })
        );
      }
    } catch {
      showToast(t('themeModal.toast.importReadFailed'));
    } finally {
      e.target.value = '';
    }
  };

  const previewBranches = [
    {
      side: 'left' as const,
      label: t('themeModal.preview.node1'),
      sub: t('themeModal.preview.node1Sub'),
      y: 38,
      idx: 0,
      selected: false,
    },
    {
      side: 'left' as const,
      label: t('themeModal.preview.node2'),
      sub: t('themeModal.preview.node2Sub'),
      y: 112,
      idx: 1,
      selected: true,
    },
    {
      side: 'left' as const,
      label: t('themeModal.preview.node3'),
      sub: t('themeModal.preview.node3Sub'),
      y: 186,
      idx: 2,
      selected: false,
    },
    {
      side: 'right' as const,
      label: t('themeModal.preview.node4'),
      sub: t('themeModal.preview.node4Sub'),
      y: 38,
      idx: 3,
      selected: false,
    },
    {
      side: 'right' as const,
      label: t('themeModal.preview.node5'),
      sub: t('themeModal.preview.node5Sub'),
      y: 112,
      idx: 4,
      selected: false,
    },
    {
      side: 'right' as const,
      label: t('themeModal.preview.node6'),
      sub: t('themeModal.preview.node6Sub'),
      y: 186,
      idx: 5,
      selected: false,
    },
  ];

  const getBranchColor = (idx: number) =>
    draftTheme.branchColors[idx % Math.max(1, draftTheme.branchColors.length)] ?? '#4F46E5';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      data-custom-theme-modal
    >
      <div
        className={`fixed inset-0 transition ${
          liveCanvasPreview ? 'bg-slate-950/28 backdrop-blur-[1px]' : 'bg-slate-950/50 backdrop-blur-xs'
        }`}
        onClick={() => {
          setPreviewTheme(null);
          onClose();
        }}
      />

      <div
        className={`relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${panelCls}`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/20 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-rose-500 text-white shadow-sm">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">{t('themeModal.title')}</h2>
              <p className="text-[11px] opacity-65">{t('themeModal.subtitle')}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-custom-theme-import-btn
              onClick={() => importInputRef.current?.click()}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t('themeModal.importBtn')}</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.txt,application/json,text/plain"
              onChange={handleImportFile}
              className="hidden"
            />
            {customThemes.length > 0 && (
              <button
                type="button"
                onClick={handleExportAll}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t('themeModal.exportAllBtn', { count: customThemes.length })}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPreviewTheme(null);
                onClose();
              }}
              className={`rounded-lg p-1.5 transition ${
                isDarkUi ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
              }`}
              title={t('themeModal.closeTooltip')}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Saved Custom Themes Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-400/15 px-5 py-2.5 text-xs">
          <button
            type="button"
            data-custom-theme-new-btn
            onClick={() =>
              startNewTheme(DEFAULT_PALETTE, t('themeModal.newThemeDefaultName'), false)
            }
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
              editingId === null
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                : subtleBtnCls
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('themeModal.newThemeBtn')}</span>
          </button>

          {customThemes.length > 0 ? (
            <div className="flex flex-1 flex-wrap items-center gap-1.5">
              <span className="ml-1 text-[11px] font-medium opacity-55">
                {t('themeModal.savedLabel', { count: customThemes.length })}
              </span>
              {customThemes.map((ct) => {
                const isEditingThis = editingId === ct.id;
                const isAppliedOnSheet = activeSheet.themeId === ct.id;
                return (
                  <div
                    key={ct.id}
                    data-saved-custom-theme={ct.id}
                    className={`group flex items-center gap-1.5 rounded-lg border px-2 py-1 transition ${
                      isEditingThis
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500'
                        : subtleBtnCls
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadExistingTheme(ct)}
                      className="flex items-center gap-1.5 font-medium"
                      title={t('themeModal.loadThemeTooltip')}
                    >
                      <span className="flex -space-x-1">
                        {[ct.rootBg, ...ct.branchColors.slice(0, 3)].map((hex, i) => (
                          <span
                            key={`${ct.id}-${i}`}
                            className="h-3 w-3 rounded-full border border-white/70"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span className="max-w-[120px] truncate">{ct.name}</span>
                      {isAppliedOnSheet && (
                        <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-bold text-emerald-500">
                          {t('themeModal.activeBadge')}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateSaved(ct)}
                      title={t('themeModal.duplicateTooltip')}
                      className="rounded p-0.5 opacity-50 transition hover:bg-slate-500/20 hover:opacity-100"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      data-delete-custom-theme={ct.id}
                      onClick={() => handleDeleteSaved(ct)}
                      title={t('themeModal.deleteTooltip')}
                      className="rounded p-0.5 text-rose-500 opacity-55 transition hover:bg-rose-500/15 hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <span className="text-[11px] opacity-55">{t('themeModal.emptySavedHint')}</span>
          )}
        </div>

        {/* Main 2-Column Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Left Column: Palette Input, Swatches & Fine-Tuning */}
          <div className="space-y-4 lg:col-span-7">
            {/* Name & Base Mode */}
            <section className={`rounded-xl border p-3.5 ${cardCls}`}>
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label className="mb-1 block text-xs font-bold">
                    {t('themeModal.nameLabel')}
                  </label>
                  <input
                    type="text"
                    data-custom-theme-name-input
                    value={themeName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setThemeName(val);
                      setDraftTheme((prev) => ({ ...prev, name: val }));
                    }}
                    placeholder={t('themeModal.namePlaceholder')}
                    className={`w-full rounded-lg border px-3 py-1.5 text-xs font-medium outline-none ${inputCls}`}
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs font-bold">
                    {t('themeModal.baseModeLabel')}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-custom-theme-mode="light"
                      onClick={() => handleToggleBaseMode(false)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        !isDarkBase
                          ? 'border-amber-500 bg-amber-500/15 text-amber-600'
                          : subtleBtnCls
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" />
                      <span>{t('themeModal.baseLight')}</span>
                    </button>
                    <button
                      type="button"
                      data-custom-theme-mode="dark"
                      onClick={() => handleToggleBaseMode(true)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        isDarkBase
                          ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400'
                          : subtleBtnCls
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      <span>{t('themeModal.baseDark')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Paste Palette / Coolors URL */}
            <section className={`space-y-3 rounded-xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Wand2 className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('themeModal.pasteHeading')}</span>
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium">
                  <input
                    type="checkbox"
                    checked={protectContrast}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setProtectContrast(next);
                      recomputeFromPalette(paletteColors, isDarkBase, themeName, anchorIndex, next);
                    }}
                    className="h-3.5 w-3.5 accent-indigo-600"
                  />
                  <span>{t('themeModal.wcagAuto')}</span>
                </label>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  data-custom-theme-palette-input
                  value={paletteInput}
                  onChange={(e) => setPaletteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleParsePaletteText();
                    }
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text/plain');
                    const parsed = parsePaletteInput(pasted);
                    if (parsed.length >= 2) {
                      e.preventDefault();
                      setPaletteInput(pasted.trim());
                      handleParsePaletteText(pasted);
                    }
                  }}
                  placeholder={t('themeModal.palettePlaceholder')}
                  className={`flex-1 rounded-lg border px-3 py-1.5 font-mono text-xs outline-none ${inputCls}`}
                />
                <button
                  type="button"
                  data-custom-theme-parse-btn
                  onClick={() => handleParsePaletteText()}
                  title={t('themeModal.parseBtnTooltip')}
                  className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition ${
                    actionPulse
                      ? 'bg-emerald-600 scale-[0.98]'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {actionPulse ? <Check className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                  <span>
                    {actionPulse ? t('themeModal.parseBtnUpdated') : t('themeModal.parseBtnLabel')}
                  </span>
                </button>
              </div>

              {parseFeedback && (
                <div
                  data-custom-theme-feedback
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-500"
                >
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span>{parseFeedback}</span>
                </div>
              )}

              {/* Interactive Swatches */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold opacity-70">
                    {t('themeModal.swatchBarPrefix')}
                    <span className="font-bold text-indigo-500">
                      {activeVariantPreset.label} {variantIndex + 1}/{variantPresets.length}
                    </span>
                    {t('themeModal.swatchBarSuffix')}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-custom-theme-shuffle-variant
                      onClick={handleCycleVariant}
                      title={t('themeModal.cycleVariantTooltip')}
                      className="flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-semibold text-indigo-500 transition hover:bg-indigo-500/20"
                    >
                      <Dices className="h-3 w-3" />
                      <span>{t('themeModal.cycleVariantBtn')}</span>
                    </button>
                    <button
                      type="button"
                      data-custom-theme-rotate-btn
                      onClick={handleRotateAnchor}
                      disabled={paletteColors.length <= 1}
                      title={t('themeModal.rotateAnchorTooltip')}
                      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition disabled:opacity-40 ${subtleBtnCls}`}
                    >
                      <Shuffle className="h-3 w-3" />
                      <span>{t('themeModal.rotateAnchorBtn')}</span>
                    </button>
                    {hasManualTokenEdits && (
                      <button
                        type="button"
                        data-custom-theme-reset-manual
                        onClick={() => {
                          recomputeFromPalette(
                            paletteColors,
                            isDarkBase,
                            themeName,
                            anchorIndex,
                            protectContrast,
                            activeVariantPreset.id
                          );
                          setParseFeedback(t('themeModal.feedback.manualReset'));
                          triggerPulse();
                        }}
                        title={t('themeModal.resetManualTooltip')}
                        className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-600 transition hover:bg-amber-500/20"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>{t('themeModal.resetManualBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {paletteColors.map((hex, idx) => (
                    <div
                      key={`${idx}-${hex}`}
                      className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-1 ${
                        isDarkUi ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <label className="relative flex h-6 w-6 cursor-pointer overflow-hidden rounded-md border border-slate-500/25 shadow-2xs">
                        <input
                          type="color"
                          value={hex}
                          onChange={(e) => handleUpdateSwatch(idx, e.target.value)}
                          className="absolute -inset-2 h-10 w-10 cursor-pointer border-0 bg-transparent p-0"
                        />
                      </label>
                      <span className="font-mono text-[11px] font-semibold">{hex}</span>
                      {paletteColors.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSwatch(idx)}
                          title={t('themeModal.removeSwatchTooltip')}
                          className="rounded p-0.5 opacity-50 hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                  {paletteColors.length < 10 && (
                    <button
                      type="button"
                      onClick={handleAddSwatch}
                      className={`flex h-8 items-center gap-1 rounded-lg border border-dashed px-2.5 text-[11px] font-semibold opacity-75 transition hover:opacity-100 ${subtleBtnCls}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t('themeModal.addSwatchBtn')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Curated Starter Palettes */}
              <div className="border-t border-slate-400/15 pt-2.5">
                <div className="mb-1.5 text-[11px] font-semibold opacity-65">
                  {t('themeModal.curatedHeading')}
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {curatedPalettes.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      data-preset-palette={preset.id}
                      title={preset.description}
                      onClick={() => {
                        const nextDark = preset.recommendedDark ?? isDarkBase;
                        setThemeName(preset.label);
                        setIsDarkBase(nextDark);
                        setPaletteColors(preset.colors);
                        setPaletteInput(preset.colors.join(', '));
                        setAnchorIndex(undefined);
                        setParseFeedback(
                          t('themeModal.feedback.presetApplied', { name: preset.label })
                        );
                        recomputeFromPalette(
                          preset.colors,
                          nextDark,
                          preset.label,
                          undefined,
                          protectContrast
                        );
                      }}
                      className={`flex flex-col gap-1 rounded-lg border px-2.5 py-1.5 text-left transition ${subtleBtnCls}`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="truncate">{preset.label}</span>
                        {preset.recommendedDark && (
                          <span className="text-[9px] opacity-60">🌙</span>
                        )}
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full">
                        {preset.colors.map((c) => (
                          <span
                            key={`${preset.id}-${c}`}
                            className="flex-1"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Advanced Per-Token Fine Tuning */}
            <section className={`rounded-xl border ${cardCls}`}>
              <button
                type="button"
                data-custom-theme-advanced-toggle
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold"
              >
                <span className="flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-indigo-500" />
                  <span>{t('themeModal.advancedToggle')}</span>
                </span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4 opacity-60" />
                ) : (
                  <ChevronDown className="h-4 w-4 opacity-60" />
                )}
              </button>

              {showAdvanced && (
                <div className="space-y-3 border-t border-slate-400/15 p-3.5">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        { key: 'canvasBg', label: t('themeModal.token.canvasBg') },
                        { key: 'rootBg', label: t('themeModal.token.rootBg') },
                        { key: 'rootText', label: t('themeModal.token.rootText') },
                        { key: 'rootBorder', label: t('themeModal.token.rootBorder') },
                        { key: 'nodeBg', label: t('themeModal.token.nodeBg') },
                        { key: 'nodeText', label: t('themeModal.token.nodeText') },
                        { key: 'nodeSubText', label: t('themeModal.token.nodeSubText') },
                        { key: 'nodeBorder', label: t('themeModal.token.nodeBorder') },
                        { key: 'selectionRing', label: t('themeModal.token.selectionRing') },
                        { key: 'uiAccent', label: t('themeModal.token.uiAccent') },
                        { key: 'uiSurface', label: t('themeModal.token.uiSurface') },
                        { key: 'uiSurfaceTint', label: t('themeModal.token.uiSurfaceTint') },
                      ] as const
                    ).map((field) => {
                      const rawVal = draftTheme[field.key];
                      const fallbackHex =
                        field.key === 'uiAccent'
                          ? draftTheme.selectionRing
                          : field.key === 'uiSurface'
                            ? draftTheme.isDark
                              ? '#0F172A'
                              : '#FFFFFF'
                            : field.key === 'uiSurfaceTint'
                              ? draftTheme.canvasBg
                              : '#4F46E5';
                      const currentHex =
                        normalizeHex(String(rawVal ?? '')) ?? normalizeHex(fallbackHex) ?? '#4F46E5';
                      return (
                        <div
                          key={field.key}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 ${
                            isDarkUi
                              ? 'border-slate-800 bg-slate-900'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[11px] font-semibold">
                              {field.label}
                            </div>
                            <div className="font-mono text-[10px] opacity-65">{currentHex}</div>
                          </div>
                          <label className="relative flex h-6 w-6 shrink-0 cursor-pointer overflow-hidden rounded-md border border-slate-500/30">
                            <input
                              type="color"
                              data-token-picker={field.key}
                              value={currentHex}
                              onChange={(e) => handlePatchToken(field.key, e.target.value.toUpperCase())}
                              className="absolute -inset-2 h-10 w-10 cursor-pointer border-0 p-0"
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>

                  {/* Branch Colors Array Editor */}
                  <div className="border-t border-slate-400/15 pt-2.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-bold">
                        {t('themeModal.branchPaletteHeading')}
                      </span>
                      {draftTheme.branchColors.length < 10 && (
                        <button
                          type="button"
                          onClick={handleAddBranchColor}
                          className="text-[11px] font-semibold text-indigo-500 hover:underline"
                        >
                          {t('themeModal.addBranchColor')}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {draftTheme.branchColors.map((hex, i) => (
                        <div
                          key={`branch-${i}`}
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 ${
                            isDarkUi
                              ? 'border-slate-800 bg-slate-900'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <span className="text-[10px] font-bold opacity-55">#{i + 1}</span>
                          <label className="relative flex h-5 w-5 cursor-pointer overflow-hidden rounded-full border border-slate-500/25">
                            <input
                              type="color"
                              value={normalizeHex(hex) ?? '#4F46E5'}
                              onChange={(e) => handleUpdateBranchColor(i, e.target.value)}
                              className="absolute -inset-2 h-9 w-9 cursor-pointer border-0 p-0"
                            />
                          </label>
                          <span className="font-mono text-[10px]">{hex}</span>
                          {draftTheme.branchColors.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveBranchColor(i)}
                              className="opacity-45 hover:text-rose-500 hover:opacity-100"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Live Mini Mind Map Preview & WCAG Report */}
          <div className="space-y-3.5 lg:col-span-5">
            {/* Live Preview Header */}
            <section className={`overflow-hidden rounded-xl border ${cardCls}`}>
              <div className="flex items-center justify-between border-b border-slate-400/15 px-3.5 py-2">
                <span className="text-xs font-bold">{t('themeModal.livePreviewTitle')}</span>
                <button
                  type="button"
                  data-custom-theme-live-preview-toggle
                  onClick={() => setLiveCanvasPreview((v) => !v)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    liveCanvasPreview
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-slate-500/15 opacity-70'
                  }`}
                >
                  {liveCanvasPreview ? (
                    <Eye className="h-3 w-3" />
                  ) : (
                    <EyeOff className="h-3 w-3" />
                  )}
                  <span>
                    {liveCanvasPreview
                      ? t('themeModal.livePreviewBgOn')
                      : t('themeModal.livePreviewMiniOnly')}
                  </span>
                </button>
              </div>

              {/* Embedded Interactive Mini Mind Map */}
              <div
                data-custom-theme-preview-canvas
                className="relative h-[238px] w-full overflow-hidden select-none"
                style={{
                  backgroundColor: draftTheme.canvasBg,
                  backgroundImage: `radial-gradient(${draftTheme.canvasDotColor} 1.25px, transparent 1.25px)`,
                  backgroundSize: '18px 18px',
                }}
              >
                {/* SVG Branches */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 380 238"
                  preserveAspectRatio="xMidYMid meet"
                >
                  {previewBranches.map((b) => {
                    const color = getBranchColor(b.idx);
                    const startX = b.side === 'left' ? 150 : 230;
                    const startY = 119;
                    const endX = b.side === 'left' ? 105 : 275;
                    const endY = b.y + 18;
                    const ctrlX1 = b.side === 'left' ? 128 : 252;
                    const ctrlX2 = b.side === 'left' ? 124 : 256;
                    return (
                      <path
                        key={b.idx}
                        d={`M ${startX} ${startY} C ${ctrlX1} ${startY}, ${ctrlX2} ${endY}, ${endX} ${endY}`}
                        fill="none"
                        stroke={color}
                        strokeWidth={2.8}
                        strokeLinecap="round"
                        opacity={0.92}
                      />
                    );
                  })}
                </svg>

                {/* Center Root Topic */}
                <div
                  className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 px-3.5 py-2 text-center shadow-md"
                  style={{
                    backgroundColor: draftTheme.rootBg,
                    color: draftTheme.rootText,
                    borderColor: draftTheme.rootBorder,
                  }}
                >
                  <div className="max-w-[102px] truncate text-xs font-bold leading-tight">
                    {themeName.trim() || t('themeModal.preview.rootFallback')}
                  </div>
                  <div className="mt-0.5 text-[9px] opacity-75">
                    {isDarkBase
                      ? t('themeModal.preview.darkTheme')
                      : t('themeModal.preview.lightTheme')}
                  </div>
                </div>

                {/* 6 Surrounding Branch Cards */}
                {previewBranches.map((b) => {
                  const branchColor = getBranchColor(b.idx);
                  return (
                    <div
                      key={b.idx}
                      className={`absolute z-10 rounded-lg border px-2 py-1 text-left ${
                        b.side === 'left' ? 'left-3' : 'right-3'
                      }`}
                      style={{
                        top: b.y,
                        width: 96,
                        backgroundColor: draftTheme.nodeBg,
                        borderColor: b.selected ? draftTheme.selectionRing : branchColor,
                        borderWidth: b.selected ? 1.5 : 1.5,
                        boxShadow: b.selected
                          ? `0 0 0 2px ${draftTheme.isDark ? '#0B1120' : '#FFFFFF'}, 0 0 0 4.5px ${draftTheme.selectionRing}, 0 8px 18px -4px ${draftTheme.selectionRing}59`
                          : draftTheme.isDark
                            ? '0 3px 10px -3px rgba(0,0,0,0.45)'
                            : '0 2px 8px -3px rgba(15,23,42,0.09)',
                      }}
                    >
                      {b.selected && (
                        <>
                          <span
                            style={{ borderColor: draftTheme.selectionRing }}
                            className="absolute -left-1 -top-1 h-2 w-2 rounded-full border-2 bg-white"
                          />
                          <span
                            style={{ borderColor: draftTheme.selectionRing }}
                            className="absolute -right-1 -top-1 h-2 w-2 rounded-full border-2 bg-white"
                          />
                          <span
                            style={{ borderColor: draftTheme.selectionRing }}
                            className="absolute -bottom-1 -left-1 h-2 w-2 rounded-full border-2 bg-white"
                          />
                          <span
                            style={{ borderColor: draftTheme.selectionRing }}
                            className="absolute -bottom-1 -right-1 h-2 w-2 rounded-full border-2 bg-white"
                          />
                        </>
                      )}
                      <div
                        className="truncate text-[11px] font-semibold leading-tight"
                        style={{ color: draftTheme.nodeText }}
                      >
                        {b.label}
                      </div>
                      <div
                        className="mt-0.5 truncate text-[9px]"
                        style={{ color: draftTheme.nodeSubText }}
                      >
                        {b.sub}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Branch Color Bar */}
              <div className="flex items-center justify-between gap-2 border-t border-slate-400/15 px-3.5 py-2">
                <span className="text-[11px] font-medium opacity-70">
                  {t('themeModal.branchBarLabel', { count: draftTheme.branchColors.length })}
                </span>
                <div className="flex items-center gap-1">
                  {draftTheme.branchColors.map((c, idx) => (
                    <span
                      key={`bar-${idx}-${c}`}
                      title={t('themeModal.branchBarTooltip', { index: idx + 1, color: c })}
                      className="h-4 w-4 rounded-full border border-white/60 shadow-2xs"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* WCAG 2.1 Contrast Protection Dashboard */}
            <section className={`rounded-xl border p-3.5 ${cardCls}`} data-wcag-report>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  {contrastReport.overallPass ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-500" />
                  )}
                  <span>{t('themeModal.wcagTitle')}</span>
                </div>
                {contrastReport.overallPass ? (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                    {t('themeModal.wcagPass')}
                  </span>
                ) : (
                  <button
                    type="button"
                    data-wcag-repair-btn
                    onClick={() => {
                      setDraftTheme((prev) => repairThemeContrast(prev));
                      showToast(t('themeModal.toast.contrastRepaired'));
                    }}
                    className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-bold text-white transition hover:bg-amber-600"
                  >
                    {t('themeModal.wcagRepairBtn')}
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {contrastReport.items.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between text-[11px]"
                  >
                    <span className="opacity-80">{item.label}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold">
                        {item.ratio.toFixed(1)}:1
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                          item.grade === 'AAA'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : item.grade === 'AA'
                              ? 'bg-indigo-500/15 text-indigo-500'
                              : 'bg-amber-500/20 text-amber-600'
                        }`}
                      >
                        {item.grade === 'LOW' ? t('themeModal.wcagLow') : item.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Persistent Storage Info */}
            <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${cardCls}`}>
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {t('themeModal.storageTitle', {
                    status: diskSynced
                      ? t('themeModal.storageDisk')
                      : t('themeModal.storageCache'),
                  })}
                </div>
                <div className="truncate font-mono text-[10px] opacity-65">
                  {configFilePath || '~/.jotbrink/settings.json'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/20 px-5 py-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-custom-theme-export-single
              onClick={handleExportSingle}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('themeModal.exportSingleBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{t('themeModal.copyJsonBtn')}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPreviewTheme(null);
                onClose();
              }}
              className={`rounded-xl border px-4 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              data-custom-theme-save-only
              onClick={() => handleSaveTheme(false)}
              className={`rounded-xl border px-4 py-1.5 text-xs font-semibold transition ${subtleBtnCls}`}
            >
              {t('themeModal.saveOnlyBtn')}
            </button>
            <button
              type="button"
              data-custom-theme-save-apply
              onClick={() => handleSaveTheme(true)}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t('themeModal.saveApplyBtn')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
