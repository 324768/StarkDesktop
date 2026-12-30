#!/usr/bin/env bash
set -euo pipefail

DESKTOP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST_DIR="$DESKTOP_DIR/node_modules/electron/dist"
PATH_TXT="$DESKTOP_DIR/node_modules/electron/path.txt"
SRC_PNG="$DESKTOP_DIR/assets/stark-dock-icon.png"
APP_NAME="S.T.A.R.K."
TARGET_APP="$DIST_DIR/${APP_NAME}.app"

# 1. Rename Electron.app -> S.T.A.R.K..app if not yet renamed
if [ -d "$DIST_DIR/Electron.app" ] && [ ! -d "$TARGET_APP" ]; then
  mv "$DIST_DIR/Electron.app" "$TARGET_APP"
fi

if [ ! -d "$TARGET_APP" ]; then
  echo "Error: Neither Electron.app nor ${APP_NAME}.app found in $DIST_DIR" >&2
  exit 1
fi

# 2. Generate high-DPI macOS stark.icns from HIG-compliant stark-dock-icon.png
if [ -f "$SRC_PNG" ]; then
  ICONSET="$(mktemp -d)/stark.iconset"
  mkdir -p "$ICONSET"
  sips -z 16 16     "$SRC_PNG" --out "$ICONSET/icon_16x16.png"      >/dev/null
  sips -z 32 32     "$SRC_PNG" --out "$ICONSET/icon_16x16@2x.png"   >/dev/null
  sips -z 32 32     "$SRC_PNG" --out "$ICONSET/icon_32x32.png"      >/dev/null
  sips -z 64 64     "$SRC_PNG" --out "$ICONSET/icon_32x32@2x.png"   >/dev/null
  sips -z 128 128   "$SRC_PNG" --out "$ICONSET/icon_128x128.png"    >/dev/null
  sips -z 256 256   "$SRC_PNG" --out "$ICONSET/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "$SRC_PNG" --out "$ICONSET/icon_256x256.png"    >/dev/null
  sips -z 512 512   "$SRC_PNG" --out "$ICONSET/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "$SRC_PNG" --out "$ICONSET/icon_512x512.png"    >/dev/null
  cp "$SRC_PNG" "$ICONSET/icon_512x512@2x.png"
  iconutil -c icns "$ICONSET" -o "$TARGET_APP/Contents/Resources/stark.icns"
  cp "$TARGET_APP/Contents/Resources/stark.icns" "$TARGET_APP/Contents/Resources/electron.icns"
  cp "$TARGET_APP/Contents/Resources/stark.icns" "$DESKTOP_DIR/assets/stark.icns"
  rm -rf "$(dirname "$ICONSET")"
fi

# 3. Update Info.plist display name, bundle name, bundle id, icon, and copyright
PLIST="$TARGET_APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName '$APP_NAME'" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string '$APP_NAME'" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleName '$APP_NAME'" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleName string '$APP_NAME'" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier 'com.doraemonspocket.stark.desktop'" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIdentifier string 'com.doraemonspocket.stark.desktop'" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile 'stark.icns'" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleIconFile string 'stark.icns'" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString '2.1.0'" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Set :NSHumanReadableCopyright '© 2026 Shenzhen Doraemon'\''s Pocket Artificial Intelligence Basic Technology Research Co., Ltd.'" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :NSHumanReadableCopyright string '© 2026 Shenzhen Doraemon'\''s Pocket Artificial Intelligence Basic Technology Research Co., Ltd.'" "$PLIST"

# Also localize display name so macOS Dock always honors S.T.A.R.K.
for LOC in en zh_CN; do
  LDIR="$TARGET_APP/Contents/Resources/${LOC}.lproj"
  mkdir -p "$LDIR"
  printf '"CFBundleDisplayName" = "%s";\n"CFBundleName" = "%s";\n' "$APP_NAME" "$APP_NAME" > "$LDIR/InfoPlist.strings"
done

# 4. Point electron/path.txt to S.T.A.R.K..app
printf '%s' "${APP_NAME}.app/Contents/MacOS/Electron" > "$PATH_TXT"

# 5. Refresh bundle timestamp & LaunchServices registration
touch "$TARGET_APP"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$TARGET_APP" >/dev/null 2>&1 || true

echo "Successfully branded macOS bundle: $TARGET_APP"
