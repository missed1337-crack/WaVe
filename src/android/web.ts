/**
 * Electron rewrites the page's requests to music services on their way out. A WebView cannot, so here they
 * go through the loopback server: `https://host/path` becomes `/x/host/path`. The server checks the host again.
 */
import { STORED_ORIGIN } from "../coreOrigin";
import { APPLE_MUSIC_HOSTS, CORS_HOSTS, hostMatches, LOOKUP_HOSTS } from "../../electron/app/requestRules";

const HOSTS = [...CORS_HOSTS, ...LOOKUP_HOSTS, ...APPLE_MUSIC_HOSTS, "itunes.apple.com"];

export function throughGateway(url: string, origin: string): string {
  // nuvo-core writes its own addresses the desktop's way
  if (url.startsWith(`${STORED_ORIGIN}/`)) return origin + url.slice(STORED_ORIGIN.length);
  if (!url.startsWith("https://")) return url;
  try {
    const parsed = new URL(url);
    return hostMatches(parsed.hostname, HOSTS) && parsed.port === "" ? `${origin}/x/${parsed.hostname}${parsed.pathname}${parsed.search}` : url;
  } catch {
    return url;
  }
}

export function fromGateway(url: string, origin: string): string {
  const prefix = `${origin}/x/`;
  return url.startsWith(prefix) ? `https://${url.slice(prefix.length)}` : url;
}

export function gatewayFetch(fetcher: typeof fetch, origin: string): typeof fetch {
  return async (input, init) => {
    const asked = input instanceof Request ? input.url : String(input);
    const url = throughGateway(asked, origin);
    if (url === asked) return fetcher(input, init);
    const response = await fetcher(input instanceof Request ? new Request(url, input) : url, init);
    // callers read where a redirect ended
    Object.defineProperty(response, "url", { value: fromGateway(response.url, origin) });
    return response;
  };
}

/** Songs and pictures drawn to a canvas need the same door; what the page reads back is what it wrote. */
export function routeElement(prototype: HTMLMediaElement | HTMLImageElement, origin: string): void {
  const src = Object.getOwnPropertyDescriptor(prototype, "src");
  if (!src?.get || !src.set) return;
  const { get, set } = src;
  Object.defineProperty(prototype, "src", {
    ...src,
    get(this: HTMLElement) {
      return fromGateway(get.call(this) as string, origin);
    },
    set(this: HTMLElement, value: string) {
      set.call(this, throughGateway(String(value), origin));
    },
  });
  // React writes attributes, not properties
  const { setAttribute } = Element.prototype;
  prototype.setAttribute = function (name: string, value: string) {
    setAttribute.call(this, name, name === "src" ? throughGateway(String(value), origin) : value);
  };
}
