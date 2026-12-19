import type {
  DisplayProfile,
  PrivateExample,
  SessionStatus,
} from "../../../shared/contracts/session.js";
export class SessionError extends Error {}
export const launchKey = "x.launch";
export function isSimulation() {
  return (
    window.location.protocol === "http:" &&
    document.documentElement.dataset.webviewMode === "http_simulation"
  );
}
export function sessionApi(launch: string) {
  const base = isSimulation() ? "/sso/mobile/simulation/" : "/sso/mobile/api/";
  let session: SessionStatus | undefined;
  let rotation: Promise<SessionStatus> | undefined;
  let closed = false;
  async function request<T>(path: string, post = false): Promise<T> {
    const response = await fetch(base + path, {
      method: post ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        "X-WebView-Launch": launch,
        ...(post ? { "Content-Type": "application/json", "X-CSRF-Token": session!.csrf } : {}),
      },
      body: post ? "{}" : undefined,
      keepalive: path === "logout",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        const data = await response.json().catch(() => null);
        throw new SessionError(data?.error === "access_expired" ? "access_expired" : "invalid");
      }
      throw Error("Unavailable");
    }
    return response.json() as Promise<T>;
  }
  async function bootstrap() {
    session = await request<SessionStatus>("session");
    return session;
  }
  function refresh() {
    if (closed) return Promise.reject(new SessionError("invalid"));
    rotation ??= request<SessionStatus>("refresh", true)
      .then((next) => (session = next))
      .finally(() => {
        rotation = undefined;
      });
    return rotation;
  }
  async function read<T>(path: string) {
    const previous = session;
    try {
      return await request<T>(path);
    } catch (error) {
      if (!(error instanceof SessionError) || error.message !== "access_expired" || closed) throw error;
      if (previous === session) await refresh();
      if (closed) throw new SessionError("invalid");
      return request<T>(path);
    }
  }
  async function logout() {
    closed = true;
    if (rotation) await rotation;
    if (!session) await bootstrap();
    await request("logout", true);
  }
  return {
    bootstrap,
    refresh,
    logout,
    status: () => session!,
    me: () => read<DisplayProfile>("me"),
    privateExample: () => read<PrivateExample>("private/example"),
  };
}
