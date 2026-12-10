export function guestShareUrl(configuredOrigin: string | undefined, browserOrigin: string, token: string): string {
  try {
    const url = new URL(configuredOrigin?.trim() || browserOrigin);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return "";
    if (configuredOrigin?.trim() ? url.protocol !== "https:" && !(local && url.protocol === "http:")
      : !local || !["http:", "https:"].includes(url.protocol)) return "";
    url.pathname = "/guest";
    url.searchParams.set("w", token);
    return url.href;
  } catch {
    return "";
  }
}
