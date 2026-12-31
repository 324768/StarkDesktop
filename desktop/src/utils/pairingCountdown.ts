// The Mac can sleep for longer than the entire pairing window. Compare the
// server deadline with wall time on each tick and whenever the window returns.
export function watchPairingCountdown(
  expiresAt: number,
  onTick: (seconds: number) => void,
  onExpire: () => void,
  host: Window = window
) {
  let timer: number;
  function stop() {
    host.clearTimeout(timer);
    host.document.removeEventListener("visibilitychange", check);
    host.removeEventListener("focus", check);
    host.removeEventListener("pageshow", check);
  }
  function check() {
    host.clearTimeout(timer);
    if (host.document.hidden) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      stop();
      onExpire();
      return;
    }
    onTick(Math.ceil(remaining / 1000));
    timer = host.setTimeout(check, Math.min(1000, remaining));
  }
  host.document.addEventListener("visibilitychange", check);
  host.addEventListener("focus", check);
  host.addEventListener("pageshow", check);
  check();
  return stop;
}
