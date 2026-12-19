import { useEffect, useState } from "react";
import type { DisplayProfile, SessionStatus } from "../../../shared/contracts/session.js";
import { launchKey, sessionApi, SessionError } from "../api/session.js";

type Action = "retry" | "refresh" | "private";
type State = {
  phase: "loading" | "ready" | "error" | "expired" | "unauthorized" | "closing" | "closed" | "unknown";
  profile?: DisplayProfile;
  session?: SessionStatus;
  busy?: Action;
  notice?: string;
};
function controller(update: (state: State) => void) {
  let launch = "";
  try {
    launch = sessionStorage.getItem(launchKey) ?? "";
  } catch {
    /* Deny access if storage is unavailable. */
  }
  const api = sessionApi(launch);
  let ended = false,
    disposed = false,
    busy = false;
  let timer: number | undefined;
  let state: State = { phase: "loading" };
  function show(next: State) {
    state = next;
    if (!disposed) update(next);
  }
  function end(phase: State["phase"]) {
    ended = true;
    window.clearTimeout(timer);
    try {
      if (sessionStorage.getItem(launchKey) === launch) sessionStorage.removeItem(launchKey);
    } catch {
      /* No persistent credentials here. */
    }
    show({ phase });
  }
  async function close() {
    if (ended || disposed) return;
    end("closing");
    try {
      await api.logout();
      show({ phase: "closed" });
    } catch {
      show({ phase: "unknown" });
    }
  }
  async function run(action: Action) {
    if (ended || disposed || busy) return;
    if (!/^[a-zA-Z0-9_-]{43}$/.test(launch)) return end("unauthorized");
    busy = true;
    show({ ...state, busy: action, notice: undefined });
    try {
      let profile = state.profile;
      let notice: string | undefined;
      if (action === "retry") {
        const session = await api.bootstrap();
        if (ended || disposed) return;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => end("expired"), Math.max(0, session.expiresAt - Date.now()));
        profile = await api.me();
      } else if (action === "refresh") {
        await api.refresh();
        notice = "Đã làm mới quyền truy cập.";
      } else notice = (await api.privateExample()).message;
      if (!ended && !disposed) show({ phase: "ready", profile, session: api.status(), notice });
    } catch (error) {
      if (ended || disposed) return;
      if (error instanceof SessionError)
        return end(error.message === "access_expired" ? "expired" : "unauthorized");
      show({
        phase: state.profile ? "ready" : "error",
        profile: state.profile,
        session: state.session,
        notice: "Kết nối bị gián đoạn. Vui lòng thử lại.",
      });
    } finally {
      busy = false;
    }
  }
  return {
    run,
    close,
    tasks: api.tasks,
    onTaskResult(error?: unknown) {
      if (ended || disposed) return;
      if (error instanceof SessionError)
        return end(error.message === "access_expired" ? "expired" : "unauthorized");
      if (state.phase === "ready" && state.session !== api.status())
        show({ ...state, session: api.status() });
    },
    dispose() {
      disposed = true;
      window.clearTimeout(timer);
    },
  };
}

export function useSession() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [session] = useState(() => controller(setState));
  useEffect(() => {
    window.addEventListener("rita-webview-close", session.close);
    window.addEventListener("pagehide", session.close);
    void session.run("retry");
    return () => {
      window.removeEventListener("rita-webview-close", session.close);
      window.removeEventListener("pagehide", session.close);
      session.dispose();
    };
  }, [session]);
  return {
    state,
    run: session.run,
    logout: session.close,
    tasks: session.tasks,
    onTaskResult: session.onTaskResult,
  };
}
