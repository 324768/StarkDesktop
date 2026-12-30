const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function shortcut(keys: string) {
  return mac ? keys : keys.replace("⇧⌘", "Ctrl+Shift+").replace("⌘↵", "Ctrl+Enter").replace("⌘", "Ctrl+").replace("⌥", "Alt+");
}

export const revealInFolderLabel = mac ? "在 Finder 中显示" : "在文件管理器中显示";

export function desktopModifier(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return false;
  if (event.target instanceof Element && event.target.closest(".embedded-terminal, [role=dialog], .modal-backdrop, [contenteditable=true]")) return false;
  return mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

export const nativeNewWindowShortcut = mac;
