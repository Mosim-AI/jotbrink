import React, { useEffect, useState } from 'react';
import { Minimize2, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { MindMapTheme } from '../../core/themes';
import type { Sheet } from '../../core/types';
import { useI18n } from '../../i18n';

interface ZenOverlayProps {
  sheet: Sheet;
  theme: MindMapTheme;
  onExit: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const ZenOverlay: React.FC<ZenOverlayProps> = ({ sheet, theme, onExit }) => {
  const { t } = useI18n();
  const [mode, setMode] = useState<'elapsed' | 'pomodoro'>('elapsed');
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setSeconds((prev) => {
        if (mode === 'pomodoro') {
          if (prev <= 1) {
            setRunning(false);
            return 0;
          }
          return prev - 1;
        }
        return prev + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, mode]);

  const topicList = Object.values(sheet.topics);
  const topicCount = topicList.length;
  const charCount = topicList.reduce((acc, item) => acc + (item.title?.length ?? 0), 0);

  const switchTimerMode = () => {
    if (mode === 'elapsed') {
      setMode('pomodoro');
      setSeconds(25 * 60);
      setRunning(true);
    } else {
      setMode('elapsed');
      setSeconds(0);
      setRunning(true);
    }
  };

  return (
    <div
      className={`fixed right-5 top-4 z-50 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-xs shadow-xl backdrop-blur-md ${
        theme.isDark
          ? 'border-slate-700/80 bg-slate-900/90 text-slate-200'
          : 'border-slate-200/90 bg-white/90 text-slate-700'
      }`}
    >
      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-500">
        {t('toolbar.zen.badge')}
      </span>

      <button
        type="button"
        onClick={switchTimerMode}
        title={t('toolbar.zen.switchTimerTitle')}
        className="flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono font-semibold hover:bg-slate-500/15"
      >
        <Timer className="h-3.5 w-3.5 text-indigo-500" />
        <span>{formatClock(seconds)}</span>
      </button>

      <button
        type="button"
        onClick={() => setRunning((r) => !r)}
        title={running ? t('toolbar.zen.pauseTitle') : t('toolbar.zen.resumeTitle')}
        className="rounded p-1 hover:bg-slate-500/15"
      >
        {running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
      </button>

      <button
        type="button"
        onClick={() => setSeconds(mode === 'pomodoro' ? 25 * 60 : 0)}
        title={t('toolbar.zen.resetTitle')}
        className="rounded p-1 hover:bg-slate-500/15"
      >
        <RotateCcw className="h-3 w-3" />
      </button>

      <div className="h-4 w-px bg-slate-400/25" />

      <span className="opacity-70">
        {t('toolbar.zen.stats', { topics: topicCount, chars: charCount })}
      </span>

      <div className="h-4 w-px bg-slate-400/25" />

      <button
        type="button"
        onClick={onExit}
        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white transition hover:bg-indigo-500"
      >
        <Minimize2 className="h-3.5 w-3.5" />
        <span>{t('toolbar.zen.exit')}</span>
      </button>
    </div>
  );
};
