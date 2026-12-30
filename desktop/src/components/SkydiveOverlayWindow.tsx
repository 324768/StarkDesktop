import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Download, Loader2, ShieldAlert, Square, X } from "lucide-react";
import type { FreefallEngineStatus, SkydiveConfig } from "../types";
import { SkydiveGlowingOrb } from "./SkydiveIcon";

export const SkydiveOverlayWindow: React.FC = () => {
  const [phase, setPhase] = useState<"listening" | "working" | "idle">("listening");
  const [statusLabel, setStatusLabel] = useState("Listening");
  const [draft, setDraft] = useState("");
  const [typingMode, setTypingMode] = useState(false);
  const [engine, setEngine] = useState<FreefallEngineStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [errorNote, setErrorNote] = useState<string>("");
  const [errorKind, setErrorKind] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<string>("");
  const [confirmPrompt, setConfirmPrompt] = useState<string>("");
  const [cfg, setCfg] = useState<Partial<SkydiveConfig>>({ typeWhileWorking: "automatic" });

  const inputRef = useRef<HTMLInputElement | null>(null);
  const recogRef = useRef<any>(null);
  const lastEscRef = useRef<number>(0);
  const doneResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("mini-companion-html");
    document.body.classList.add("mini-companion-body");
    return () => {
      document.documentElement.classList.remove("mini-companion-html");
      document.body.classList.remove("mini-companion-body");
    };
  }, []);

  const stopVoice = useCallback(() => {
    try {
      recogRef.current?.stop();
    } catch {}
    recogRef.current = null;
  }, []);

  const refreshEngineStatus = useCallback(() => {
    window.stark
      .skydiveStatus()
      .then((sk) => {
        if (sk?.engine) setEngine(sk.engine);
      })
      .catch(() => {});
  }, []);

  const dispatchInstruction = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      if (doneResetTimerRef.current) {
        window.clearTimeout(doneResetTimerRef.current);
        doneResetTimerRef.current = null;
      }
      stopVoice();
      setErrorNote("");
      setErrorKind(null);
      setReplyText("");
      setConfirmPrompt("");
      setDraft("");
      setTypingMode(false);
      setPhase("working");
      setStatusLabel(clean.slice(0, 26));

      const res = await window.stark.skydiveRunTask(clean);
      if (!res?.ok) {
        if (res?.notInstalled) {
          setPhase("idle");
          setStatusLabel("Freefall 未安装");
          setErrorNote("请先点击下方按钮一键安装 Freefall 引擎");
          setErrorKind("not_installed");
        } else {
          setPhase("idle");
          setStatusLabel("Listening");
          setErrorNote(res?.error || "执行失败");
          setErrorKind("runtime");
        }
      }
    },
    [stopVoice]
  );

  // Start Web Speech API listening automatically on open
  const startVoice = useCallback(() => {
    stopVoice();
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setPhase("listening");
      setStatusLabel("Listening");
      return;
    }
    try {
      const recog = new SpeechRec();
      recog.continuous = false;
      recog.interimResults = true;
      recog.lang = navigator.language || "zh-CN";
      recog.onresult = (evt: any) => {
        let interim = "";
        let finalText = "";
        for (let i = evt.resultIndex; i < evt.results.length; i++) {
          const chunk = evt.results[i]?.[0]?.transcript || "";
          if (evt.results[i].isFinal) finalText += chunk;
          else interim += chunk;
        }
        if (interim.trim()) setStatusLabel(interim.trim().slice(0, 24));
        if (finalText.trim()) {
          dispatchInstruction(finalText.trim());
        }
      };
      recog.onerror = () => {
        setStatusLabel("Listening");
      };
      recog.onend = () => {
        recogRef.current = null;
      };
      recogRef.current = recog;
      recog.start();
      setPhase("listening");
      setStatusLabel("Listening");
    } catch {
      setPhase("listening");
      setStatusLabel("Listening");
    }
  }, [dispatchInstruction, stopVoice]);

  useEffect(() => {
    Promise.all([window.stark.getState(), window.stark.skydiveStatus()])
      .then(([st, sk]) => {
        if (st?.skydive) setCfg(st.skydive);
        if (st?.theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
        else document.documentElement.setAttribute("data-theme", "light");
        if (sk?.engine) setEngine(sk.engine);
      })
      .catch(() => {});

    startVoice();

    const onFocus = () => refreshEngineStatus();
    window.addEventListener("focus", onFocus);

    const u1 = window.stark.onSkydiveStatus?.((payload) => {
      if (payload?.engine) setEngine(payload.engine);
    });
    const u2 = window.stark.onSkydiveConfigUpdated?.((next) => {
      setCfg((prev) => ({ ...prev, ...(next || {}) }));
    });
    const u3 = window.stark.onSkydiveTaskEvent?.((ev) => {
      if (ev?.type === "say" && ev.text) {
        setReplyText(ev.text);
      } else if (ev?.type === "confirm" && ev.prompt) {
        setConfirmPrompt(ev.prompt);
        setStatusLabel("需要确认");
      } else if (ev?.type === "log" && ev.line) {
        const cleaned = ev.line.replace(/^\[\s*[\d.]+\]\s*/, "").trim();
        if (
          cleaned &&
          !/^\d+\.\d+\s+|^Per-action clocks|^---|^capture:|^log:|^note:|^earlier unfinished|^#\s+command|^provider=|^freefall\s|^result:/i.test(
            cleaned
          )
        ) {
          setPhase("working");
          setStatusLabel(cleaned.slice(0, 26));
        }
      } else if (ev?.type === "exit") {
        setConfirmPrompt("");
        if (ev.error) {
          setPhase("idle");
          setStatusLabel("执行受阻");
          setErrorNote(ev.error);
          setErrorKind(ev.errorKind || "runtime");
          refreshEngineStatus();
        } else {
          setPhase("listening");
          setStatusLabel("已完成");
          setErrorNote("");
          setErrorKind(null);
          if (ev.reply && ev.reply !== "已完成") {
            setReplyText(ev.reply);
          }
          if (doneResetTimerRef.current) window.clearTimeout(doneResetTimerRef.current);
          doneResetTimerRef.current = window.setTimeout(() => {
            setStatusLabel("Listening");
          }, 2200);
        }
      }
    });
    const u4 = window.stark.onSkydiveUpdateProgress?.((prog) => {
      if (prog?.message) setStatusLabel(prog.message.slice(0, 26));
      if (prog?.stage === "done") {
        setInstalling(false);
        setErrorNote("");
        setErrorKind(null);
        setStatusLabel("Listening");
      } else if (prog?.stage === "error") {
        setInstalling(false);
        setErrorNote(prog.message);
        setErrorKind("runtime");
      }
    });

    // Double-Esc kill switch (matches Freefall native safety spec)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const now = Date.now();
        if (now - lastEscRef.current < 900) {
          stopVoice();
          window.stark.skydiveStopTask();
          window.stark.skydiveToggle(false);
        } else {
          lastEscRef.current = now;
          setTypingMode(false);
        }
      } else if (
        !typingMode &&
        cfg.typeWhileWorking !== "never" &&
        e.key.length === 1 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        setTypingMode(true);
        setDraft(e.key);
        setTimeout(() => inputRef.current?.focus(), 20);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      stopVoice();
      if (doneResetTimerRef.current) window.clearTimeout(doneResetTimerRef.current);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("keydown", onKeyDown);
      u1?.();
      u2?.();
      u3?.();
      u4?.();
    };
  }, [startVoice, stopVoice, refreshEngineStatus, typingMode, cfg.typeWhileWorking]);

  const handleDragMouseDown = async (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest("button, input")) return;
    e.preventDefault();
    const startX = e.screenX;
    const startY = e.screenY;
    const bounds = await window.stark.skydiveGetBounds?.();
    if (!bounds) return;
    const wx = bounds.x;
    const wy = bounds.y;
    const onMove = (ev: MouseEvent) => {
      window.stark.skydiveMoveOverlay?.(wx + (ev.screenX - startX), wy + (ev.screenY - startY));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleStopClick = async () => {
    stopVoice();
    await window.stark.skydiveStopTask();
    await window.stark.skydiveToggle(false);
  };

  const handleQuickInstall = async () => {
    setInstalling(true);
    setErrorNote("");
    setErrorKind(null);
    setStatusLabel("正在安装 Freefall...");
    const res = await window.stark.skydiveInstallUpdate();
    setEngine(res);
    setInstalling(false);
    if (res?.ok) {
      setStatusLabel("Listening");
      startVoice();
    } else {
      setErrorNote(res?.error || "安装失败");
      setErrorKind("runtime");
    }
  };

  const handleGrantPermission = async (kind: "screen" | "accessibility") => {
    await window.stark.skydiveRequestPermission?.(kind);
    setTimeout(refreshEngineStatus, 1000);
  };

  const missingScreen = Boolean(engine?.installed && engine?.permissions && !engine.permissions.screen);
  const missingAccess = Boolean(
    engine?.installed && engine?.permissions && engine.permissions.screen && !engine.permissions.accessibility
  );

  return (
    <div className="skydive-overlay-viewport" onMouseDown={handleDragMouseDown}>
      {/* Glowing Translucent Sky-Blue Cloud Orb */}
      <div
        className="skydive-overlay-orb-hit"
        onClick={() => {
          if (phase === "working") return;
          setTypingMode((v) => !v);
          setTimeout(() => inputRef.current?.focus(), 30);
        }}
      >
        <SkydiveGlowingOrb size={62} state={phase} />
      </div>

      {/* White Capsule Pill: Listening [■] (or inline typing) */}
      <div className="skydive-overlay-pill">
        {typingMode ? (
          <form
            className="skydive-overlay-form"
            onSubmit={(e) => {
              e.preventDefault();
              dispatchInstruction(draft);
            }}
          >
            <input
              ref={inputRef}
              autoFocus
              className="skydive-overlay-input"
              placeholder="输入电脑操控指令..."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button
              type="submit"
              className="skydive-pill-stop-btn"
              disabled={!draft.trim()}
              aria-label="发送"
            >
              <ArrowUp size={12} strokeWidth={2.4} />
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              className="skydive-pill-label-btn"
              onClick={() => {
                setTypingMode(true);
                setTimeout(() => inputRef.current?.focus(), 30);
              }}
            >
              {statusLabel}
            </button>
            <button
              type="button"
              className="skydive-pill-stop-btn"
              onClick={handleStopClick}
              aria-label="停止 Freedive"
            >
              <Square size={8.5} fill="currentColor" stroke="none" />
            </button>
          </>
        )}
      </div>

      {/* Actionable Status / Permission / Error Card (NEVER silently hidden!) */}
      {engine && !engine.installed ? (
        <div className="skydive-overlay-install-card">
          <span>{errorNote || "需安装开源 Freefall 引擎以操控桌面"}</span>
          <button
            type="button"
            className="skydive-overlay-install-btn"
            disabled={installing}
            onClick={handleQuickInstall}
          >
            {installing ? <Loader2 size={12} className="spin" /> : <Download size={12} />}
            <span>{installing ? "安装中..." : "一键安装"}</span>
          </button>
        </div>
      ) : errorKind === "screen_permission" || missingScreen ? (
        <div className="skydive-overlay-install-card warn">
          <ShieldAlert size={13.5} style={{ color: "#d97706", flexShrink: 0 }} />
          <span>需在系统设置勾选 S.T.A.R.K.「屏幕录制」并重启</span>
          <button
            type="button"
            className="skydive-overlay-install-btn"
            onClick={() => handleGrantPermission("screen")}
          >
            <span>去授权</span>
          </button>
        </div>
      ) : errorKind === "accessibility_permission" || missingAccess ? (
        <div className="skydive-overlay-install-card warn">
          <ShieldAlert size={13.5} style={{ color: "#d97706", flexShrink: 0 }} />
          <span>需勾选 S.T.A.R.K.「辅助功能」以操控鼠标键盘</span>
          <button
            type="button"
            className="skydive-overlay-install-btn"
            onClick={() => handleGrantPermission("accessibility")}
          >
            <span>去授权</span>
          </button>
        </div>
      ) : confirmPrompt ? (
        <div className="skydive-overlay-install-card warn">
          <span className="skydive-overlay-err-text" title={confirmPrompt}>
            {confirmPrompt}
          </span>
          <div style={{ display: "inline-flex", gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              className="skydive-overlay-install-btn"
              onClick={() => {
                setConfirmPrompt("");
                setStatusLabel("执行中...");
                window.stark.skydiveConfirmResponse?.(true);
              }}
            >
              允许
            </button>
            <button
              type="button"
              className="skydive-overlay-dismiss-btn"
              onClick={() => {
                setConfirmPrompt("");
                window.stark.skydiveConfirmResponse?.(false);
              }}
              aria-label="拒绝"
            >
              <X size={12} />
            </button>
          </div>
        </div>
      ) : errorNote ? (
        <div className="skydive-overlay-install-card error">
          <span className="skydive-overlay-err-text" title={errorNote}>
            {errorNote}
          </span>
          <button
            type="button"
            className="skydive-overlay-dismiss-btn"
            onClick={() => {
              setErrorNote("");
              setErrorKind(null);
              setStatusLabel("Listening");
            }}
            aria-label="关闭提示"
          >
            <X size={12} />
          </button>
        </div>
      ) : replyText ? (
        <div className="skydive-overlay-install-card reply">
          <span className="skydive-overlay-reply-text" title={replyText}>
            {replyText}
          </span>
          <button
            type="button"
            className="skydive-overlay-dismiss-btn"
            onClick={() => setReplyText("")}
            aria-label="关闭回复"
          >
            <X size={12} />
          </button>
        </div>
      ) : null}
    </div>
  );
};
