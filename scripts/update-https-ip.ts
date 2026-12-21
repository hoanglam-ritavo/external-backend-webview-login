import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { apiOrigin, localDir, projectOrigin } from "../backend/src/config/local-https.js";
import { validateNetwork } from "./lan-network.js";

const hosts = [apiOrigin, projectOrigin].map((origin) => new URL(origin).hostname);

function readRegular(path: string) {
  const info = lstatSync(path);
  if (!info.isFile() || info.nlink !== 1) throw Error("Expected a regular, unlinked configuration file");
  const data = readFileSync(path);
  const value = data.toString("utf8");
  if (!Buffer.from(value).equals(data)) throw Error("Expected UTF-8 configuration");
  return value;
}

function changeNetwork(caddy: string, dns: string, ip: string, cidr: string) {
  let previousIp = "",
    previousCidr = "";
  let inDev = false,
    blocks = 0;
  const lines = caddy.split(/\r?\n/).map((line) => line.trim());
  const nextCaddy = caddy.replace(/[^\r\n]+/g, (line) => {
    const rule = line.split("#")[0]!.trim();
    if (rule === "(dev_only) {") {
      blocks++;
      inDev = true;
    }
    if (rule === "}") inDev = false;
    if (/^bind\b/.test(rule)) {
      const match = /^bind\s+(\S+)$/.exec(rule);
      if (!inDev || previousIp || !match) throw Error("Ambiguous Caddy bind");
      previousIp = match[1]!;
      return line.replace(previousIp, ip);
    }
    if (/^@outside\b/.test(rule)) {
      const match = /^@outside\s+not\s+remote_ip\s+(\S+)$/.exec(rule);
      if (!inDev || previousCidr || !match) throw Error("Ambiguous Caddy remote_ip matcher");
      previousCidr = match[1]!;
      return line.replace(previousCidr, cidr);
    }
    return line;
  });
  if (
    blocks !== 1 ||
    !previousIp ||
    !previousCidr ||
    hosts.some((host) => lines.filter((line) => line === "https://" + host + " {").length !== 1)
  )
    throw Error("Unrecognized development Caddyfile");
  validateNetwork(previousIp, previousCidr);

  const seen = new Set<string>();
  const nextDns = dns.replace(/[^\r\n]+/g, (line) => {
    const fields = line.split("#")[0]!.trim().toLowerCase().split(/\s+/);
    if (!fields.some((field) => hosts.includes(field))) return line;
    const name = fields[1]!;
    if (fields.length !== 2 || !hosts.includes(name) || seen.has(name) || fields[0] !== previousIp)
      throw Error("Duplicate or inconsistent development DNS record");
    seen.add(name);
    return line.replace(previousIp, ip);
  });
  if (seen.size !== hosts.length) throw Error("Missing development DNS record");
  return { previousIp, previousCidr, nextCaddy, nextDns };
}

export function updateHttpsIp(args: string[], directory = localDir, replace = renameSync) {
  const [ip = "", cidr = "", option] = args;
  if (args.length > 3 || (option !== undefined && option !== "--dry-run"))
    throw Error("Usage: npm run https:update-ip -- <private-ip> <network/prefix> [--dry-run]");
  validateNetwork(ip, cidr);
  const folder = lstatSync(directory, { throwIfNoEntry: false });
  if (!folder?.isDirectory()) throw Error("Expected an existing .https-dev directory without links");
  const caddy = readRegular(join(directory, "Caddyfile"));
  const dns = readRegular(join(directory, "dns.txt"));
  const { previousIp, previousCidr, nextCaddy, nextDns } = changeNetwork(caddy, dns, ip, cidr);
  const files = [
    { name: "Caddyfile", before: caddy, after: nextCaddy },
    { name: "dns.txt", before: dns, after: nextDns },
  ];
  const changed = files.filter((f) => f.before !== f.after);
  const summary = previousIp + " " + previousCidr + " -> " + ip + " " + cidr;
  if (!changed.length) return "Already current: " + summary;
  if (option) return "Dry run: " + summary + " (" + changed.map((f) => f.name).join(", ") + ")";

  // Serialize writers, stage both files on the same volume and retain the originals for recovery.
  const lock = join(directory, ".update-ip.lock");
  mkdirSync(lock, { mode: 0o700 });
  try {
    const backup = mkdtempSync(join(directory, "backup-ip-"));
    const installed: typeof files = [];
    try {
      for (const file of files) {
        const options = { flag: "wx", mode: 0o600 };
        writeFileSync(join(backup, file.name), file.before, options);
        if (file.before !== file.after)
          writeFileSync(join(backup, file.name + ".new"), file.after, options);
      }
      for (const file of changed) {
        const target = join(directory, file.name);
        if (readRegular(target) !== file.before) throw Error("Concurrent configuration change");
        replace(join(backup, file.name + ".new"), target);
        installed.push(file);
      }
      if (
        readRegular(join(directory, "Caddyfile")) !== nextCaddy ||
        readRegular(join(directory, "dns.txt")) !== nextDns
      )
        throw Error("Configuration verification failed");
    } catch (cause) {
      let manual = false;
      for (const file of installed.reverse()) {
        try {
          const target = join(directory, file.name);
          if (readRegular(target) !== file.after) {
            manual = true;
            continue;
          }
          renameSync(join(backup, file.name), target);
          if (readRegular(target) !== file.before) manual = true;
        } catch {
          manual = true;
        }
      }
      throw Error(
        manual
          ? "Review configuration and recover from " + backup
          : "Update failed. No changes from this command remain.",
        { cause },
      );
    }
    return "Updated: " + summary + ". Backup: " + backup;
  } finally {
    rmdirSync(lock);
  }
}

if (import.meta.main) {
  try {
    console.log(updateHttpsIp(process.argv.slice(2)));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    console.error(
      code ? "Cannot update .https-dev (" + code + "). Check files and lock." : (error as Error).message,
    );
    process.exitCode = 1;
  }
}
