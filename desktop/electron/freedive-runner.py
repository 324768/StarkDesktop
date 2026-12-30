"""
Freedive GUI wrapper around Freefall's official CLI (walidboulanouar/freefall).

Why this tiny wrapper exists (without modifying /Applications/Freefall.app):
1. On macOS 26 (Tahoe), `/usr/bin/lsappinfo info` outputs unquoted `pid = 12345`,
   `bundleID="com.example.App"`, and leading `"DisplayName" ASN:...`, whereas
   Freefall v0.5.0's `focus.py` regexes expect `"pid" =`, `"CFBundleIdentifier" =`,
   and `"LSDisplayName" =`.
2. When hosted by Freedive's non-focusable GUI overlay (not Terminal.app), the
   target app (e.g. WeChat) stays frontmost across confirmations. Freefall's
   CLI-only `_refocus` assumes the user Cmd+Tabbed to Terminal.app and refuses
   when `target == answered_in` (`target_is_terminal`).
3. Clears stale unfinished tasks in `~/.freefall/tasks.sqlite` before each
   standalone run so old failed/queued copies never pollute prompts.
4. Pre-launches explicitly named target apps (e.g. WeChat / Safari / Chrome)
   and auto-selects the display containing that app's window (`--display N`),
   plus supports native `/usr/bin/open -a` for both `open` verbs and Spotlight
   `cmd+space -> type "<App>" -> return` sequences.
5. Guards against off-window misclicks and wrong-app typing/sending (e.g. a
   click falling below WeChat's bottom edge onto ChatGPT/Codex behind it), and
   prevents duplicate identical chat messages inside real messaging apps.
"""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import time

import freefall.act.executor as _executor
import freefall.act.focus as _focus
from freefall.act.mapping import Mapping as _Mapping
import freefall.brain.loop as _loop
from freefall.capture.displays import list_displays as _list_displays
import freefall.cli as _cli

# 1. Fix macOS 26 lsappinfo output format for pid, bundleID, and display name
_focus._PID = re.compile(r'"?pid"?\s*=\s*(\d+)')
_focus._BUNDLE = re.compile(
    r'(?:"CFBundleIdentifier"|bundleID)\s*=\s*"([A-Za-z0-9][A-Za-z0-9.\-]*)"'
)
_focus._NAME = re.compile(
    r'(?:"LSDisplayName"\s*=\s*"(.*)"\s*$|^\s*"([^"]+)"\s+ASN:)', re.M
)

_orig_front_pid = _focus.MacFrontApp.front_pid
_orig_bundle_id = _focus.MacFrontApp.bundle_id


def _ns_running_app(pid: int):
    try:
        from AppKit import NSRunningApplication

        return NSRunningApplication.runningApplicationWithProcessIdentifier_(int(pid))
    except Exception:
        return None


def _patched_front_pid(self) -> int | None:
    pid = _orig_front_pid(self)
    if pid is not None:
        return pid
    try:
        import Quartz

        wins = Quartz.CGWindowListCopyWindowInfo(
            Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements,
            Quartz.kCGNullWindowID,
        )
        for w in wins or ():
            if int(w.get("kCGWindowLayer", -1)) == 0 and float(w.get("kCGWindowAlpha", 1.0)) > 0:
                owner_pid = w.get("kCGWindowOwnerPID")
                if owner_pid is not None:
                    return int(owner_pid)
    except Exception:
        pass
    return None


def _patched_bundle_id(self, pid: int) -> str | None:
    bid = _orig_bundle_id(self, pid)
    if bid:
        return bid
    app = _ns_running_app(pid)
    try:
        val = app.bundleIdentifier() if app is not None else None
        return str(val) if val else None
    except Exception:
        return None


def _patched_app_name(self, pid: int) -> str | None:
    try:
        out = self._run("info", "-only", "name", f"#{pid}")
        m = _focus._NAME.search(out)
        if m:
            raw = m.group(1) if m.group(1) is not None else m.group(2)
            if raw:
                name = "".join(ch for ch in raw if ch.isprintable())[:60].strip()
                if name:
                    return name
    except Exception:
        pass
    app = _ns_running_app(pid)
    try:
        val = app.localizedName() if app is not None else None
        if val:
            return "".join(ch for ch in str(val) if ch.isprintable())[:60].strip() or None
    except Exception:
        return None
    return None


_focus.MacFrontApp.front_pid = _patched_front_pid
_focus.MacFrontApp.bundle_id = _patched_bundle_id
_focus.MacFrontApp.app_name = _patched_app_name


# 2. Clear stale unfinished queued tasks from prior standalone runs
def _clear_stale_queued_tasks() -> None:
    db_path = Path.home() / ".freefall" / "tasks.sqlite"
    if not db_path.exists():
        return
    try:
        con = sqlite3.connect(str(db_path), timeout=2.0)
        try:
            con.execute("UPDATE tasks SET status = 'done' WHERE status IN ('queued', 'active')")
            con.commit()
        finally:
            con.close()
    except Exception:
        pass


# 3. Native macOS app resolver & target-app inference
_APP_SEARCH_DIRS = (
    Path("/Applications"),
    Path("/System/Applications"),
    Path("/System/Applications/Utilities"),
    Path.home() / "Applications",
)

_APP_ALIASES: tuple[tuple[re.Pattern[str], tuple[str, ...]], ...] = (
    (re.compile(r"^(?:wechat|微信)$", re.I), ("WeChat", "微信")),
    (re.compile(r"^(?:wecom|wxwork|企业微信)$", re.I), ("企业微信", "WeCom")),
    (re.compile(r"^(?:dingtalk|钉钉)$", re.I), ("DingTalk", "钉钉")),
    (re.compile(r"^(?:feishu|lark|飞书)$", re.I), ("Lark", "Feishu", "飞书")),
    (re.compile(r"^(?:qq)$", re.I), ("QQ",)),
    (re.compile(r"^(?:safari|safari浏览器|浏览器)$", re.I), ("Safari",)),
    (re.compile(r"^(?:chrome|google\s*chrome|谷歌浏览器)$", re.I), ("Google Chrome",)),
    (re.compile(r"^(?:finder|访达)$", re.I), ("Finder",)),
    (re.compile(r"^(?:terminal|终端)$", re.I), ("Terminal",)),
    (re.compile(r"^(?:iterm|iterm2)$", re.I), ("iTerm",)),
    (re.compile(r"^(?:vscode|vs\s*code|visual\s*studio\s*code)$", re.I), ("Visual Studio Code",)),
    (re.compile(r"^(?:cursor)$", re.I), ("Cursor",)),
    (re.compile(r"^(?:notes|备忘录)$", re.I), ("Notes",)),
    (re.compile(r"^(?:calendar|日历)$", re.I), ("Calendar",)),
    (re.compile(r"^(?:reminders|提醒事项)$", re.I), ("Reminders",)),
    (re.compile(r"^(?:settings|system\s*settings|系统设置|设置)$", re.I), ("System Settings",)),
    (re.compile(r"^(?:mail|邮件)$", re.I), ("Mail",)),
    (re.compile(r"^(?:music|音乐)$", re.I), ("Music",)),
    (re.compile(r"^(?:messages|信息)$", re.I), ("Messages",)),
    (re.compile(r"^(?:calculator|计算器)$", re.I), ("Calculator",)),
    (re.compile(r"^(?:slack)$", re.I), ("Slack",)),
    (re.compile(r"^(?:notion)$", re.I), ("Notion",)),
    (re.compile(r"^(?:telegram)$", re.I), ("Telegram",)),
    (re.compile(r"^(?:discord)$", re.I), ("Discord",)),
    (re.compile(r"^(?:spotify)$", re.I), ("Spotify",)),
)

# (task regex, open -a name, bundle regex, owner names)
_TASK_TARGET_SPECS: tuple[tuple[re.Pattern[str], str, re.Pattern[str], tuple[str, ...]], ...] = (
    (re.compile(r"企业微信|wecom|wxwork", re.I), "企业微信", re.compile(r"wework|wxwork", re.I), ("企业微信", "WeCom")),
    (re.compile(r"微信|wechat", re.I), "WeChat", re.compile(r"wechat|xinwechat", re.I), ("微信", "WeChat")),
    (re.compile(r"钉钉|dingtalk", re.I), "DingTalk", re.compile(r"dingtalk", re.I), ("钉钉", "DingTalk")),
    (re.compile(r"飞书|feishu|lark", re.I), "Lark", re.compile(r"lark|feishu", re.I), ("飞书", "Lark", "Feishu")),
    (re.compile(r"\bqq\b|发qq|用qq", re.I), "QQ", re.compile(r"tencent\.qq", re.I), ("QQ",)),
    (re.compile(r"chrome|谷歌浏览器", re.I), "Google Chrome", re.compile(r"chrome", re.I), ("Google Chrome",)),
    (re.compile(r"safari|浏览器", re.I), "Safari", re.compile(r"safari|chrome|edge|firefox|arc|brave", re.I), ("Safari", "Safari浏览器", "Google Chrome")),
    (re.compile(r"备忘录|\bnotes\b", re.I), "Notes", re.compile(r"apple\.notes", re.I), ("备忘录", "Notes")),
    (re.compile(r"访达|\bfinder\b", re.I), "Finder", re.compile(r"apple\.finder", re.I), ("访达", "Finder")),
    (re.compile(r"终端|\bterminal\b", re.I), "Terminal", re.compile(r"terminal|iterm", re.I), ("终端", "Terminal", "iTerm2")),
)

_IMPLICIT_CHAT_RE = re.compile(r"给[^\s，,。]{1,12}发(?:一条|个|送)?.*(?:信息|消息)", re.I)

# Active target spec for this run: (launch_name, bundle_re, owner_names) | None
_ACTIVE_TARGET: tuple[str, re.Pattern[str], tuple[str, ...]] | None = None


def _installed_app_names() -> dict[str, str]:
    found: dict[str, str] = {}
    for base in _APP_SEARCH_DIRS:
        try:
            if not base.is_dir():
                continue
            for entry in base.iterdir():
                if entry.suffix.lower() == ".app":
                    stem = entry.stem
                    found.setdefault(stem.lower(), stem)
        except Exception:
            continue
    return found


def _resolve_mac_app(raw: str) -> str | None:
    s = str(raw or "").strip().strip('"').strip("'")
    if not s or len(s) > 48:
        return None
    if s.lower().endswith(".app"):
        s = s[:-4].strip()
    installed = _installed_app_names()
    for pat, candidates in _APP_ALIASES:
        if pat.match(s):
            for c in candidates:
                if c.lower() in installed:
                    return installed[c.lower()]
            return candidates[0]
    if s.lower() in installed:
        return installed[s.lower()]
    return None


def _onscreen_layer0_windows() -> list[dict]:
    try:
        import Quartz

        wins = Quartz.CGWindowListCopyWindowInfo(
            Quartz.kCGWindowListOptionOnScreenOnly | Quartz.kCGWindowListExcludeDesktopElements,
            Quartz.kCGNullWindowID,
        )
        out = []
        for w in wins or ():
            if int(w.get("kCGWindowLayer", -1)) != 0:
                continue
            if float(w.get("kCGWindowAlpha", 1.0)) <= 0:
                continue
            b = dict(w.get("kCGWindowBounds") or {})
            bw, bh = float(b.get("Width", 0)), float(b.get("Height", 0))
            if bw < 60 or bh < 60:
                continue
            out.append(
                {
                    "pid": int(w.get("kCGWindowOwnerPID", 0)),
                    "owner": str(w.get("kCGWindowOwnerName") or ""),
                    "x": float(b.get("X", 0)),
                    "y": float(b.get("Y", 0)),
                    "w": bw,
                    "h": bh,
                }
            )
        return out
    except Exception:
        return []


def _window_matches_target(win: dict, bundle_re: re.Pattern[str], owner_names: tuple[str, ...]) -> bool:
    owner_low = win["owner"].lower()
    if any(owner_low == n.lower() for n in owner_names):
        return True
    try:
        fa = _focus.MacFrontApp()
        bid = (fa.bundle_id(win["pid"]) or "").lower()
        if bid and bundle_re.search(bid):
            return True
    except Exception:
        pass
    return False


def _find_target_main_window(bundle_re: re.Pattern[str], owner_names: tuple[str, ...]) -> dict | None:
    best = None
    best_area = 0.0
    for w in _onscreen_layer0_windows():
        if _window_matches_target(w, bundle_re, owner_names):
            area = w["w"] * w["h"]
            if area > best_area:
                best = w
                best_area = area
    return best


def _infer_task_target_app(task_text: str) -> tuple[str, re.Pattern[str], tuple[str, ...]] | None:
    s = str(task_text or "").strip()
    if not s:
        return None
    for pat, app_name, bundle_re, owners in _TASK_TARGET_SPECS:
        if pat.search(s):
            resolved = _resolve_mac_app(app_name) or app_name
            return (resolved, bundle_re, owners)
    # Implicit "给<人名>发一条...信息" when WeChat is already open on this Mac
    if _IMPLICIT_CHAT_RE.search(s) and not re.search(r"邮件|邮箱|短信|mail|sms", s, re.I):
        wechat_re = re.compile(r"wechat|xinwechat", re.I)
        if _find_target_main_window(wechat_re, ("微信", "WeChat")) is not None:
            resolved = _resolve_mac_app("WeChat") or "WeChat"
            return (resolved, wechat_re, ("微信", "WeChat"))
    return None


def _prepare_target_and_argv(argv: list[str]) -> list[str]:
    global _ACTIVE_TARGET
    task_text = ""
    for i, tok in enumerate(argv):
        if tok == "--text" and i + 1 < len(argv):
            task_text = argv[i + 1]
            break
    target = _infer_task_target_app(task_text)
    if target is None:
        return argv

    _ACTIVE_TARGET = target
    launch_name, bundle_re, owners = target
    # Immediately bring the intended target app to front BEFORE Turn 1
    try:
        subprocess.run(["/usr/bin/open", "-a", launch_name], capture_output=True, timeout=4, check=False)
        time.sleep(0.55)
    except Exception:
        pass

    # If --display was not explicitly passed, auto-pick the display hosting the target app's main window
    if "--display" not in argv:
        win = _find_target_main_window(bundle_re, owners)
        if win is not None:
            cx = win["x"] + win["w"] / 2.0
            cy = win["y"] + win["h"] / 2.0
            try:
                for idx, d in enumerate(_list_displays(), 1):
                    if d.x <= cx < d.x + d.width_pt and d.y <= cy < d.y + d.height_pt:
                        return [*argv, "--display", str(idx)]
            except Exception:
                pass
    return argv


def _dismiss_spotlight_if_open() -> None:
    try:
        fa = _focus.MacFrontApp()
        pid = fa.front_pid()
        bid = (fa.bundle_id(pid) or "").lower() if pid else ""
        if "spotlight" in bid:
            subprocess.run(
                [
                    "/usr/bin/osascript",
                    "-e",
                    'tell application "System Events" to key code 53',
                ],
                capture_output=True,
                timeout=1.5,
                check=False,
            )
    except Exception:
        pass


def _target_shot_rect_str(frame, bundle_re: re.Pattern[str], owners: tuple[str, ...]) -> tuple[dict | None, str]:
    win = _find_target_main_window(bundle_re, owners)
    if win is None or frame is None:
        return win, ""
    try:
        m = _Mapping.for_frame(frame)
        p1 = m.to_shot(win["x"] + 2, win["y"] + 2)
        p2 = m.to_shot(win["x"] + win["w"] - 2, win["y"] + win["h"] - 2)
        if p1 and p2:
            return win, f"x={p1[0]}..{p2[0]}, y={p1[1]}..{p2[1]} (input box near bottom y={max(p1[1], p2[1]-85)}..{max(p1[1], p2[1]-18)})"
    except Exception:
        pass
    return win, ""


# 4. Native app launch + target-app guard + chat-only duplicate-send guard + GUI refocus
_MULTI_SEND_RE = re.compile(
    r"(?:[2-9]|[1-9]\d|[二两三四五六七八九十多连])\s*(?:条|次|遍|个消息)|twice|again|multiple|repeat",
    re.I,
)
_RETURN_KEYS = {"return", "enter", "kp_enter"}
_CHAT_BUNDLE_RE = re.compile(
    r"wechat|xinwechat|tencent\.qq|feishu|lark|dingtalk|wework|wxwork|slack|mobilesms|ichat|messages|telegram|discord|whatsapp",
    re.I,
)
_NAV_SHORTCUT_KEYS = {"l", "f", "k", "t", "n", "space"}

if os.environ.get("FREEDIVE_GUI_HOST") == "1":
    _orig_execute = _executor.Executor.execute

    async def _gui_execute(self, cmd, frame):
        # 4a. Native `open "<app or url>"` support in CLI mode
        if cmd.verb == "open" and self.live:
            target = str(cmd.args.get("text") or "").strip()
            res = _executor.ExecResult(cmd)
            if target.startswith(("http://", "https://")):
                done = subprocess.run(["/usr/bin/open", target], capture_output=True, text=True, timeout=5, check=False)
                if done.returncode == 0:
                    await asyncio.sleep(0.55)
                    res.posted_t = self.clock.now()
                    res.injected = True
                    res.opened_kind = "url"
                else:
                    res.error = f"open_failed: {done.stderr.strip() or target}"
                return res
            resolved = _resolve_mac_app(target)
            if resolved:
                done = subprocess.run(["/usr/bin/open", "-a", resolved], capture_output=True, text=True, timeout=5, check=False)
                if done.returncode == 0:
                    await asyncio.sleep(0.65)
                    res.posted_t = self.clock.now()
                    res.injected = True
                    res.opened_app = resolved
                    res.opened_kind = "app"
                else:
                    res.error = f"open_not_found: {target}"
                return res
            res.error = f"open_not_found: {target}"
            return res

        # 4b. Track Spotlight (`cmd+space`) -> `type "<AppName>"` -> `press return`
        if self.live and cmd.verb == "press":
            keys = {str(k).lower() for k in (cmd.args.get("keys") or ())}
            if keys == {"cmd", "space"} or keys == {"command", "space"}:
                res = await _orig_execute(self, cmd, frame)
                self._freedive_spotlight_t = time.monotonic()
                self._freedive_consume_return_until = 0.0
                await asyncio.sleep(0.32)
                return res
            if keys & _RETURN_KEYS:
                consume_until = float(getattr(self, "_freedive_consume_return_until", 0.0) or 0.0)
                if time.monotonic() <= consume_until:
                    self._freedive_consume_return_until = 0.0
                    return _executor.ExecResult(cmd, posted_t=self.clock.now(), injected=True)

        if self.live and cmd.verb in ("type", "el_type"):
            spot_t = float(getattr(self, "_freedive_spotlight_t", 0.0) or 0.0)
            if spot_t > 0 and (time.monotonic() - spot_t) <= 4.5:
                self._freedive_spotlight_t = 0.0
                txt = str(cmd.args.get("text") or "").strip()
                resolved = _resolve_mac_app(txt)
                if resolved:
                    _dismiss_spotlight_if_open()
                    done = subprocess.run(
                        ["/usr/bin/open", "-a", resolved],
                        capture_output=True,
                        text=True,
                        timeout=5,
                        check=False,
                    )
                    if done.returncode == 0:
                        await asyncio.sleep(0.7)
                        self._freedive_consume_return_until = time.monotonic() + 4.0
                        return _executor.ExecResult(
                            cmd,
                            posted_t=self.clock.now(),
                            injected=True,
                            opened_app=resolved,
                            opened_kind="app",
                        )

        # 4c. Hard Target-App Guard: never click or type into an unrelated app (e.g. ChatGPT/Codex) behind target!
        if self.live and _ACTIVE_TARGET is not None:
            launch_name, bundle_re, owners = _ACTIVE_TARGET
            # Guard 1: block off-window clicks that would land on another app behind target
            if cmd.verb in ("click", "double", "right") and frame is not None and "x" in cmd.args and "y" in cmd.args:
                target_win, rect_str = _target_shot_rect_str(frame, bundle_re, owners)
                if target_win is not None and rect_str:
                    m = _Mapping.for_frame(frame)
                    gx, gy = m.to_global(cmd.args["x"], cmd.args["y"])
                    hit_target = False
                    hit_other_owner = None
                    for w in _onscreen_layer0_windows():
                        if w["x"] <= gx <= w["x"] + w["w"] and w["y"] <= gy <= w["y"] + w["h"]:
                            if _window_matches_target(w, bundle_re, owners):
                                hit_target = True
                            else:
                                hit_other_owner = w["owner"]
                            break
                    if not hit_target and hit_other_owner:
                        subprocess.run(["/usr/bin/open", "-a", launch_name], capture_output=True, timeout=3, check=False)
                        res = _executor.ExecResult(cmd)
                        res.error = (
                            f"click ({cmd.args['x']}, {cmd.args['y']}) is outside {launch_name} (would hit {hit_other_owner} behind it). "
                            f"{launch_name} is open at {rect_str}; click strictly inside {launch_name}."
                        )
                        return res

            # Guard 2: block typing or pressing Return into the wrong app
            is_text_or_return = cmd.verb in ("type", "el_type") or (
                cmd.verb == "press"
                and bool({str(k).lower() for k in (cmd.args.get("keys") or ())} & _RETURN_KEYS)
            )
            if is_text_or_return:
                fa = _focus.MacFrontApp()
                fpid = fa.front_pid()
                fbid = (fa.bundle_id(fpid) or "").lower() if fpid else ""
                fname = (fa.app_name(fpid) or fbid or "another app") if fpid else "another app"
                # Allow Spotlight search when active
                if fbid and "spotlight" not in fbid and not bundle_re.search(fbid):
                    subprocess.run(["/usr/bin/open", "-a", launch_name], capture_output=True, timeout=3, check=False)
                    await asyncio.sleep(0.45)
                    _, rect_str = _target_shot_rect_str(frame, bundle_re, owners)
                    hint = f" ({rect_str})" if rect_str else ""
                    res = _executor.ExecResult(cmd)
                    res.error = (
                        f"refused typing into {fname} instead of {launch_name}. "
                        f"{launch_name} has been brought to front{hint}; click inside {launch_name} first."
                    )
                    return res

        return await _orig_execute(self, cmd, frame)

    _executor.Executor.execute = _gui_execute

    async def _gui_refocus(self, cmd):
        if not self._refocus_due or self.front_app is None or self._stopping():
            return None
        target = self._refocus_target
        front = self.front_app.front_pid()
        front_bundle = (self.front_app.bundle_id(front) or "").lower() if front else ""
        if front_bundle == "com.doraemonspocket.stark.freedive" and target and target != front:
            _focus.bring_to_front(self.front_app, target)
            front = self.front_app.front_pid()
        self._refocus_due = False
        self._send_to = front or target
        self._send_to_win = None
        return None

    async def _gui_still_in_front(self, cmd):
        return None

    _orig_repeats = _loop.Brain._repeats
    _orig_settle = _loop.Brain._settle
    _orig_after_repeat = _loop.Brain._after_repeat

    def _is_chat_front(self) -> bool:
        fa = getattr(self, "front_app", None)
        if fa is None:
            return False
        try:
            pid = fa.front_pid()
            bid = (fa.bundle_id(pid) or "").lower() if pid else ""
            return bool(bid and _CHAT_BUNDLE_RE.search(bid))
        except Exception:
            return False

    def _gui_repeats(self, cmd) -> bool:
        if cmd.verb == "press":
            keys = {str(k).lower() for k in (cmd.args.get("keys") or ())}
            if ("cmd" in keys or "command" in keys or "ctrl" in keys) and (keys & _NAV_SHORTCUT_KEYS):
                self._freedive_turn_nav = True

        task_text = getattr(self, "task", "") or ""
        sent_texts = getattr(self, "_freedive_sent_texts", None)
        if sent_texts is None:
            sent_texts = set()
            self._freedive_sent_texts = sent_texts
        blocked_turn = getattr(self, "_freedive_dup_turn", -1)
        cur_turn = getattr(self, "_turn_no", 0)
        allow_multi = bool(_MULTI_SEND_RE.search(task_text))

        if (
            not allow_multi
            and sent_texts
            and not getattr(self, "_turn_launches", False)
            and not getattr(self, "_freedive_turn_nav", False)
            and _is_chat_front(self)
        ):
            if cmd.verb in ("type", "el_type"):
                txt = str(cmd.args.get("text") or "").strip()
                if txt and txt in sent_texts and _resolve_mac_app(txt) is None:
                    self._freedive_dup_turn = cur_turn
                    self._freedive_dup_blocked = True
                    return True
            elif cmd.verb == "press":
                keys = {str(k).lower() for k in (cmd.args.get("keys") or ())}
                if keys & _RETURN_KEYS and blocked_turn == cur_turn:
                    self._freedive_dup_blocked = True
                    return True

        return _orig_repeats(self, cmd)

    async def _gui_settle(self) -> bool:
        was_launch = bool(getattr(self, "_turn_launches", False))
        was_nav = bool(getattr(self, "_freedive_turn_nav", False))
        self._freedive_turn_nav = False

        if (
            not was_launch
            and not was_nav
            and getattr(self, "_turn_entered", False)
            and not getattr(self, "_freedive_dup_blocked", False)
            and _is_chat_front(self)
        ):
            sent_texts = getattr(self, "_freedive_sent_texts", None)
            if sent_texts is None:
                sent_texts = set()
                self._freedive_sent_texts = sent_texts
            for t in getattr(self, "_turn_typed_texts", ()) or ():
                clean_t = str(t or "").strip()
                if clean_t and _resolve_mac_app(clean_t) is None:
                    sent_texts.add(clean_t)
            await asyncio.sleep(0.45)
        return await _orig_settle(self)

    def _gui_after_repeat(self, changes0, result) -> bool:
        if getattr(self, "_freedive_dup_blocked", False):
            result.status = "done"
            result.summary = "已发送"
            result.error = None
            self.print('done "已发送"')
            return True
        return _orig_after_repeat(self, changes0, result)

    _loop.Brain._refocus = _gui_refocus
    _loop.Brain._still_in_front = _gui_still_in_front
    _loop.Brain._repeats = _gui_repeats
    _loop.Brain._settle = _gui_settle
    _loop.Brain._after_repeat = _gui_after_repeat


if __name__ == "__main__":
    argv = list(sys.argv[1:])
    if os.environ.get("FREEDIVE_GUI_HOST") == "1":
        _clear_stale_queued_tasks()
        argv = _prepare_target_and_argv(argv)
    raise SystemExit(_cli.main(argv))
