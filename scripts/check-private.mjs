// Looks for private values in everything git would publish. Run before a push: node scripts/check-private.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const secrets = [];
for (const name of [".env.local", "android/keystore.properties", "server/site/domain.txt"]) {
  const file = path.join(ROOT, name);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const value = line.replace(/^\s*[\w.]+\s*=\s*/, "").trim().replace(/^["']|["']$/g, "");
    // the alias and the name of the key file say nothing by themselves
    if (line.startsWith("#") || value.length < 6 || value.endsWith(".jks") || line.startsWith("keyAlias")) continue;
    secrets.push(value.replace(/^https?:\/\//, "").replace(/\/+$/, ""));
  }
}
const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 })
  .split("\0")
  .filter((name) => name && fs.existsSync(path.join(ROOT, name)));
const bad = files.filter((name) => /\.(jks|keystore|p12|pem)$|(^|\/)(\.env|\.env\.local|keystore\.properties|local\.properties)$/.test(name) || secrets.some((secret) => fs.readFileSync(path.join(ROOT, name)).includes(secret)));
if (bad.length) {
  console.error(`Private data, do not publish: ${bad.join(", ")}`);
  process.exit(1);
}
console.log(`${files.length} files, ${secrets.length} private values looked for, none found`);
