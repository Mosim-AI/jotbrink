import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Download,
  Globe,
  PenTool,
  Radio,
  Shield,
  Smartphone,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { COLLAB_USER_COLORS } from '../../core/inkStrokes';
import { usePwaStore } from '../../core/pwaSupport';
import type { MindMapTheme } from '../../core/themes';
import { resolveLocalCollabIdentity, usePresenceStore } from '../../store/usePresenceStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useWorkbookStore } from '../../store/useWorkbookStore';

interface CollabModalProps {
  open: boolean;
  theme: MindMapTheme;
  onClose: () => void;
}

interface CollabNetworkInfo {
  lanUrls: string[];
  tailscaleUrls: string[];
  localUrl: string;
  port: string;
  cloudflaredCommand: string;
  activeWsPeers: number;
}

export const CollabModal: React.FC<CollabModalProps> = ({ open, theme, onClose }) => {
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const clientId = useWorkbookStore((s) => s.collabClientId);
  const workbook = useWorkbookStore((s) => s.workbook);
  const collabStatus = useWorkbookStore((s) => s.collabStatus);
  const showToast = useWorkbookStore((s) => s.showToast);

  const wsConnected = usePresenceStore((s) => s.wsConnected);
  const peersMap = usePresenceStore((s) => s.peers);
  const canInstallPwa = usePwaStore((s) => s.canInstall);
  const isStandalonePwa = usePwaStore((s) => s.isStandalone);
  const promptInstallPwa = usePwaStore((s) => s.promptInstall);

  const identity = resolveLocalCollabIdentity(clientId, settings);
  const [nameDraft, setNameDraft] = useState(identity.name);
  const [networkInfo, setNetworkInfo] = useState<CollabNetworkInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNameDraft(resolveLocalCollabIdentity(clientId, settings).name);
    void fetch('/api/collab/network')
      .then((res) => (res.ok ? (res.json() as Promise<CollabNetworkInfo>) : null))
      .then((info) => {
        if (info) setNetworkInfo(info);
      })
      .catch(() => {});
  }, [open, clientId, settings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isDark = theme.isDark;
  const panelCls = isDark
    ? 'border-slate-700 mf-surface text-slate-100'
    : 'border-slate-200 mf-surface text-slate-800';
  const cardCls = isDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/85 bg-slate-50/75';
  const inputCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100 focus:border-indigo-400'
    : 'border-slate-300 bg-white text-slate-800 focus:border-indigo-500';

  const remotePeers = Object.values(peersMap).filter((p) => p.workbookId === workbook.id);

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast(`已複製 ${label}`);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      showToast('無法寫入剪貼簿，請手動反白複製');
    }
  };

  const commitName = () => {
    const clean = nameDraft.trim().slice(0, 28);
    if (!clean) return;
    updateSettings({ collabUserName: clean });
    showToast(`已更新協作暱稱：「${clean}」`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-collab-modal>
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs" onClick={onClose} />

      <div
        className={`relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${panelCls}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-400/20 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-indigo-600 text-white shadow-sm">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">多人即時協作與線上分享</h2>
              <p className="text-xs opacity-65">
                Figma 風格浮動箭頭指標、節點編輯鎖、腦暴畫筆即時同步與免月費穿透分享
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-lg p-1.5 transition ${
              isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Section 1: Personal Presence Identity */}
          <section className={`rounded-xl border p-4 ${cardCls}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold">個人協作暱稱與代表色（永久存於 settings.json）</span>
              {/* Live Cursor Preview */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] opacity-60">他人畫面預覽：</span>
                <span
                  style={{ backgroundColor: identity.color }}
                  className="inline-flex items-center gap-1 rounded-full border border-white/80 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-sm"
                >
                  <span>▸</span>
                  <span>{nameDraft.trim() || identity.name}</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                data-collab-name-input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitName();
                  }
                }}
                placeholder="輸入您的暱稱（例如：小王、設計主筆）"
                className={`min-w-[180px] flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium outline-none ${inputCls}`}
              />
              <div className="flex items-center gap-1.5">
                {COLLAB_USER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    data-collab-color-swatch={hex}
                    onClick={() => updateSettings({ collabUserColor: hex })}
                    style={{ backgroundColor: hex }}
                    className={`h-6 w-6 rounded-full border border-white/70 shadow-2xs transition hover:scale-110 ${
                      identity.color.toUpperCase() === hex.toUpperCase()
                        ? 'ring-2 ring-indigo-500 ring-offset-2'
                        : ''
                    }`}
                    title={`切換代表色 ${hex}`}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Section 2: Active Peers & Realtime Connection Status */}
          <section className={`rounded-xl border p-4 ${cardCls}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Radio
                  className={`h-4 w-4 ${wsConnected ? 'text-emerald-500' : 'text-amber-500'}`}
                />
                <span>目前同檔在線成員：「{workbook.name}」</span>
              </div>
              <span
                data-collab-ws-badge
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  wsConnected
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-amber-500/15 text-amber-500'
                }`}
              >
                {wsConnected
                  ? `WebSocket 雙向即時已連線 · Rev #${workbook.revision ?? 0}`
                  : collabStatus.connected
                    ? `HTTP/SSE + 同機多分頁同步中`
                    : '離線本機模式'}
              </span>
            </div>

            <div className="space-y-1.5">
              {/* Self Row */}
              <div
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                  isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: identity.color }}
                  />
                  <span className="font-semibold">{identity.name}</span>
                  <span className="rounded bg-indigo-500/15 px-1.5 py-0.2 text-[10px] font-bold text-indigo-500">
                    您本人
                  </span>
                </div>
                <span className="text-[11px] opacity-65">檢視中</span>
              </div>

              {/* Remote Peers */}
              {remotePeers.map((peer) => (
                <div
                  key={peer.clientId}
                  data-collab-peer-row={peer.clientId}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: peer.color }}
                    />
                    <span className="font-semibold">{peer.name}</span>
                  </div>
                  <span className="flex items-center gap-1 text-[11px] opacity-75">
                    {peer.drawingTool ? (
                      <>
                        <PenTool className="h-3 w-3 text-rose-500" />
                        <span>畫筆塗鴉中…</span>
                      </>
                    ) : peer.editingTopicId ? (
                      <span className="font-semibold text-amber-500">編輯節點文字中…</span>
                    ) : (
                      <span>同步瀏覽畫布</span>
                    )}
                  </span>
                </div>
              ))}

              {remotePeers.length === 0 && (
                <div className="rounded-lg border border-dashed border-slate-400/25 px-3 py-2.5 text-center text-[11px] opacity-65">
                  目前僅有您一個視窗開啟此檔案；開第二個瀏覽器分頁或透過下方連結邀請夥伴進入，立刻就能看到彼此的彩色箭頭游標與即時畫筆！
                </div>
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] opacity-70">
              <Bot className="h-3.5 w-3.5 shrink-0 text-purple-500" />
              <span>
                當外部 AI Agent（Antigravity / Codex / DSH / WorkBuddy）透過 MCP 寫入節點時，畫布節點右上角也會自動浮現「🤖 Agent 寫入中…」即時存在感提示。
              </span>
            </div>
          </section>

          {/* Section 3: LAN / Tailscale / Cloudflare Quick Tunnel Sharing Guide */}
          <section className={`space-y-3 rounded-xl border p-4 ${cardCls}`}>
            <div className="flex items-center gap-2 text-xs font-bold">
              <Globe className="h-4 w-4 text-sky-500" />
              <span>內網／Tailscale／臨時外網線上協作分享指南（方案 A・零月費）</span>
            </div>

            {/* Tailscale URLs (if detected) */}
            {networkInfo && networkInfo.tailscaleUrls.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-500">
                  <Shield className="h-3.5 w-3.5" />
                  <span>已偵測到本機 Tailscale 私人加密網址（固定夥伴／手機外出推薦）</span>
                </div>
                {networkInfo.tailscaleUrls.map((url) => (
                  <div
                    key={url}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
                      isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="truncate">{url}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(url, url, 'Tailscale 網址')}
                      className="flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 font-sans text-[10px] font-semibold text-white hover:bg-emerald-500"
                    >
                      {copiedKey === url ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>複製</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Local LAN URLs */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold">
                <Wifi className="h-3.5 w-3.5 text-sky-500" />
                <span>同 Wi-Fi／區域網路共編（需啟動時監聽 0.0.0.0）</span>
              </div>
              {networkInfo && networkInfo.lanUrls.length > 0 ? (
                networkInfo.lanUrls.slice(0, 2).map((url) => (
                  <div
                    key={url}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
                      isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="truncate">{url}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(url, url, '區域網路網址')}
                      className="flex shrink-0 items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 font-sans text-[10px] font-semibold text-white hover:bg-indigo-500"
                    >
                      {copiedKey === url ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>複製</span>
                    </button>
                  </div>
                ))
              ) : (
                <div className="text-[11px] opacity-65">
                  未偵測到區域網路 IPv4，可使用下方 Cloudflare Quick Tunnel 產生加密協作連結。
                </div>
              )}
              <div className="text-[10.5px] opacity-65">
                開放內網存取啟動指令：<code className="rounded bg-slate-500/15 px-1 py-0.5 font-mono">npm run dev -- --host 0.0.0.0</code>
              </div>
            </div>

            {/* Cloudflare Quick Tunnel */}
            <div className="space-y-1.5 border-t border-slate-400/15 pt-2.5">
              <div className="text-[11px] font-bold">
                臨時找外部夥伴開會腦暴（Cloudflare Quick Tunnel，免裝客戶端、散會即關）
              </div>
              <div
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
                  isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
                }`}
              >
                <span className="truncate">
                  {networkInfo?.cloudflaredCommand || 'cloudflared tunnel --url http://127.0.0.1:5173'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      'cf-cmd',
                      networkInfo?.cloudflaredCommand ||
                        'cloudflared tunnel --url http://127.0.0.1:5173',
                      'Cloudflare Tunnel 指令'
                    )
                  }
                  className="flex shrink-0 items-center gap-1 rounded-md bg-slate-700 px-2 py-0.5 font-sans text-[10px] font-semibold text-white hover:bg-slate-600"
                >
                  {copiedKey === 'cf-cmd' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>複製指令</span>
                </button>
              </div>
              <div className="text-[10.5px] opacity-65">
                在終端執行後會產生臨時加密 <code className="font-mono">https://*.trycloudflare.com</code> 連結（自動支援 WebSocket 游標與畫筆同步），散會按 <code className="font-mono">Ctrl+C</code> 連結立刻失效。
              </div>
            </div>
          </section>

          {/* Section 4: Phase 13 Android / Foldable PWA Mobile Guide */}
          <section className={`space-y-2.5 rounded-xl border p-4 ${cardCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Smartphone className="h-4 w-4 text-indigo-500" />
                <span>行動裝置／摺疊屏 PWA 獨立 App 與外出連線</span>
              </div>
              {isStandalonePwa ? (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">
                  已以 PWA App 模式執行
                </span>
              ) : canInstallPwa ? (
                <button
                  type="button"
                  data-collab-install-pwa
                  onClick={() =>
                    void promptInstallPwa().then((res) => {
                      if (res === 'accepted') showToast('✅ 正在將 Jotbrink 安裝至主畫面！');
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>安裝為獨立 App (PWA)</span>
                </button>
              ) : null}
            </div>
            <div className="space-y-1 text-[11px] leading-relaxed opacity-75">
              <div>
                • <strong>安裝至手機桌面</strong>：在 Android Chrome 開啟上方 Tailscale／區網／Cloudflare 網址 → 右上角選單點「<strong>安裝應用程式</strong>」或「<strong>新增至主畫面</strong>」，即可享全螢幕無網址列、離線快取、單指平移與雙指縮放體驗。
              </div>
              <div>
                • <strong>裝置自適應</strong>：直屏窄螢幕（&lt; 768px）預設進入「<strong>單手行動大綱＋底部大拇指快捷列（含直接拍照貼圖）</strong>」；展開大摺疊屏或平板（≥ 768px）自動無縫切換為「<strong>完整觸控／手寫筆畫布與覆蓋式抽屜</strong>」。
              </div>
              <div>
                • <strong>24H 私人雲端（方案 B）</strong>：專案內已附 <code className="font-mono">deploy/docker-compose.yml</code> 與完整指南 <code className="font-mono">deploy/MOBILE-REMOTE-GUIDE.md</code>，可直接部署至 NAS / VPS / Zeabur。
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-400/20 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
