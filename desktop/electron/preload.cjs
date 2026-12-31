const { contextBridge, ipcRenderer } = require("electron");

const updateChannel = engine => engine === "codex" ? "codex-update:" : "engine:";

contextBridge.exposeInMainWorld("stark", {
  // App & State
  ...(process.platform === "win32" && {
    openApplicationMenu: () => ipcRenderer.invoke("window:application-menu"),
  }),
  getAppInfo: () => ipcRenderer.invoke("app:info"),
  engineUpdateStatus: engine => ipcRenderer.invoke(updateChannel(engine) + "status"),
  engineUpdateCheck: engine => ipcRenderer.invoke(updateChannel(engine) + "check"),
  engineUpdateConfigure: (patch, engine) => ipcRenderer.invoke(updateChannel(engine) + "configure", patch),
  engineUpdateApply: engine => ipcRenderer.invoke(updateChannel(engine) + "apply"),
  engineUpdateDefer: engine => ipcRenderer.invoke(updateChannel(engine) + "defer"),
  engineUpdateRollback: engine => ipcRenderer.invoke(updateChannel(engine) + "rollback"),
  onEngineUpdate: cb => {
    const handler = (_, state) => cb(state);
    ipcRenderer.on("engine:changed", handler);
    return () => ipcRenderer.removeListener("engine:changed", handler);
  },
  onOpenEngineUpdates: cb => {
    const handler = () => cb();
    ipcRenderer.on("engine:open", handler);
    return () => ipcRenderer.removeListener("engine:open", handler);
  },
  runDoctor: () => ipcRenderer.invoke("app:doctor"),
  getState: () => ipcRenderer.invoke("state:get"),
  saveState: (patch) => ipcRenderer.invoke("state:save", patch),
  listAutomations: () => ipcRenderer.invoke("automations:list"),
  saveAutomations: (items) => ipcRenderer.invoke("automations:save", items),
  openNewWindow: (opts) => ipcRenderer.invoke("window:new", opts),
  setTheme: (theme) => ipcRenderer.invoke("window:set-theme", theme),
  setVibrancy: (enabled) => ipcRenderer.invoke("window:set-vibrancy", enabled),
  voiceGetPermissions: () => ipcRenderer.invoke("voice:get-permissions"),
  voiceRequestMic: () => ipcRenderer.invoke("voice:request-mic"),
  voiceOpenPermissionPane: (kind) => ipcRenderer.invoke("voice:open-permission-pane", kind),
  voiceSyncShortcuts: (voiceCfg) => ipcRenderer.invoke("voice:sync-shortcuts", voiceCfg),
  voicePauseMedia: () => ipcRenderer.invoke("voice:pause-media"),
  voiceResumeMedia: () => ipcRenderer.invoke("voice:resume-media"),
  voiceListRecordings: () => ipcRenderer.invoke("voice:list-recordings"),
  voiceSaveRecording: (input) => ipcRenderer.invoke("voice:save-recording", input),
  voiceReadRecordingAudio: (id) => ipcRenderer.invoke("voice:read-recording-audio", id),
  voiceDeleteRecording: (id) => ipcRenderer.invoke("voice:delete-recording", id),
  notificationsListSounds: () => ipcRenderer.invoke("notifications:list-sounds"),
  notificationsPreviewSound: (soundId) => ipcRenderer.invoke("notifications:preview-sound", soundId),
  notificationsNotify: (payload) => ipcRenderer.invoke("notifications:notify", payload),
  setDockLogo: (series, variant, theme) => ipcRenderer.invoke("window:set-dock-logo", series, variant, theme),
  listDockIcons: (tone) => ipcRenderer.invoke("dock-icons:list", tone),
  pickDockIconFile: () => ipcRenderer.invoke("dock-icons:pick-file"),
  saveCustomDockIcon: (input) => ipcRenderer.invoke("dock-icons:save-custom", input),
  applyDockIcon: (input) => ipcRenderer.invoke("dock-icons:apply", input),
  deleteCustomDockIcon: (id) => ipcRenderer.invoke("dock-icons:delete-custom", id),
  listWelcomeLogos: () => ipcRenderer.invoke("welcome-logos:list"),
  pickWelcomeLogoFile: () => ipcRenderer.invoke("welcome-logos:pick-file"),
  saveWelcomeLogoData: (input) => ipcRenderer.invoke("welcome-logos:save-data", input),
  applyWelcomeLogo: (input) => ipcRenderer.invoke("welcome-logos:apply", input),
  deleteCustomWelcomeLogo: (id) => ipcRenderer.invoke("welcome-logos:delete-custom", id),
  copyText: (text) => ipcRenderer.invoke("clipboard:write-text", text),

  // Dialogs & Filesystem
  pickFolder: () => ipcRenderer.invoke("dialog:pick-folder"),
  pickFiles: () => ipcRenderer.invoke("dialog:pick-files"),
  openInApp: (targetPath, appName) => ipcRenderer.invoke("shell:open-in-app", targetPath, appName),
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", url),
  listFiles: (cwd, query) => ipcRenderer.invoke("fs:list-files", cwd, query),
  readDir: (dirPath) => ipcRenderer.invoke("fs:read-dir", dirPath),
  readFile: (filePath) => ipcRenderer.invoke("fs:read-file", filePath),
  saveSketch: (dataUrl) => ipcRenderer.invoke("fs:save-sketch", dataUrl),
  readImageDataUrl: (filePath) => ipcRenderer.invoke("fs:read-image-data-url", filePath),
  pickAvatar: () => ipcRenderer.invoke("dialog:pick-avatar"),
  getProfileStats: () => ipcRenderer.invoke("profile:stats"),

  // Config & Storage
  readGrokConfig: () => ipcRenderer.invoke("config:read-grok-toml"),
  writeGrokConfig: (content) => ipcRenderer.invoke("config:write-grok-toml", content),
  getStorageStats: () => ipcRenderer.invoke("storage:stats"),
  getDetailedStorageStats: () => ipcRenderer.invoke("storage:detailed"),
  importDetectApps: () => ipcRenderer.invoke("import:detect"),
  importExecuteApp: (appId, options) => ipcRenderer.invoke("import:execute", appId, options),
  computerUseStatus: () => ipcRenderer.invoke("computer-use:status"),
  hooksList: () => ipcRenderer.invoke("hooks:list"),
  hooksSave: (input) => ipcRenderer.invoke("hooks:save", input),
  hooksUpdate: (id, patch) => ipcRenderer.invoke("hooks:update", id, patch),
  hooksTrustAll: () => ipcRenderer.invoke("hooks:trust-all"),
  hooksDelete: (id) => ipcRenderer.invoke("hooks:delete", id),
  reviewListLsp: () => ipcRenderer.invoke("review:list-lsp"),
  reviewRemoveLsp: (id) => ipcRenderer.invoke("review:remove-lsp", id),
  worktreePickRoot: () => ipcRenderer.invoke("worktree:pick-root"),

  // Model Providers & Gateways
  listProviders: () => ipcRenderer.invoke("providers:list"),
  getQuickOpenAIEndpoint: () => ipcRenderer.invoke("providers:quick-openai-endpoint"),
  quickConfigureProviders: (input) => ipcRenderer.invoke("providers:quick-configure", input),
  testQuickProvider: (id) => ipcRenderer.invoke("providers:quick-test", id),
  setQuickContextWindow: (input) => ipcRenderer.invoke("providers:quick-context", input),
  saveProvider: (input) => ipcRenderer.invoke("providers:save", input),
  deleteProvider: (id) => ipcRenderer.invoke("providers:delete", id),
  setActiveProvider: (id) => ipcRenderer.invoke("providers:set-active", id),
  testProvider: (input) => ipcRenderer.invoke("providers:test", input),
  queryProviderQuotas: (providerId) => ipcRenderer.invoke("usage:query-quotas", providerId),
  saveProviderQuotaConfig: (providerId, quotaConfig) =>
    ipcRenderer.invoke("usage:save-quota-config", providerId, quotaConfig),
  getUsageStats: (range) => ipcRenderer.invoke("usage:stats", range),
  powertoolsGetState: () => ipcRenderer.invoke("powertools:state"),
  powertoolsSaveConfig: (patch) => ipcRenderer.invoke("powertools:save-config", patch),
  powertoolsSaveCss: (css) => ipcRenderer.invoke("powertools:save-css", css),
  powertoolsSavePaste: (text) => ipcRenderer.invoke("powertools:save-paste", text),
  powertoolsCheckUpdate: (channel) => ipcRenderer.invoke("powertools:check-update", channel),
  powertoolsApplyUpdate: (channel) => ipcRenderer.invoke("powertools:apply-update", channel),

  // S.T.A.R.K. Bot (DS-Bot integration)
  botGetTeam: () => ipcRenderer.invoke("bot:get-team"),
  botRunChief: (input) => ipcRenderer.invoke("bot:run-chief", input),
  botStopChief: (scope, id) => ipcRenderer.invoke("bot:stop-chief", scope, id),
  botChiefRuns: () => ipcRenderer.invoke("bot:chief-runs"),
  onChiefProgress: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("bot:chief-progress", handler);
    return () => ipcRenderer.removeListener("bot:chief-progress", handler);
  },
  botSaveBot: (input) => ipcRenderer.invoke("bot:save-bot", input),
  botDeleteBot: (botId) => ipcRenderer.invoke("bot:delete-bot", botId),
  botSaveGroup: (input) => ipcRenderer.invoke("bot:save-group", input),
  botDeleteGroup: (groupId) => ipcRenderer.invoke("bot:delete-group", groupId),
  botGetLedger: (scope, id) => ipcRenderer.invoke("bot:get-ledger", scope, id),
  botAppendMessage: (scope, id, msg) => ipcRenderer.invoke("bot:append-message", scope, id, msg),
  botClearLedger: (scope, id) => ipcRenderer.invoke("bot:clear-ledger", scope, id),
  botReadMemory: (scope, id) => ipcRenderer.invoke("bot:read-memory", scope, id),
  botWriteMemory: (scope, id, content) => ipcRenderer.invoke("bot:write-memory", scope, id, content),
  botAppendMemory: (scope, id, entry) => ipcRenderer.invoke("bot:append-memory", scope, id, entry),
  botDetectExternal: () => ipcRenderer.invoke("bot:detect-external"),
  botImportExternal: () => ipcRenderer.invoke("bot:import-external"),

  // ACP Agent Backend
  engineInfo: (engine) => ipcRenderer.invoke("engine:info", engine),
  backendStatus: () => ipcRenderer.invoke("acp:status"),
  backendRestart: () => ipcRenderer.invoke("acp:restart"),
  getCachedModels: () => ipcRenderer.invoke("acp:cached-models"),
  otherProviderModels: () => ipcRenderer.invoke("providers:other-models"),
  switchWorkspaceModel: (opts) => ipcRenderer.invoke("providers:switch-model", opts),
  onModelCatalogChanged: (cb) => {
    const handler = (_, models) => cb(models);
    ipcRenderer.on("providers:catalog-changed", handler);
    return () => ipcRenderer.removeListener("providers:catalog-changed", handler);
  },
  authInfo: () => ipcRenderer.invoke("acp:auth-info"),
  authSetApiKey: (key) => ipcRenderer.invoke("acp:auth-set-api-key", key),
  authLogout: () => ipcRenderer.invoke("acp:auth-logout"),
  authStartOAuth: () => ipcRenderer.invoke("acp:auth-start-oauth"),
  authCancel: () => ipcRenderer.invoke("acp:auth-cancel"),
  listSessions: (limit) => ipcRenderer.invoke("acp:list-sessions", limit),
  deleteSession: (sessionId) => ipcRenderer.invoke("acp:delete-session", sessionId),
  getSessionInfo: (sessionId) => ipcRenderer.invoke("acp:session-info", sessionId),
  getSessionUsage: (sessionId) => ipcRenderer.invoke("acp:session-usage", sessionId),
  newSession: (opts) => ipcRenderer.invoke("acp:new-session", opts),
  loadSession: (opts) => ipcRenderer.invoke("acp:load-session", opts),
  readSessionHistory: (sessionId, cwd) => ipcRenderer.invoke("acp:read-session-history", sessionId, cwd),
  sendPrompt: (opts) => ipcRenderer.invoke("acp:send-prompt", opts),
  rewindSession: (opts) => ipcRenderer.invoke("acp:rewind-session", opts),
  cancelSession: (sessionId) => ipcRenderer.invoke("acp:cancel-session", sessionId),
  setConfigOption: (opts) => ipcRenderer.invoke("acp:set-config-option", opts),
  respondPermission: (opts) => ipcRenderer.invoke("acp:respond-permission", opts),
  listMcp: (sessionId) => ipcRenderer.invoke("acp:list-mcp", sessionId),
  listSkills: (cwd) => ipcRenderer.invoke("acp:list-skills", cwd),
  listPlugins: (cwd) => ipcRenderer.invoke("acp:list-plugins", cwd),
  listLocalAgents: () => ipcRenderer.invoke("agents:list"),

  // Open-Source Plugins Marketplace & Runtime
  getPluginCatalog: () => ipcRenderer.invoke("plugins:catalog"),
  togglePlugin: (pluginId, enabled) => ipcRenderer.invoke("plugins:toggle", pluginId, enabled),
  updatePluginConfig: (pluginId, patch) => ipcRenderer.invoke("plugins:update-config", pluginId, patch),
  addCustomMcp: (input) => ipcRenderer.invoke("plugins:add-mcp", input),
  deleteCustomPlugin: (pluginId) => ipcRenderer.invoke("plugins:delete-custom", pluginId),
  importGithubPlugin: (repoInput) => ipcRenderer.invoke("plugins:import-github", repoInput),
  readPluginMemory: (scope, cwd) => ipcRenderer.invoke("plugins:memory-read", scope, cwd),
  writePluginMemory: (scope, cwd, content) => ipcRenderer.invoke("plugins:memory-write", scope, cwd, content),
  appendPluginMemory: (scope, cwd, entry) => ipcRenderer.invoke("plugins:memory-append", scope, cwd, entry),
  sendPluginNotification: (payload) => ipcRenderer.invoke("plugins:notify", payload),
  checkApiBalance: () => ipcRenderer.invoke("plugins:balance"),

  // Git & Worktrees
  gitStatus: (cwd) => ipcRenderer.invoke("git:status", cwd),
  gitBranchName: (cwd) => ipcRenderer.invoke("git:branch-name", cwd),
  gitFileDiff: (cwd, filePath, opts) => ipcRenderer.invoke("git:file-diff", cwd, filePath, opts),
  gitStage: (cwd, paths) => ipcRenderer.invoke("git:stage", cwd, paths),
  gitUnstage: (cwd, paths) => ipcRenderer.invoke("git:unstage", cwd, paths),
  gitDiscard: (cwd, filePath, untracked) => ipcRenderer.invoke("git:discard", cwd, filePath, untracked),
  gitCommit: (cwd, message) => ipcRenderer.invoke("git:commit", cwd, message),
  gitBranches: (cwd) => ipcRenderer.invoke("git:branches", cwd),
  gitCheckout: (cwd, branch, create) => ipcRenderer.invoke("git:checkout", cwd, branch, create),
  gitWorktrees: (cwd) => ipcRenderer.invoke("git:worktrees", cwd),
  gitCreateWorktree: (cwd, name) => ipcRenderer.invoke("git:create-worktree", cwd, name),
  gitRemoveWorktree: (cwd, wtPath) => ipcRenderer.invoke("git:remove-worktree", cwd, wtPath),

  // Integrated Terminal
  terminalCreate: (id, cwd) => ipcRenderer.invoke("terminal:create", id, cwd),
  terminalWrite: (id, data) => ipcRenderer.invoke("terminal:write", id, data),
  terminalKill: (id) => ipcRenderer.invoke("terminal:kill", id),

  // Built-in Chromium Browser & Human-AI Bridge
  browserRegisterActive: (wcId) => ipcRenderer.invoke("browser:register-active", wcId),
  browserClearActive: () => ipcRenderer.invoke("browser:clear-active"),
  browserCaptureScreenshot: (wcId, rect) => ipcRenderer.invoke("browser:capture-screenshot", wcId, rect),
  browserGetLogs: (wcId, opts) => ipcRenderer.invoke("browser:get-logs", wcId, opts),
  browserClearLogs: (wcId) => ipcRenderer.invoke("browser:clear-logs", wcId),
  browserToggleDevTools: (wcId) => ipcRenderer.invoke("browser:toggle-devtools", wcId),
  browserPickElement: (wcId) => ipcRenderer.invoke("browser:pick-element", wcId),
  browserCancelPick: (wcId) => ipcRenderer.invoke("browser:cancel-pick", wcId),
  browserBridgeStatus: () => ipcRenderer.invoke("browser:bridge-status"),
  browserApplySettings: (settings) => ipcRenderer.invoke("browser:apply-settings", settings),
  browserClearData: () => ipcRenderer.invoke("browser:clear-data"),
  browserListHistory: () => ipcRenderer.invoke("browser:list-history"),
  browserDeleteHistory: (id) => ipcRenderer.invoke("browser:delete-history", id),
  browserClearHistory: () => ipcRenderer.invoke("browser:clear-history"),
  browserListDownloads: () => ipcRenderer.invoke("browser:list-downloads"),
  browserDeleteDownload: (id) => ipcRenderer.invoke("browser:delete-download", id),
  browserClearDownloads: () => ipcRenderer.invoke("browser:clear-downloads"),
  browserPickDownloadDir: () => ipcRenderer.invoke("browser:pick-download-dir"),
  browserListExtensions: () => ipcRenderer.invoke("browser:list-extensions"),
  browserLoadExtension: () => ipcRenderer.invoke("browser:load-extension"),
  browserRemoveExtension: (extId) => ipcRenderer.invoke("browser:remove-extension", extId),
  browserVaultList: () => ipcRenderer.invoke("browser:vault-list"),
  browserVaultSave: (kind, entry) => ipcRenderer.invoke("browser:vault-save", kind, entry),
  browserVaultDelete: (kind, id) => ipcRenderer.invoke("browser:vault-delete", kind, id),
  browserVaultUpdateSettings: (patch) => ipcRenderer.invoke("browser:vault-update-settings", patch),
  browserVaultClearPasswords: () => ipcRenderer.invoke("browser:vault-clear-passwords"),
  browserVaultImportCsv: () => ipcRenderer.invoke("browser:vault-import-csv"),
  browserVaultExportCsv: () => ipcRenderer.invoke("browser:vault-export-csv"),
  browserImportBookmarks: () => ipcRenderer.invoke("browser:import-bookmarks"),

  // Scoped Config, Tools Diagnostics & Data Controls
  configReadScoped: (scope, projectCwd) => ipcRenderer.invoke("config:read-scoped", scope, projectCwd),
  configWriteScoped: (scope, projectCwd, content) =>
    ipcRenderer.invoke("config:write-scoped", scope, projectCwd, content),
  configOpenFile: (filePath) => ipcRenderer.invoke("config:open-file", filePath),
  configDiagnoseTools: () => ipcRenderer.invoke("config:diagnose-tools"),
  configReinstallTools: () => ipcRenderer.invoke("config:reinstall-tools"),
  dataListShares: () => ipcRenderer.invoke("data:list-shares"),
  dataDeleteShare: (id) => ipcRenderer.invoke("data:delete-share", id),
  dataResetWork: () => ipcRenderer.invoke("data:reset-work"),

  // Personalization (Memory Summary, Saved Memories, Reference Photos, Global AGENTS.md)
  personalizationGetMemorySummary: () => ipcRenderer.invoke("personalization:memory-summary"),
  personalizationListSavedMemories: () => ipcRenderer.invoke("personalization:saved-memories-list"),
  personalizationSaveMemory: (input) => ipcRenderer.invoke("personalization:saved-memories-save", input),
  personalizationDeleteMemory: (id) => ipcRenderer.invoke("personalization:saved-memories-delete", id),
  personalizationClearSavedMemories: () => ipcRenderer.invoke("personalization:saved-memories-clear"),
  personalizationDeleteMemoryTopic: (filePath) =>
    ipcRenderer.invoke("personalization:delete-memory-topic", filePath),
  personalizationDeleteLocalMemories: () => ipcRenderer.invoke("personalization:delete-local-memories"),
  personalizationSyncLocalMemory: (enabled) =>
    ipcRenderer.invoke("personalization:sync-local-memory", enabled),
  personalizationListPhotos: () => ipcRenderer.invoke("personalization:list-photos"),
  personalizationPickPhoto: (kind) => ipcRenderer.invoke("personalization:pick-photo", kind),
  personalizationDeletePhoto: (kind) => ipcRenderer.invoke("personalization:delete-photo", kind),
  personalizationReadAgentsMd: (projectCwd) =>
    ipcRenderer.invoke("personalization:read-agents-md", projectCwd),
  personalizationWriteAgentsMd: (content) =>
    ipcRenderer.invoke("personalization:write-agents-md", content),

  // Connections (Control This Mac Mobile PWA + QR, Control Other Devices, SSH)
  connectionsGetState: () => ipcRenderer.invoke("connections:get-state"),
  connectionsStartServer: (port) => ipcRenderer.invoke("connections:start-server", port),
  connectionsStopServer: () => ipcRenderer.invoke("connections:stop-server"),
  connectionsCreatePairing: (accessMode, renewId) =>
    ipcRenderer.invoke("connections:create-pairing", accessMode, renewId),
  connectionsUpdateServerConfig: (patch) =>
    ipcRenderer.invoke("connections:update-server-config", patch),
  connectionsStartTunnel: () => ipcRenderer.invoke("connections:start-tunnel"),
  connectionsStopTunnel: () => ipcRenderer.invoke("connections:stop-tunnel"),
  connectionsUpdatePairedDevice: (id, patch) =>
    ipcRenderer.invoke("connections:update-paired-device", id, patch),
  connectionsRevokePairedDevice: (id) =>
    ipcRenderer.invoke("connections:revoke-paired-device", id),
  connectionsAddControlledDevice: (input) =>
    ipcRenderer.invoke("connections:add-controlled-device", input),
  connectionsProbeControlledDevice: (id) =>
    ipcRenderer.invoke("connections:probe-controlled-device", id),
  connectionsExecControlledShell: (id, command) =>
    ipcRenderer.invoke("connections:exec-controlled-shell", id, command),
  connectionsRemoveControlledDevice: (id) =>
    ipcRenderer.invoke("connections:remove-controlled-device", id),
  connectionsSshSave: (input) => ipcRenderer.invoke("connections:ssh-save", input),
  connectionsSshDelete: (id) => ipcRenderer.invoke("connections:ssh-delete", id),
  connectionsSshTest: (id) => ipcRenderer.invoke("connections:ssh-test", id),
  connectionsSshExec: (id, command, remoteCwd) =>
    ipcRenderer.invoke("connections:ssh-exec", id, command, remoteCwd),
  connectionsSshImportConfig: () => ipcRenderer.invoke("connections:ssh-import-config"),
  connectionsSshPickKey: () => ipcRenderer.invoke("connections:ssh-pick-key"),

  // Mini Interface & Companions (Codex Pet v1/v2)
  companionList: () => ipcRenderer.invoke("companion:list"),
  companionImportFolder: () => ipcRenderer.invoke("companion:import-folder"),
  companionCreateCustom: (input) => ipcRenderer.invoke("companion:create-custom", input),
  companionDelete: (id) => ipcRenderer.invoke("companion:delete", id),
  companionOpenDir: () => ipcRenderer.invoke("companion:open-dir"),
  companionToggleMini: (forceState) => ipcRenderer.invoke("companion:toggle-mini", forceState),
  companionGetMiniStatus: () => ipcRenderer.invoke("companion:get-mini-status"),
  companionGetMiniBounds: () => ipcRenderer.invoke("companion:get-mini-bounds"),
  companionMoveMini: (x, y) => ipcRenderer.send("companion:move-mini", x, y),
  companionResizeMini: (height) => ipcRenderer.send("companion:resize-mini", height),
  companionSyncConfig: (cfg) => ipcRenderer.invoke("companion:sync-config", cfg),
  companionBroadcastActivity: (activity) => ipcRenderer.invoke("companion:broadcast-activity", activity),
  companionSendPrompt: (text) => ipcRenderer.invoke("companion:send-prompt", text),
  companionTriggerVoice: () => ipcRenderer.invoke("companion:trigger-voice"),
  companionFocusMain: (opts) => ipcRenderer.invoke("companion:focus-main", opts),

  // Skydive (Freefall open-source computer-use engine + auto-updater + floating overlay)
  skydiveStatus: () => ipcRenderer.invoke("skydive:status"),
  skydiveToggle: (forceState) => ipcRenderer.invoke("skydive:toggle", forceState),
  skydiveSyncConfig: (cfg) => ipcRenderer.invoke("skydive:sync-config", cfg),
  skydiveGetBounds: () => ipcRenderer.invoke("skydive:get-bounds"),
  skydiveMoveOverlay: (x, y) => ipcRenderer.send("skydive:move-overlay", x, y),
  skydiveCheckUpdate: () => ipcRenderer.invoke("skydive:check-update"),
  skydiveInstallUpdate: () => ipcRenderer.invoke("skydive:install-update"),
  skydiveRunTask: (text) => ipcRenderer.invoke("skydive:run-task", text),
  skydiveConfirmResponse: (allow, confirmationId) => ipcRenderer.invoke("skydive:confirm-response", allow, confirmationId),
  skydiveSetFocusable: (enabled) => ipcRenderer.invoke("skydive:set-focusable", enabled),
  skydiveStopTask: () => ipcRenderer.invoke("skydive:stop-task"),
  skydiveClearMemory: () => ipcRenderer.invoke("skydive:clear-memory"),
  skydiveOpenFreefallApp: () => ipcRenderer.invoke("skydive:open-freefall-app"),
  skydiveRequestPermission: (kind) => ipcRenderer.invoke("skydive:request-permission", kind),
  listFreediveDockIcons: () => ipcRenderer.invoke("freedive-dock-icons:list"),
  saveCustomFreediveDockIcon: (input) => ipcRenderer.invoke("freedive-dock-icons:save-custom", input),
  applyFreediveDockIcon: (input) => ipcRenderer.invoke("freedive-dock-icons:apply", input),
  deleteCustomFreediveDockIcon: (id) => ipcRenderer.invoke("freedive-dock-icons:delete-custom", id),

  // Live Events
  onAcpNotification: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("acp:notification", handler);
    return () => ipcRenderer.removeListener("acp:notification", handler);
  },
  onPermissionRequest: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("acp:permission-request", handler);
    return () => ipcRenderer.removeListener("acp:permission-request", handler);
  },
  onPermissionResolved: (cb) => {
    const handler = (_, payload) => cb(typeof payload === "number" ? { rpcId: payload } : payload);
    ipcRenderer.on("acp:permission-resolved", handler);
    return () => ipcRenderer.removeListener("acp:permission-resolved", handler);
  },
  onAgentRequest: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("acp:agent-request", handler);
    return () => ipcRenderer.removeListener("acp:agent-request", handler);
  },
  onNotificationClicked: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("notifications:clicked", handler);
    return () => ipcRenderer.removeListener("notifications:clicked", handler);
  },
  onBackendStatus: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("acp:status-changed", handler);
    return () => ipcRenderer.removeListener("acp:status-changed", handler);
  },
  onTerminalData: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("terminal:data", handler);
    return () => ipcRenderer.removeListener("terminal:data", handler);
  },
  onTerminalExit: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("terminal:exit", handler);
    return () => ipcRenderer.removeListener("terminal:exit", handler);
  },
  onBrowserOpenRequest: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("browser:open-request", handler);
    return () => ipcRenderer.removeListener("browser:open-request", handler);
  },
  onBrowserAiActivity: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("browser:ai-activity", handler);
    return () => ipcRenderer.removeListener("browser:ai-activity", handler);
  },
  onBrowserLogsUpdated: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("browser:logs-updated", handler);
    return () => ipcRenderer.removeListener("browser:logs-updated", handler);
  },
  onVoiceShortcut: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("voice:shortcut-triggered", handler);
    return () => ipcRenderer.removeListener("voice:shortcut-triggered", handler);
  },
  onCompanionAction: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("companion:action", handler);
    return () => ipcRenderer.removeListener("companion:action", handler);
  },
  onCompanionStatus: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("companion:status", handler);
    return () => ipcRenderer.removeListener("companion:status", handler);
  },
  onCompanionConfigUpdated: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("companion:config-updated", handler);
    return () => ipcRenderer.removeListener("companion:config-updated", handler);
  },
  onCompanionListUpdated: (cb) => {
    const handler = () => cb();
    ipcRenderer.on("companion:list-updated", handler);
    return () => ipcRenderer.removeListener("companion:list-updated", handler);
  },
  onCompanionActivity: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("companion:activity", handler);
    return () => ipcRenderer.removeListener("companion:activity", handler);
  },
  onSkydiveStatus: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("skydive:status", handler);
    return () => ipcRenderer.removeListener("skydive:status", handler);
  },
  onSkydiveConfigUpdated: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("skydive:config-updated", handler);
    return () => ipcRenderer.removeListener("skydive:config-updated", handler);
  },
  onSkydiveUpdateProgress: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("skydive:update-progress", handler);
    return () => ipcRenderer.removeListener("skydive:update-progress", handler);
  },
  onSkydiveTaskEvent: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("skydive:task-event", handler);
    return () => ipcRenderer.removeListener("skydive:task-event", handler);
  },
  onConnectionsUpdated: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("connections:updated", handler);
    return () => ipcRenderer.removeListener("connections:updated", handler);
  },
  onRemoteChatEvent: (cb) => {
    const handler = (_, payload) => cb(payload);
    ipcRenderer.on("connections:remote-chat-event", handler);
    return () => ipcRenderer.removeListener("connections:remote-chat-event", handler);
  },
});
