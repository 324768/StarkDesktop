// Git can report Windows paths with forward slashes, while Electron uses backslashes.
export function normPath(input = ""): string {
  const path = /^(?:[a-z]:[\\/]|[\\/]{2})/i.test(input) ? input.replace(/\//g, "\\") : input;
  if (/^[a-z]:\\+$/i.test(path)) return path.slice(0, 3);
  return path.replace(/[\\/]+$/, "") || path.slice(0, 1);
}

export function baseName(input: string): string {
  const path = normPath(input);
  return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1) || path;
}

export function parentPath(input: string): string {
  const path = normPath(input);
  if (/^\\\\[^\\]+\\[^\\]+$/.test(path)) return path; // UNC share root
  const index = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return index < 0 ? path : normPath(path.slice(0, index + 1));
}
