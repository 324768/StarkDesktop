import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  CalendarClock,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCode2,
  Globe,
  HeartPulse,
  LayoutPanelLeft,
  Play,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AutomationTask,
  BackendStatus,
  BotProfile,
  FeaturedWorkItem,
  GitRepoStatus,
  GitWorktreeItem,
  LocalAgentItem,
  McpServerItem,
  PluginItem,
  SiteEntry,
  SkillItem,
} from "../types";
import { BotAvatar } from "./BotCharacter";
import { DiffDrawer } from "./DiffDrawer";

export const AutomationsView: React.FC<{
  activeCwd: string;
  tasks: AutomationTask[];
  onSaveTasks: (next: AutomationTask[]) => void;
  onRunTaskNow: (task: AutomationTask) => void;
}> = ({ activeCwd, tasks, onSaveTasks, onRunTaskNow }) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState(60);

  const handleCreate = () => {
    if (!name.trim() || !prompt.trim()) return;
    const item: AutomationTask = {
      id: `auto-${Date.now().toString(36)}`,
      name: name.trim(),
      prompt: prompt.trim(),
      cwd: activeCwd,
      intervalMinutes: Math.max(5, intervalMinutes),
      enabled: true,
    };
    onSaveTasks([item, ...tasks]);
    setName("");
    setPrompt("");
    setCreating(false);
  };

  return (
    <div className="page-view">
      <div className="page-view-inner">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h1 className="settings-page-title" style={{ fontSize: 22 }}>定时任务</h1>
            <p className="settings-page-subtitle" style={{ marginBottom: 0 }}>
              在本地按计划自动执行 S.T.A.R.K. Agent 任务（数据持久化保存在 ~/.stark/automations.json）
            </p>
          </div>
          <button className="btn-primary" onClick={() => setCreating((v) => !v)}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Plus size={14} />
              新建定时任务
            </span>
          </button>
        </div>

        {creating && (
          <div className="card-box" style={{ marginBottom: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              className="text-input"
              placeholder="任务名称（如：每日代码检查）"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <textarea
              className="text-input"
              rows={3}
              placeholder="输入要执行的提示词..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <label style={{ fontSize: 12.5, color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 8 }}>
                执行间隔（分钟）
                <input
                  type="number"
                  min={5}
                  className="text-input"
                  style={{ width: 90 }}
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value) || 60)}
                />
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn-secondary" onClick={() => setCreating(false)}>
                  取消
                </button>
                <button className="btn-primary" disabled={!name.trim() || !prompt.trim()} onClick={handleCreate}>
                  保存任务
                </button>
              </div>
            </div>
          </div>
        )}

        {tasks.length === 0 ? (
          <div className="card-box" style={{ textAlign: "center", padding: 36, color: "var(--text-muted)" }}>
            <CalendarClock size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div style={{ fontSize: 13.5 }}>暂无定时任务</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>点击右上角「新建定时任务」创建你的第一个自动化任务</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {tasks.map((task) => (
              <div key={task.id} className="card-box" style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{task.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 3 }}>{task.prompt}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 6 }}>
                    目录：{task.cwd} · 每 {task.intervalMinutes} 分钟
                    {task.lastRunAt ? ` · 上次运行 ${new Date(task.lastRunAt).toLocaleTimeString()}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button className="btn-secondary" onClick={() => onRunTaskNow(task)}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Play size={12} />
                      立即运行
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => onSaveTasks(tasks.filter((t) => t.id !== task.id))}
                    title="删除任务"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const LibraryView: React.FC<{
  activeCwd: string;
  skills: SkillItem[];
  onUseSkill: (skillName: string) => void;
}> = ({ activeCwd, skills, onUseSkill }) => (
  <div className="page-view">
    <div className="page-view-inner">
      <h1 className="settings-page-title" style={{ fontSize: 22 }}>资料空间</h1>
      <p className="settings-page-subtitle">当前工作区已发现的真实 Skills 技能库（{activeCwd}）</p>

      {skills.length === 0 ? (
        <div className="card-box" style={{ textAlign: "center", padding: 36, color: "var(--text-muted)" }}>
          <BookOpen size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
          <div>当前目录未发现技能文件</div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {skills.map((sk) => (
            <div key={sk.name} className="card-box" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                  <Sparkles size={14} style={{ color: "var(--accent-blue)" }} />
                  {sk.name}
                </span>
                <button className="btn-secondary" style={{ padding: "3px 8px", fontSize: 11.5 }} onClick={() => onUseSkill(sk.name)}>
                  在聊天中使用
                </button>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                {sk.description || "无描述"}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);

export const PluginsView: React.FC<{
  plugins: PluginItem[];
  mcpServers: McpServerItem[];
  onOpenConfig: () => void;
}> = ({ plugins, mcpServers, onOpenConfig }) => (
  <div className="page-view">
    <div className="page-view-inner">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
        <div>
          <h1 className="settings-page-title" style={{ fontSize: 22 }}>插件与 MCP</h1>
          <p className="settings-page-subtitle" style={{ marginBottom: 0 }}>
            实时读取自本地 Agent 引擎的插件与 MCP 服务器
          </p>
        </div>
        <button className="btn-secondary" onClick={onOpenConfig}>
          编辑配置文件
        </button>
      </div>

      <div className="settings-subhead">已安装插件 ({plugins.length})</div>
      {plugins.length === 0 ? (
        <div className="card-box" style={{ color: "var(--text-muted)", fontSize: 13 }}>
          暂无已安装插件。
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {plugins.map((p) => (
            <div key={p.name} className="card-box">
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600 }}>
                <Puzzle size={14} />
                <span>{p.name}</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
                {p.description || p.source || "本地插件"}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="settings-subhead">MCP 服务器 ({mcpServers.length})</div>
      {mcpServers.length === 0 ? (
        <div className="card-box" style={{ color: "var(--text-muted)", fontSize: 13 }}>
          暂无已配置的 MCP 服务器。
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
          {mcpServers.map((m) => (
            <div key={m.name} className="card-box">
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 600 }}>
                <Plug size={14} />
                <span>{m.displayName || m.name}</span>
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 6 }}>
                {m.url || m.command || m.type} · {m.session?.status || "configured"}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);

export const HealthView: React.FC<{
  backendStatus: BackendStatus | null;
  onRestartBackend: () => void;
}> = ({ backendStatus, onRestartBackend }) => {
  const [doctor, setDoctor] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const runCheck = async () => {
    setLoading(true);
    try {
      const res = await window.stark.runDoctor();
      setDoctor(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runCheck();
  }, []);

  return (
    <div className="page-view">
      <div className="page-view-inner">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div>
            <h1 className="settings-page-title" style={{ fontSize: 22 }}>系统健康</h1>
            <p className="settings-page-subtitle" style={{ marginBottom: 0 }}>
              实时诊断 S.T.A.R.K. Agent 引擎、麦克风、剪贴板与运行环境
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-secondary" onClick={runCheck} disabled={loading}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <RefreshCw size={13} className={loading ? "spin" : ""} />
                重新检测
              </span>
            </button>
            <button className="btn-primary" onClick={onRestartBackend}>
              重启引擎
            </button>
          </div>
        </div>

        <div className="card-box" style={{ marginBottom: 14 }}>
          <div className="settings-row-line" style={{ paddingTop: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <HeartPulse size={16} style={{ color: backendStatus?.running ? "var(--diff-add-fg)" : "var(--danger-fg)" }} />
              <div>
                <div className="settings-row-label">ACP Agent 引擎</div>
                <div className="settings-row-desc" style={{ fontFamily: '"SF Mono", ui-monospace, monospace' }}>
                  {backendStatus?.binaryPath || "未找到二进制"}
                </div>
              </div>
            </div>
            <span className="soft-pill">
              <span className={`status-dot ${backendStatus?.running ? "online" : "offline"}`} />
              {backendStatus?.running ? "正常" : "离线"}
            </span>
          </div>

          {doctor?.facts?.voice && (
            <div className="settings-row-line">
              <div>
                <div className="settings-row-label">语音麦克风</div>
                <div className="settings-row-desc">
                  {doctor.facts.voice.name || "默认设备"} {doctor.facts.voice.detail ? `(${doctor.facts.voice.detail})` : ""}
                </div>
              </div>
              <span className="soft-pill">
                <CheckCircle2 size={13} style={{ color: "var(--diff-add-fg)" }} />
                {doctor.facts.voice.status}
              </span>
            </div>
          )}

          {doctor?.facts?.clipboard && (
            <div className="settings-row-line" style={{ borderBottom: "none", paddingBottom: 4 }}>
              <div>
                <div className="settings-row-label">系统剪贴板与图形环境</div>
                <div className="settings-row-desc">
                  工具：{doctor.facts.clipboard.nativeTool || "native"} · 显示服务：{doctor.facts.clipboard.displayServer || "macOS"}
                </div>
              </div>
              <span className="soft-pill">
                <CheckCircle2 size={13} style={{ color: "var(--diff-add-fg)" }} />
                {doctor.facts.clipboard.delivery || "可用"}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const SitesView: React.FC<{
  sites: SiteEntry[];
  featuredWorks: FeaturedWorkItem[];
  onSaveSites: (next: SiteEntry[]) => void;
  onPreviewInSide: (title: string, url: string) => void;
  onShowToast: (msg: string) => void;
}> = ({ sites, featuredWorks, onSaveSites, onPreviewInSide, onShowToast }) => {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");

  const normalizeUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?/i.test(trimmed)) return `http://${trimmed}`;
    return `https://${trimmed}`;
  };

  const handleAdd = () => {
    const cleanUrl = normalizeUrl(url);
    if (!name.trim() || !cleanUrl) return;
    const next: SiteEntry = {
      id: `site-${Date.now().toString(36)}`,
      name: name.trim(),
      url: cleanUrl,
      description: description.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    onSaveSites([next, ...sites]);
    setName("");
    setUrl("");
    setDescription("");
    setAdding(false);
    onShowToast(`已添加站点 ${next.name}`);
  };

  const allProfileSites = featuredWorks.filter((w) => w.url);

  return (
    <div className="page-view">
      <div className="page-view-inner">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div>
            <h1 className="settings-page-title" style={{ fontSize: 22 }}>站点</h1>
            <p className="settings-page-subtitle" style={{ marginBottom: 0 }}>
              管理本地开发服务、预览地址与常用 Web 站点（支持右侧分屏实时预览，数据保存于 ~/.stark/desktop-state.json）
            </p>
          </div>
          <button className="btn-primary" onClick={() => setAdding((v) => !v)}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Plus size={14} />
              添加站点
            </span>
          </button>
        </div>

        {adding && (
          <div className="card-box" style={{ marginBottom: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              className="text-input"
              placeholder="站点名称（如：本地前端开发服）"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className="text-input"
              placeholder="URL（如：http://localhost:5173 或 https://...）"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <input
              className="text-input"
              placeholder="备注说明（可选）"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button className="btn-secondary" onClick={() => setAdding(false)}>
                取消
              </button>
              <button className="btn-primary" disabled={!name.trim() || !url.trim()} onClick={handleAdd}>
                保存站点
              </button>
            </div>
          </div>
        )}

        {sites.length === 0 && allProfileSites.length === 0 ? (
          <div className="card-box" style={{ textAlign: "center", padding: 36, color: "var(--text-muted)" }}>
            <Globe size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div style={{ fontSize: 13.5 }}>暂无已保存的站点</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>点击右上角「添加站点」保存本地开发服务器或常用网站地址</div>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 12 }}>
            {sites.map((site) => (
              <div key={site.id} className="card-box" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                      <Globe size={14} style={{ color: "var(--accent-blue)", flexShrink: 0 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {site.name}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--text-muted)",
                        marginTop: 3,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {site.url}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => onSaveSites(sites.filter((s) => s.id !== site.id))}
                    title="移除站点"
                  >
                    <Trash2 size={13.5} />
                  </button>
                </div>
                {site.description && (
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                    {site.description}
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto" }}>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() => onPreviewInSide(site.name, site.url)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <LayoutPanelLeft size={12.5} />
                      分屏预览
                    </span>
                  </button>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() => window.stark.openExternal(site.url)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <ExternalLink size={12.5} />
                      打开
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    style={{ width: 26, height: 26, marginLeft: "auto" }}
                    onClick={async () => {
                      await window.stark.copyText(site.url);
                      onShowToast("已复制站点地址");
                    }}
                    title="复制链接"
                  >
                    <Copy size={13} />
                  </button>
                </div>
              </div>
            ))}

            {allProfileSites.map((work) => (
              <div key={`feat-${work.id}`} className="card-box" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                    <Globe size={14} style={{ color: "var(--text-secondary)", flexShrink: 0 }} />
                    <span>{work.title}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>{work.url}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto" }}>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() => onPreviewInSide(work.title, work.url)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <LayoutPanelLeft size={12.5} />
                      分屏预览
                    </span>
                  </button>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() => window.stark.openExternal(work.url)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <ExternalLink size={12.5} />
                      打开
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const AgentsView: React.FC<{
  localAgents: LocalAgentItem[];
  omnitrixBots: BotProfile[];
  onOpenOmnitrixBot: (botId: string) => void;
  onUseAgentInChat: (agent: LocalAgentItem) => void;
  onInspectFile: (filePath: string) => void;
  onRefresh: () => void;
}> = ({
  localAgents,
  omnitrixBots,
  onOpenOmnitrixBot,
  onUseAgentInChat,
  onInspectFile,
  onRefresh,
}) => {
  const kindLabel = (k: LocalAgentItem["kind"]) =>
    k === "agent" ? "内置智能体" : k === "role" ? "角色模板" : "人格配置";

  return (
    <div className="page-view">
      <div className="page-view-inner">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
          <div>
            <h1 className="settings-page-title" style={{ fontSize: 22 }}>智能体</h1>
            <p className="settings-page-subtitle" style={{ marginBottom: 0 }}>
              实时读取本地 F.R.I.D.A.Y 协作团队与 ~/.grok/bundled 下的引擎智能体配置
            </p>
          </div>
          <button className="btn-secondary" onClick={onRefresh}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <RefreshCw size={13} />
              刷新列表
            </span>
          </button>
        </div>

        <div className="settings-subhead">F.R.I.D.A.Y 团队成员 ({omnitrixBots.length})</div>
        {omnitrixBots.length === 0 ? (
          <div className="card-box" style={{ color: "var(--text-muted)", fontSize: 13 }}>
            暂无 F.R.I.D.A.Y 成员。
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 12 }}>
            {omnitrixBots.map((bot) => (
              <div key={bot.id} className="card-box" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <BotAvatar character={bot.character} color={bot.color} size={32} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{bot.name}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{bot.role}</div>
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() => onOpenOmnitrixBot(bot.id)}
                  >
                    前往 F.R.I.D.A.Y 对话
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="settings-subhead">引擎内置智能体与角色 ({localAgents.length})</div>
        {localAgents.length === 0 ? (
          <div className="card-box" style={{ color: "var(--text-muted)", fontSize: 13 }}>
            未在 ~/.grok/bundled 检测到智能体或角色文件。
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))", gap: 12 }}>
            {localAgents.map((ag) => (
              <div key={ag.id} className="card-box" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 13.5 }}>
                    <Bot size={14.5} style={{ color: "var(--accent-blue)" }} />
                    {ag.name}
                  </span>
                  <span className="soft-pill" style={{ fontSize: 11, padding: "2px 8px" }}>
                    {kindLabel(ag.kind)}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    lineHeight: 1.5,
                    display: "-webkit-box",
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {ag.description || ag.filePath}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto", paddingTop: 4 }}>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: 12, padding: "4px 10px" }}
                    onClick={() => onUseAgentInChat(ag)}
                  >
                    在聊天中调用
                  </button>
                  <button
                    className="icon-btn"
                    style={{ width: 26, height: 26, marginLeft: "auto" }}
                    onClick={() => onInspectFile(ag.filePath)}
                    title={`查看源文件: ${ag.filePath}`}
                  >
                    <FileCode2 size={13.5} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const FullReviewView: React.FC<{
  activeCwd: string;
  gitStatus: GitRepoStatus | null;
  worktrees: GitWorktreeItem[];
  onRefresh: () => void;
  onSelectWorktree: (wtPath: string) => void;
  onCreateWorktree: (name?: string) => void;
  onRemoveWorktree: (wtPath: string) => void;
}> = (props) => (
  <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
    <DiffDrawer {...props} fullWidth onClose={() => {}} />
  </div>
);
