import { ownServer, releaseVersion } from "../ports/sync";
import { appFacts } from "../ports/system";

export const releaseHost = () => ownServer().replace(/\/+$/, "");
export const autoOfferKey = "wave.release.offers";
export function offersEnabled() {
  try { return localStorage.getItem(autoOfferKey) !== "off"; } catch { return true; }
}

export async function serverRelease() {
  const app = await appFacts();
  const server = releaseHost();
  if (!app || !["win32","android"].includes(app.platform) || !server.startsWith("https://")) throw Error("Unsupported platform");
  const { version } = await releaseVersion(server);
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Invalid release");
  const current = app.version.split(".").map(Number);
  const diff = version.split(".").map((n,i) => Number(n) - current[i]).find(n => n !== 0);
  if (!diff || diff < 0) return null;
  const file = app.platform === "android" ? "Android-universal.apk" : "DotMatrix-Setup.exe";
  return {version, url: server + "/releases/WaVe-" + version + "-" + file};
}
