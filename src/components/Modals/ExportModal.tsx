import React, { useState } from 'react';
import {
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import { computeSheetLayout } from '../../core/layout/mindMapLayout';
import type { MindMapTheme } from '../../core/themes';
import { getActiveSheet } from '../../core/treeOps';
import type { LayoutResult } from '../../core/types';
import { exportSvgToPdfPrint } from '../../io/exportPdf';
import { exportSvgToPng } from '../../io/exportPng';
import { downloadTextFile, generateSvgString } from '../../io/exportSvg';
import { exportWorkbookToJson } from '../../io/jsonCodec';
import { downloadSheetAsMarkdown } from '../../io/markdownCodec';
import { downloadSheetAsOpml } from '../../io/opmlCodec';
import { downloadWorkbookAsXmind } from '../../io/xmindCodec';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface ExportModalProps {
  open: boolean;
  theme: MindMapTheme;
  getLayout: () => LayoutResult | null;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, theme, getLayout, onClose }) => {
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
    showToast('已匯出向量 SVG 檔案');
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
      showToast(`已匯出 ${pngScale}x 高解析 PNG 圖片`);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '匯出 PNG 失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMarkdown = () => {
    downloadSheetAsMarkdown(workbook.name, sheet);
    showToast('已匯出 Markdown 大綱檔（保留超連結、任務與備註）');
    onClose();
  };

  const handleExportXmind = async () => {
    setBusy(true);
    try {
      await downloadWorkbookAsXmind(workbook);
      showToast('已匯出原生 .xmind 檔案（含多畫布、外框、概要、關聯線與縮圖）');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '匯出 .xmind 失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleExportOpml = () => {
    downloadSheetAsOpml(workbook.name, sheet);
    showToast('已匯出 OPML 2.0 大綱檔案');
    onClose();
  };

  const handleExportPdf = () => {
    try {
      const layout = resolveLayout();
      const svg = generateSvgString(sheet, layout, theme, workbook.linkSettings, globalSettings, {
        transparentBg: false,
      });
      exportSvgToPdfPrint(svg, workbook.name);
      showToast('已開啟向量 PDF 列印預覽，請選擇「另存為 PDF」');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '開啟 PDF 列印失敗');
    }
  };

  const handleExportJson = () => {
    exportWorkbookToJson(workbook);
    showToast('已匯出完整 JSON 備份（含縮圖快取與本檔設定）');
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
            <span>匯出心智圖</span>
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
            <span className="font-medium">透明背景（適用於 PNG / SVG）</span>
            <input
              type="checkbox"
              checked={transparentBg}
              onChange={(e) => setTransparentBg(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          <div className="flex items-center justify-between">
            <span className="font-medium">PNG 解析倍率</span>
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
                  {s}x 高畫質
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
              <div className="text-sm font-semibold">匯出原廠相容 .xmind 檔案</div>
              <div className="text-[11px] text-white/85">完整封裝多畫布、外框、概要、關聯線與縮圖，可直接以 XMind 開啟</div>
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
                <div className="text-sm font-semibold">匯出 PNG 圖片 ({pngScale}x)</div>
                <div className="text-[11px] text-indigo-100">內嵌本地快取縮圖，分享簡報清晰零破圖</div>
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
              <div className="text-sm font-semibold">匯出 SVG 向量圖</div>
              <div className="text-[11px] opacity-65">無限放大不失真，含外框、概要與關聯線</div>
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
              <div className="text-sm font-semibold">匯出／列印向量 PDF</div>
              <div className="text-[11px] opacity-65">橫向全幅向量輸出，文字可選取不失真</div>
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
              <div className="text-sm font-semibold">匯出 Markdown 大綱 (.md)</div>
              <div className="text-[11px] opacity-65">保留超連結標題、任務核取方塊、#標籤與備註</div>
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
              <div className="text-sm font-semibold">匯出 OPML 2.0 大綱 (.opml)</div>
              <div className="text-[11px] opacity-65">標準大綱交換格式，相容 OmniOutliner / WorkFlowy / XMind</div>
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
              <div className="text-sm font-semibold">匯出 JSON 專案備份 (.jotbrink.json)</div>
              <div className="text-[11px] opacity-65">完整保存樹狀資料、單檔連結設定與已快取縮圖</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
