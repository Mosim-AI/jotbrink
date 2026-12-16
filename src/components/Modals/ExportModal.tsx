import React, { useState } from 'react';
import {
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Globe,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import {
  resolveLocalizedExtensionText,
  useExportFormatExtensions,
  type ExportFormatExtension,
} from '../../core/extensions';
import { computeSheetLayout } from '../../core/layout/mindMapLayout';
import type { MindMapTheme } from '../../core/themes';
import { getActiveSheet } from '../../core/treeOps';
import type { LayoutResult } from '../../core/types';
import { downloadSheetAsHtml } from '../../io/exportHtml';
import { exportSvgToPdfPrint } from '../../io/exportPdf';
import { exportSvgToPng } from '../../io/exportPng';
import { downloadTextFile, generateSvgString } from '../../io/exportSvg';
import { exportWorkbookToJson } from '../../io/jsonCodec';
import { downloadSheetAsMarkdown } from '../../io/markdownCodec';
import { downloadSheetAsOpml } from '../../io/opmlCodec';
import { downloadWorkbookAsXmind } from '../../io/xmindCodec';
import { useI18n } from '../../i18n';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface ExportModalProps {
  open: boolean;
  theme: MindMapTheme;
  getLayout: () => LayoutResult | null;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, theme, getLayout, onClose }) => {
  const { t, locale } = useI18n();
  const exportFormatExtensions = useExportFormatExtensions();
  const workbook = useWorkbookStore((s) => s.workbook);
  const showToast = useWorkbookStore((s) => s.showToast);
  const globalSettings = useSettingsStore((s) => s.settings);

  const [transparentBg, setTransparentBg] = useState(false);
  const [pngScale, setPngScale] = useState<2 | 3>(2);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const isDark = theme.isDark;
  const sheet = getActiveSheet(workbook);
  const safeBaseName = workbook.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'jotbrink';

  const resolveLayout = (): LayoutResult => {
    return (
      getLayout() ??
      computeSheetLayout(sheet, {}, workbook.linkSettings, globalSettings)
    );
  };

  const handleExportSvg = () => {
    const layout = resolveLayout();
    const svg = generateSvgString(sheet, layout, theme, workbook.linkSettings, globalSettings, {
      transparentBg,
    });
    downloadTextFile(svg, `${safeBaseName}.svg`, 'image/svg+xml;charset=utf-8');
    showToast(t('exportModal.toast.svg'));
    onClose();
  };

  const handleExportHtml = () => {
    const layout = resolveLayout();
    downloadSheetAsHtml(workbook.name, sheet, layout, theme, workbook.linkSettings, globalSettings);
    showToast(t('exportModal.toast.html'));
    onClose();
  };

  const handleExportPng = async () => {
    const layout = resolveLayout();
    setBusy(true);
    try {
      const svg = generateSvgString(sheet, layout, theme, workbook.linkSettings, globalSettings, {
        transparentBg,
      });
      await exportSvgToPng(svg, `${safeBaseName}@${pngScale}x.png`, pngScale);
      showToast(t('exportModal.toast.png', { scale: pngScale }));
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('exportModal.toast.pngFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleExportMarkdown = () => {
    downloadSheetAsMarkdown(workbook.name, sheet);
    showToast(t('exportModal.toast.markdown'));
    onClose();
  };

  const handleExportXmind = async () => {
    setBusy(true);
    try {
      await downloadWorkbookAsXmind(workbook);
      showToast(t('exportModal.toast.xmind'));
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('exportModal.toast.xmindFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleExportOpml = () => {
    downloadSheetAsOpml(workbook.name, sheet);
    showToast(t('exportModal.toast.opml'));
    onClose();
  };

  const handleExportPdf = () => {
    try {
      const layout = resolveLayout();
      const svg = generateSvgString(sheet, layout, theme, workbook.linkSettings, globalSettings, {
        transparentBg: false,
      });
      exportSvgToPdfPrint(svg, workbook.name);
      showToast(t('exportModal.toast.pdf'));
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('exportModal.toast.pdfFailed'));
    }
  };

  const handleExportJson = () => {
    exportWorkbookToJson(workbook);
    showToast(t('exportModal.toast.json'));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs" onClick={onClose} />

      <div
        className={`relative z-10 w-full max-w-md rounded-2xl border p-5 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <Download className="h-4 w-4 text-indigo-500" />
            <span>{t('exportModal.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-lg p-1 transition ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Options */}
        <div
          className={`mb-4 space-y-3 rounded-xl border p-3.5 text-xs ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <label className="flex cursor-pointer items-center justify-between">
            <span className="font-medium">{t('exportModal.transparentBg')}</span>
            <input
              type="checkbox"
              checked={transparentBg}
              onChange={(e) => setTransparentBg(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          <div className="flex items-center justify-between">
            <span className="font-medium">{t('exportModal.pngScale')}</span>
            <div className="flex gap-1.5">
              {([2, 3] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPngScale(s)}
                  className={`rounded-md px-2.5 py-1 font-semibold transition ${
                    pngScale === s
                      ? 'bg-indigo-600 text-white'
                      : isDark
                        ? 'bg-slate-800 hover:bg-slate-700'
                        : 'bg-white hover:bg-slate-200'
                  }`}
                >
                  {t('exportModal.pngScaleOption', { scale: s })}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Format Buttons */}
        <div className="max-h-[54vh] space-y-2 overflow-y-auto pr-0.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportXmind()}
            className="flex w-full items-center gap-3 rounded-xl bg-gradient-to-r from-rose-600 to-indigo-600 px-4 py-3 text-left text-white transition hover:opacity-95 disabled:opacity-60"
          >
            <FileArchive className="h-5 w-5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.xmind.title')}</div>
              <div className="text-[11px] text-white/85">{t('exportModal.xmind.desc')}</div>
            </div>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExportPng()}
            className="flex w-full items-center justify-between rounded-xl bg-indigo-600 px-4 py-3 text-left text-white transition hover:bg-indigo-500 disabled:opacity-60"
          >
            <div className="flex items-center gap-3">
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileImage className="h-5 w-5" />
              )}
              <div>
                <div className="text-sm font-semibold">
                  {t('exportModal.png.title', { scale: pngScale })}
                </div>
                <div className="text-[11px] text-indigo-100">{t('exportModal.png.desc')}</div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleExportSvg}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <FileCode2 className="h-5 w-5 text-emerald-500" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.svg.title')}</div>
              <div className="text-[11px] opacity-65">{t('exportModal.svg.desc')}</div>
            </div>
          </button>

          <button
            type="button"
            data-export-html-btn
            onClick={handleExportHtml}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <Globe className="h-5 w-5 text-indigo-500" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.html.title')}</div>
              <div className="text-[11px] opacity-65">{t('exportModal.html.desc')}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <Printer className="h-5 w-5 text-violet-500" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.pdf.title')}</div>
              <div className="text-[11px] opacity-65">{t('exportModal.pdf.desc')}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <FileText className="h-5 w-5 text-sky-500" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.md.title')}</div>
              <div className="text-[11px] opacity-65">{t('exportModal.md.desc')}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleExportOpml}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="h-5 w-5 text-teal-500" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.opml.title')}</div>
              <div className="text-[11px] opacity-65">{t('exportModal.opml.desc')}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <FileJson className="h-5 w-5 text-amber-500" />
            <div>
              <div className="text-sm font-semibold">{t('exportModal.json.title')}</div>
              <div className="text-[11px] opacity-65">{t('exportModal.json.desc')}</div>
            </div>
          </button>

          {exportFormatExtensions.map((ext: ExportFormatExtension) => {
            const label = resolveLocalizedExtensionText(ext.label, locale, ext.id);
            const description = resolveLocalizedExtensionText(ext.description, locale);
            const badge = resolveLocalizedExtensionText(ext.badge, locale);
            return (
              <button
                key={ext.id}
                type="button"
                disabled={busy}
                data-export-extension={ext.id}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await ext.export({
                      workbook,
                      sheet,
                      theme,
                      locale,
                      getLayout: resolveLayout,
                      closeModal: onClose,
                      showToast,
                    });
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : String(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition disabled:opacity-50 ${
                  isDark
                    ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                {ext.icon ?? <Download className="h-5 w-5 text-indigo-500" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <span>{label}</span>
                    {badge && (
                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-500">
                        {badge}
                      </span>
                    )}
                  </div>
                  {description && <div className="text-[11px] opacity-65">{description}</div>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
