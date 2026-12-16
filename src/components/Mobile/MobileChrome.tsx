import React, { useRef } from 'react';
import {
  Bot,
  Camera,
  Download,
  FolderOpen,
  GitBranchPlus,
  Link2,
  ListTree,
  MoreHorizontal,
  Network,
  Plus,
  Settings,
  Users,
  WifiOff,
} from 'lucide-react';
import { compressImageFileToAttachment } from '../../core/imageUtils';
import { usePwaStore } from '../../core/pwaSupport';
import type { MindMapTheme } from '../../core/themes';
import { getActiveSheet, getFallbackTopicId, hasRootTopic } from '../../core/treeOps';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

export type MobileDisplayMode = 'mobile-outliner' | 'mobile-canvas';

interface MobileTopBarProps {
  theme: MindMapTheme;
  mobileMode: MobileDisplayMode;
  onChangeMobileMode: (mode: MobileDisplayMode) => void;
  onOpenFiles: () => void;
  onOpenAgent: () => void;
  onOpenCollab: () => void;
  onOpenSettings: () => void;
}

export const MobileTopBar: React.FC<MobileTopBarProps> = ({
  theme,
  mobileMode,
  onChangeMobileMode,
  onOpenFiles,
  onOpenAgent,
  onOpenCollab,
  onOpenSettings,
}) => {
  const { t } = useI18n();
  const workbook = useWorkbookStore((s) => s.workbook);
  const showToast = useWorkbookStore((s) => s.showToast);
  const isOnline = usePwaStore((s) => s.isOnline);
  const canInstall = usePwaStore((s) => s.canInstall);
  const promptInstall = usePwaStore((s) => s.promptInstall);

  const isDark = theme.isDark;

  return (
    <header
      data-mobile-top-bar
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
      className={`z-30 flex shrink-0 items-center justify-between gap-1.5 border-b px-2.5 py-2 backdrop-blur-md ${
        isDark
          ? 'border-slate-800 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      {/* Left: Files + Workbook Name */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <button
          type="button"
          data-mobile-open-files
          onClick={onOpenFiles}
          aria-label={t('mobile.topBar.filesAria')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs active:bg-indigo-500"
        >
          <FolderOpen className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-bold leading-tight">{workbook.name}</div>
          <div className="flex items-center gap-1 text-[10px] opacity-65">
            {!isOnline ? (
              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-500">
                <WifiOff className="h-2.5 w-2.5" />
                {t('mobile.topBar.offlineCached')}
              </span>
            ) : (
              <span>
                {t('mobile.topBar.topicCount', {
                  count: Object.keys(getActiveSheet(workbook).topics).length,
                })}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Center: Outliner <-> Touch Canvas Switch */}
      <div
        className={`flex shrink-0 items-center rounded-xl p-0.5 text-[11px] font-semibold ${
          isDark ? 'bg-slate-800' : 'bg-slate-100'
        }`}
      >
        <button
          type="button"
          data-mobile-view-outliner
          onClick={() => onChangeMobileMode('mobile-outliner')}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
            mobileMode === 'mobile-outliner'
              ? isDark
                ? 'bg-slate-950 text-indigo-400 shadow-xs'
                : 'bg-white text-indigo-600 shadow-xs'
              : 'opacity-70'
          }`}
        >
          <ListTree className="h-3.5 w-3.5" />
          <span>{t('mobile.topBar.outliner')}</span>
        </button>
        <button
          type="button"
          data-mobile-view-canvas
          onClick={() => onChangeMobileMode('mobile-canvas')}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
            mobileMode === 'mobile-canvas'
              ? isDark
                ? 'bg-slate-950 text-indigo-400 shadow-xs'
                : 'bg-white text-indigo-600 shadow-xs'
              : 'opacity-70'
          }`}
        >
          <Network className="h-3.5 w-3.5" />
          <span>{t('mobile.topBar.canvas')}</span>
        </button>
      </div>

      {/* Right: Compact Utility Icons */}
      <div className="flex shrink-0 items-center gap-0.5">
        {canInstall && (
          <button
            type="button"
            data-mobile-install-pwa
            onClick={() =>
              void promptInstall().then((res) => {
                if (res === 'accepted') showToast(t('mobile.topBar.pwaInstallToast'));
              })
            }
            aria-label={t('mobile.topBar.installAria')}
            title={t('mobile.topBar.installTitle')}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500"
          >
            <Download className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          data-mobile-open-agent
          onClick={onOpenAgent}
          aria-label={t('mobile.topBar.agentAria')}
          className="flex h-8 w-8 items-center justify-center rounded-xl opacity-80 active:bg-slate-500/15"
        >
          <Bot className="h-4 w-4 text-indigo-500" />
        </button>
        <button
          type="button"
          data-mobile-open-collab
          onClick={onOpenCollab}
          aria-label={t('mobile.topBar.collabAria')}
          className="flex h-8 w-8 items-center justify-center rounded-xl opacity-80 active:bg-slate-500/15"
        >
          <Users className="h-4 w-4" />
        </button>
        <button
          type="button"
          data-mobile-open-settings
          onClick={onOpenSettings}
          aria-label={t('common.settings')}
          className="flex h-8 w-8 items-center justify-center rounded-xl opacity-80 active:bg-slate-500/15"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};

interface MobileThumbBarProps {
  theme: MindMapTheme;
  onAddChildAndEdit: () => void;
  onAddSiblingAndEdit: () => void;
  onOpenInsertLink: () => void;
  onOpenTopicSheet: () => void;
}

/**
 * 底部大拇指單手操作列（直屏手機專屬）：
 * ＋子主題 | ＋同層 | 貼連結 | 📷 拍照貼圖 | ⋯ 更多操作
 */
export const MobileThumbBar: React.FC<MobileThumbBarProps> = ({
  theme,
  onAddChildAndEdit,
  onAddSiblingAndEdit,
  onOpenInsertLink,
  onOpenTopicSheet,
}) => {
  const { t } = useI18n();
  const workbook = useWorkbookStore((s) => s.workbook);
  const selectedTopicId = useWorkbookStore((s) => s.selectedTopicId);
  const pasteImageAttachment = useWorkbookStore((s) => s.pasteImageAttachment);
  const showToast = useWorkbookStore((s) => s.showToast);

  const cameraRef = useRef<HTMLInputElement>(null);
  const sheet = getActiveSheet(workbook);
  const targetId =
    selectedTopicId && sheet.topics[selectedTopicId] ? selectedTopicId : getFallbackTopicId(sheet);
  const isRoot = !targetId || (hasRootTopic(sheet) && targetId === sheet.rootTopicId);
  const isDark = theme.isDark;

  const handlePhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const att = await compressImageFileToAttachment(file);
      pasteImageAttachment(att, targetId ?? undefined);
    } catch {
      showToast(t('mobile.thumb.photoFailedToast'));
    }
  };

  return (
    <nav
      data-mobile-thumb-bar
      style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
      className={`z-30 grid shrink-0 grid-cols-5 gap-1 border-t px-2 pt-1.5 backdrop-blur-md ${
        isDark
          ? 'border-slate-800 bg-slate-900/95 text-slate-200'
          : 'border-slate-200 bg-white/95 text-slate-700'
      }`}
    >
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handlePhotoPicked(e)}
      />

      <button
        type="button"
        data-mobile-thumb-add-child
        onClick={onAddChildAndEdit}
        className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl bg-indigo-600/12 text-[10.5px] font-semibold text-indigo-600 active:bg-indigo-600/25 dark:bg-indigo-500/20 dark:text-indigo-300"
      >
        <Plus className="h-4 w-4" />
        <span>{t('mobile.thumb.addChild')}</span>
      </button>

      <button
        type="button"
        data-mobile-thumb-add-sibling
        disabled={isRoot}
        onClick={onAddSiblingAndEdit}
        className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-semibold active:bg-slate-500/15 disabled:opacity-35"
      >
        <GitBranchPlus className="h-4 w-4 text-indigo-500" />
        <span>{t('mobile.thumb.addSibling')}</span>
      </button>

      <button
        type="button"
        data-mobile-thumb-link
        onClick={onOpenInsertLink}
        className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-semibold active:bg-slate-500/15"
      >
        <Link2 className="h-4 w-4 text-emerald-500" />
        <span>{t('mobile.thumb.link')}</span>
      </button>

      <button
        type="button"
        data-mobile-thumb-camera
        onClick={() => cameraRef.current?.click()}
        className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-semibold active:bg-slate-500/15"
      >
        <Camera className="h-4 w-4 text-indigo-500" />
        <span>{t('mobile.thumb.photo')}</span>
      </button>

      <button
        type="button"
        data-mobile-thumb-more
        onClick={onOpenTopicSheet}
        className="flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-semibold active:bg-slate-500/15"
      >
        <MoreHorizontal className="h-4 w-4" />
        <span>{t('mobile.thumb.more')}</span>
      </button>
    </nav>
  );
};
