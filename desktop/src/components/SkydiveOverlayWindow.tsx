import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Download, Loader2, ShieldAlert, Square, X } from "lucide-react";
import type { FreefallEngineStatus, SkydiveConfig } from "../types";
import { SkydiveGlowingOrb } from "./SkydiveIcon";

export const SkydiveOverlayWindow: React.FC = () => {
  const [engine, setEngine] = useState<FreefallEngineStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Resolve the engine before mounting Freefall, which starts speech recognition.
  useEffect(() => {
    let mounted = true;
    window.stark.skydiveStatus().then(({ engine }) => {
      if (!mounted) return;
      if (engine?.platform) setEngine(engine);
      else setFailed(true);
    }).catch(() => {
      if (mounted) setFailed(true);
    });
    return () => { mounted = false; };
  }, [attempt]);

  if (failed) {
    return (
      <div className="skydive-overlay-viewport">
        <div className="skydive-overlay-install-card error" role="alert">
          无法读取 Freedive 状态。
          <button type="button" className="btn-secondary" onClick={() => {
            setFailed(false);
            setAttempt(n => n + 1);
          }}>重试</button>
          <button type="button" className="skydive-overlay-dismiss-btn" aria-label="关闭 Freedive"
            onClick={() => window.stark.skydiveToggle(false).catch(() => {})}><X size={14} /></button>
        </div>
      </div>
    );
  }
  if (!engine) return null;
  return engine.platform === "win32" ? <WindowsOverlay engine={engine} /> : <FreefallOverlay />;
};

type WindowsNotice = { kind: "reply" | "error" | "warn"; text: string; confirmationId?: string };

const WindowsOverlay: React.FC<{ engine: FreefallEngineStatus }> = ({ engine }) => {
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<WindowsNotice | null>(() => {
    const prompt = engine.runningTask && engine.pendingConfirmation;
    return prompt ? { kind: "warn", text: prompt.prompt, confirmationId: prompt.confirmationId } : null;
  });
  const [progress, setProgress] = useState(notice ? "需要确认" : engine.runningTask ? "正在执行…" : "");
  const [stopping, setStopping] = useState(false);
  const busy = Boolean(progress);
  // IPC can deliver a prompt or an exit before the invocation's promise resolves.
  const runRef = useRef<symbol | null>(engine.runningTask ? Symbol() : null);
  const pendingRef = useRef<WindowsNotice | null>(notice);
  const answeredId = useRef<string | undefined>(undefined);
  const stoppingRef = useRef(false);
  const closingRef = useRef(false);
  const composing = useRef(false);
  const lastReply = useRef("");
  const submittedDraft = useRef("");

  const finish = useCallback((result: WindowsNotice | null) => {
    submittedDraft.current = "";
    runRef.current = null;
    pendingRef.current = null;
    answeredId.current = undefined;
    stoppingRef.current = false;
    setStopping(false);
    setProgress("");
    setNotice(result);
  }, []);

  const stop = useCallback(async () => {
    const run = runRef.current;
    if (!run || stoppingRef.current || closingRef.current) return;
    stoppingRef.current = true;
    setStopping(true);
    setNotice(null);
    setProgress("正在停止…");
    const result = await window.stark.skydiveStopTask().catch(() => null);
    if (run !== runRef.current) return;
    if (result?.ok) finish({ kind: "reply", text: "已停止" });
    else {
      stoppingRef.current = false;
      setStopping(false);
      setNotice(pendingRef.current);
      setProgress("停止失败，请重试");
    }
  }, [finish]);

  const close = useCallback(async () => {
    if (closingRef.current || stoppingRef.current) return;
    closingRef.current = true;
    const result = await window.stark.skydiveToggle(false).catch(() => null);
    closingRef.current = false;
    if (!result?.ok) {
      if (runRef.current) setProgress("关闭失败，请重试");
      else setNotice({ kind: "error", text: "无法关闭 Freedive，请重试。" });
    }
  }, []);

  useEffect(() => {
    window.stark.getState().then((st) => {
      document.documentElement.dataset.theme = st.theme === "dark" ? "dark" : "light";
    }).catch(() => {});
    const requestConfirmation = (prompt: string, confirmationId?: string) => {
      if (confirmationId && (confirmationId === answeredId.current || confirmationId === pendingRef.current?.confirmationId)) return;
      pendingRef.current = { kind: "warn", text: prompt, confirmationId };
      if (stoppingRef.current) return;
      setNotice(pendingRef.current);
      setProgress("需要确认");
    };
    const unsubscribe = window.stark.onSkydiveTaskEvent((event) => {
      if (!runRef.current) return;
      if (event.type === "exit") {
        const failed = event.errorKind !== "cancelled" && Boolean(event.error || event.code);
        if (failed && event.errorKind === "planning") setDraft(submittedDraft.current);
        const message = event.error || (failed ? "执行失败" : event.reply || event.summary || lastReply.current);
        finish({ kind: failed ? "error" : "reply", text: message || "已完成" });
      } else if (event.type === "confirm" && event.prompt) {
        requestConfirmation(event.prompt, event.confirmationId);
      } else if (stoppingRef.current || pendingRef.current) {
        return;
      } else if (event.type === "log" && event.line) {
        setProgress(event.line);
      } else if (event.type === "say" && event.text) {
        lastReply.current = event.text;
        setNotice({ kind: "reply", text: event.text });
      }
    });
    // Cover a confirmation or exit between the initial status and subscription.
    const restored = runRef.current;
    let alive = true;
    if (restored) window.stark.skydiveStatus().then(({ engine }) => {
      if (!alive || restored !== runRef.current || !engine || stoppingRef.current) return;
      if (!engine.runningTask) finish({ kind: "reply", text: "上次任务已结束。" });
      else if (!pendingRef.current && engine.pendingConfirmation) {
        requestConfirmation(engine.pendingConfirmation.prompt, engine.pendingConfirmation.confirmationId);
      }
    }).catch(() => {});
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || composing.current || e.isComposing || e.keyCode === 229 || e.repeat) return;
      e.preventDefault();
      if (runRef.current) void stop();
      else void close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close, finish, stop]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || runRef.current || closingRef.current || composing.current) return;
    const run = Symbol();
    runRef.current = run;
    submittedDraft.current = draft;
    lastReply.current = "";
    setProgress("正在执行…");
    setNotice(null);
    setDraft("");
    const result = await window.stark.skydiveRunTask(text).catch(() => null);
    if (run === runRef.current && !result?.ok) {
      finish({ kind: "error", text: result?.error || "无法启动任务，请重试。" });
      setDraft(draft);
    }
  };

  const confirm = async (allow: boolean) => {
    const run = runRef.current;
    if (!run || !notice || pendingRef.current !== notice || stoppingRef.current || closingRef.current) return;
    answeredId.current = notice.confirmationId;
    pendingRef.current = null;
    setNotice(null);
    setProgress(allow ? "正在执行…" : "已拒绝");
    const result = await window.stark.skydiveConfirmResponse(allow, notice.confirmationId).catch(() => null);
    if (run === runRef.current && !pendingRef.current && !result?.ok) void stop();
  };

  return (
    <div className="skydive-overlay-viewport skydive-windows">
      <form className="skydive-overlay-pill" onSubmit={submit}>
        <span className="drag-region" title="拖动 Freedive">
          <SkydiveGlowingOrb size={32} state={busy ? "working" : "idle"} />
        </span>
        {busy ? (
          <>
            <span role="status" className="skydive-windows-progress" title={progress}>{progress}</span>
            <button type="button" className="skydive-pill-stop-btn" title="停止任务 (Esc)"
              aria-label="停止任务" disabled={stopping} onClick={e => { if (e.detail < 2) void stop(); }}>
              <Square size={10} fill="currentColor" />
            </button>
          </>
        ) : (
          <>
            <input autoFocus className="skydive-overlay-input" aria-label="输入电脑操控指令"
              placeholder="试试“打开记事本”" value={draft} onChange={(e) => setDraft(e.target.value)}
              onCompositionStart={() => { composing.current = true; }}
              onCompositionEnd={() => { composing.current = false; }}
              onBlur={() => { composing.current = false; }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (composing.current || e.nativeEvent.isComposing || e.keyCode === 229 || e.repeat)) e.preventDefault();
              }} />
            <button type="submit" className="skydive-pill-stop-btn" aria-label="发送"
              disabled={!draft.trim()}><ArrowUp size={15} /></button>
          </>
        )}
        <button type="button" className="skydive-overlay-dismiss-btn" title="关闭 Freedive"
          aria-label="关闭 Freedive" disabled={stopping} onClick={close}><X size={15} /></button>
      </form>
      {notice && (
        <div className={`skydive-overlay-install-card ${notice.kind}`}
          role={notice.kind === "warn" ? "alertdialog" : "status"} aria-label={notice.kind === "warn" ? "需要确认" : undefined}
          aria-describedby={notice.kind === "warn" ? "freedive-question" : undefined}>
          <div id="freedive-question" className="skydive-windows-message" tabIndex={0}
            key={notice.confirmationId || notice.text}>{notice.text}</div>
          {notice.kind === "warn" ? (
            <div className="skydive-windows-actions" key={notice.confirmationId || notice.text}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && (e.repeat || e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
              }}>
              <button type="button" className="btn-secondary" onClick={(e) => {
                if (e.detail < 2) void confirm(false);
              }}>拒绝</button>
              <button type="button" className="btn-primary" onClick={(e) => {
                // A rapid double-click must not approve the next prompt.
                if (e.detail < 2) void confirm(true);
              }}>允许</button>
            </div>
          ) : (
            <button type="button" className="skydive-overlay-dismiss-btn" onClick={() => setNotice(null)}
              aria-label="关闭提示"><X size={14} /></button>
          )}
        </div>
      )}
    </div>
  );
};

const FreefallOverlay: React.FC = () => {
  const [phase, setPhase] = useState<"listening" | "working" | "idle">("listening");
  const [statusLabel, setStatusLabel] = useState("Listening");
  const [draft, setDraft] = useState("");
  const [typingMode, setTypingMode] = useState(false);
  const [engine, setEngine] = useState<FreefallEngineStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [errorNote, setErrorNote] = useState<string>("");
  const [errorKind, setErrorKind] = useState<string | null>(null);
  const [confirmPrompt, setConfirmPrompt] = useState<string>("");
  const [cfg, setCfg] = useState<Partial<SkydiveConfig>>({ typeWhileWorking: "automatic" });

  const enterTypingMode = useCallback(() => {
    setTypingMode(true);
    window.stark.skydiveSetFocusable?.(true).catch(() => {});
    setTimeout(() => inputRef.current?.focus(), 35);
  }, []);

  const exitTypingMode = useCallback(() => {
    setTypingMode(false);
    window.stark.skydiveSetFocusable?.(false).catch(() => {});
  }, []);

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
      setConfirmPrompt("");
      setDraft("");
      exitTypingMode();
      setPhase("working");
      setStatusLabel("正在思考...");

      const res = await window.stark.skydiveRunTask(clean);
      if (!res?.ok) {
        if (res?.notInstalled) {
          setPhase("idle");
          setStatusLabel("Freefall 未安装");
          setErrorNote("请先点击下方按钮一键安装 Freefall 引擎");
          setErrorKind("not_installed");
        } else {
          setPhase("idle");
          setStatusLabel(res?.error || "执行失败");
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
      if (ev?.type === "cursor-state") {
        // Handled natively by FreediveDropCursor
      } else if (ev?.type === "step") {
        setPhase("working");
        if (ev.status) setStatusLabel(ev.status);
      } else if (ev?.type === "say" && ev.text) {
        setStatusLabel(String(ev.text).slice(0, 26));
      } else if (ev?.type === "confirm" && ev.prompt) {
        setConfirmPrompt(ev.prompt);
        setStatusLabel("等待确认");
      } else if (ev?.type === "exit") {
        setConfirmPrompt("");
        if (ev.error) {
          setPhase("idle");
          const shortErr = String(ev.error).split(/[（(]/)[0].trim().slice(0, 24) || "执行受阻";
          setStatusLabel(shortErr);
          setErrorNote(ev.error);
          setErrorKind(ev.errorKind || "runtime");
          refreshEngineStatus();
          if (doneResetTimerRef.current) window.clearTimeout(doneResetTimerRef.current);
          doneResetTimerRef.current = window.setTimeout(() => {
            setErrorNote("");
            setErrorKind((prev) =>
              prev === "screen_permission" || prev === "accessibility_permission" ? prev : null
            );
            setStatusLabel("Listening");
          }, 4200);
        } else {
          setPhase("listening");
          const doneLabel =
            ev.reply && ev.reply !== "已完成" ? String(ev.reply).slice(0, 24) : "已完成";
          setStatusLabel(doneLabel);
          setErrorNote("");
          setErrorKind(null);
          if (doneResetTimerRef.current) window.clearTimeout(doneResetTimerRef.current);
          doneResetTimerRef.current = window.setTimeout(() => {
            setStatusLabel("Listening");
          }, 2600);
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
          exitTypingMode();
        }
      } else if (
        !typingMode &&
        cfg.typeWhileWorking !== "never" &&
        e.key.length === 1 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        enterTypingMode();
        setDraft(e.key);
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
  }, [startVoice, stopVoice, refreshEngineStatus, enterTypingMode, exitTypingMode, typingMode, cfg.typeWhileWorking]);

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
          if (typingMode) exitTypingMode();
          else enterTypingMode();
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
              className={`skydive-pill-label-btn${errorNote ? " is-error" : ""}`}
              title={errorNote || statusLabel}
              onClick={() => {
                setErrorNote("");
                setErrorKind((prev) =>
                  prev === "screen_permission" || prev === "accessibility_permission" ? prev : null
                );
                enterTypingMode();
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

      {/* Only show an interactive card below the capsule when a button click is strictly needed */}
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
      ) : null}
    </div>
  );
};
