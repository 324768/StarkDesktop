export type ThemeMode = "light" | "dark" | "system";
export type EffectiveTheme = "light" | "dark";
export type LogoSeries = "si" | "crest" | "s-star" | "wordmark";
export type LogoVariant = "auto" | "keepstar" | "highlight";
export type DockIconTone = "dark" | "light" | "highlight";

export interface CustomDockIcon {
  id: string;
  name: string;
  fileName: string;
  createdAt: number;
}

export interface DockIconBuiltinPreview {
  id: string;
  series: LogoSeries;
  thumbDataUrl: string | null;
}

export interface DockIconCustomPreview extends CustomDockIcon {
  thumbDataUrl: string;
}

export interface DockIconsPayload {
  dockIconId: string;
  dockIconTone: DockIconTone;
  builtins: DockIconBuiltinPreview[];
  customs: DockIconCustomPreview[];
}

export interface CustomWelcomeLogo {
  id: string;
  name: string;
  fileName: string;
  createdAt: number;
}

export interface WelcomeLogoCustomPreview extends CustomWelcomeLogo {
  dataUrl: string;
}

export interface WelcomeLogosPayload {
  welcomeLogoId: string | null;
  customs: WelcomeLogoCustomPreview[];
}

export interface AppearanceProfile {
  themePreset: string;
  accentColor: string;
  bgColor: string;
  fgColor: string;
  uiFont: string;
  uiFontWeight: number;
  contentFont: string;
  contentFontWeight: number;
  codeFont: string;
  codeFontWeight: number;
}

export interface AppearanceConfig {
  highContrast: "system" | "on" | "off";
  separateLightDark: boolean;
  profile: AppearanceProfile;
  lightProfile?: AppearanceProfile;
  darkProfile?: AppearanceProfile;
  uiFontSize: number;
  contentFontSize: number;
  codeFontSize: number;
  reduceMotion: "system" | "on" | "off";
  translucentSidebar: boolean;
  smartPunctuation: boolean;
  fullWidthPages: boolean;
  fontSmoothing: boolean;
}

export interface VoiceDictionaryEntry {
  id: string;
  term: string;
  spoken?: string;
}

export interface VoiceRecordingItem {
  id: string;
  createdAt: number;
  durationMs: number;
  transcript: string;
  fileName: string;
}

export interface VoicePermissionsStatus {
  microphone: string;
  screen: string;
  accessibility: boolean;
  platform: string;
}

export interface VoiceConfig {
  microphoneId: string;
  microphoneLabel?: string;
  language: string;
  voiceId: string;
  voiceChatShortcut: string;
  screenContext: boolean;
  voiceInputShortcut: string;
  globalDictationShortcut: string;
  singlePressShortcut: string;
  pauseMediaOnDictation: boolean;
  dictionary: VoiceDictionaryEntry[];
}

export type TurnCompleteNotifyMode = "never" | "unfocused" | "always";

export interface NotificationConfig {
  turnComplete: TurnCompleteNotifyMode;
  permission: boolean;
  question: boolean;
  friday: boolean;
  sound: string;
}

export interface DesktopNotificationPayload {
  category: "turn_complete" | "permission" | "question" | "friday";
  title: string;
  subtitle?: string;
  body: string;
  sessionId?: string;
  appMode?: AppMode;
  botScope?: "bot" | "group";
  botId?: string;
  backgroundThread?: boolean;
  force?: boolean;
}

export interface DesktopNotificationClickPayload {
  category: "turn_complete" | "permission" | "question" | "friday";
  sessionId?: string | null;
  appMode?: AppMode | null;
  botScope?: "bot" | "group" | null;
  botId?: string | null;
}

export type CompanionAnimState = "idle" | "running" | "waiting" | "waving" | "jumping" | "failed";

export interface CompanionActivityPayload {
  state: CompanionAnimState;
  label?: string;
  threadId?: string | null;
  threadTitle?: string;
  statusText?: string;
}

export interface CompanionItem {
  id: string;
  rawId?: string;
  displayName: string;
  description: string;
  kind: "none" | "builtin-pixel" | "spritesheet" | "image";
  spriteVersionNumber?: number;
  columns?: number;
  rows?: number;
  cellWidth?: number;
  cellHeight?: number;
  imageDataUrl?: string;
  source: "builtin" | "stark" | "codex";
  folderPath?: string;
  removable?: boolean;
}

export interface CompanionListPayload {
  petsDir: string;
  codexPetsDir: string;
  codexDetectedCount: number;
  companions: CompanionItem[];
}

export interface CompanionConfig {
  activeCompanionId: string;
  scale: number;
  showQuickBar: boolean;
  alwaysOnTop: boolean;
  shortcutEnabled: boolean;
  shortcut: string;
  showSpeechBubble: boolean;
}

export interface AgentConfigSettings {
  activeTab: "local" | "cloud";
  scope: "user" | "project";
  approvalPolicy: "never" | "on_request" | "on_failure" | "untrusted";
  sandboxMode: "full" | "workspace_write" | "read_only";
  webSearch: "live" | "cached" | "disabled";
  outputVerbosity: "model_default" | "concise" | "standard" | "detailed";
  reasoningSummary: "auto" | "concise" | "detailed" | "off";
  workspaceToolsEnabled: boolean;
  cloudSpeed: "standard" | "fast" | "deep";
  cloudContextWindow: string;
  cloudAutoCompactLimit: string;
  cloudMaxSubagents: string;
  cloudApprovalPolicy: "on_request" | "never" | "on_failure";
  cloudFileAccess: "read_only" | "workspace_write" | "full";
  cloudNetworkAccess: "off" | "allowlist" | "on";
  cloudWebSearch: "off" | "live" | "cached";
}

export interface DataControlsConfig {
  improveModelForEveryone: boolean;
  workModeNetworkAccess: boolean;
  marketingEmails: boolean;
  marketingAnalytics: boolean;
}

export type BaseStyleTone =
  | "default"
  | "professional"
  | "friendly"
  | "candid"
  | "quirky"
  | "efficient"
  | "cynical";

export type FrequencyLevel = "more" | "default" | "less";

export interface SavedMemoryItem {
  id: string;
  content: string;
  category?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryTopicItem {
  id: string;
  scope: "global" | "workspace" | string;
  workspace: string;
  title: string;
  filePath: string;
  snippet: string;
  fullContent: string;
  bytes: number;
  updatedAt: number;
}

export interface MemorySummaryPayload {
  profileFacts: Array<{ label: string; value: string }>;
  savedMemories: SavedMemoryItem[];
  topics: MemoryTopicItem[];
  localStats: {
    topicCount: number;
    totalBytes: number;
    totalFiles: number;
  };
  hasAny: boolean;
  refreshedAt: number;
}

export interface ReferencePhotoItem {
  id: string;
  kind: "portrait" | "fullbody";
  name: string;
  fileName: string;
  createdAt: number;
}

export interface ReferencePhotoPreview extends ReferencePhotoItem {
  filePath: string;
  dataUrl: string;
}

export interface ReferencePhotosPayload {
  portrait: ReferencePhotoPreview | null;
  fullbody: ReferencePhotoPreview | null;
}

export interface AgentsMdPayload {
  ok: boolean;
  path: string;
  exists: boolean;
  content: string;
  updatedAt: number | null;
  projectAgentsPath?: string | null;
  projectAgentsExists?: boolean;
  error?: string;
}

export interface PersonalizationConfig {
  memoryEnabled: boolean;
  localMemoryHost: string;
  localMemoryEnabled: boolean;
  localMemoryFromToolChats: boolean;
  referenceWritingStyle: boolean;
  referencePhoto: ReferencePhotoItem | null;
  fullBodyReferencePhoto: ReferencePhotoItem | null;
  baseStyle: BaseStyleTone;
  warmth: FrequencyLevel;
  enthusiasm: FrequencyLevel;
  emojis: FrequencyLevel;
  visualResponses: FrequencyLevel;
  headersAndLists: FrequencyLevel;
  chatInstructions: string;
  nickname: string;
  occupation: string;
  moreAboutYou: string;
  workspaceInstructions: string;
  quickAnswers: boolean;
  personalizedSuggestions: boolean;
  referenceRecordingHistory: boolean;
  webSearch: boolean;
  starkVoiceEnabled: boolean;
  workspaceFilesSearch: boolean;
  connectorSearch: boolean;
}

export interface ShareLinkItem {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export type SitePermissionPolicy = "ask" | "allow" | "deny";

export interface BrowserSitePermissionRule {
  id: string;
  pattern: string;
  browse: SitePermissionPolicy;
  download: SitePermissionPolicy;
  upload: SitePermissionPolicy;
}

export interface BrowserSettingsConfig {
  enabled: boolean;
  webLinksTarget: "stark" | "system";
  prLinksTarget: "stark" | "system";
  extensionLinksTarget: "stark" | "system";
  localUrlTarget: "stark" | "system" | "ask";
  showFullUrl: boolean;
  annotationScreenshot: "always" | "drag_only" | "ask" | "never";
  captchaHandoff: boolean;
  gpcEnabled: boolean;
  downloadDir: string;
  askBeforeDownload: boolean;
  siteSettings: {
    camera: "ask" | "allow" | "block";
    microphone: "ask" | "allow" | "block";
    notifications: "ask" | "allow" | "block";
    geolocation: "ask" | "allow" | "block";
  };
  historyAccess: "always_ask" | "always_allow" | "never";
  defaultWebTools: boolean;
  defaultSitePermissions: {
    browse: SitePermissionPolicy;
    download: SitePermissionPolicy;
    upload: SitePermissionPolicy;
  };
  sitePermissions: BrowserSitePermissionRule[];
  cdpEnabled: boolean;
}

export interface BrowserHistoryItem {
  id: string;
  url: string;
  title: string;
  visitedAt: number;
}

export interface BrowserDownloadItem {
  id: string;
  fileName: string;
  url: string;
  savePath: string;
  totalBytes: number;
  state: string;
  finishedAt: number;
}

export interface BrowserExtensionItem {
  id: string;
  name: string;
  version: string;
  path: string;
  description?: string;
}

export interface BrowserPasswordEntry {
  id: string;
  site: string;
  username: string;
  password: string;
  note?: string;
  updatedAt?: number;
}

export interface BrowserContactEntry {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  updatedAt?: number;
}

export interface BrowserVerifiedEmailEntry {
  id: string;
  email: string;
  updatedAt?: number;
}

export interface BrowserVaultPayload {
  passwords: BrowserPasswordEntry[];
  contacts: BrowserContactEntry[];
  verifiedEmails: BrowserVerifiedEmailEntry[];
  passwordSettings: {
    promptSave: boolean;
    autoPasskey: boolean;
    autoSignIn: boolean;
  };
  contactSettings: {
    autoFillAddress: boolean;
    autoVerifyEmail: boolean;
  };
}

export interface DetailedStorageStats {
  totalBytes: number;
  chatBytes: number;
  worktreeBytes: number;
  visualBytes: number;
  otherBytes: number;
  chatCategories?: {
    chats: number;
    subagents: number;
    archivedChats: number;
    unclassifiedFiles: number;
    sharedHistoryDb: number;
  };
  chatBreakdown: Array<{
    sessionId: string;
    projectKey: string;
    folderPath: string;
    bytes: number;
    files: number;
    updatedAt: number;
  }>;
  folders: Array<{
    id: string;
    name: string;
    path: string;
    bytes: number;
    files: number;
  }>;
  refreshedAt: number;
}

export interface ImportSyncConfig {
  keepSync: boolean;
  hasImportedOnce: boolean;
  syncSkills: boolean;
  syncProjects: boolean;
  syncRules: boolean;
  lastImportedAt?: number | null;
  lastAppId?: string | null;
}

export interface ImportableAppInfo {
  id: string;
  name: string;
  badgeText: string;
  accent: string;
  rootPath: string;
  detected: boolean;
  items: {
    skills: string[];
    projects: string[];
    pets?: string[];
    hasRules: boolean;
    hasSettings: boolean;
  };
}

export interface ComputerUseConfig {
  allowedApps: string[];
  excelAddin: boolean;
  wordAddin: boolean;
  anyAppControl: boolean;
  lockScreenOps: boolean;
}

export interface ComputerUseStatus {
  platform: string;
  accessibilityTrusted: boolean;
  chromeInstalled: boolean;
  chromeExtensionStatus: string;
  excelInstalled: boolean;
  wordInstalled: boolean;
}

export interface LifecycleHookItem {
  id: string;
  name?: string;
  source: "user" | "config.toml" | string;
  event: string;
  matcher: string;
  command: string;
  enabled: boolean;
  approved: boolean;
  readOnly?: boolean;
  createdAt?: number;
}

export interface HooksListPayload {
  hooksFile: string;
  tomlPath: string;
  totalCount: number;
  pendingReviewCount: number;
  hooks: LifecycleHookItem[];
}

export interface CodeReviewConfig {
  activeTab: "preferences" | "agent" | "navigation";
  collapseTestFiles: boolean;
  provider: "github" | "gitlab" | "local";
  githubInstance: string;
  reviewInstructions: string;
  autoCodeReview: boolean;
  reviewTrigger: "on_pr_open" | "on_push" | "manual";
  thoroughReview: boolean;
  autoSecurityReview: boolean;
  securityTrigger: "every_review" | "on_pr_open" | "manual";
  autoMinSeverity: "critical" | "high" | "medium" | "low";
  manualMinSeverity: "critical" | "high" | "medium" | "low";
  codeNavigationEnabled: boolean;
  navDisabledProjects: string[];
  navLanguages: Record<string, boolean>;
}

export interface InstalledLspServer {
  id: string;
  name: string;
  path: string;
  bytes: number;
  removable: boolean;
}

export interface GitSettingsConfig {
  branchPrefix: string;
  prMergeMethod: "merge" | "squash";
  alwaysForcePush: boolean;
  createDraftPr: boolean;
  reviewDisplayMode: "inline" | "separate";
  commitInstructions: string;
  prInstructions: string;
}

export interface WorktreeProjectEnv {
  setupScript: string;
  copyFiles: string;
  envVars: string;
}

export interface WorktreeSettingsConfig {
  activeTab: "general" | "env";
  rootDir: string;
  fetchBeforeCreate: boolean;
  autoDeleteOld: boolean;
  keepCount: number;
  askBeforeDelete: boolean;
  projectEnvs: Record<string, WorktreeProjectEnv>;
}

export interface SkydiveConfig {
  windowsProvider?: "active" | "deepseek";
  hotkey: string;
  modelSpeed: "default" | "fast" | "accurate";
  mouseSpeed: "default" | "slow" | "fast" | "instant";
  customInstructions: string;
  typeWhileWorking: "automatic" | "always" | "never";
  autoUpdate: boolean;
  autoApproveConfirm?: boolean;
  cursorFollowInIdle?: boolean;
  dockIconId?: string;
  customDockIcons?: CustomDockIcon[];
}

export interface FreediveDockIconsPayload {
  dockIconId: string;
  defaultThumbDataUrl: string | null;
  customs: Array<CustomDockIcon & { thumbDataUrl: string }>;
}

export interface FreefallEngineStatus {
  repo: string;
  repoUrl: string;
  platform: string;
  arch: string;
  supported: boolean;
  installed: boolean;
  appPath: string | null;
  brainReady: boolean;
  installedVersion: string | null;
  latestVersion: string | null;
  latestTag: string | null;
  releaseUrl: string;
  publishedAt: string | null;
  lastCheckedAt: number | null;
  hasUpdate: boolean;
  updating: boolean;
  runningTask: boolean;
  pendingConfirmation?: { prompt: string; confirmationId: string };
  readiness?: any;
  starkAppPath?: string | null;
  permissions?: {
    screen: boolean;
    accessibility: boolean;
    microphone: boolean;
  };
  error?: string;
}

export interface SkydiveStatusPayload {
  active: boolean;
  engine: FreefallEngineStatus;
}
export type ApprovalMode = "ask" | "auto" | "full";
export type ExecMode = "local" | "worktree";
export type FollowUpMode = "queue" | "steer";
export type AppMode = "stark" | "bot" | "friday";
export type MainNavTab =
  | "chat"
  | "automations"
  | "library"
  | "review"
  | "plugins"
  | "powertools"
  | "sites"
  | "agents"
  | "health"
  | "profile";
export type CustomizableNavTab =
  | "automations"
  | "library"
  | "review"
  | "plugins"
  | "sites"
  | "agents"
  | "health";
export type RightPaneMode = "none" | "summary" | "workspace";
export type AvatarShape = "circle" | "cloud" | "squircle" | "oval" | "scallop";

export interface SiteEntry {
  id: string;
  name: string;
  url: string;
  description?: string;
  createdAt: string;
}

export interface LocalAgentItem {
  id: string;
  name: string;
  kind: "agent" | "role" | "persona";
  description: string;
  filePath: string;
  permissionMode?: string;
  reasoningEffort?: string;
}

export interface FeaturedWorkItem {
  id: string;
  title: string;
  url: string;
  description?: string;
}

export interface ProfileVisibility {
  showStats: boolean;
  showActivity: boolean;
  showPlugins: boolean;
  showInsights: boolean;
}

export interface UserProfile {
  displayName: string;
  username: string;
  avatarDataUrl: string | null;
  avatarRawDataUrl?: string | null;
  avatarShape: AvatarShape;
  isPublic: boolean;
  visibility: ProfileVisibility;
  featuredWorks: FeaturedWorkItem[];
}

export interface RunTelemetry {
  totalRuns: number;
  fastModeRuns: number;
  effortCounts: Record<string, number>;
  usedSkills: string[];
  longestTurnMs: number;
}

export interface ProfileStats {
  totalTokens: number;
  peakDailyTokens: number;
  longestTaskSeconds: number;
  longestStreakDays: number;
  currentStreakDays: number;
  dailyTokens: Record<string, number>;
  fastModePercent: number | null;
  topReasoningEffort: string | null;
  discoveredSkillsCount: number;
  usedSkillsCount: number;
  topPlugins: Array<{ name: string; count: number }>;
  totalSessions: number;
  totalTurns: number;
}

export interface AppInfo {
  productName: string;
  version: string;
  companyName: string;
  defaultRepoRoot: string;
  platform: string;
  grokDir: string;
  starkDir: string;
}

export interface SideChatRecord {
  id: string;
  parentThreadKey: string;
  sessionId: string | null;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
  modelId?: string;
  reasoningEffort?: string;
}

export interface DesktopState {
  theme: ThemeMode;
  logoSeries?: LogoSeries;
  logoVariant: LogoVariant;
  dockIconId?: string;
  dockIconTone?: DockIconTone;
  customDockIcons?: CustomDockIcon[];
  welcomeLogoId?: string | null;
  welcomeLogoScale?: number;
  effortSlider?: import("./components/effort/settings").EffortSliderSettings;
  customWelcomeLogos?: CustomWelcomeLogo[];
  appearance?: AppearanceConfig;
  voice?: VoiceConfig;
  projects: string[];
  pinnedProjects?: string[];
  pinnedSessionIds: string[];
  archivedSessionIds: string[];
  unreadSessionIds: string[];
  sideChatSessionIds?: string[];
  fridaySessionIds?: string[];
  sideChatsByThread?: Record<string, SideChatRecord[]>;
  threadTitles: Record<string, string>;
  threadProjects: Record<string, string>;
  threadSections: Record<string, string>;
  sections: string[];
  approvalMode: ApprovalMode;
  execMode: ExecMode;
  followUpMode?: FollowUpMode;
  customInstructions: string;
  personalization?: PersonalizationConfig;
  notificationsEnabled: boolean;
  notifications?: NotificationConfig;
  companion?: CompanionConfig;
  agentConfig?: AgentConfigSettings;
  dataControls?: DataControlsConfig;
  browserSettings?: BrowserSettingsConfig;
  importSync?: ImportSyncConfig;
  computerUse?: ComputerUseConfig;
  codeReview?: CodeReviewConfig;
  gitSettings?: GitSettingsConfig;
  worktreeSettings?: WorktreeSettingsConfig;
  skydive?: SkydiveConfig;
  appLanguage?: string;
  voiceLang: string;
  sidebarOrder?: CustomizableNavTab[];
  sidebarVisible?: CustomizableNavTab[];
  sites?: SiteEntry[];
  profile?: UserProfile;
  runTelemetry?: RunTelemetry;
}

export interface AutomationTask {
  id: string;
  name: string;
  prompt: string;
  cwd: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt?: string;
  lastStatus?: "ok" | "error" | "running";
  lastOutput?: string;
}

export interface AuthInfo {
  hasAccount?: boolean;
  methodId?: string;
  email?: string;
  firstName?: string;
  lastName?: string | null;
  teamId?: string | null;
  teamName?: string | null;
  organizationName?: string | null;
  principalType?: string;
  error?: string;
}

export interface ModelReasoningOption {
  id: string;
  value: string;
  label: string;
  description?: string;
  default?: boolean;
}

export type ModelProviderKind =
  | "custom"
  | "deepseek"
  | "bedrock-runtime"
  | "bedrock-mantle"
  | "google-cloud";
export type ProviderAuthMode = "api_key" | "env_key" | "none";
export type ProviderApiBackend = "chat_completions" | "responses" | "messages";

export interface ProviderQuotaConfig {
  templateType: "auto" | "newapi" | "sub2api" | "script";
  baseUrl?: string;
  apiKey?: string;
  accessToken?: string;
  userId?: string;
  unit?: string;
  scriptCode?: string;
  timeoutSec?: number;
}

export interface ProviderQuotaItem {
  planName: string;
  remaining: number | null;
  used?: number | null;
  total?: number | null;
  unit: string;
  isValid: boolean;
  invalidMessage?: string;
  extra?: string;
  resetHint?: string;
  toppedUp?: number;
  granted?: number;
  windowKey?: string;
  resetAfterSeconds?: number;
}

export interface ProviderQuotaResult {
  providerId: string;
  providerName: string;
  kind: string;
  baseUrl: string;
  models: string[];
  isActive: boolean;
  quotaConfig?: ProviderQuotaConfig | null;
  supported: boolean;
  ok: boolean;
  source: string;
  isAvailable?: boolean;
  planType?: string;
  error?: string;
  items: ProviderQuotaItem[];
  queriedAt: number;
}

export interface AllQuotasResponse {
  activeProviderId: string;
  quotas: ProviderQuotaResult[];
  queriedAt: number;
}

export interface UsageStatsResponse {
  range: "1d" | "7d" | "30d" | "all";
  scannedFiles: number;
  totals: {
    turns: number;
    calls: number;
    successes?: number;
    errors?: number;
    toolErrors?: number;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    reasoningTokens: number;
    totalTokens: number;
    cacheHitRate: number;
    costUsd: number;
  };
  daily: Array<{
    date: string;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    totalTokens: number;
    requests: number;
    costUsd: number;
  }>;
  byModel: Array<{
    model: string;
    requests: number;
    successes?: number;
    errors?: number;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    totalTokens: number;
    costUsd: number;
  }>;
  byProject?: Array<{
    project: string;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    totalTokens: number;
    costUsd: number;
  }>;
  recentTurns: Array<{
    tsMs: number;
    date: string;
    model: string;
    project?: string;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    reasoningTokens: number;
    totalTokens: number;
    costUsd: number;
    calls: number;
    status?: "success" | "error";
    errorMsg?: string;
  }>;
  errorEvents?: Array<{
    tsMs: number;
    model: string;
    project: string;
    source: string;
    message: string;
  }>;
  pricing?: Array<{
    name: string;
    input: number;
    output: number;
    cacheRead: number;
  }>;
  generatedAt: number;
}

export type QuickProviderId = "deepseek" | "openai" | "gemini";

export interface CustomModelProvider {
  id: string;
  quickId?: QuickProviderId;
  name: string;
  kind: ModelProviderKind;
  baseUrl: string;
  apiBackend: ProviderApiBackend;
  authMode: ProviderAuthMode;
  apiKey?: string;
  envKey?: string;
  models: string[];
  contextWindow?: number;
  modelContextWindows?: Record<string, number>;
  quotaConfig?: ProviderQuotaConfig | null;
  updatedAt?: string;
}

export interface ProvidersStore {
  activeProviderId: string;
  providers: CustomModelProvider[];
}

export interface ProviderTestResult {
  ok: boolean;
  status?: number;
  latencyMs?: number;
  error?: string;
  models: string[];
}

export interface ModelOption {
  modelId: string;
  name: string;
  description?: string;
  contextWindow?: number | null;
  supportsReasoningEffort?: boolean;
  defaultReasoningEffort?: string;
  reasoningEfforts?: ModelReasoningOption[];
  baseUrl?: string;
  providerId?: string;
  providerName?: string;
}

export interface ToolCallItem {
  toolCallId: string;
  title: string;
  kind?: string;
  status: "pending" | "in_progress" | "completed" | "failed" | string;
  rawInput?: any;
  rawOutput?: any;
  content?: any[];
  locations?: Array<{ path?: string; line?: number }>;
  startedAt?: number;
  durationMs?: number;
}

export interface PlanEntry {
  content: string;
  priority?: string;
  status: "pending" | "in_progress" | "completed" | string;
}

export interface QuoteComment {
  id: string;
  messageId: string;
  quoteText: string;
  comment: string;
  createdAt: number;
}

export type AssistantTimelineBlock =
  | { id: string; kind: "narration"; text: string }
  | { id: string; kind: "tools"; tools: ToolCallItem[] }
  | { id: string; kind: "thought"; text: string }
  | {
      id: string;
      kind: "subagent";
      toolCallId: string;
      title: string;
      status: string;
      rawInput?: any;
      rawOutput?: any;
    }
  | { id: string; kind: "compaction"; label: string };

export interface ConversationRewind {
  sessionId: string;
  promptIndex: number;
  promptCount: number;
  clientId?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system" | "event";
  text: string;
  thought?: string;
  toolCalls?: ToolCallItem[];
  timeline?: AssistantTimelineBlock[];
  plan?: PlanEntry[];
  attachments?: string[];
  imageThumbs?: Record<string, string>;
  quotes?: QuoteComment[];
  eventKind?: "effort" | "model";
  timestamp: number;
  durationMs?: number;
  streaming?: boolean;
  error?: string;
  stopReason?: string;
}

export interface ThreadSummary {
  sessionId: string;
  title: string;
  cwd: string;
  projectRoot: string;
  branch?: string;
  isWorktree?: boolean;
  modelId?: string;
  updatedAt: string;
  numMessages?: number;
  running?: boolean;
  unread?: boolean;
  pinned?: boolean;
  archived?: boolean;
  section?: string;
}

export interface PermissionOption {
  optionId: string;
  name: string;
  kind: string;
}

export interface PermissionRequest {
  rpcId: number;
  botSession?: boolean;
  sessionId?: string;
  questions?: {
    id: string;
    header: string;
    question: string;
    isOther?: boolean;
    isSecret?: boolean;
    options?: { label: string; description: string }[] | null;
  }[];
  toolCall?: {
    toolCallId?: string;
    title?: string;
    kind?: string;
    rawInput?: any;
  };
  options?: PermissionOption[];
}

export interface GitFileStatus {
  path: string;
  status: "modified" | "added" | "deleted" | "renamed" | "untracked";
  staged: boolean;
  unstaged: boolean;
  untracked?: boolean;
  additions: number;
  deletions: number;
}

export interface GitRepoStatus {
  isGitRepo: boolean;
  root: string;
  mainRoot: string;
  isWorktree: boolean;
  branch: string;
  commit: string;
  files: GitFileStatus[];
  totalAdditions: number;
  totalDeletions: number;
}

export interface GitBranchItem {
  name: string;
  sha: string;
  current: boolean;
}

export interface GitWorktreeItem {
  path: string;
  branch: string;
  head: string;
  bare: boolean;
  isMain: boolean;
}

export interface SkillItem {
  name: string;
  description?: string;
  path?: string;
  source?: string;
  enabled?: boolean;
}

export interface McpServerItem {
  name: string;
  displayName?: string;
  type?: string;
  url?: string;
  command?: string;
  source?: string;
  session?: { status?: string; enabled?: boolean };
}

export interface PluginItem {
  name: string;
  description?: string;
  version?: string;
  enabled?: boolean;
  source?: string;
}

export interface BackendStatus {
  running: boolean;
  binaryPath: string;
  recentStderr?: string;
}

export interface EngineUpdateState {
  engine: ChatEngine;
  phase: "idle" | "checking" | "current" | "available" | "updating" | "staged" | "updated" | "error" | "deferred" | "rolled_back";
  source: "local" | "team" | "official";
  auto: boolean;
  desktopVersion: string;
  engineVersion: string;
  upstream: string;
  latest: string;
  checkedAt: number;
  message: string;
  canRollback: boolean;
  canApply: boolean;
  localAvailable: boolean;
  external?: boolean;
  notice?: { id: string; title: string; body: string };
}

export type ChatEngine = "grok" | "codex";

export interface EngineInfo extends BackendStatus {
  models: ModelOption[];
  currentModelId?: string;
  error?: string;
  account?: string;
}

export interface DirEntry {
  name: string;
  path: string;
  isDir: boolean;
}

export interface SideTab {
  id: string;
  kind: "new" | "terminal" | "files" | "file-view" | "url" | "browser" | "diff" | "side-chat" | "context" | "canvas";
  title: string;
  filePath?: string;
  url?: string;
  favicon?: string;
  initialCommand?: string;
  initialQuote?: string;
  quoteNonce?: number;
  sideChatId?: string;
  parentThreadKey?: string;
}

export interface ConnectionsServerInfo {
  running: boolean;
  port: number;
  customPublicUrl: string;
  autoStart: boolean;
  hostName: string;
  lanAddresses: Array<{ iface: string; address: string }>;
  lanUrl: string;
  tailscaleUrl: string | null;
  tunnelUrl: string | null;
  tunnelProvider?: "cloudflare" | "localhost.run" | null;
  tunnelStatus: "stopped" | "installing" | "starting" | "running" | "error";
  tunnelError: string | null;
  cloudflaredAvailable: boolean;
  preferredUrl: string;
}

export interface PairedRemoteDevice {
  id: string;
  name: string;
  kind: "mobile" | "tablet" | "desktop" | string;
  osLabel: string;
  browser?: string;
  ip: string;
  pairedAt: number;
  lastSeenAt: number;
  online: boolean;
  permissions: {
    canChat: boolean;
    canApprove: boolean;
    canRunShell: boolean;
  };
}

export interface ControlledPeerDevice {
  id: string;
  name: string;
  url: string;
  token?: string;
  hasToken?: boolean;
  platform?: string;
  online?: boolean;
  latencyMs?: number | null;
  activeCwd?: string;
  sessionCount?: number;
  addedAt: number;
  lastCheckedAt?: number;
  lastError?: string;
}

export interface SshHostItem {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  identityFile?: string;
  remotePath?: string;
  proxyJump?: string;
  sshCommand?: string;
  lastStatus?: "ok" | "error";
  lastError?: string;
  latencyMs?: number;
  remoteHost?: string;
  remoteOs?: string;
  remotePwd?: string;
  detectedTools?: string[];
  createdAt: number;
  updatedAt?: number;
  lastCheckedAt?: number;
}

export interface DiscoveredSshHost {
  name: string;
  host: string;
  port: number;
  user: string;
  identityFile?: string;
  proxyJump?: string;
}

export interface ConnectionsStatePayload {
  server: ConnectionsServerInfo;
  activePairingId: string | null;
  pairedDevices: PairedRemoteDevice[];
  controlledDevices: ControlledPeerDevice[];
  sshHosts: SshHostItem[];
  discoveredSshHosts?: DiscoveredSshHost[];
  sshKeys: Array<{ name: string; path: string }>;
  sshConfigCount: number;
}

export type PairingAccessMode = "auto" | "lan" | "tailscale" | "tunnel" | "custom";

export interface PairingSessionPayload {
  ok: true;
  id: string;
  code: string;
  pin: string;
  expiresAt: number;
  baseUrl: string;
  pairUrl: string;
  qrSvg: string;
  urls: {
    port: number;
    hostName: string;
    lanUrl: string;
    tailscaleUrl: string | null;
    tunnelUrl: string | null;
    customUrl: string | null;
    preferredUrl: string;
  };
}

export interface BrowserLogEntry {
  id: string;
  ts: number;
  source: "console" | "network" | "load" | string;
  level: "error" | "warn" | string;
  text: string;
  url?: string;
  statusCode?: number;
}

export interface BrowserPickedElement {
  ok?: boolean;
  cancelled?: boolean;
  mode?: "element" | "region";
  tag?: string;
  id?: string;
  classes?: string[];
  selector?: string;
  colorHex?: string;
  fontSummary?: string;
  text?: string;
  htmlSnippet?: string;
  rect?: { x: number; y: number; width: number; height: number };
  anchor?: { x: number; y: number };
  url?: string;
  title?: string;
  error?: string;
}

export interface BrowserAiActivity {
  active: boolean;
  action?: string;
  detail?: string;
}

export interface ManagedPlugin {
  id: string;
  name: string;
  titleZh: string;
  repo: string;
  repoUrl: string;
  ecosystem: "dsh" | "claude" | "codex" | "mcp";
  kind: "ui" | "memory" | "notify" | "skill" | "marketplace" | "mcp";
  accent: string;
  iconKey: string;
  shortDesc: string;
  longDesc: string;
  mcpServerName?: string;
  custom?: boolean;
  enabled: boolean;
  config: Record<string, any>;
}

export type PowertoolsCssTheme = "default" | "warm-paper" | "morandi" | "pixel-mascots" | "custom";
export type PowertoolsBeamTheme = "aurora" | "cyber" | "emerald" | "lava" | "sakura" | "mono";
export type PowertoolsBubbleTint = "default" | "terracotta" | "emerald" | "violet" | "amber";

export interface PowertoolsConfig {
  cssTheme: PowertoolsCssTheme;
  compactLayout: boolean;
  userBubbleTint: PowertoolsBubbleTint;
  customFontFamily: string;
  codeFontFamily: string;
  composerBeam: boolean;
  composerBeamTheme: PowertoolsBeamTheme;
  composerBeamSpeed: number;
  sidebarBeam: boolean;
  progressOrb: boolean;
  composerGitBar: boolean;
  sidebarDatePrefix: boolean;
  unreadTitleBadge: boolean;
  defaultExpandThought: boolean;
  composerTelemetry: boolean;
  longPasteToFile: boolean;
  longPasteThreshold: number;
  updateChannel: "stable" | "beta";
  autoCheckUpdates: boolean;
}

export interface PowertoolsReleaseInfo {
  version: string;
  tagName: string;
  name: string;
  prerelease: boolean;
  publishedAt: string | null;
  htmlUrl: string;
  tarballUrl: string;
  body: string;
}

export interface PowertoolsUpstreamMeta {
  repo: string;
  installedVersion: string;
  installedAt: string;
  syncedSkills: string[];
  lastCheckedAt: string | null;
  latestRelease: PowertoolsReleaseInfo | null;
}

export interface PowertoolsFullState {
  config: PowertoolsConfig;
  customCss: string;
  customCssPath: string;
  meta: PowertoolsUpstreamMeta;
}

export interface PowertoolsUpdateCheckResult {
  ok: boolean;
  repo: string;
  channel: "stable" | "beta";
  currentVersion: string;
  latestVersion?: string;
  hasUpdate: boolean;
  release?: PowertoolsReleaseInfo;
  meta?: PowertoolsUpstreamMeta;
  error?: string;
}

export interface ApiBalanceResult {
  supported: boolean;
  providerName: string;
  currency?: string;
  totalBalance?: string;
  grantedBalance?: string;
  toppedUpBalance?: string;
  isAvailable?: boolean;
  note?: string;
}

export type BotCharacterId = "cloud" | "star" | "spark" | "orbit" | "prism" | "cube";
export type BotInkId =
  | "deepseek"
  | "aurora"
  | "rose"
  | "sky"
  | "tangerine"
  | "violet"
  | "green"
  | "charcoal";

export interface BotProfile {
  id: string;
  autoDelegate?: boolean;
  name: string;
  role: string;
  isMain: boolean;
  isPrivate: boolean;
  color: BotInkId | string;
  character: BotCharacterId | string;
  modelId: string;
  reasoningEffort: string;
  cwd: string;
  approvalMode: ApprovalMode;
  instructions: string;
  acpSessionId: string | null;
  partNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface BotGroupTodo {
  id: string;
  text: string;
  done: boolean;
  assigneeBotId?: string;
}

export interface BotGroupGoal {
  title: string;
  criteria?: string;
  active: boolean;
}

export interface BotGroup {
  id: string;
  autoDelegate?: boolean;
  name: string;
  description: string;
  adminBotId: string;
  memberIds: string[];
  cwd: string;
  notice: string;
  todos: BotGroupTodo[];
  goal: BotGroupGoal | null;
  sessionByBot: Record<string, string>;
  partNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface BotTeamState {
  version: number;
  bots: BotProfile[];
  groups: BotGroup[];
}

export interface BotDelegation {
  botId: string;
  name: string;
  task: string;
  status: "pending" | "running" | "done" | "failed" | "cancelled";
  result?: string;
  error?: string;
}

export interface ChiefProgress {
  scope: "bot" | "group";
  id: string;
  message: BotChatMessage;
}

interface BotSessionOptions {
  botSession?: boolean;
  botName?: string;
  deepSeekBot?: boolean;
  approvalMode?: ApprovalMode;
  modelId?: string;
  reasoningEffort?: string;
  rules?: string;
}

export interface BotChatMessage {
  id: string;
  role: "user" | "bot" | "part-divider" | "system";
  botId?: string;
  botName?: string;
  botColor?: string;
  botCharacter?: string;
  delegation?: BotDelegation[];
  staffedBotId?: string;
  discarded?: boolean;
  progress?: string;
  text: string;
  thought?: string;
  toolCalls?: ToolCallItem[];
  durationMs?: number;
  partNumber?: number;
  streaming?: boolean;
  error?: string;
  timestamp: number;
}

export interface StorageStats {
  grok: { path: string; bytes: number; files: number };
  stark: { path: string; bytes: number; files: number };
}

declare global {
  interface Window {
    stark: {
      getAppInfo: () => Promise<AppInfo>;
      openApplicationMenu?: () => Promise<void>;
      runDoctor: () => Promise<any>;
      getState: () => Promise<DesktopState>;
      saveState: (patch: Partial<DesktopState>) => Promise<DesktopState>;
      listAutomations: () => Promise<AutomationTask[]>;
      saveAutomations: (items: AutomationTask[]) => Promise<AutomationTask[]>;
      openNewWindow: (opts?: { sessionId?: string; cwd?: string }) => Promise<{ ok: boolean }>;
      setTheme: (theme: ThemeMode) => Promise<{ ok: boolean; effective: EffectiveTheme }>;
      setVibrancy: (enabled: boolean) => Promise<{ ok: boolean }>;
      voiceGetPermissions: () => Promise<VoicePermissionsStatus>;
      voiceRequestMic: () => Promise<{ granted: boolean }>;
      voiceOpenPermissionPane: (kind: "microphone" | "screen" | "accessibility") => Promise<{ ok: boolean }>;
      voiceSyncShortcuts: (voiceCfg: Partial<VoiceConfig>) => Promise<{ ok: boolean; registered?: string[]; failed?: string[] }>;
      voicePauseMedia: () => Promise<{ ok: boolean; paused?: string[] }>;
      voiceResumeMedia: () => Promise<{ ok: boolean; resumed?: string[] }>;
      voiceListRecordings: () => Promise<VoiceRecordingItem[]>;
      voiceSaveRecording: (input: { audioDataUrl: string; durationMs: number; transcript: string }) => Promise<{ ok: boolean; recording?: VoiceRecordingItem; recordings?: VoiceRecordingItem[]; error?: string }>;
      voiceReadRecordingAudio: (id: string) => Promise<string | null>;
      voiceDeleteRecording: (id: string) => Promise<{ ok: boolean; recordings?: VoiceRecordingItem[]; error?: string }>;
      notificationsListSounds: () => Promise<string[]>;
      notificationsPreviewSound: (soundId: string) => Promise<{ ok: boolean; played?: boolean; sound?: string }>;
      notificationsNotify: (
        payload: DesktopNotificationPayload
      ) => Promise<{ ok: boolean; sent?: boolean; playedSound?: boolean; reason?: string; error?: string }>;
      setDockLogo: (series: LogoSeries, variant: LogoVariant, theme: EffectiveTheme) => Promise<{ ok: boolean }>;
      listDockIcons: (tone?: DockIconTone) => Promise<DockIconsPayload>;
      pickDockIconFile: () => Promise<{ name?: string; filePath?: string; dataUrl?: string; error?: string } | null>;
      saveCustomDockIcon: (input: { name: string; pngDataUrl: string }) => Promise<{
        ok: boolean;
        icon?: CustomDockIcon;
        state?: DesktopState;
        payload?: DockIconsPayload;
        error?: string;
      }>;
      applyDockIcon: (input: { dockIconId?: string; dockIconTone?: DockIconTone }) => Promise<{
        ok: boolean;
        state?: DesktopState;
        payload?: DockIconsPayload;
        error?: string;
      }>;
      deleteCustomDockIcon: (id: string) => Promise<{
        ok: boolean;
        state?: DesktopState;
        payload?: DockIconsPayload;
        error?: string;
      }>;
      listWelcomeLogos: () => Promise<WelcomeLogosPayload>;
      pickWelcomeLogoFile: () => Promise<{
        ok?: boolean;
        canceled?: boolean;
        icon?: CustomWelcomeLogo;
        state?: DesktopState;
        payload?: WelcomeLogosPayload;
        error?: string;
      }>;
      saveWelcomeLogoData: (input: { name: string; dataUrl: string }) => Promise<{
        ok: boolean;
        icon?: CustomWelcomeLogo;
        state?: DesktopState;
        payload?: WelcomeLogosPayload;
        error?: string;
      }>;
      applyWelcomeLogo: (input: { welcomeLogoId?: string | null; logoSeries?: LogoSeries }) => Promise<{
        ok: boolean;
        state?: DesktopState;
        payload?: WelcomeLogosPayload;
        error?: string;
      }>;
      deleteCustomWelcomeLogo: (id: string) => Promise<{
        ok: boolean;
        state?: DesktopState;
        payload?: WelcomeLogosPayload;
        error?: string;
      }>;
      copyText: (text: string) => Promise<{ ok: boolean }>;

      pickFolder: () => Promise<string | null>;
      pickFiles: () => Promise<string[]>;
      openInApp: (targetPath: string, appName: string) => Promise<{ ok: boolean }>;
      openExternal: (url: string) => Promise<void>;
      listFiles: (cwd: string, query?: string) => Promise<string[]>;
      readDir: (dirPath: string) => Promise<DirEntry[]>;
      readFile: (filePath: string) => Promise<{ path?: string; content?: string; size?: number; truncated?: boolean; error?: string }>;
      saveSketch: (dataUrl: string) => Promise<{ path: string }>;
      readImageDataUrl: (filePath: string) => Promise<string | null>;
      pickAvatar: () => Promise<{ dataUrl: string; path: string } | null>;
      getProfileStats: () => Promise<ProfileStats>;

      readGrokConfig: () => Promise<{ path: string; content: string; error?: string }>;
      writeGrokConfig: (content: string) => Promise<{ ok: boolean; path: string }>;
      getStorageStats: () => Promise<StorageStats>;
      getDetailedStorageStats: () => Promise<DetailedStorageStats>;
      importDetectApps: () => Promise<ImportableAppInfo[]>;
      importExecuteApp: (
        appId: string,
        options?: { importSkills?: boolean; importProjects?: boolean; importRules?: boolean }
      ) => Promise<{
        ok: boolean;
        appName?: string;
        imported?: { skills: number; projects: number; rulesImported: boolean };
        state?: DesktopState;
        error?: string;
      }>;
      computerUseStatus: () => Promise<ComputerUseStatus>;
      hooksList: () => Promise<HooksListPayload>;
      hooksSave: (input: Partial<LifecycleHookItem>) => Promise<{ ok: boolean; error?: string } & Partial<HooksListPayload>>;
      hooksUpdate: (id: string, patch: Partial<LifecycleHookItem>) => Promise<{ ok: boolean } & Partial<HooksListPayload>>;
      hooksTrustAll: () => Promise<{ ok: boolean } & Partial<HooksListPayload>>;
      hooksDelete: (id: string) => Promise<{ ok: boolean } & Partial<HooksListPayload>>;
      reviewListLsp: () => Promise<InstalledLspServer[]>;
      reviewRemoveLsp: (id: string) => Promise<{ ok: boolean; servers?: InstalledLspServer[]; error?: string }>;
      worktreePickRoot: () => Promise<string | null>;

      listProviders: () => Promise<ProvidersStore>;
      getQuickOpenAIEndpoint: () => Promise<{
        baseUrl: string;
        apiBackend: "chat_completions" | "responses";
      }>;
      quickConfigureProviders: (input: {
        keys: Partial<Record<QuickProviderId, string>>;
        preferred?: QuickProviderId;
        openaiBaseUrl?: string;
        openaiBackend?: "chat_completions" | "responses";
      }) => Promise<{
        results: Array<ProviderTestResult & { id: QuickProviderId }>;
        store: ProvidersStore;
        models: ModelOption[];
        restartError?: string;
      }>;
      testQuickProvider: (id: QuickProviderId) => Promise<ProviderTestResult>;
      setQuickContextWindow: (input: {
        providerId: string; modelId: string; contextWindow: number | null;
      }) => Promise<ProvidersStore>;
      saveProvider: (
        input: Partial<CustomModelProvider> & {
          name: string;
          baseUrl: string;
          setAsActive?: boolean;
        }
      ) => Promise<{ store: ProvidersStore; provider: CustomModelProvider; models: ModelOption[] }>;
      deleteProvider: (id: string) => Promise<{ store: ProvidersStore; models: ModelOption[] }>;
      setActiveProvider: (id: string) => Promise<{ store: ProvidersStore; models: ModelOption[] }>;
      testProvider: (input: {
        baseUrl: string;
        apiBackend?: ProviderApiBackend;
        authMode?: ProviderAuthMode;
        apiKey?: string;
        envKey?: string;
      }) => Promise<ProviderTestResult>;
      queryProviderQuotas: (providerId?: string | null) => Promise<AllQuotasResponse>;
      saveProviderQuotaConfig: (
        providerId: string,
        quotaConfig: ProviderQuotaConfig | null
      ) => Promise<{ ok: boolean; provider: CustomModelProvider }>;
      getUsageStats: (range?: "1d" | "7d" | "30d" | "all") => Promise<UsageStatsResponse>;
      powertoolsGetState: () => Promise<PowertoolsFullState>;
      powertoolsSaveConfig: (patch: Partial<PowertoolsConfig>) => Promise<{ config: PowertoolsConfig }>;
      powertoolsSaveCss: (css: string) => Promise<{ ok: boolean; path: string; css: string }>;
      powertoolsSavePaste: (text: string) => Promise<{ ok: boolean; path: string }>;
      powertoolsCheckUpdate: (channel?: "stable" | "beta") => Promise<PowertoolsUpdateCheckResult>;
      powertoolsApplyUpdate: (channel?: "stable" | "beta") => Promise<{
        ok: boolean;
        installedVersion?: string;
        syncedSkills?: string[];
        release?: PowertoolsReleaseInfo;
        meta?: PowertoolsUpstreamMeta;
        error?: string;
      }>;

      botGetTeam: () => Promise<BotTeamState>;
      botRunChief: (input: {
        scope: "bot" | "group";
        id: string;
        text: string;
        defaultModelId: string;
      }) => Promise<{ message: BotChatMessage; team: BotTeamState }>;
      botStopChief: (scope: "bot" | "group", id: string) => Promise<{ stopped: boolean }>;
      botChiefRuns: () => Promise<ChiefProgress[]>;
      onChiefProgress: (cb: (payload: ChiefProgress) => void) => () => void;
      botSaveBot: (input: Partial<BotProfile>) => Promise<{ team: BotTeamState; bot: BotProfile }>;
      botDeleteBot: (botId: string) => Promise<{ ok: boolean; error?: string; team: BotTeamState }>;
      botSaveGroup: (input: Partial<BotGroup>) => Promise<{ team: BotTeamState; group: BotGroup }>;
      botDeleteGroup: (groupId: string) => Promise<{ ok: boolean; team: BotTeamState }>;
      botGetLedger: (scope: "bot" | "group", id: string) => Promise<BotChatMessage[]>;
      botAppendMessage: (
        scope: "bot" | "group",
        id: string,
        msg: Partial<BotChatMessage>
      ) => Promise<BotChatMessage>;
      botClearLedger: (scope: "bot" | "group", id: string) => Promise<{ ok: boolean }>;
      botReadMemory: (scope: "team" | "bot" | "group", id: string) => Promise<{ path: string; content: string; error?: string }>;
      botWriteMemory: (scope: "team" | "bot" | "group", id: string, content: string) => Promise<{ ok: boolean; path: string }>;
      botAppendMemory: (scope: "team" | "bot" | "group", id: string, entry: string) => Promise<{ ok: boolean; content: string }>;
      botDetectExternal: () => Promise<{ found: boolean; path: string | null; count: number }>;
      botImportExternal: () => Promise<{ ok: boolean; imported: number; team?: BotTeamState; error?: string }>;

      backendStatus: () => Promise<BackendStatus>;
      engineInfo: (engine: ChatEngine) => Promise<EngineInfo>;
      backendRestart: () => Promise<BackendStatus>;
      engineUpdateStatus: (engine?: ChatEngine) => Promise<EngineUpdateState>;
      engineUpdateCheck: (engine?: ChatEngine) => Promise<EngineUpdateState>;
      engineUpdateConfigure: (patch: Partial<Pick<EngineUpdateState, "auto" | "source">>, engine?: ChatEngine) => Promise<EngineUpdateState>;
      engineUpdateApply: (engine?: ChatEngine) => Promise<EngineUpdateState>;
      engineUpdateDefer: (engine?: ChatEngine) => Promise<EngineUpdateState>;
      engineUpdateRollback: (engine?: ChatEngine) => Promise<EngineUpdateState>;
      onEngineUpdate: (cb: (state: EngineUpdateState) => void) => () => void;
      onOpenEngineUpdates: (cb: () => void) => () => void;
      getCachedModels: () => Promise<ModelOption[]>;
      otherProviderModels: () => Promise<ModelOption[]>;
      switchWorkspaceModel: (input: { providerId: string; modelId: string }) =>
        Promise<{ ok: true; models: ModelOption[] } | { ok: false; busy: boolean }>;
      onModelCatalogChanged: (cb: (models: ModelOption[]) => void) => () => void;
      authInfo: () => Promise<AuthInfo>;
      authSetApiKey: (key: string) => Promise<any>;
      authLogout: () => Promise<AuthInfo>;
      authStartOAuth: () => Promise<AuthInfo & { cancelled?: boolean }>;
      authCancel: () => Promise<void>;
      listSessions: (limit?: number) => Promise<any[]>;
      deleteSession: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
      getSessionInfo: (sessionId: string) => Promise<any>;
      getSessionUsage: (sessionId: string) => Promise<any>;
      newSession: (opts: { cwd: string; engine?: ChatEngine } & BotSessionOptions) => Promise<any>;
      loadSession: (opts: { sessionId: string; cwd: string }) => Promise<any>;
      readSessionHistory: (
        sessionId: string,
        cwd?: string
      ) => Promise<ChatMessage[]>;
      sendPrompt: (opts: { sessionId: string; text: string; cwd?: string } & BotSessionOptions) => Promise<any>;
      rewindSession: (opts: ConversationRewind & { text: string }) => Promise<{ ok: boolean; error?: string }>;
      cancelSession: (sessionId: string) => Promise<{ ok: boolean }>;
      setConfigOption: (opts: { sessionId: string; configId: string; value: any }) => Promise<any>;
      respondPermission: (opts: {
        rpcId: number;
        optionId?: string;
        cancelled?: boolean;
        answers?: Record<string, string[]>;
      }) => Promise<{ ok: boolean }>;
      listMcp: (sessionId?: string) => Promise<McpServerItem[]>;
      listSkills: (cwd: string) => Promise<SkillItem[]>;
      listPlugins: (cwd: string) => Promise<PluginItem[]>;
      listLocalAgents: () => Promise<LocalAgentItem[]>;

      getPluginCatalog: () => Promise<ManagedPlugin[]>;
      togglePlugin: (pluginId: string, enabled: boolean) => Promise<{ plugins: ManagedPlugin[]; requiresRestart?: boolean }>;
      updatePluginConfig: (pluginId: string, patch: Record<string, any>) => Promise<{ plugins: ManagedPlugin[]; requiresRestart?: boolean }>;
      addCustomMcp: (input: { name: string; command?: string; args?: string | string[]; url?: string; description?: string }) => Promise<{ plugins: ManagedPlugin[]; plugin?: ManagedPlugin; requiresRestart?: boolean }>;
      deleteCustomPlugin: (pluginId: string) => Promise<{ plugins: ManagedPlugin[]; requiresRestart?: boolean }>;
      importGithubPlugin: (repoInput: string) => Promise<{
        ok: boolean;
        repo?: string;
        nativePluginId?: string;
        message?: string;
        importedSkills?: number;
        importedMcps?: number;
        plugins?: ManagedPlugin[];
        error?: string;
      }>;
      readPluginMemory: (scope: "mind" | "project", cwd?: string) => Promise<{ path: string; content: string }>;
      writePluginMemory: (scope: "mind" | "project", cwd: string, content: string) => Promise<{ ok: boolean; path: string }>;
      appendPluginMemory: (scope: "mind" | "project", cwd: string, entry: string) => Promise<{ path: string; content: string }>;
      sendPluginNotification: (payload: { title: string; message: string; overrideConfig?: Record<string, any> }) => Promise<{ ok: boolean; error?: string; results?: any[] }>;
      checkApiBalance: () => Promise<ApiBalanceResult>;

      gitStatus: (cwd: string) => Promise<GitRepoStatus>;
      gitBranchName: (cwd: string) => Promise<string>;
      gitFileDiff: (cwd: string, filePath: string, opts?: { staged?: boolean; untracked?: boolean }) => Promise<{ patch: string }>;
      gitStage: (cwd: string, paths?: string[]) => Promise<GitRepoStatus>;
      gitUnstage: (cwd: string, paths?: string[]) => Promise<GitRepoStatus>;
      gitDiscard: (cwd: string, filePath: string, untracked?: boolean) => Promise<GitRepoStatus>;
      gitCommit: (cwd: string, message: string) => Promise<{ output: string; status: GitRepoStatus }>;
      gitBranches: (cwd: string) => Promise<{ current: string; branches: GitBranchItem[] }>;
      gitCheckout: (cwd: string, branch: string, create?: boolean) => Promise<{ current: string; branches: GitBranchItem[] }>;
      gitWorktrees: (cwd: string) => Promise<GitWorktreeItem[]>;
      gitCreateWorktree: (cwd: string, name?: string) => Promise<{ path: string; branch: string; mainRoot: string }>;
      gitRemoveWorktree: (cwd: string, wtPath: string) => Promise<GitWorktreeItem[]>;

      terminalCreate: (id: string, cwd: string) => Promise<{ id: string; cwd: string }>;
      terminalWrite: (id: string, data: string) => Promise<{ ok: boolean }>;
      terminalKill: (id: string) => Promise<{ ok: boolean }>;

      browserRegisterActive: (wcId: number) => Promise<{ ok: boolean; webContentsId?: number | null }>;
      browserClearActive: () => Promise<{ ok: boolean }>;
      browserCaptureScreenshot: (
        wcId?: number,
        rect?: { x: number; y: number; width: number; height: number }
      ) => Promise<{
        ok: boolean;
        path?: string;
        width?: number;
        height?: number;
        url?: string;
        title?: string;
        mimeType?: string;
        base64?: string;
        error?: string;
      }>;
      browserGetLogs: (
        wcId?: number,
        opts?: { onlyErrors?: boolean; clear?: boolean }
      ) => Promise<{
        ok: boolean;
        webContentsId?: number | null;
        url?: string;
        total: number;
        errorCount: number;
        warnCount: number;
        logs: BrowserLogEntry[];
      }>;
      browserClearLogs: (wcId?: number) => Promise<{ ok: boolean }>;
      browserToggleDevTools: (wcId?: number) => Promise<{ ok: boolean; opened?: boolean; error?: string }>;
      browserPickElement: (wcId?: number) => Promise<BrowserPickedElement>;
      browserCancelPick: (wcId?: number) => Promise<{ ok: boolean }>;
      browserBridgeStatus: () => Promise<{
        running: boolean;
        port: number | null;
        hasActiveBrowser: boolean;
        activeUrl: string;
      }>;
      browserApplySettings: (settings: Partial<BrowserSettingsConfig>) => Promise<{ ok: boolean }>;
      browserClearData: () => Promise<{ ok: boolean }>;
      browserListHistory: () => Promise<BrowserHistoryItem[]>;
      browserDeleteHistory: (id: string) => Promise<BrowserHistoryItem[]>;
      browserClearHistory: () => Promise<BrowserHistoryItem[]>;
      browserListDownloads: () => Promise<BrowserDownloadItem[]>;
      browserDeleteDownload: (id: string) => Promise<BrowserDownloadItem[]>;
      browserClearDownloads: () => Promise<BrowserDownloadItem[]>;
      browserPickDownloadDir: () => Promise<string | null>;
      browserListExtensions: () => Promise<BrowserExtensionItem[]>;
      browserLoadExtension: () => Promise<{ ok: boolean; canceled?: boolean; id?: string; extensions?: BrowserExtensionItem[]; error?: string }>;
      browserRemoveExtension: (extId: string) => Promise<{ ok: boolean; extensions?: BrowserExtensionItem[]; error?: string }>;
      browserVaultList: () => Promise<BrowserVaultPayload>;
      browserVaultSave: (
        kind: "passwords" | "contacts" | "verifiedEmails",
        entry:
          | Partial<BrowserPasswordEntry>
          | Partial<BrowserContactEntry>
          | Partial<BrowserVerifiedEmailEntry>
      ) => Promise<BrowserVaultPayload>;
      browserVaultDelete: (
        kind: "passwords" | "contacts" | "verifiedEmails",
        id: string
      ) => Promise<BrowserVaultPayload>;
      browserVaultUpdateSettings: (patch: {
        passwordSettings?: Partial<BrowserVaultPayload["passwordSettings"]>;
        contactSettings?: Partial<BrowserVaultPayload["contactSettings"]>;
      }) => Promise<BrowserVaultPayload>;
      browserVaultClearPasswords: () => Promise<BrowserVaultPayload>;
      browserVaultImportCsv: () => Promise<{ ok: boolean; canceled?: boolean; count?: number; vault?: BrowserVaultPayload; error?: string }>;
      browserVaultExportCsv: () => Promise<{ ok: boolean; canceled?: boolean; count?: number; path?: string; error?: string }>;
      browserImportBookmarks: () => Promise<{ ok: boolean; canceled?: boolean; count?: number; error?: string }>;

      configReadScoped: (
        scope: "user" | "project",
        projectCwd?: string
      ) => Promise<{ ok: boolean; path: string; exists: boolean; content: string; error?: string }>;
      configWriteScoped: (
        scope: "user" | "project",
        projectCwd: string,
        content: string
      ) => Promise<{ ok: boolean; path: string; error?: string }>;
      configOpenFile: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
      configDiagnoseTools: () => Promise<{
        ok: boolean;
        checks: Array<{ name: string; ok: boolean; version: string; error?: string }>;
        logPath: string;
        timestamp: number;
      }>;
      configReinstallTools: () => Promise<{ ok: boolean; version?: string; error?: string }>;
      dataListShares: () => Promise<ShareLinkItem[]>;
      dataDeleteShare: (id: string) => Promise<{ ok: boolean; shares: ShareLinkItem[] }>;
      dataResetWork: () => Promise<{ ok: boolean; error?: string }>;

      personalizationGetMemorySummary: () => Promise<MemorySummaryPayload>;
      personalizationListSavedMemories: () => Promise<SavedMemoryItem[]>;
      personalizationSaveMemory: (input: {
        id?: string;
        content: string;
        category?: string;
      }) => Promise<{ ok: boolean; item?: SavedMemoryItem; items?: SavedMemoryItem[]; error?: string }>;
      personalizationDeleteMemory: (
        id: string
      ) => Promise<{ ok: boolean; items: SavedMemoryItem[] }>;
      personalizationClearSavedMemories: () => Promise<{ ok: boolean; items: SavedMemoryItem[] }>;
      personalizationDeleteMemoryTopic: (
        filePath: string
      ) => Promise<{ ok: boolean; summary?: MemorySummaryPayload; error?: string }>;
      personalizationDeleteLocalMemories: () => Promise<{
        ok: boolean;
        deletedFiles: number;
        freedBytes: number;
        summary?: MemorySummaryPayload;
      }>;
      personalizationSyncLocalMemory: (
        enabled: boolean
      ) => Promise<{ ok: boolean; path?: string; enabled?: boolean; state?: DesktopState; error?: string }>;
      personalizationListPhotos: () => Promise<ReferencePhotosPayload>;
      personalizationPickPhoto: (
        kind: "portrait" | "fullbody"
      ) => Promise<{
        ok: boolean;
        canceled?: boolean;
        photo?: ReferencePhotoPreview | null;
        photos?: ReferencePhotosPayload;
        state?: DesktopState;
        error?: string;
      }>;
      personalizationDeletePhoto: (
        kind: "portrait" | "fullbody"
      ) => Promise<{
        ok: boolean;
        photos?: ReferencePhotosPayload;
        state?: DesktopState;
      }>;
      personalizationReadAgentsMd: (projectCwd?: string) => Promise<AgentsMdPayload>;
      personalizationWriteAgentsMd: (content: string) => Promise<AgentsMdPayload>;

      connectionsGetState: () => Promise<ConnectionsStatePayload>;
      connectionsStartServer: (port?: number) => Promise<{ ok: boolean; preferredUrl?: string; error?: string }>;
      connectionsStopServer: () => Promise<{ ok: boolean }>;
      connectionsCreatePairing: (
        accessMode?: PairingAccessMode,
        renewId?: string
      ) => Promise<PairingSessionPayload | { ok: false; reason: "inactive" }>;
      connectionsUpdateServerConfig: (patch: {
        port?: number;
        customPublicUrl?: string;
        autoStart?: boolean;
      }) => Promise<{ ok: boolean; state: ConnectionsStatePayload }>;
      connectionsStartTunnel: () => Promise<{ ok: boolean; url?: string; error?: string }>;
      connectionsStopTunnel: () => Promise<{ ok: boolean }>;
      connectionsUpdatePairedDevice: (
        id: string,
        patch: {
          name?: string;
          permissions?: Partial<PairedRemoteDevice["permissions"]>;
        }
      ) => Promise<{ ok: boolean; state: ConnectionsStatePayload }>;
      connectionsRevokePairedDevice: (
        id: string
      ) => Promise<{ ok: boolean; state: ConnectionsStatePayload }>;
      connectionsAddControlledDevice: (input: {
        url: string;
        code?: string;
        pin?: string;
        token?: string;
        name?: string;
      }) => Promise<{ ok: boolean; device?: ControlledPeerDevice; state?: ConnectionsStatePayload; error?: string }>;
      connectionsProbeControlledDevice: (
        id: string
      ) => Promise<{ ok: boolean; device?: ControlledPeerDevice; statusData?: any; state?: ConnectionsStatePayload; error?: string }>;
      connectionsExecControlledShell: (
        id: string,
        command: string
      ) => Promise<{ ok: boolean; stdout?: string; stderr?: string; code?: number; error?: string }>;
      connectionsRemoveControlledDevice: (
        id: string
      ) => Promise<{ ok: boolean; state: ConnectionsStatePayload }>;
      connectionsSshSave: (
        input: Partial<SshHostItem> & { host: string; syncToSshConfig?: boolean }
      ) => Promise<{ ok: boolean; host?: SshHostItem; state?: ConnectionsStatePayload; error?: string }>;
      connectionsSshDelete: (
        id: string
      ) => Promise<{ ok: boolean; state: ConnectionsStatePayload }>;
      connectionsSshTest: (
        id: string
      ) => Promise<{ ok: boolean; latencyMs?: number; host?: SshHostItem; state?: ConnectionsStatePayload; error?: string }>;
      connectionsSshExec: (
        id: string,
        command: string,
        remoteCwd?: string
      ) => Promise<{ ok: boolean; code?: number; latencyMs?: number; stdout?: string; stderr?: string; error?: string }>;
      connectionsSshImportConfig: () => Promise<{ ok: boolean; imported: number; state?: ConnectionsStatePayload; error?: string }>;
      connectionsSshPickKey: () => Promise<string | null>;

      companionList: () => Promise<CompanionListPayload>;
      companionImportFolder: () => Promise<{ ok: boolean; canceled?: boolean; companionId?: string; error?: string } & Partial<CompanionListPayload>>;
      companionCreateCustom: (input: {
        displayName: string;
        description: string;
        dataUrl: string;
        isSpritesheet?: boolean;
        spriteVersionNumber?: number;
      }) => Promise<{ ok: boolean; companionId?: string; error?: string } & Partial<CompanionListPayload>>;
      companionDelete: (id: string) => Promise<{ ok: boolean; error?: string } & Partial<CompanionListPayload>>;
      companionOpenDir: () => Promise<{ ok: boolean; path: string }>;
      companionToggleMini: (forceState?: boolean) => Promise<{ ok: boolean; open: boolean }>;
      companionGetMiniStatus: () => Promise<{ open: boolean }>;
      companionGetMiniBounds: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
      companionMoveMini: (x: number, y: number) => void;
      companionResizeMini: (height: number) => void;
      companionSyncConfig: (cfg: Partial<CompanionConfig>) => Promise<{ ok: boolean }>;
      companionBroadcastActivity: (activity: CompanionActivityPayload) => Promise<{ ok: boolean }>;
      companionSendPrompt: (text: string) => Promise<{ ok: boolean }>;
      companionTriggerVoice: () => Promise<{ ok: boolean }>;
      companionFocusMain: (opts?: { sessionId?: string; openNewChat?: boolean; openSettings?: boolean; section?: string }) => Promise<{ ok: boolean }>;

      skydiveStatus: () => Promise<SkydiveStatusPayload>;
      skydiveToggle: (forceState?: boolean) => Promise<{ ok: boolean; active: boolean }>;
      skydiveSyncConfig: (cfg: Partial<SkydiveConfig>) => Promise<{ ok: boolean; error?: string }>;
      skydiveGetBounds: () => Promise<{ x: number; y: number; width: number; height: number } | null>;
      skydiveMoveOverlay: (x: number, y: number) => void;
      skydiveCheckUpdate: () => Promise<{ ok: boolean } & FreefallEngineStatus>;
      skydiveInstallUpdate: () => Promise<{ ok: boolean } & FreefallEngineStatus>;
      skydiveRunTask: (text: string) => Promise<{ ok: boolean; pid?: number; notInstalled?: boolean; error?: string }>;
      skydiveConfirmResponse: (allow: boolean, confirmationId?: string) => Promise<{ ok: boolean }>;
      skydiveSetFocusable?: (enabled: boolean) => Promise<{ ok: boolean }>;
      skydiveStopTask: () => Promise<{ ok: boolean; stopped?: boolean }>;
      skydiveClearMemory: () => Promise<{ ok: boolean; cleared: number }>;
      skydiveOpenFreefallApp: () => Promise<{ ok: boolean; error?: string }>;
      skydiveRequestPermission: (
        kind: "screen" | "accessibility" | "microphone"
      ) => Promise<{
        ok: boolean;
        permissions: { screen: boolean; accessibility: boolean; microphone: boolean };
      }>;
      listFreediveDockIcons: () => Promise<FreediveDockIconsPayload>;
      saveCustomFreediveDockIcon: (input: {
        name: string;
        pngDataUrl: string;
      }) => Promise<{ ok: boolean; state?: DesktopState; payload?: FreediveDockIconsPayload; error?: string }>;
      applyFreediveDockIcon: (input: {
        dockIconId: string;
      }) => Promise<{ ok: boolean; state?: DesktopState; payload?: FreediveDockIconsPayload; error?: string }>;
      deleteCustomFreediveDockIcon: (
        id: string
      ) => Promise<{ ok: boolean; state?: DesktopState; payload?: FreediveDockIconsPayload; error?: string }>;

      onAcpNotification: (cb: (payload: { method: string; params: any }) => void) => () => void;
      onPermissionRequest: (cb: (payload: PermissionRequest) => void) => () => void;
      onPermissionResolved: (cb: (payload: { rpcId: number }) => void) => () => void;
      onAgentRequest: (cb: (payload: { rpcId: number; method: string; params?: any }) => void) => () => void;
      onNotificationClicked: (cb: (payload: DesktopNotificationClickPayload) => void) => () => void;
      onBackendStatus: (cb: (payload: BackendStatus) => void) => () => void;
      onTerminalData: (cb: (payload: { id: string; data: string }) => void) => () => void;
      onTerminalExit: (cb: (payload: { id: string; code: number | null }) => void) => () => void;
      onBrowserOpenRequest: (cb: (payload: { url: string }) => void) => () => void;
      onBrowserAiActivity: (cb: (payload: BrowserAiActivity) => void) => () => void;
      onBrowserLogsUpdated: (
        cb: (payload: { webContentsId: number; errorCount: number; warnCount: number; total: number }) => void
      ) => () => void;
      onVoiceShortcut: (
        cb: (payload: { action: "voice-chat" | "global-dictation" | "single-press"; shortcut: string }) => void
      ) => () => void;
      onCompanionAction: (
        cb: (payload: { type: "send-prompt" | "trigger-voice" | "new-chat" | "open-settings" | "select-thread"; text?: string; section?: string; sessionId?: string }) => void
      ) => () => void;
      onCompanionStatus: (cb: (payload: { open: boolean }) => void) => () => void;
      onCompanionConfigUpdated: (cb: (cfg: Partial<CompanionConfig>) => void) => () => void;
      onCompanionListUpdated: (cb: () => void) => () => void;
      onCompanionActivity: (cb: (activity: CompanionActivityPayload) => void) => () => void;
      onSkydiveStatus: (cb: (payload: SkydiveStatusPayload) => void) => () => void;
      onSkydiveConfigUpdated: (cb: (cfg: Partial<SkydiveConfig>) => void) => () => void;
      onSkydiveUpdateProgress: (cb: (prog: { stage: string; message: string }) => void) => () => void;
      onSkydiveTaskEvent: (cb: (ev: { type: "log" | "step" | "say" | "confirm" | "cursor-state" | "exit"; state?: string; status?: string; step?: string; stream?: string; line?: string; text?: string; prompt?: string; confirmationId?: string; code?: number; error?: string; errorKind?: string; reply?: string; summary?: string }) => void) => () => void;
      onConnectionsUpdated: (cb: (state: ConnectionsStatePayload) => void) => () => void;
      onRemoteChatEvent: (
        cb: (ev: (ConversationRewind & { type: "session_rewound" }) | {
          type: "session_created" | "user_message" | "turn_done";
          sessionId: string;
          cwd?: string;
          title?: string;
          modelId?: string;
          text?: string;
          attachments?: string[];
          timestamp?: number;
          updatedAt?: string;
        }) => void
      ) => () => void;
    };
  }
}
