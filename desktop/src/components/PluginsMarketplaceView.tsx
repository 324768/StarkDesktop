import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  ExternalLink,
  GitBranch,
  Globe,
  History,
  Layers,
  ListFilter,
  Loader2,
  Network,
  Palette,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sliders,
  Sparkles,
  Store,
  Terminal,
  Trash2,
  Wallet,
  Workflow,
  X,
  Zap,
} from "lucide-react";
import type { ManagedPlugin, McpServerItem, SkillItem } from "../types";
import { PillSegmentedControl } from "./PillSegmentedControl";
import { useI18n } from "../i18n";

export const DSH_PALETTES = [
  { id: "default", name: "默认 Codex", swatch: ["#ffffff", "#18181b", "#007aff"] },
  { id: "tokyo-night", name: "Tokyo Night", swatch: ["#1a1b26", "#c0caf5", "#7aa2f7"] },
  { id: "catppuccin", name: "Catppuccin Mocha", swatch: ["#1e1e2e", "#cdd6f4", "#cba6f7"] },
  { id: "dracula", name: "Dracula", swatch: ["#282a36", "#f8f8f2", "#bd93f9"] },
  { id: "nord", name: "Nord", swatch: ["#2e3440", "#eceff4", "#88c0d0"] },
  { id: "ink-celadon", name: "水墨青瓷", swatch: ["#f3f6f4", "#1f2e2b", "#2f7a6d"] },
  { id: "parchment", name: "宣纸羊皮纸", swatch: ["#f7f2e7", "#2b241d", "#b45309"] },
];

export function renderPluginGlyph(iconKey: string, size = 19) {
  const props = { size, strokeWidth: 1.8 };
  switch (iconKey) {
    case "layers":
      return <Layers {...props} />;
    case "brain":
      return <Brain {...props} />;
    case "network":
      return <Network {...props} />;
    case "palette":
      return <Palette {...props} />;
    case "bell":
      return <Bell {...props} />;
    case "wallet":
      return <Wallet {...props} />;
    case "zap":
      return <Zap {...props} />;
    case "history":
      return <History {...props} />;
    case "activity":
      return <Activity {...props} />;
    case "workflow":
      return <Workflow {...props} />;
    case "store":
      return <Store {...props} />;
    case "code":
      return <Code2 {...props} />;
    case "book":
      return <BookOpen {...props} />;
    case "globe":
      return <Globe {...props} />;
    case "terminal":
      return <Terminal {...props} />;
    case "sparkles":
      return <Sparkles {...props} />;
    default:
      return <Plug {...props} />;
  }
}

interface PluginsMarketplaceViewProps {
  plugins: ManagedPlugin[];
  skills: SkillItem[];
  mcpServers: McpServerItem[];
  activeCwd: string;
  onTogglePlugin: (pluginId: string, enabled: boolean) => Promise<void>;
  onUpdateConfig: (pluginId: string, patch: Record<string, any>) => Promise<void>;
  onAddCustomMcp: (input: {
    name: string;
    command?: string;
    args?: string;
    url?: string;
    description?: string;
  }) => Promise<void>;
  onDeleteCustomPlugin: (pluginId: string) => Promise<void>;
  onImportGithub: (repoInput: string) => Promise<{ ok: boolean; error?: string; nativePluginId?: string }>;
  onRefresh: () => Promise<void>;
  onOpenManageSettings: () => void;
  onOpenConfigToml: () => void;
  onUseSkill: (skillName: string) => void;
  onOpenContextTab: () => void;
  onOpenCanvasTab: () => void;
  powertoolsVersion?: string;
  powertoolsHasUpdate?: boolean;
  onOpenPowertoolsModal?: () => void;
  onShowToast: (msg: string) => void;
}

const ECOSYSTEM_GROUPS: Array<{
  id: ManagedPlugin["ecosystem"];
  title: string;
}> = [
  { id: "dsh", title: "DeepSeek Harness 生态" },
  { id: "claude", title: "Claude Code 工作流与 HUD" },
  { id: "codex", title: "OpenAI Codex 开源市场" },
  { id: "mcp", title: "通用 MCP 服务器" },
];

export const PluginsMarketplaceView: React.FC<PluginsMarketplaceViewProps> = ({
  plugins,
  skills,
  activeCwd,
  onTogglePlugin,
  onUpdateConfig,
  onAddCustomMcp,
  onDeleteCustomPlugin,
  onImportGithub,
  onRefresh,
  onOpenManageSettings,
  onOpenConfigToml,
  onUseSkill,
  onOpenContextTab,
  onOpenCanvasTab,
  powertoolsVersion,
  powertoolsHasUpdate,
  onOpenPowertoolsModal,
  onShowToast,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<"plugins" | "skills">("plugins");
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "enabled" | "disabled">("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Detail / Config modal
  const [activePluginId, setActivePluginId] = useState<string | null>(null);
  const activePlugin = useMemo(
    () => plugins.find((p) => p.id === activePluginId) || null,
    [plugins, activePluginId]
  );

  // Sub-modals for "添加 ▾"
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubRepoInput, setGithubRepoInput] = useState("");
  const [importingGh, setImportingGh] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);

  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [mcpName, setMcpName] = useState("");
  const [mcpMode, setMcpMode] = useState<"stdio" | "url">("stdio");
  const [mcpCommand, setMcpCommand] = useState("npx");
  const [mcpArgs, setMcpArgs] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpDesc, setMcpDesc] = useState("");

  // Memory & Notification drafts inside config modal
  const [memDraft, setMemDraft] = useState("");
  const [memPath, setMemPath] = useState("");
  const [notifyDraft, setNotifyDraft] = useState<Record<string, any>>({});
  const [testingNotify, setTestingNotify] = useState(false);
  const [mcpCmdDraft, setMcpCmdDraft] = useState("");
  const [mcpArgsDraft, setMcpArgsDraft] = useState("");
  const [mcpUrlDraft, setMcpUrlDraft] = useState("");

  const addRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (addRef.current && !addRef.current.contains(target)) setAddMenuOpen(false);
      if (filterRef.current && !filterRef.current.contains(target)) setFilterOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (!activePlugin) return;
    if (activePlugin.kind === "memory") {
      const scope = activePlugin.id === "claude-mem" ? "project" : "mind";
      window.stark
        .readPluginMemory(scope, activeCwd)
        .then((res) => {
          setMemDraft(res?.content || "");
          setMemPath(res?.path || "");
        })
        .catch(() => {});
    } else if (activePlugin.kind === "notify") {
      setNotifyDraft({ ...(activePlugin.config || {}) });
    } else if (activePlugin.kind === "mcp") {
      setMcpCmdDraft(activePlugin.config?.command || "");
      setMcpArgsDraft(
        Array.isArray(activePlugin.config?.args)
          ? activePlugin.config.args.join(" ")
          : String(activePlugin.config?.args || "")
      );
      setMcpUrlDraft(activePlugin.config?.url || "");
    }
  }, [activePlugin?.id, activeCwd]);

  const filteredPlugins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return plugins.filter((p) => {
      if (filterMode === "enabled" && !p.enabled) return false;
      if (filterMode === "disabled" && p.enabled) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.titleZh.toLowerCase().includes(q) ||
        p.shortDesc.toLowerCase().includes(q) ||
        p.repo.toLowerCase().includes(q)
      );
    });
  }, [plugins, query, filterMode]);

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || (s.description || "").toLowerCase().includes(q)
    );
  }, [skills, query]);

  const systemSkills = useMemo(
    () => filteredSkills.filter((s) => !s.path?.includes("/.grok/skills/")),
    [filteredSkills]
  );
  const personalSkills = useMemo(
    () => filteredSkills.filter((s) => s.path?.includes("/.grok/skills/")),
    [filteredSkills]
  );

  const handleToggle = async (p: ManagedPlugin, nextVal: boolean) => {
    setBusyId(p.id);
    try {
      await onTogglePlugin(p.id, nextVal);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="plugins-market-page">
      <div className="plugins-market-inner">
        {/* Top Codex Header (Screenshot 2) */}
        <div className="plugins-market-head">
          <h1 className="plugins-market-title">{t("插件")}</h1>
          <div className="plugins-market-actions">
            <div className="plugins-search-pill">
              <Search size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
              <input
                className="plugins-search-input"
                placeholder={tab === "plugins" ? t("搜索插件") : t("搜索技能")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  className="icon-btn"
                  style={{ width: 18, height: 18 }}
                  onClick={() => setQuery("")}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              className="icon-btn"
              style={{ width: 32, height: 32 }}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefresh();
                } finally {
                  setRefreshing(false);
                }
              }}
              title={t("刷新")}
            >
              <RefreshCw size={15} className={refreshing ? "spin" : ""} />
            </button>

            <div style={{ position: "relative" }} ref={addRef}>
              <button
                className="plugins-add-btn"
                onClick={() => setAddMenuOpen((v) => !v)}
              >
                <span>{t("添加")}</span>
                <ChevronDown size={14} />
              </button>

              {addMenuOpen && (
                <div className="popover-menu" style={{ right: 0, top: "calc(100% + 6px)", width: 224 }}>
                  <button
                    className="menu-item"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setGithubModalOpen(true);
                    }}
                  >
                    <span className="menu-item-left">
                      <GitBranch size={14.5} />
                      <span>从 GitHub 导入插件/技能</span>
                    </span>
                  </button>
                  <button
                    className="menu-item"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setMcpModalOpen(true);
                    }}
                  >
                    <span className="menu-item-left">
                      <Plug size={14.5} />
                      <span>添加自定义 MCP 服务器</span>
                    </span>
                  </button>
                  <div className="menu-divider" />
                  <button
                    className="menu-item"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onOpenConfigToml();
                    }}
                  >
                    <span className="menu-item-left">
                      <Sliders size={14.5} />
                      <span>编辑 config.toml</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sub-nav Tabs & Manage / Filter row */}
        <div className="plugins-market-subnav">
          <PillSegmentedControl
            value={tab}
            onChange={setTab}
            options={[
              { value: "plugins", label: t("插件") },
              { value: "skills", label: t("技能") },
            ]}
          />

          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button className="plugins-manage-link" onClick={onOpenManageSettings}>
              <span>{t("管理")}</span>
              <ArrowUpRight size={13.5} />
            </button>

            {tab === "plugins" && (
              <div style={{ position: "relative" }} ref={filterRef}>
                <button
                  className={`icon-btn ${filterMode !== "all" ? "active" : ""}`}
                  style={{ width: 28, height: 28 }}
                  onClick={() => setFilterOpen((v) => !v)}
                  title="筛选插件状态"
                >
                  <ListFilter size={15} />
                </button>
                {filterOpen && (
                  <div className="popover-menu" style={{ right: 0, top: "calc(100% + 6px)", width: 148 }}>
                    {(
                      [
                        { id: "all", label: "全部插件" },
                        { id: "enabled", label: "仅已开启" },
                        { id: "disabled", label: "仅未开启" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        className="menu-item"
                        onClick={() => {
                          setFilterMode(opt.id);
                          setFilterOpen(false);
                        }}
                      >
                        <span>{opt.label}</span>
                        {filterMode === opt.id && <Check size={14} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* PLUGINS TAB — Categorized 2-column Codex Catalog (Screenshot 2) */}
        {tab === "plugins" ? (
          <div className="plugins-sections-stack">
            {ECOSYSTEM_GROUPS.map((grp) => {
              const items = filteredPlugins.filter((p) => p.ecosystem === grp.id);
              if (items.length === 0) return null;
              return (
                <section key={grp.id} className="plugins-cat-section">
                  <div className="plugins-cat-heading">
                    <span>{grp.title}</span>
                    <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
                  </div>

                  <div className="plugins-two-col-grid">
                    {items.map((p) => {
                      const isBusy = busyId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`plugin-market-row ${p.enabled ? "enabled" : ""}`}
                          onClick={() => {
                            if (p.id === "stark-powertools" && onOpenPowertoolsModal) {
                              onOpenPowertoolsModal();
                            } else {
                              setActivePluginId(p.id);
                            }
                          }}
                        >
                          <div
                            className="plugin-icon-tile"
                            style={{
                              background: `${p.accent}14`,
                              color: p.accent,
                            }}
                          >
                            {renderPluginGlyph(p.iconKey, 18)}
                          </div>

                          <div className="plugin-row-meta">
                            <div className="plugin-row-name">
                              <span>{p.name}</span>
                              {p.kind === "mcp" && <span className="plugin-mini-tag">MCP</span>}
                              {p.id === "stark-powertools" && powertoolsVersion && (
                                <span className="plugin-mini-tag">v{powertoolsVersion}</span>
                              )}
                              {p.id === "stark-powertools" && powertoolsHasUpdate && (
                                <span className="pt-mini-update-dot" title="上游有新版本可更新" />
                              )}
                            </div>
                            <div className="plugin-row-desc">{p.shortDesc}</div>
                          </div>

                          <div
                            className="plugin-row-control"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isBusy ? (
                              <Loader2 size={16} className="spin" style={{ color: "var(--text-muted)" }} />
                            ) : p.enabled ? (
                              <button
                                type="button"
                                role="switch"
                                aria-checked={true}
                                className="ios-switch on"
                                onClick={() => handleToggle(p, false)}
                                title="点击关闭插件"
                              >
                                <span className="ios-switch-thumb" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="plugin-plus-btn"
                                onClick={() => handleToggle(p, true)}
                                title="点击开启插件"
                              >
                                <Plus size={17} strokeWidth={1.8} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            {filteredPlugins.length === 0 && (
              <div className="card-box" style={{ textAlign: "center", padding: 36, color: "var(--text-muted)" }}>
                未找到匹配的开源插件
              </div>
            )}
          </div>
        ) : (
          /* SKILLS TAB — Exact Codex 2-Column Skills Layout (Screenshot 4) */
          <div className="plugins-sections-stack">
            <section className="plugins-cat-section">
              <div className="plugins-cat-heading">
                <span>系统</span>
                <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
              </div>
              {systemSkills.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "8px 0" }}>
                  未发现系统技能
                </div>
              ) : (
                <div className="plugins-two-col-grid">
                  {systemSkills.map((sk) => (
                    <button
                      key={sk.name}
                      className="plugin-market-row"
                      onClick={() => onUseSkill(sk.name)}
                      title={`点击在聊天中使用 /${sk.name}`}
                    >
                      <div
                        className="plugin-icon-tile"
                        style={{ background: "rgba(37, 99, 235, 0.1)", color: "#2563eb" }}
                      >
                        <Sparkles size={17} />
                      </div>
                      <div className="plugin-row-meta">
                        <div className="plugin-row-name">{sk.name}</div>
                        <div className="plugin-row-desc">{sk.description || "本地系统技能"}</div>
                      </div>
                      <span className="plugin-skill-check">
                        <Check size={15} strokeWidth={2} />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="plugins-cat-section">
              <div className="plugins-cat-heading">
                <span>个人</span>
                <ChevronRight size={14} style={{ color: "var(--text-muted)" }} />
              </div>
              {personalSkills.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "8px 0" }}>
                  暂无个人技能（开启 Superpowers / GSD 或从 GitHub 导入 SKILL.md 后自动显示在此）
                </div>
              ) : (
                <div className="plugins-two-col-grid">
                  {personalSkills.map((sk) => (
                    <button
                      key={sk.name}
                      className="plugin-market-row"
                      onClick={() => onUseSkill(sk.name)}
                      title={`点击在聊天中使用 /${sk.name}`}
                    >
                      <div
                        className="plugin-icon-tile"
                        style={{ background: "rgba(139, 92, 246, 0.12)", color: "#7c3aed" }}
                      >
                        <Zap size={17} />
                      </div>
                      <div className="plugin-row-meta">
                        <div className="plugin-row-name">{sk.name}</div>
                        <div className="plugin-row-desc">{sk.description || "~/.grok/skills"}</div>
                      </div>
                      <span className="plugin-skill-check">
                        <Check size={15} strokeWidth={2} />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Plugin Detail & Live Configuration Modal */}
      {activePlugin && (
        <div className="modal-backdrop" onClick={() => setActivePluginId(null)}>
          <div
            className="profile-modal-card"
            style={{ width: 540, maxHeight: "86vh", overflowY: "auto" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="profile-modal-head">
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  className="plugin-icon-tile"
                  style={{
                    background: `${activePlugin.accent}18`,
                    color: activePlugin.accent,
                    width: 42,
                    height: 42,
                  }}
                >
                  {renderPluginGlyph(activePlugin.iconKey, 20)}
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 600 }}>{activePlugin.name}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {activePlugin.titleZh} · {activePlugin.repo}
                  </div>
                </div>
              </div>
              <button
                className="profile-modal-close"
                onClick={() => setActivePluginId(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55 }}>
              {activePlugin.longDesc}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "11px 14px",
                borderRadius: 12,
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-canvas)",
              }}
            >
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>启用插件</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {activePlugin.enabled ? "当前已开启并生效" : "当前未开启"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={activePlugin.enabled}
                className={`ios-switch ${activePlugin.enabled ? "on" : ""}`}
                disabled={busyId === activePlugin.id}
                onClick={() => handleToggle(activePlugin, !activePlugin.enabled)}
              >
                <span className="ios-switch-thumb" />
              </button>
            </div>

            {/* Quick launch buttons for Powertools, Context Inspector & Architecture Canvas */}
            {activePlugin.id === "stark-powertools" && onOpenPowertoolsModal && (
              <button
                className="btn-primary"
                style={{ alignSelf: "flex-start" }}
                onClick={() => {
                  setActivePluginId(null);
                  onOpenPowertoolsModal();
                }}
              >
                打开 Powertools 控制面板与上游更新器
              </button>
            )}

            {activePlugin.id === "dsh-context" && activePlugin.enabled && (
              <button
                className="btn-primary"
                style={{ alignSelf: "flex-start" }}
                onClick={() => {
                  setActivePluginId(null);
                  onOpenContextTab();
                }}
              >
                立即打开 Context 上下文透视面板
              </button>
            )}

            {activePlugin.id === "archify-dsh" && activePlugin.enabled && (
              <button
                className="btn-primary"
                style={{ alignSelf: "flex-start" }}
                onClick={() => {
                  setActivePluginId(null);
                  onOpenCanvasTab();
                }}
              >
                立即打开右侧架构图画布
              </button>
            )}

            {/* Theme Studio Palette Picker */}
            {activePlugin.id === "dsh-themes" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>选择开源主题配色</div>
                <div className="dsh-palette-grid">
                  {DSH_PALETTES.map((pal) => {
                    const selected = (activePlugin.config?.palette || "default") === pal.id;
                    return (
                      <button
                        key={pal.id}
                        type="button"
                        className={`dsh-palette-chip ${selected ? "active" : ""}`}
                        onClick={async () => {
                          if (!activePlugin.enabled) await handleToggle(activePlugin, true);
                          await onUpdateConfig(activePlugin.id, { palette: pal.id });
                          onShowToast(`已切换配色方案：${pal.name}`);
                        }}
                      >
                        <span className="dsh-swatch-dots">
                          {pal.swatch.map((hex, i) => (
                            <span key={i} style={{ background: hex }} />
                          ))}
                        </span>
                        <span>{pal.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Memory Editor for MindMem & Claude-Mem */}
            {activePlugin.kind === "memory" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {activePlugin.id === "claude-mem" ? "当前项目持久化记忆" : "MindMem 长期记忆库"}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "monospace" }}>
                    {memPath}
                  </span>
                </div>
                <textarea
                  className="text-input"
                  rows={7}
                  style={{ width: "100%", fontFamily: '"SF Mono", ui-monospace, monospace', fontSize: 12 }}
                  value={memDraft}
                  onChange={(e) => setMemDraft(e.target.value)}
                />
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    className="btn-primary"
                    onClick={async () => {
                      const scope = activePlugin.id === "claude-mem" ? "project" : "mind";
                      await window.stark.writePluginMemory(scope, activeCwd, memDraft);
                      onShowToast("已保存插件记忆文件");
                    }}
                  >
                    保存记忆
                  </button>
                </div>
              </div>
            )}

            {/* Telegram & Feishu Webhook Config */}
            {activePlugin.kind === "notify" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div>
                  <label className="provider-field-label">Telegram Bot Token</label>
                  <input
                    className="text-input"
                    style={{ width: "100%" }}
                    placeholder="123456789:ABCdef..."
                    value={notifyDraft.telegramToken || ""}
                    onChange={(e) =>
                      setNotifyDraft((prev) => ({ ...prev, telegramToken: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="provider-field-label">Telegram Chat ID</label>
                  <input
                    className="text-input"
                    style={{ width: "100%" }}
                    placeholder="例如：123456789"
                    value={notifyDraft.telegramChatId || ""}
                    onChange={(e) =>
                      setNotifyDraft((prev) => ({ ...prev, telegramChatId: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="provider-field-label">飞书 / Lark 机器人 Webhook URL</label>
                  <input
                    className="text-input"
                    style={{ width: "100%" }}
                    placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                    value={notifyDraft.feishuWebhook || ""}
                    onChange={(e) =>
                      setNotifyDraft((prev) => ({ ...prev, feishuWebhook: e.target.value }))
                    }
                  />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    className="btn-secondary"
                    disabled={testingNotify}
                    onClick={async () => {
                      setTestingNotify(true);
                      try {
                        const res = await window.stark.sendPluginNotification({
                          title: "测试通知",
                          message: "来自 S.T.A.R.K. Desktop 的真实 Webhook 连通性测试 ✅",
                          overrideConfig: notifyDraft,
                        });
                        onShowToast(res.ok ? "测试通知已发送成功！" : res.error || "发送失败，请检查凭证");
                      } finally {
                        setTestingNotify(false);
                      }
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <Send size={13} />
                      发送测试通知
                    </span>
                  </button>
                  <button
                    className="btn-primary"
                    onClick={async () => {
                      await onUpdateConfig(activePlugin.id, notifyDraft);
                      onShowToast("已保存通知配置");
                    }}
                  >
                    保存配置
                  </button>
                </div>
              </div>
            )}

            {/* MCP Server Command/URL Config */}
            {activePlugin.kind === "mcp" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  开启时自动写入 ~/.grok/config.toml 下的 [mcp_servers.{activePlugin.mcpServerName || activePlugin.id}]
                </div>
                {mcpUrlDraft ? (
                  <div>
                    <label className="provider-field-label">MCP Server URL</label>
                    <input
                      className="text-input"
                      style={{ width: "100%" }}
                      value={mcpUrlDraft}
                      onChange={(e) => setMcpUrlDraft(e.target.value)}
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="provider-field-label">启动命令 (Command)</label>
                      <input
                        className="text-input"
                        style={{ width: "100%", fontFamily: "monospace" }}
                        value={mcpCommandDraftSafe(mcpCmdDraft)}
                        onChange={(e) => setMcpCmdDraft(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="provider-field-label">启动参数 (Args，空格分隔)</label>
                      <input
                        className="text-input"
                        style={{ width: "100%", fontFamily: "monospace" }}
                        value={mcpArgsDraft}
                        onChange={(e) => setMcpArgsDraft(e.target.value)}
                      />
                    </div>
                  </>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    className="btn-primary"
                    onClick={async () => {
                      const patch = mcpUrlDraft
                        ? { url: mcpUrlDraft.trim() }
                        : {
                            command: mcpCmdDraft.trim() || "npx",
                            args: mcpArgsDraft.trim().split(/\s+/).filter(Boolean),
                          };
                      await onUpdateConfig(activePlugin.id, patch);
                      onShowToast("已更新 MCP 启动配置");
                    }}
                  >
                    保存 MCP 配置
                  </button>
                </div>
              </div>
            )}

            {/* Codex Marketplace Direct Import Action */}
            {activePlugin.id === "codex-github-marketplace" && (
              <button
                className="btn-primary"
                style={{ alignSelf: "flex-start" }}
                onClick={() => {
                  setActivePluginId(null);
                  setGithubModalOpen(true);
                }}
              >
                打开 GitHub 仓库导入器
              </button>
            )}

            <div className="profile-modal-footer" style={{ justifyContent: "space-between", paddingTop: 6 }}>
              <div style={{ display: "flex", gap: 8 }}>
                {activePlugin.repoUrl && (
                  <button
                    className="btn-secondary"
                    onClick={() => window.stark.openExternal(activePlugin.repoUrl)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <ExternalLink size={13} />
                      GitHub 仓库
                    </span>
                  </button>
                )}
                {activePlugin.custom && (
                  <button
                    className="btn-danger-soft"
                    onClick={async () => {
                      const delId = activePlugin.id;
                      setActivePluginId(null);
                      await onDeleteCustomPlugin(delId);
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <Trash2 size={13} />
                      删除插件
                    </span>
                  </button>
                )}
              </div>
              <button className="btn-secondary" onClick={() => setActivePluginId(null)}>
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import from GitHub Modal */}
      {githubModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!importingGh) {
              setGithubError(null);
              setGithubModalOpen(false);
            }
          }}
        >
          <div className="profile-modal-card" style={{ width: 490 }} onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">从 GitHub 导入开源插件 / 技能</span>
              <button
                className="profile-modal-close"
                disabled={importingGh}
                onClick={() => {
                  setGithubError(null);
                  setGithubModalOpen(false);
                }}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
              支持 Codex (`openai/plugins`)、Claude Code、DSH 与 `WhiteBr1ck/agy-powertools` 开源仓库。优先走 GitHub Tarball 极速拉取并解析 `plugin.json`、`SKILL.md` 与 `.mcp.json`。
            </div>
            <input
              autoFocus
              className="text-input"
              style={{ width: "100%" }}
              placeholder="输入 owner/repo 或完整 GitHub URL（如 openai/plugins）"
              value={githubRepoInput}
              onChange={(e) => {
                setGithubRepoInput(e.target.value);
                if (githubError) setGithubError(null);
              }}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && githubRepoInput.trim() && !importingGh) {
                  setImportingGh(true);
                  setGithubError(null);
                  try {
                    const res = await onImportGithub(githubRepoInput.trim());
                    if (res?.ok) {
                      setGithubRepoInput("");
                      setGithubModalOpen(false);
                      if (res.nativePluginId === "stark-powertools" && onOpenPowertoolsModal) {
                        onOpenPowertoolsModal();
                      }
                    } else {
                      setGithubError(res?.error || "拉取仓库失败，请检查网络或代理设置");
                    }
                  } finally {
                    setImportingGh(false);
                  }
                }
              }}
            />
            {githubError && <div className="pt-error-inline">{githubError}</div>}
            <div className="profile-modal-footer">
              <button
                className="btn-secondary"
                disabled={importingGh}
                onClick={() => {
                  setGithubError(null);
                  setGithubModalOpen(false);
                }}
              >
                取消
              </button>
              <button
                className="btn-primary"
                disabled={!githubRepoInput.trim() || importingGh}
                onClick={async () => {
                  setImportingGh(true);
                  setGithubError(null);
                  try {
                    const res = await onImportGithub(githubRepoInput.trim());
                    if (res?.ok) {
                      setGithubRepoInput("");
                      setGithubModalOpen(false);
                      if (res.nativePluginId === "stark-powertools" && onOpenPowertoolsModal) {
                        onOpenPowertoolsModal();
                      }
                    } else {
                      setGithubError(res?.error || "拉取仓库失败，请检查网络或代理设置");
                    }
                  } finally {
                    setImportingGh(false);
                  }
                }}
              >
                {importingGh ? "正在拉取并解析..." : "拉取并导入"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Custom MCP Modal */}
      {mcpModalOpen && (
        <div className="modal-backdrop" onClick={() => setMcpModalOpen(false)}>
          <div className="profile-modal-card" style={{ width: 490 }} onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-head">
              <span className="profile-modal-title">添加自定义 MCP 服务器</span>
              <button className="profile-modal-close" onClick={() => setMcpModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className={mcpMode === "stdio" ? "btn-primary" : "btn-secondary"}
                onClick={() => setMcpMode("stdio")}
              >
                本地命令 (stdio)
              </button>
              <button
                className={mcpMode === "url" ? "btn-primary" : "btn-secondary"}
                onClick={() => setMcpMode("url")}
              >
                远程 URL (HTTP/SSE)
              </button>
            </div>
            <input
              className="text-input"
              placeholder="MCP 名称（如 github-mcp）"
              value={mcpName}
              onChange={(e) => setMcpName(e.target.value)}
            />
            {mcpMode === "stdio" ? (
              <>
                <input
                  className="text-input"
                  placeholder="启动命令（如 npx / uvx / node）"
                  value={mcpCommand}
                  onChange={(e) => setMcpCommand(e.target.value)}
                />
                <input
                  className="text-input"
                  placeholder="参数（空格分隔，如 -y @modelcontextprotocol/server-github）"
                  value={mcpArgs}
                  onChange={(e) => setMcpArgs(e.target.value)}
                />
              </>
            ) : (
              <input
                className="text-input"
                placeholder="MCP Server URL（如 https://...）"
                value={mcpUrl}
                onChange={(e) => setMcpUrl(e.target.value)}
              />
            )}
            <input
              className="text-input"
              placeholder="简短描述（可选）"
              value={mcpDesc}
              onChange={(e) => setMcpDesc(e.target.value)}
            />
            <div className="profile-modal-footer">
              <button className="btn-secondary" onClick={() => setMcpModalOpen(false)}>
                取消
              </button>
              <button
                className="btn-primary"
                disabled={!mcpName.trim() || (mcpMode === "url" ? !mcpUrl.trim() : !mcpCommand.trim())}
                onClick={async () => {
                  await onAddCustomMcp(
                    mcpMode === "url"
                      ? { name: mcpName.trim(), url: mcpUrl.trim(), description: mcpDesc.trim() }
                      : {
                          name: mcpName.trim(),
                          command: mcpCommand.trim(),
                          args: mcpArgs.trim(),
                          description: mcpDesc.trim(),
                        }
                  );
                  setMcpName("");
                  setMcpArgs("");
                  setMcpUrl("");
                  setMcpDesc("");
                  setMcpModalOpen(false);
                }}
              >
                添加并启用
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function mcpCommandDraftSafe(v: string) {
  return v || "";
}
