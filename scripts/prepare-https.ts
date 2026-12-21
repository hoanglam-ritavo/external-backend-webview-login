import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { validateNetwork } from "./lan-network.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { apiOrigin, localDir, projectOrigin } from "../backend/src/config/local-https.js";

export function renderNetwork(template: string, ip: string, cidr: string) {
  const fields = template.match(/{{[^{}]*}}/g) ?? [];
  if (
    fields.length !== 2 ||
    !fields.includes("{{LAN_IP}}") ||
    !fields.includes("{{LAN_CIDR}}") ||
    !/^\s*bind[ \t]+{{LAN_IP}}[ \t]*$/m.test(template) ||
    !/^\s*@outside not remote_ip[ \t]+{{LAN_CIDR}}[ \t]*$/m.test(template)
  )
    throw Error("Expected exactly one LAN_IP bind and one LAN_CIDR matcher in Caddyfile.example");
  return template.replace("{{LAN_IP}}", ip).replace("{{LAN_CIDR}}", cidr);
}

export function prepareHttps(args: string[], directory = localDir) {
  const [ip = "", cidr = "", option] = args;
  if (args.length > 3 || (option !== undefined && option !== "--internal-ca"))
    throw Error("Usage: npm run https:prepare -- <private-ip> <network/prefix> [--internal-ca]");
  validateNetwork(ip, cidr);

  const sample = readFileSync(".env.https.example", "utf8");
  const template = readFileSync("Caddyfile.example", "utf8");
  let caddy = renderNetwork(template, ip, cidr).replace(/^#.*\r?\n#.*\r?\n/, "");
  if (option) {
    const storage = join(homedir(), ".rita-webview-dev", "caddy").replaceAll("\\", "/");
    if (/["{}\r\n]/.test(storage)) throw Error("Unsupported home path for Caddy storage");
    caddy = caddy
      .replace(
        "auto_https off",
        () =>
          'auto_https disable_redirects\n\tskip_install_trust\n\tstorage file_system "' + storage + '"',
      )
      .replace(/tls C:\/certs\/[^\r\n]+/g, "tls internal");
  }
  const files = {
    Caddyfile: caddy,
    "x.env": sample
      .replace(/^#.*/, "# Local X credentials only. Never copy this file into the app or portal.")
      .replace("./data/webview-snapshots.sqlite", "./.https-dev/snapshots.sqlite"),
    "backend.env.example": "NODE_ENV=development\nPORT=4000\nTRUSTED_PROXY_CIDRS=127.0.0.1/32\n",
    "mobile.env.example":
      "EXPO_PUBLIC_RITA_BUILD_PROFILE=development\nEXPO_PUBLIC_API_BASE_URL=" + apiOrigin + "/\n",
    "dns.txt": [apiOrigin, projectOrigin]
      .map((origin) => ip + " " + new URL(origin).hostname + "\n")
      .join(""),
  };
  // Exclusive directory creation also rejects symlinks and previous incomplete runs.
  mkdirSync(directory, { mode: 0o700 });
  for (const [name, contents] of Object.entries(files))
    writeFileSync(join(directory, name), contents, { flag: "wx", mode: 0o600 });
}

if (import.meta.main) {
  try {
    prepareHttps(process.argv.slice(2));
    console.log(
      "Prepared .https-dev only. Complete x.env, check DNS and review Caddyfile before starting.",
    );
    console.log(
      process.argv.includes("--internal-ca")
        ? "Caddy will use its own CA. Verify the public root before configuring Node or Android debug."
        : "Replace both certificate and key paths in .https-dev/Caddyfile.",
    );
    console.log("See docs/operations.md. Check with npm run https:verify -- " + process.argv[2]);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    console.error(
      code === "EEXIST"
        ? "Refusing to overwrite .https-dev. Review the existing files."
        : code
          ? "Cannot prepare local HTTPS files (" + code + ")."
          : (error as Error).message,
    );
    process.exitCode = 1;
  }
}
