// Single source for the backend's base URL, configurable via VITE_API_BASE (8080 and 8787 were
// already taken on this machine). Default matches the backend's current default
// (http://127.0.0.1:8791).
const HTTP_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || "http://127.0.0.1:8791";

export const API_BASE = `${HTTP_BASE}/api/v1`;
export const WS_BASE = `${HTTP_BASE.replace(/^http/, "ws")}/ws/v1`;
