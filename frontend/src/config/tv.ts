// Lounge TV live stream (Boss, cosmetic/LOW priority): a YouTube iframe can't be a WebGL texture
// (cross-origin canvas restriction), so the stream only ever plays in the 2D TvPanel/floating
// player, never on the 3D screen mesh. No channel is hardcoded — operators set it via env, and
// anything off the youtube.com/youtube-nocookie.com allowlist is rejected rather than embedded.
const ALLOWED_HOSTS = new Set(["www.youtube-nocookie.com", "youtube-nocookie.com", "www.youtube.com", "youtube.com"]);

export type TvSourceId = "news" | "lofi";

export function isAllowedEmbedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ALLOWED_HOSTS.has(u.hostname) && u.pathname.startsWith("/embed/");
  } catch {
    return false;
  }
}

function readSource(envVar: string | undefined): string | null {
  if (!envVar) return null;
  return isAllowedEmbedUrl(envVar) ? envVar : null;
}

export function getTvSources(): Record<TvSourceId, string | null> {
  return {
    news: readSource(import.meta.env.VITE_TV_NEWS_URL as string | undefined),
    lofi: readSource(import.meta.env.VITE_TV_LOFI_URL as string | undefined),
  };
}

export const TV_SOURCE_LABEL: Record<TvSourceId, string> = {
  news: "24h news",
  lofi: "lofi",
};

// mute=1 is required by browsers for autoplay to be allowed at all; the "off by default" part is
// that autoplay itself stays 0 unless the viewer opts in.
export function buildEmbedSrc(baseUrl: string, autoplayMuted: boolean): string {
  const u = new URL(baseUrl);
  u.searchParams.set("autoplay", autoplayMuted ? "1" : "0");
  u.searchParams.set("mute", autoplayMuted ? "1" : "0");
  return u.toString();
}
