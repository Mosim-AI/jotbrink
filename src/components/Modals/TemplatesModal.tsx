import React from 'react';
import { GitBranch, LayoutTemplate, ListTree, Network, Sparkles, Table2, X } from 'lucide-react';
import { getJotbrinkTemplates } from '../../core/templates';
import type { MindMapTheme } from '../../core/themes';
import { useI18n } from '../../i18n';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface TemplatesModalProps {
  open: boolean;
  theme: MindMapTheme;
  onClose: () => void;
}

export const TemplatesModal: React.FC<TemplatesModalProps> = ({ open, theme, onClose }) => {
  const { t, locale } = useI18n();
  const createWorkbookFromTemplate = useWorkbookStore((s) => s.createWorkbookFromTemplate);

  if (!open) return null;

  const isDark = theme.isDark;
  const templates = getJotbrinkTemplates(locale);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs" onClick={onClose} />

      <div
        className={`relative z-10 flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-400/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <LayoutTemplate className="h-5 w-5 text-indigo-500" />
            <div>
              <h2 className="text-base font-bold">{t('templatesModal.title')}</h2>
              <p className="text-xs opacity-65">{t('templatesModal.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 transition hover:bg-slate-500/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-3.5 overflow-y-auto p-5 sm:grid-cols-2">
          {templates.map((tpl) => {
            const StructIcon =
              tpl.structure === 'tree-table'
                ? Table2
                : tpl.structure === 'tree-chart'
                  ? ListTree
                  : tpl.structure === 'logic-right' || tpl.structure === 'logic-left'
                    ? GitBranch
                    : Network;
            const structLabel =
              tpl.structure === 'tree-table'
                ? t('structure.tree-table')
                : tpl.structure === 'tree-chart'
                  ? t('structure.tree-chart')
                  : tpl.structure === 'logic-left'
                    ? t('structure.logic-left')
                    : tpl.structure === 'logic-right'
                      ? t('structure.logic-right')
                      : t('structure.mind-map');

            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  void createWorkbookFromTemplate(tpl.id).then(() => onClose());
                }}
                className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lg ${
                  isDark
                    ? 'border-slate-800 bg-slate-950/60 hover:border-indigo-500/60'
                    : 'border-slate-200 bg-slate-50/70 hover:border-indigo-400 hover:bg-white'
                }`}
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      style={{ backgroundColor: `${tpl.accentColor}20`, color: tpl.accentColor }}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                    >
                      <StructIcon className="h-3 w-3" />
                      {structLabel}
                    </span>
                    <span className="text-[11px] font-medium opacity-55">{tpl.category}</span>
                  </div>
                  <h3 className="text-sm font-bold group-hover:text-indigo-500">{tpl.name}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed opacity-70">{tpl.description}</p>
                </div>

                <div className="mt-3 flex items-center gap-1 text-[11px] font-semibold text-indigo-500 opacity-80 group-hover:opacity-100">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t('templatesModal.useTemplate')}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
