import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  Globe,
  Laptop,
  Loader2,
  MessagesSquare,
  Pencil,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Server,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
  Trash2,
  Wifi,
  X,
} from "lucide-react";
import type {
  ConnectionsStatePayload,
  ControlledPeerDevice,
  DiscoveredSshHost,
  PairedRemoteDevice,
  PairingAccessMode,
  PairingSessionPayload,
  SshHostItem,
} from "../types";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";
import { watchPairingCountdown } from "../utils/pairingCountdown";

interface ConnectionsSettingsSectionProps {
  onOpenSshTerminal: (host: SshHostItem) => void;
  onOpenRemoteUrl: (url: string, title: string) => void;
  onShowToast?: (msg: string) => void;
}

type ConnTab = "this-mac" | "other-devices" | "ssh";

function PairingCountdown({ expiresAt, onExpire }: { expiresAt: number; onExpire: () => void }) {
  const { t } = useI18n();
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));

  useEffect(() => watchPairingCountdown(expiresAt, setSeconds, onExpire), [expiresAt, onExpire]);

  const time = [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
  return (
    <span className="settings-row-desc" style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
      {t("6 位配对码 · {time} 后自动刷新", { time })}
    </span>
  );
}

// Exact Codex 2-device illustrations (Main Empty States)
const PhoneToLaptopGlyph: React.FC = () => (
  <svg width="46" height="28" viewBox="0 0 46 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="5" width="11" height="18" rx="2.4" />
    <line x1="6.2" y1="20" x2="8.8" y2="20" />
    <circle cx="17.5" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="21" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="24.5" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <rect x="29" y="7" width="14" height="10.5" rx="1.6" />
    <path d="M27.2 20.5 H44.8" />
  </svg>
);

const LaptopToDevicesGlyph: React.FC = () => (
  <svg width="52" height="28" viewBox="0 0 52 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="7.5" width="13.5" height="9.5" rx="1.5" />
    <path d="M1 20 H17.5" />
    <circle cx="21.5" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="24.8" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="28.1" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <rect x="36" y="6" width="13" height="9.5" rx="1.5" />
    <path d="M40.5 19 H45" />
    <rect x="31.5" y="10.5" width="11.5" height="8" rx="1.4" fill="var(--bg-canvas)" />
    <path d="M30 21 H44.5" />
  </svg>
);

const LaptopToServerGlyph: React.FC = () => (
  <svg width="50" height="28" viewBox="0 0 50 28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="7.5" width="13.5" height="9.5" rx="1.5" />
    <path d="M1 20 H17.5" />
    <circle cx="21.5" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="24.8" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="28.1" cy="14" r="0.9" fill="currentColor" stroke="none" />
    <rect x="32.5" y="6.5" width="15" height="6.8" rx="1.6" />
    <rect x="32.5" y="14.7" width="15" height="6.8" rx="1.6" />
    <circle cx="35.8" cy="9.9" r="0.85" fill="currentColor" stroke="none" />
    <circle cx="35.8" cy="18.1" r="0.85" fill="currentColor" stroke="none" />
  </svg>
);

// Modal 1 Hero: Dreamy Blue Silk Backdrop + Realistic iPhone S.T.A.R.K. Mockup (Image 1)
const ConnectPhoneHeroBanner: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="conn-hero-banner">
    <button type="button" className="conn-hero-close" onClick={onClose} aria-label="Close">
      <X size={16} />
    </button>
    <div className="conn-iphone-frame">
      <div className="conn-iphone-screen">
        <div className="conn-iphone-statusbar">
          <span className="conn-iphone-time">9:41</span>
          <span className="conn-iphone-island" />
          <span className="conn-iphone-signals">
            <span className="conn-sig-bars">
              <i style={{ height: 4 }} />
              <i style={{ height: 6 }} />
              <i style={{ height: 8 }} />
            </span>
            <span className="conn-battery" />
          </span>
        </div>
        <div className="conn-iphone-nav">
          <span className="conn-iphone-circle-btn">=</span>
          <span className="conn-iphone-circle-btn">···</span>
        </div>
        <div className="conn-iphone-brand">S.T.A.R.K.</div>
        <div className="conn-iphone-sec">Projects</div>
        <div className="conn-iphone-row">
          <Folder size={10} />
          <span>stark</span>
        </div>
        <div className="conn-iphone-row">
          <Folder size={10} />
          <span>superassistant</span>
        </div>
        <div className="conn-iphone-row">
          <Folder size={10} />
          <span>grok-build</span>
        </div>
        <div className="conn-iphone-sec" style={{ marginTop: 7 }}>
          Recents
        </div>
        <div className="conn-iphone-recent">
          <span>Remote Workspace: Live Sync...</span>
          <span className="conn-iphone-spinner" />
        </div>
      </div>
    </div>
  </div>
);

// Modal 2 Hero: Dreamy Blue Silk Backdrop + MacBook Pro ••• Mac mini Hardware Graphic (Image 2)
const ControlOtherDevicesHeroBanner: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="conn-hero-banner conn-hero-banner--devices">
    <button type="button" className="conn-hero-close" onClick={onClose} aria-label="Close">
      <X size={16} />
    </button>
    <div className="conn-devices-stage">
      {/* Left: Miniature MacBook Pro running S.T.A.R.K. Desktop */}
      <div className="conn-macbook-wrap">
        <div className="conn-macbook-lid">
          <div className="conn-macbook-screen">
            <div className="conn-mb-sidebar">
              <div className="conn-mb-dots">
                <i style={{ background: "#ff5f57" }} />
                <i style={{ background: "#febc2e" }} />
                <i style={{ background: "#28c840" }} />
              </div>
              <div className="conn-mb-line short" />
              <div className="conn-mb-line" />
              <div className="conn-mb-line short" />
              <div className="conn-mb-line" />
              <div className="conn-mb-line" />
            </div>
            <div className="conn-mb-main">
              <div className="conn-mb-heading">What should we build?</div>
              <div className="conn-mb-composer">
                <span className="conn-mb-composer-bar" />
                <span className="conn-mb-composer-dot" />
              </div>
              <div className="conn-mb-list">
                <div className="conn-mb-list-row" />
                <div className="conn-mb-list-row short" />
                <div className="conn-mb-list-row" />
              </div>
            </div>
          </div>
        </div>
        <div className="conn-macbook-base">
          <div className="conn-macbook-keys" />
        </div>
      </div>

      {/* Middle: 3 glowing connection dots */}
      <div className="conn-hero-link-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      {/* Right: Sleek Aluminum Mac mini */}
      <div className="conn-macmini-box">
        <div className="conn-macmini-top">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#1c1c1e" aria-hidden="true">
            <path d="M12 3.5L14.2 9.8L20.5 12L14.2 14.2L12 20.5L9.8 14.2L3.5 12L9.8 9.8L12 3.5Z" />
          </svg>
        </div>
        <div className="conn-macmini-side" />
      </div>
    </div>
  </div>
);

function parseHostField(rawHostInput: string): {
  host: string;
  user?: string;
  port?: number;
  identityFile?: string;
  proxyJump?: string;
} {
  const cleaned = String(rawHostInput || "").trim();
  if (/^ssh\s+/i.test(cleaned)) {
    const tokens = cleaned.replace(/^ssh\s+/i, "").split(/\s+/).filter(Boolean);
    const out: { host: string; user?: string; port?: number; identityFile?: string; proxyJump?: string } = {
      host: "",
    };
    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk === "-p" && tokens[i + 1]) out.port = Number(tokens[++i]) || 22;
      else if (tk === "-i" && tokens[i + 1]) out.identityFile = tokens[++i];
      else if (tk === "-J" && tokens[i + 1]) out.proxyJump = tokens[++i];
      else if (tk.startsWith("-")) continue;
      else if (!out.host) {
        if (tk.includes("@")) {
          const [u, h] = tk.split("@");
          out.user = u;
          out.host = h;
        } else {
          out.host = tk;
        }
      }
    }
    return out;
  }

  let user: string | undefined;
  let hostPart = cleaned;
  let port: number | undefined;
  if (hostPart.includes("@")) {
    const idx = hostPart.lastIndexOf("@");
    user = hostPart.slice(0, idx).trim();
    hostPart = hostPart.slice(idx + 1).trim();
  }
  const colonIdx = hostPart.lastIndexOf(":");
  if (colonIdx > 0 && /^\d+$/.test(hostPart.slice(colonIdx + 1))) {
    port = Number(hostPart.slice(colonIdx + 1));
    hostPart = hostPart.slice(0, colonIdx);
  }
  return { host: hostPart, user, port };
}

function formatRelativeTime(ts?: number): string {
  if (!ts) return "—";
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  return new Date(ts).toLocaleDateString();
}

export const ConnectionsSettingsSection: React.FC<ConnectionsSettingsSectionProps> = ({
  onOpenSshTerminal,
  onOpenRemoteUrl,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<ConnTab>("this-mac");
  const [state, setState] = useState<ConnectionsStatePayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Modal 1: 控制这台 Mac (Step: intro = Image 1 -> pair = QR & Cross-Network Tunnel)
  const [thisMacModal, setThisMacModal] = useState<"closed" | "intro" | "pair">("closed");
  const [pairSession, setPairSession] = useState<PairingSessionPayload | null>(null);
  const [pairRequest, setPairRequest] = useState<{ mode: PairingAccessMode; renewId?: string }>({ mode: "auto" });
  const [pairError, setPairError] = useState(false);
  const pairAccessMode = pairRequest.mode;
  const pairBusy = !pairSession && !pairError;
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [customUrlDraft, setCustomUrlDraft] = useState("");
  const [showGatewayAdvanced, setShowGatewayAdvanced] = useState(false);

  // Modal 2: 控制其他设备 (Step: intro = Image 2 -> form = Pair peer)
  const [peerModal, setPeerModal] = useState<"closed" | "intro" | "form">("closed");
  const [peerUrl, setPeerUrl] = useState("");
  const [peerCode, setPeerCode] = useState("");
  const [peerName, setPeerName] = useState("");
  const [peerBusy, setPeerBusy] = useState(false);
  const [peerError, setPeerError] = useState("");
  const [probingPeerId, setProbingPeerId] = useState<string | null>(null);
  const [activePeerConsole, setActivePeerConsole] = useState<ControlledPeerDevice | null>(null);
  const [peerCmdInput, setPeerCmdInput] = useState("git status -sb");
  const [peerCmdOutput, setPeerCmdOutput] = useState("");
  const [peerCmdRunning, setPeerCmdRunning] = useState(false);

  // Modal 3: SSH (Step: discover = Image 3 -> manual = Images 4 & 5)
  const [sshModal, setSshModal] = useState<"closed" | "discover" | "manual">("closed");
  const [sshScanning, setSshScanning] = useState(false);
  const [selectedDiscoveredKey, setSelectedDiscoveredKey] = useState<string | null>(null);
  const [sshAuthTab, setSshAuthTab] = useState<"none" | "identity">("none");
  const [sshDraft, setSshDraft] = useState<{
    id?: string;
    name: string;
    hostInput: string;
    port: string;
    identityFile: string;
  }>({
    name: "",
    hostInput: "",
    port: "",
    identityFile: "",
  });
  const [sshTestingId, setSshTestingId] = useState<string | null>(null);
  const [activeSshConsole, setActiveSshConsole] = useState<SshHostItem | null>(null);
  const [sshCmdInput, setSshCmdInput] = useState("ls -la");
  const [sshCmdOutput, setSshCmdOutput] = useState("");
  const [sshCmdRunning, setSshCmdRunning] = useState(false);

  const loadState = useCallback(async () => {
    try {
      const s = await window.stark.connectionsGetState();
      setState(s);
      setCustomUrlDraft(s?.server?.customPublicUrl || "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    return window.stark.onConnectionsUpdated((next) => {
      setState(next);
      // Only compare fresh notifications to the displayed QR, never a cached gateway state.
      if (thisMacModal !== "pair" || !pairSession || next.activePairingId === pairSession.id) return;
      setPairSession(null);
      setThisMacModal("closed");
      if (next.activePairingId === null && next.server.running) onShowToast?.(t("设备已配对"));
    });
  }, [thisMacModal, pairSession, onShowToast, t]);

  const requestPairing = useCallback((mode: PairingAccessMode, renewId?: string) => {
    setPairSession(null);
    setPairError(false);
    setPairRequest({ mode, renewId });
  }, []);

  useEffect(() => {
    if (thisMacModal !== "pair") {
      setPairSession(null);
      return;
    }
    if (tunnelBusy || pairSession) return;
    let cancelled = false;
    let retryTimer: number;
    const issue = async () => {
      if (cancelled) return;
      const { mode, renewId } = pairRequest;
      if (renewId && document.hidden) {
        document.addEventListener("visibilitychange", issue, { once: true });
        return;
      }
      try {
        const res = await window.stark.connectionsCreatePairing(mode, renewId);
        if (cancelled) return;
        if (!res.ok) {
          setThisMacModal("closed");
          return;
        }
        setPairError(false);
        setPairSession(res);
      } catch {
        if (cancelled) return;
        setPairError(true);
        if (renewId) retryTimer = window.setTimeout(issue, 10_000);
      }
    };
    void issue();
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", issue);
    };
  }, [thisMacModal, pairRequest, pairSession, tunnelBusy]);

  const renewPairing = useCallback(() => {
    if (pairSession) requestPairing(pairAccessMode, pairSession.id);
  }, [pairAccessMode, pairSession, requestPairing]);

  const handleToggleTunnel = async (refreshQr = false) => {
    setTunnelBusy(true);
    try {
      if (state?.server.tunnelStatus === "running" && !refreshQr) {
        await window.stark.connectionsStopTunnel();
        onShowToast?.(t("已停止跨网络公网穿透"));
        await loadState();
        if (thisMacModal === "pair") {
          requestPairing("lan");
        }
        return;
      }
      const res = await window.stark.connectionsStartTunnel();
      if (res?.ok && res.url) {
        onShowToast?.(t("已开启跨网络 HTTPS 公网直连，在家 / 5G 均可扫码控制"));
        await loadState();
        if (thisMacModal === "pair") {
          requestPairing("tunnel");
        }
      } else {
        onShowToast?.(res?.error || t("启动跨网络公网穿透失败"));
      }
    } finally {
      setTunnelBusy(false);
    }
  };

  const handleAddPeer = async () => {
    setPeerBusy(true);
    setPeerError("");
    try {
      const res = await window.stark.connectionsAddControlledDevice({
        url: peerUrl.trim(),
        code: peerCode.trim() || undefined,
        name: peerName.trim() || undefined,
      });
      if (!res?.ok) {
        setPeerError(res?.error || t("连接失败"));
        return;
      }
      if (res.state) setState(res.state);
      setPeerModal("closed");
      setPeerUrl("");
      setPeerCode("");
      setPeerName("");
      onShowToast?.(t("已添加远程控制设备"));
    } finally {
      setPeerBusy(false);
    }
  };

  const openSshDiscoverModal = async () => {
    setSelectedDiscoveredKey(null);
    setSshModal("discover");
    setSshScanning(true);
    try {
      await loadState();
    } finally {
      setSshScanning(false);
    }
  };

  const openSshManualModal = (existing?: SshHostItem) => {
    if (existing) {
      setSshDraft({
        id: existing.id,
        name: existing.name,
        hostInput: existing.user ? `${existing.user}@${existing.host}` : existing.host,
        port: existing.port && existing.port !== 22 ? String(existing.port) : "",
        identityFile: existing.identityFile || "",
      });
      setSshAuthTab(existing.identityFile ? "identity" : "none");
    } else {
      setSshDraft({
        name: "",
        hostInput: "",
        port: "",
        identityFile: "",
      });
      setSshAuthTab("none");
    }
    setSshModal("manual");
  };

  const handleSaveDiscoveredSsh = async (disc: DiscoveredSshHost) => {
    const res = await window.stark.connectionsSshSave({
      name: disc.name,
      host: disc.host,
      port: disc.port || 22,
      user: disc.user,
      identityFile: disc.identityFile || "",
      proxyJump: disc.proxyJump || "",
    });
    if (res?.ok) {
      if (res.state) setState(res.state);
      setSshModal("closed");
      onShowToast?.(t("已添加 SSH 连接"));
    }
  };

  const handleSaveManualSsh = async () => {
    const parsed = parseHostField(sshDraft.hostInput);
    if (!parsed.host) return;
    const portNum = Number(sshDraft.port) || parsed.port || 22;
    const res = await window.stark.connectionsSshSave({
      id: sshDraft.id,
      name: sshDraft.name.trim() || parsed.host,
      host: parsed.host,
      port: portNum,
      user: parsed.user || "root",
      identityFile: sshAuthTab === "identity" ? (sshDraft.identityFile.trim() || parsed.identityFile || "") : "",
      proxyJump: parsed.proxyJump || "",
    });
    if (res?.ok) {
      if (res.state) setState(res.state);
      setSshModal("closed");
      onShowToast?.(sshDraft.id ? t("已更新 SSH 连接") : t("已添加 SSH 连接"));
    } else {
      onShowToast?.(res?.error || t("保存失败"));
    }
  };

  const pairedDevices = state?.pairedDevices || [];
  const controlledDevices = state?.controlledDevices || [];
  const sshHosts = state?.sshHosts || [];
  const discoveredSshHosts = state?.discoveredSshHosts || [];
  const serverInfo = state?.server;

  const selectedDiscovered = discoveredSshHosts.find(
    (d) => `${d.name}:${d.host}:${d.port}` === selectedDiscoveredKey
  );

  const renderDeviceIcon = (dev: PairedRemoteDevice) => {
    if (dev.kind === "mobile") return <Smartphone size={16} />;
    if (dev.kind === "tablet") return <Tablet size={16} />;
    return <Laptop size={16} />;
  };

  return (
    <div className="conn-root">
      <h1 className="settings-page-title">{t("连接")}</h1>

      {/* Unified Sliding Pill Segmented Control matching S.T.A.R.K. Desktop */}
      <div className="conn-tabs">
        <PillSegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: "this-mac", label: t("控制这台 Mac") },
            { value: "other-devices", label: t("控制其他设备") },
            { value: "ssh", label: "SSH" },
          ]}
        />
      </div>

      {loading ? (
        <div className="conn-empty-state">
          <Loader2 size={18} className="spin" style={{ color: "var(--text-muted)" }} />
        </div>
      ) : null}

      {/* ==================== TAB 1: 控制这台 Mac ==================== */}
      {!loading && tab === "this-mac" && (
        <div className="conn-tab-panel">
          <div className="conn-section-head">
            <div className="conn-section-title">{t("可控制这台 Mac 的设备")}</div>
            {(pairedDevices.length > 0 || serverInfo?.running) && (
              <div className="conn-head-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ gap: 6 }}
                  onClick={() => setShowGatewayAdvanced((v) => !v)}
                >
                  <Wifi size={13.5} />
                  <span>
                    {serverInfo?.tunnelUrl
                      ? t("跨网穿透运行中")
                      : serverInfo?.running
                        ? `${t("局域网服务")} :${serverInfo.port}`
                        : t("网关设置")}
                  </span>
                </button>
                {pairedDevices.length > 0 && (
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ gap: 5 }}
                    onClick={() => setThisMacModal("intro")}
                  >
                    <Plus size={13.5} />
                    <span>{t("添加")}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {showGatewayAdvanced && serverInfo && (
            <div className="conn-gateway-card">
              <div className="conn-gateway-row">
                <div>
                  <div className="settings-row-label">
                    {t("S.T.A.R.K. 远程控制网关")} ({serverInfo.hostName})
                  </div>
                  <div className="settings-row-desc">
                    {serverInfo.running
                      ? `${t("局域网")}：${serverInfo.lanUrl}${serverInfo.tailscaleUrl ? ` · Tailscale：${serverInfo.tailscaleUrl}` : ""}`
                      : t("开启后支持手机 / 浏览器远程控制这台 Mac")}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={serverInfo.running}
                  className={`ios-switch pers-switch ${serverInfo.running ? "on" : ""}`}
                  onClick={async () => {
                    if (serverInfo.running) {
                      await window.stark.connectionsStopServer();
                      onShowToast?.(t("已停止远程控制网关"));
                    } else {
                      await window.stark.connectionsStartServer(serverInfo.port);
                      onShowToast?.(t("已启动远程控制网关"));
                    }
                    await loadState();
                  }}
                >
                  <span className="ios-switch-thumb" />
                </button>
              </div>

              <div className="conn-gateway-row">
                <div>
                  <div className="settings-row-label">
                    {t("跨网络公网直连（在家用手机 5G / 家庭 Wi-Fi 控制公司电脑）")}
                  </div>
                  <div className="settings-row-desc">
                    {serverInfo.tunnelUrl
                      ? `${t("公网 HTTPS 地址")}：${serverInfo.tunnelUrl}`
                      : serverInfo.tunnelStatus === "installing"
                        ? t("正在自动准备跨网络隧道组件（首次约需几秒）...")
                        : t("内置免费 HTTPS 加密穿透隧道，无需公网 IP、无需路由器端口转发、无需安装第三方手机 App")}
                  </div>
                </div>
                <button
                  type="button"
                  className={serverInfo.tunnelStatus === "running" ? "btn-danger-soft" : "btn-primary"}
                  style={{ gap: 6 }}
                  disabled={tunnelBusy}
                  onClick={() => handleToggleTunnel(false)}
                >
                  {tunnelBusy ? <Loader2 size={13} className="spin" /> : <Globe size={13.5} />}
                  <span>
                    {serverInfo.tunnelStatus === "running" ? t("停止公网穿透") : t("开启跨网直连")}
                  </span>
                </button>
              </div>

              <div className="conn-gateway-row">
                <div style={{ flex: 1 }}>
                  <div className="settings-row-label">{t("自定义固定公网域名 / FRP / Tailscale 地址（可选）")}</div>
                  <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                    <input
                      className="pers-field-input"
                      style={{ height: 34, flex: 1 }}
                      placeholder="https://mac.yourdomain.com"
                      value={customUrlDraft}
                      onChange={(e) => setCustomUrlDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={async () => {
                        await window.stark.connectionsUpdateServerConfig({
                          customPublicUrl: customUrlDraft.trim(),
                        });
                        onShowToast?.(t("已保存自定义公网地址"));
                        await loadState();
                      }}
                    >
                      {t("保存")}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {pairedDevices.length === 0 ? (
            <div className="conn-empty-state">
              <div className="conn-empty-glyph">
                <PhoneToLaptopGlyph />
              </div>
              <div className="conn-empty-desc">{t("添加设备以远程控制这台 Mac")}</div>
              <button
                type="button"
                className="btn-primary conn-empty-cta"
                onClick={() => setThisMacModal("intro")}
              >
                {t("添加")}
              </button>
            </div>
          ) : (
            <div className="conn-list">
              {pairedDevices.map((dev) => (
                <div key={dev.id} className="conn-item-card">
                  <div className="conn-item-main">
                    <div className={`conn-item-icon ${dev.online ? "online" : ""}`}>
                      {renderDeviceIcon(dev)}
                    </div>
                    <div className="conn-item-info">
                      <div className="conn-item-title-row">
                        <span className="conn-item-title">{dev.name}</span>
                        <span className={`conn-status-badge ${dev.online ? "online" : ""}`}>
                          {dev.online ? t("在线") : t("离线")}
                        </span>
                      </div>
                      <div className="conn-item-meta">
                        {dev.osLabel}
                        {dev.browser ? ` · ${dev.browser}` : ""} · {dev.ip} · {t("最近活动")}{" "}
                        {formatRelativeTime(dev.lastSeenAt)}
                      </div>
                      <div className="conn-perm-chips">
                        {(
                          [
                            ["canChat", t("对话控制")],
                            ["canApprove", t("权限审批")],
                            ["canRunShell", t("远程终端")],
                          ] as const
                        ).map(([k, label]) => {
                          const enabled = dev.permissions?.[k] !== false;
                          return (
                            <button
                              key={k}
                              type="button"
                              className={`conn-perm-chip ${enabled ? "on" : ""}`}
                              onClick={async () => {
                                const res = await window.stark.connectionsUpdatePairedDevice(dev.id, {
                                  permissions: { [k]: !enabled },
                                });
                                if (res?.state) setState(res.state);
                              }}
                            >
                              {enabled ? <Check size={11} /> : null}
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <div className="conn-item-actions">
                    <button
                      type="button"
                      className="btn-danger-soft"
                      onClick={async () => {
                        const res = await window.stark.connectionsRevokePairedDevice(dev.id);
                        if (res?.state) setState(res.state);
                        onShowToast?.(t("已断开并移除该设备"));
                      }}
                    >
                      {t("断开并移除")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: 控制其他设备 ==================== */}
      {!loading && tab === "other-devices" && (
        <div className="conn-tab-panel">
          <div className="conn-section-head">
            <div className="conn-section-title">{t("可通过这台 Mac 控制的设备")}</div>
            {controlledDevices.length > 0 && (
              <button
                type="button"
                className="btn-secondary"
                style={{ gap: 5 }}
                onClick={() => {
                  setPeerError("");
                  setPeerModal("intro");
                }}
              >
                <Plus size={13.5} />
                <span>{t("添加")}</span>
              </button>
            )}
          </div>

          {controlledDevices.length === 0 ? (
            <div className="conn-empty-state">
              <div className="conn-empty-glyph">
                <LaptopToDevicesGlyph />
              </div>
              <div className="conn-empty-desc">{t("从这台电脑访问和控制其他设备")}</div>
              <button
                type="button"
                className="btn-secondary conn-empty-cta"
                onClick={() => {
                  setPeerError("");
                  setPeerModal("intro");
                }}
              >
                {t("设置")}
              </button>
            </div>
          ) : (
            <div className="conn-list">
              {controlledDevices.map((dev) => (
                <div key={dev.id} className="conn-item-card">
                  <div className="conn-item-main">
                    <div className={`conn-item-icon ${dev.online ? "online" : ""}`}>
                      <Laptop size={16} />
                    </div>
                    <div className="conn-item-info">
                      <div className="conn-item-title-row">
                        <span className="conn-item-title">{dev.name}</span>
                        <span className={`conn-status-badge ${dev.online ? "online" : "err"}`}>
                          {dev.online
                            ? `${t("在线")}${dev.latencyMs ? ` · ${dev.latencyMs}ms` : ""}`
                            : dev.lastError || t("离线")}
                        </span>
                      </div>
                      <div className="conn-item-meta">
                        {dev.url}
                        {dev.platform ? ` · ${dev.platform}` : ""}
                        {typeof dev.sessionCount === "number" ? ` · ${dev.sessionCount} ${t("个会话")}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="conn-item-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ gap: 5 }}
                      onClick={() => {
                        const targetUrl = dev.token
                          ? `${dev.url}/#token=${encodeURIComponent(dev.token)}`
                          : dev.url;
                        onOpenRemoteUrl(targetUrl, `远程 · ${dev.name}`);
                      }}
                    >
                      <ExternalLink size={13} />
                      <span>{t("打开远程界面")}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ gap: 5 }}
                      onClick={() => {
                        setActivePeerConsole(dev);
                        setPeerCmdOutput("");
                      }}
                    >
                      <Terminal size={13} />
                      <span>{t("远程控制台")}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("测试连接")}
                      disabled={probingPeerId === dev.id}
                      onClick={async () => {
                        setProbingPeerId(dev.id);
                        try {
                          const res = await window.stark.connectionsProbeControlledDevice(dev.id);
                          if (res?.state) setState(res.state);
                          onShowToast?.(res?.ok ? t("设备连接正常") : res?.error || t("连接失败"));
                        } finally {
                          setProbingPeerId(null);
                        }
                      }}
                    >
                      <RefreshCw size={14} className={probingPeerId === dev.id ? "spin" : ""} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("移除")}
                      onClick={async () => {
                        const res = await window.stark.connectionsRemoveControlledDevice(dev.id);
                        if (res?.state) setState(res.state);
                        onShowToast?.(t("已移除设备"));
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: SSH ==================== */}
      {!loading && tab === "ssh" && (
        <div className="conn-tab-panel">
          <div className="conn-section-head">
            <div className="conn-section-title">{t("来自这台 Mac 的 SSH 连接")}</div>
            {sshHosts.length > 0 && (
              <button type="button" className="btn-primary" style={{ gap: 5 }} onClick={openSshDiscoverModal}>
                <Plus size={13.5} />
                <span>{t("添加")}</span>
              </button>
            )}
          </div>

          {sshHosts.length === 0 ? (
            <div className="conn-empty-state">
              <div className="conn-empty-glyph">
                <LaptopToServerGlyph />
              </div>
              <div className="conn-empty-desc">{t("通过 SSH 连接到远程设备")}</div>
              <button
                type="button"
                className="btn-primary conn-empty-cta"
                onClick={openSshDiscoverModal}
              >
                {t("添加")}
              </button>
            </div>
          ) : (
            <div className="conn-list">
              {sshHosts.map((host) => (
                <div key={host.id} className="conn-item-card">
                  <div className="conn-item-main">
                    <div
                      className={`conn-item-icon ${
                        host.lastStatus === "ok" ? "online" : host.lastStatus === "error" ? "err" : ""
                      }`}
                    >
                      <Server size={16} />
                    </div>
                    <div className="conn-item-info">
                      <div className="conn-item-title-row">
                        <span className="conn-item-title">{host.name}</span>
                        {host.lastStatus === "ok" && (
                          <span className="conn-status-badge online">
                            {t("已连通")} · {host.latencyMs}ms
                          </span>
                        )}
                        {host.lastStatus === "error" && (
                          <span className="conn-status-badge err" title={host.lastError}>
                            {host.lastError || t("连接失败")}
                          </span>
                        )}
                      </div>
                      <div className="conn-item-meta">
                        <code>
                          {host.user}@{host.host}:{host.port}
                        </code>
                        {host.remoteOs ? ` · ${host.remoteOs}` : ""}
                      </div>
                      {host.detectedTools && host.detectedTools.length > 0 && (
                        <div className="conn-perm-chips">
                          {host.detectedTools.map((tool) => (
                            <span key={tool} className="conn-perm-chip on">
                              {tool}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="conn-item-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ gap: 5 }}
                      onClick={() => onOpenSshTerminal(host)}
                    >
                      <Terminal size={13} />
                      <span>{t("打开终端")}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ gap: 5 }}
                      onClick={() => {
                        setActiveSshConsole(host);
                        setSshCmdOutput("");
                      }}
                    >
                      <Play size={12.5} />
                      <span>{t("远程控制台")}</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ gap: 5 }}
                      disabled={sshTestingId === host.id}
                      onClick={async () => {
                        setSshTestingId(host.id);
                        try {
                          const res = await window.stark.connectionsSshTest(host.id);
                          if (res?.state) setState(res.state);
                          onShowToast?.(
                            res?.ok
                              ? `${t("SSH 连通正常")} (${res.latencyMs}ms)`
                              : res?.error || t("SSH 连接失败")
                          );
                        } finally {
                          setSshTestingId(null);
                        }
                      }}
                    >
                      {sshTestingId === host.id ? <Loader2 size={13} className="spin" /> : null}
                      <span>{t("测试连接")}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("复制 SSH 命令")}
                      onClick={() => {
                        window.stark.copyText(host.sshCommand || `ssh ${host.user}@${host.host}`);
                        onShowToast?.(t("已复制 SSH 命令"));
                      }}
                    >
                      <Copy size={13.5} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("编辑")}
                      onClick={() => openSshManualModal(host)}
                    >
                      <Pencil size={13.5} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t("删除")}
                      onClick={async () => {
                        const res = await window.stark.connectionsSshDelete(host.id);
                        if (res?.state) setState(res.state);
                        onShowToast?.(t("已删除 SSH 连接"));
                      }}
                    >
                      <Trash2 size={13.5} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL 1: 将设备连接到此 Mac (Image 1 -> QR & Cross-Network) ==================== */}
      {thisMacModal !== "closed" && (
        <div className="voice-modal-overlay" onClick={() => setThisMacModal("closed")}>
          {thisMacModal === "intro" ? (
            <div className="conn-onboard-modal" onClick={(e) => e.stopPropagation()}>
              <ConnectPhoneHeroBanner onClose={() => setThisMacModal("closed")} />
              <div className="conn-onboard-body">
                <h2 className="conn-onboard-title">{t("将设备连接到此 Mac")}</h2>
                <div className="conn-onboard-col">
                  <p className="conn-onboard-subtitle">
                    {t("在手机或其他设备上继续 S.T.A.R.K. 桌面版应用中的聊天")}
                  </p>

                  <div className="conn-feature-list">
                    <div className="conn-feature-item">
                      <div className="conn-feature-icon">
                        <Smartphone size={18} strokeWidth={1.65} />
                      </div>
                      <div>
                        <div className="conn-feature-title">{t("继续上次未完成的任务")}</div>
                        <div className="conn-feature-desc">
                          {t("从 S.T.A.R.K. 桌面版继续任何聊天或项目")}
                        </div>
                      </div>
                    </div>

                    <div className="conn-feature-item">
                      <div className="conn-feature-icon">
                        <MessagesSquare size={18} strokeWidth={1.65} />
                      </div>
                      <div>
                        <div className="conn-feature-title">{t("实时掌握动态")}</div>
                        <div className="conn-feature-desc">
                          {t("当 S.T.A.R.K. 完成任务或需要你关注时接收通知")}
                        </div>
                      </div>
                    </div>

                    <div className="conn-feature-item">
                      <div className="conn-feature-icon">
                        <Sparkles size={18} strokeWidth={1.65} />
                      </div>
                      <div>
                        <div className="conn-feature-title">{t("开启新体验")}</div>
                        <div className="conn-feature-desc">
                          {t("只需发送一条消息，即可在桌面端开始聊天")}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="conn-onboard-actions">
                  <button
                    type="button"
                    className="btn-secondary conn-onboard-pill"
                    onClick={() => setThisMacModal("closed")}
                  >
                    {t("稍后")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary conn-onboard-pill"
                    onClick={() => {
                      setThisMacModal("pair");
                      requestPairing("auto");
                    }}
                  >
                    {t("开始设置")}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="conn-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="pers-summary-modal-head">
                <div className="pers-summary-modal-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => setThisMacModal("intro")}
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <QrCode size={15} />
                  <span>{t("扫码连接此 Mac")}</span>
                </div>
                <button
                  type="button"
                  className="pers-modal-close-square"
                  onClick={() => setThisMacModal("closed")}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="conn-modal-body">
                {/* Network Mode Selector: Unified Sliding Pill Segmented Control */}
                <PillSegmentedControl
                  className="conn-seg-full"
                  size="sm"
                  value={
                    pairAccessMode === "tunnel" || (pairAccessMode === "auto" && Boolean(serverInfo?.tunnelUrl))
                      ? "tunnel"
                      : "lan"
                  }
                  onChange={(mode) => {
                    if (pairBusy || tunnelBusy) return;
                    if (mode === "tunnel") {
                      if (serverInfo?.tunnelUrl) requestPairing("tunnel");
                      else handleToggleTunnel(true);
                    } else {
                      requestPairing("lan");
                    }
                  }}
                  options={[
                    {
                      value: "tunnel",
                      label: (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          {tunnelBusy ? <Loader2 size={12} className="spin" /> : <Globe size={12.5} />}
                          <span>
                            {serverInfo?.tunnelStatus === "installing"
                              ? t("正在准备跨网通道...")
                              : serverInfo?.tunnelUrl
                                ? t("跨网络公网直连（在家/5G可用）")
                                : t("开启跨网络公网直连（在家/5G）")}
                          </span>
                        </span>
                      ),
                    },
                    {
                      value: "lan",
                      label: (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <Wifi size={12.5} />
                          <span>{t("同一 Wi-Fi 局域网")}</span>
                        </span>
                      ),
                    },
                  ]}
                />

                <div className="conn-pair-hint">
                  {serverInfo?.tunnelUrl && pairAccessMode !== "lan"
                    ? t("跨网络 HTTPS 隧道已就绪：即使你在家用手机 5G/Wi-Fi，直接用 iPhone 或 Android 扫码即可远程控制公司 Mac。")
                    : t("使用 iPhone 相机或浏览器扫码配对（零签名、免 App Store）。如需在家跨网络控制公司电脑，点击上方「开启跨网络公网直连」。")}
                </div>

                <div className="conn-qr-stage">
                  {pairError && !tunnelBusy ? (
                    <span role="alert" style={{ fontSize: 13, color: "#6b7280" }}>
                      {pairRequest.renewId
                        ? t("二维码刷新失败，10 秒后自动重试")
                        : t("二维码生成失败，请点击「刷新二维码」重试")}
                    </span>
                  ) : tunnelBusy || !pairSession ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                      <Loader2 size={24} className="spin" style={{ color: "#6b7280" }} />
                      <span style={{ fontSize: 12, color: "#6b7280" }}>
                        {tunnelBusy ? t("正在建立加密跨网络 HTTPS 通道...") : t("正在生成二维码...")}
                      </span>
                    </div>
                  ) : (
                    <div
                      className="conn-qr-svg-wrap"
                      dangerouslySetInnerHTML={{ __html: pairSession.qrSvg }}
                    />
                  )}
                </div>

                {pairSession && !tunnelBusy && (
                  <div className="conn-pair-details">
                    <div className="conn-pin-box">
                      <PairingCountdown expiresAt={pairSession.expiresAt} onExpire={renewPairing} />
                      <strong className="conn-pin-digits">{pairSession.pin}</strong>
                    </div>

                    <div className="conn-url-copy-row">
                      <code className="conn-url-code">{pairSession.pairUrl}</code>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ gap: 5, minHeight: 28, padding: "4px 12px" }}
                        onClick={() => {
                          window.stark.copyText(pairSession.pairUrl);
                          onShowToast?.(t("已复制配对链接"));
                        }}
                      >
                        <Copy size={13} />
                        <span>{t("复制")}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="conn-pair-footer">
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ gap: 5 }}
                    disabled={pairBusy || tunnelBusy}
                    onClick={() => requestPairing(pairAccessMode)}
                  >
                    <RefreshCw size={13} className={pairBusy ? "spin" : ""} />
                    <span>{t("刷新二维码")}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setThisMacModal("closed")}
                  >
                    {t("完成")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL 2: 通过这台 Mac 控制其他设备 (Image 2 -> Form) ==================== */}
      {peerModal !== "closed" && (
        <div className="voice-modal-overlay" onClick={() => !peerBusy && setPeerModal("closed")}>
          {peerModal === "intro" ? (
            <div className="conn-onboard-modal" onClick={(e) => e.stopPropagation()}>
              <ControlOtherDevicesHeroBanner onClose={() => setPeerModal("closed")} />
              <div className="conn-onboard-body">
                <h2 className="conn-onboard-title">{t("通过这台 Mac 控制其他设备")}</h2>
                <div className="conn-onboard-col">
                  <p className="conn-onboard-subtitle">
                    {t("授权这台 Mac 控制其他已开启 S.T.A.R.K. 远程连接的设备")}
                  </p>

                  <div className="conn-feature-list">
                    <div className="conn-feature-item">
                      <div className="conn-feature-icon">
                        <Smartphone size={18} strokeWidth={1.65} />
                      </div>
                      <div>
                        <div className="conn-feature-title">{t("继续上次未完成的任务")}</div>
                        <div className="conn-feature-desc">
                          {t("从 S.T.A.R.K. 桌面版继续任何聊天或项目")}
                        </div>
                      </div>
                    </div>

                    <div className="conn-feature-item">
                      <div className="conn-feature-icon">
                        <MessagesSquare size={18} strokeWidth={1.65} />
                      </div>
                      <div>
                        <div className="conn-feature-title">{t("实时掌握动态")}</div>
                        <div className="conn-feature-desc">
                          {t("当 S.T.A.R.K. 完成任务或需要你关注时接收通知")}
                        </div>
                      </div>
                    </div>

                    <div className="conn-feature-item">
                      <div className="conn-feature-icon">
                        <Sparkles size={18} strokeWidth={1.65} />
                      </div>
                      <div>
                        <div className="conn-feature-title">{t("开启新体验")}</div>
                        <div className="conn-feature-desc">
                          {t("只需发送一条消息，即可在桌面端开始聊天")}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="conn-onboard-actions">
                  <button
                    type="button"
                    className="conn-onboard-btn-auth"
                    onClick={() => setPeerModal("form")}
                  >
                    {t("授权并连接设备")}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="conn-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="pers-summary-modal-head">
                <div className="pers-summary-modal-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => setPeerModal("intro")}
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <span>{t("连接其他 S.T.A.R.K. 设备")}</span>
                </div>
                <button
                  type="button"
                  className="pers-modal-close-square"
                  disabled={peerBusy}
                  onClick={() => setPeerModal("closed")}
                >
                  <X size={15} />
                </button>
              </div>

              <div className="conn-modal-body" style={{ gap: 14 }}>
                <div className="settings-row-desc" style={{ margin: 0, lineHeight: 1.6 }}>
                  {t(
                    "粘贴另一台电脑 S.T.A.R.K. 的局域网或跨网络 HTTPS 配对链接（https://...trycloudflare.com/pair?code=...），即可远程控制。"
                  )}
                </div>

                <div className="pers-field-group">
                  <label className="pers-field-label">{t("远程设备地址或配对链接")}</label>
                  <input
                    autoFocus
                    className="pers-field-input"
                    placeholder="https://xxx.trycloudflare.com/pair?code=..."
                    value={peerUrl}
                    onChange={(e) => setPeerUrl(e.target.value)}
                  />
                </div>

                <div className="pers-field-group">
                  <label className="pers-field-label">{t("6 位配对码（若粘贴的是纯地址则填写）")}</label>
                  <input
                    className="pers-field-input"
                    placeholder="例如：482910"
                    value={peerCode}
                    onChange={(e) => setPeerCode(e.target.value)}
                  />
                </div>

                <div className="pers-field-group">
                  <label className="pers-field-label">{t("设备备注名称（可选）")}</label>
                  <input
                    className="pers-field-input"
                    placeholder={t("例如：公司 Mac Studio")}
                    value={peerName}
                    onChange={(e) => setPeerName(e.target.value)}
                  />
                </div>

                {peerError && <div className="conn-error-banner">{peerError}</div>}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={peerBusy}
                    onClick={() => setPeerModal("closed")}
                  >
                    {t("取消")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ gap: 5 }}
                    disabled={peerBusy || !peerUrl.trim()}
                    onClick={handleAddPeer}
                  >
                    {peerBusy ? <Loader2 size={13} className="spin" /> : null}
                    <span>{t("配对并连接")}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL 3: 添加 SSH 连接 — Step 1 自动发现 (Image 3) & Step 2 手动表单 (Images 4 & 5) ==================== */}
      {sshModal !== "closed" && (
        <div className="voice-modal-overlay" onClick={() => setSshModal("closed")}>
          {sshModal === "discover" ? (
            <div className="conn-ssh-modal" onClick={(e) => e.stopPropagation()}>
              <div className="conn-ssh-head">
                <h2 className="conn-ssh-title">{t("添加 SSH 连接")}</h2>
                <button
                  type="button"
                  className="conn-ssh-close"
                  onClick={() => setSshModal("closed")}
                  aria-label={t("关闭")}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="conn-ssh-discover-box">
                {sshScanning ? (
                  <div className="conn-ssh-discover-empty">
                    <Loader2 size={18} className="spin" />
                  </div>
                ) : discoveredSshHosts.length === 0 ? (
                  <div className="conn-ssh-discover-empty">{t("未发现 SSH 连接")}</div>
                ) : (
                  <div className="conn-ssh-discover-list">
                    {discoveredSshHosts.map((d) => {
                      const key = `${d.name}:${d.host}:${d.port}`;
                      const active = selectedDiscoveredKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`conn-ssh-discover-row ${active ? "active" : ""}`}
                          onClick={() => setSelectedDiscoveredKey(active ? null : key)}
                        >
                          <div className="conn-ssh-discover-left">
                            <Globe size={15} style={{ color: "#0099ff", flexShrink: 0 }} />
                            <div>
                              <div className="conn-ssh-discover-name">{d.name}</div>
                              <div className="conn-ssh-discover-sub">
                                {d.user}@{d.host}:{d.port}
                              </div>
                            </div>
                          </div>
                          {active && <Check size={15} style={{ color: "#007aff" }} />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="conn-ssh-discover-foot">
                <div className="conn-ssh-discover-foot-left">
                  <button
                    type="button"
                    className="conn-ssh-refresh-btn"
                    title={t("重新扫描 ~/.ssh/config")}
                    onClick={openSshDiscoverModal}
                  >
                    <RefreshCw size={15} className={sshScanning ? "spin" : ""} />
                  </button>
                  <button
                    type="button"
                    className="conn-ssh-manual-link"
                    onClick={() => openSshManualModal()}
                  >
                    {t("手动添加")}
                  </button>
                </div>

                <button
                  type="button"
                  className="btn-primary"
                  style={{ minWidth: 68, minHeight: 34 }}
                  disabled={!selectedDiscovered}
                  onClick={() => selectedDiscovered && handleSaveDiscoveredSsh(selectedDiscovered)}
                >
                  {t("添加")}
                </button>
              </div>
            </div>
          ) : (
            <div className="conn-ssh-modal" onClick={(e) => e.stopPropagation()}>
              <div className="conn-ssh-head">
                <h2 className="conn-ssh-title">
                  {sshDraft.id ? t("编辑 SSH 连接") : t("添加 SSH 连接")}
                </h2>
                <button
                  type="button"
                  className="conn-ssh-close"
                  onClick={() => setSshModal("closed")}
                  aria-label={t("关闭")}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="conn-ssh-form">
                {/* 显示名称 with blue Globe icon prefix segment (Image 4 & 5 exact) */}
                <div className="conn-ssh-field">
                  <label className="conn-ssh-label">{t("显示名称")}</label>
                  <div className="conn-ssh-name-input-wrap">
                    <span className="conn-ssh-globe-prefix">
                      <Globe size={15} />
                    </span>
                    <input
                      autoFocus
                      type="text"
                      className="conn-ssh-name-input"
                      value={sshDraft.name}
                      onChange={(e) => setSshDraft((p) => ({ ...p, name: e.target.value }))}
                    />
                  </div>
                </div>

                {/* 主机名 */}
                <div className="conn-ssh-field">
                  <label className="conn-ssh-label">{t("主机名")}</label>
                  <input
                    type="text"
                    className="conn-ssh-input"
                    placeholder={t("host.com 或 user@host.com")}
                    value={sshDraft.hostInput}
                    onChange={(e) => setSshDraft((p) => ({ ...p, hostInput: e.target.value }))}
                  />
                </div>

                {/* SSH 端口 (可选) */}
                <div className="conn-ssh-field">
                  <label className="conn-ssh-label">
                    {t("SSH 端口")} <span className="conn-ssh-optional">({t("可选")})</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="conn-ssh-input"
                    value={sshDraft.port}
                    onChange={(e) => setSshDraft((p) => ({ ...p, port: e.target.value }))}
                  />
                </div>

                {/* Unified Sliding Pill Segmented Control: 无身份验证 / 身份文件 */}
                <PillSegmentedControl
                  className="conn-seg-full"
                  value={sshAuthTab}
                  onChange={setSshAuthTab}
                  options={[
                    { value: "none", label: t("无身份验证") },
                    { value: "identity", label: t("身份文件") },
                  ]}
                />

                {/* 身份文件路径 (Image 5 exact) */}
                {sshAuthTab === "identity" && (
                  <div className="conn-ssh-field">
                    <label className="conn-ssh-label">{t("身份文件路径")}</label>
                    <div className="conn-ssh-key-row">
                      <input
                        type="text"
                        className="conn-ssh-input"
                        style={{ flex: 1 }}
                        value={sshDraft.identityFile}
                        onChange={(e) =>
                          setSshDraft((p) => ({ ...p, identityFile: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="conn-ssh-browse-btn"
                        title={t("选择私钥文件")}
                        onClick={async () => {
                          const picked = await window.stark.connectionsSshPickKey();
                          if (picked) setSshDraft((p) => ({ ...p, identityFile: picked }));
                        }}
                      >
                        <FolderOpen size={15} />
                      </button>
                    </div>
                    {state?.sshKeys && state.sshKeys.length > 0 && (
                      <div className="conn-perm-chips" style={{ marginTop: 4 }}>
                        {state.sshKeys.map((k) => (
                          <button
                            key={k.path}
                            type="button"
                            className={`conn-perm-chip ${sshDraft.identityFile === k.path ? "on" : ""}`}
                            onClick={() => setSshDraft((p) => ({ ...p, identityFile: k.path }))}
                          >
                            {k.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom right: 取消 + 保存 */}
                <div className="conn-ssh-manual-foot">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setSshModal("closed")}
                  >
                    {t("取消")}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ minWidth: 68 }}
                    disabled={!sshDraft.hostInput.trim()}
                    onClick={handleSaveManualSsh}
                  >
                    {t("保存")}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODAL 4: 远程 SSH / Peer 控制台 ==================== */}
      {(activeSshConsole || activePeerConsole) && (
        <div
          className="voice-modal-overlay"
          onClick={() => {
            setActiveSshConsole(null);
            setActivePeerConsole(null);
          }}
        >
          <div className="pers-summary-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pers-summary-modal-head">
              <div className="pers-summary-modal-title">
                {t("远程控制台")} · {activeSshConsole?.name || activePeerConsole?.name}
              </div>
              <button
                type="button"
                className="pers-modal-close-square"
                onClick={() => {
                  setActiveSshConsole(null);
                  setActivePeerConsole(null);
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div className="pers-summary-modal-body" style={{ gap: 12 }}>
              <div className="conn-perm-chips">
                {["ls -la", "git status -sb", "pwd && uname -a", "df -h"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="conn-perm-chip"
                    onClick={() => {
                      if (activeSshConsole) setSshCmdInput(preset);
                      else setPeerCmdInput(preset);
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="pers-field-input"
                  style={{ flex: 1, fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12.5 }}
                  value={activeSshConsole ? sshCmdInput : peerCmdInput}
                  onChange={(e) =>
                    activeSshConsole
                      ? setSshCmdInput(e.target.value)
                      : setPeerCmdInput(e.target.value)
                  }
                  onKeyDown={async (e) => {
                    if (e.key !== "Enter") return;
                    if (activeSshConsole) {
                      setSshCmdRunning(true);
                      try {
                        const r = await window.stark.connectionsSshExec(
                          activeSshConsole.id,
                          sshCmdInput
                        );
                        setSshCmdOutput(
                          (prev) =>
                            `${prev}$ ${sshCmdInput}\n${r.stdout || ""}${
                              r.stderr ? `[stderr]\n${r.stderr}` : ""
                            }${r.error && !r.stderr ? `[error] ${r.error}\n` : ""}\n`
                        );
                      } finally {
                        setSshCmdRunning(false);
                      }
                    } else if (activePeerConsole) {
                      setPeerCmdRunning(true);
                      try {
                        const r = await window.stark.connectionsExecControlledShell(
                          activePeerConsole.id,
                          peerCmdInput
                        );
                        setPeerCmdOutput(
                          (prev) =>
                            `${prev}$ ${peerCmdInput}\n${r.stdout || ""}${
                              r.stderr ? `[stderr]\n${r.stderr}` : ""
                            }${r.error && !r.stderr ? `[error] ${r.error}\n` : ""}\n`
                        );
                      } finally {
                        setPeerCmdRunning(false);
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-primary"
                  style={{ height: 40, gap: 5 }}
                  disabled={activeSshConsole ? sshCmdRunning : peerCmdRunning}
                  onClick={async () => {
                    if (activeSshConsole) {
                      setSshCmdRunning(true);
                      try {
                        const r = await window.stark.connectionsSshExec(
                          activeSshConsole.id,
                          sshCmdInput
                        );
                        setSshCmdOutput(
                          (prev) =>
                            `${prev}$ ${sshCmdInput}\n${r.stdout || ""}${
                              r.stderr ? `[stderr]\n${r.stderr}` : ""
                            }${r.error && !r.stderr ? `[error] ${r.error}\n` : ""}\n`
                        );
                      } finally {
                        setSshCmdRunning(false);
                      }
                    } else if (activePeerConsole) {
                      setPeerCmdRunning(true);
                      try {
                        const r = await window.stark.connectionsExecControlledShell(
                          activePeerConsole.id,
                          peerCmdInput
                        );
                        setPeerCmdOutput(
                          (prev) =>
                            `${prev}$ ${peerCmdInput}\n${r.stdout || ""}${
                              r.stderr ? `[stderr]\n${r.stderr}` : ""
                            }${r.error && !r.stderr ? `[error] ${r.error}\n` : ""}\n`
                        );
                      } finally {
                        setPeerCmdRunning(false);
                      }
                    }
                  }}
                >
                  {(activeSshConsole ? sshCmdRunning : peerCmdRunning) ? (
                    <Loader2 size={13} className="spin" />
                  ) : (
                    <Play size={13} />
                  )}
                  <span>{t("运行")}</span>
                </button>
              </div>

              <pre className="conn-console-pre">
                {(activeSshConsole ? sshCmdOutput : peerCmdOutput) ||
                  t("输入命令并按回车，实时在远程设备上执行并查看输出。")}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
