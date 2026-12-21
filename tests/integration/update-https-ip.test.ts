import { expect, it, onTestFinished } from "vitest";
import {
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareHttps, renderNetwork } from "../../scripts/prepare-https.js";
import { updateHttpsIp } from "../../scripts/update-https-ip.js";

const original = "192.168.10.22";
const network = "192.168.10.0/24";
const args = ["172.16.6.76", "172.16.6.0/24"];
function setup(internal = false) {
  const root = mkdtempSync(join(tmpdir(), "x-update-ip-"));
  onTestFinished(() => rmSync(root, { force: true, recursive: true }));
  const dir = join(root, ".https-dev");
  prepareHttps([original, network, ...(internal ? ["--internal-ca"] : [])], dir);
  const path = (file: string) => join(dir, file);
  const get = (file: string) => readFileSync(path(file), "utf8");
  const put = (file: string, value: string) => writeFileSync(path(file), value);
  put("Caddyfile", get("Caddyfile").replace(/\r?\n/g, "\r\n") + "# keep " + original + "\r\n");
  put("dns.txt", get("dns.txt") + "192.168.10.1 other.test\n");
  put("x.env", "RITA_CLIENT_SECRET=fictional");
  put("snapshots.sqlite", "fixture");
  const snapshot = () => readdirSync(dir).map((name) => [name, statSync(path(name)).mtimeMs]);
  return { dir, path, get, put, snapshot };
}

it("requires both placeholders exactly once at the intended directives", () => {
  const source = readFileSync("Caddyfile.example", "utf8");
  for (const bad of [
    source.replace("{{LAN_IP}}", original),
    source + "\n{{LAN_CIDR}}",
    source.replace("remote_ip", "unknown"),
    source.replace("{{LAN_CIDR}}", "{{OTHER}}"),
  ])
    expect(() => renderNetwork(bad, original, network)).toThrow(/Caddyfile.example/);
});

it.each([true, false])("preserves non-network settings, internal CA %s", (internal) => {
  const { dir, get, snapshot } = setup(internal);
  const before = snapshot();
  const caddy = get("Caddyfile"),
    dns = get("dns.txt");
  const dry = updateHttpsIp([...args, "--dry-run"], dir);
  expect(dry).toContain(original + " " + network + " -> " + args.join(" "));
  expect(snapshot()).toEqual(before);
  expect(get("Caddyfile")).toBe(caddy);
  expect(get("dns.txt")).toBe(dns);
  expect(updateHttpsIp(args, dir)).toContain("Updated");
  const backup = readdirSync(dir).find((name) => name.startsWith("backup-ip-"))!;
  expect(get(join(backup, "Caddyfile"))).toBe(caddy);
  expect(get(join(backup, "dns.txt"))).toBe(dns);
  expect(get("Caddyfile")).toBe(caddy.replace(original, args[0]!).replace(network, args[1]!));
  expect(get("dns.txt")).toBe(dns.replaceAll(original, args[0]!));
  expect(get("x.env")).toBe("RITA_CLIENT_SECRET=fictional");
  expect(get("snapshots.sqlite")).toBe("fixture");
  const after = snapshot();
  expect(updateHttpsIp(args, dir)).toContain("Already current");
  expect(snapshot()).toEqual(after);
});

it("supports same-subnet and CIDR-only changes", () => {
  const { dir, get } = setup();
  const newIp = "192.168.10.90";
  updateHttpsIp([newIp, network], dir);
  expect(get("Caddyfile")).toContain("bind " + newIp);
  expect(get("Caddyfile")).toContain("remote_ip " + network);
  const dns = get("dns.txt");
  updateHttpsIp([newIp, "192.168.10.0/25"], dir);
  expect(get("Caddyfile")).toContain("remote_ip 192.168.10.0/25");
  expect(get("dns.txt")).toBe(dns);
});

it("refuses invalid arguments and incomplete, duplicate or inconsistent files before writes", () => {
  const { dir, path, get, put, snapshot } = setup();
  const initial = snapshot();
  for (const invalid of [
    ["8.8.8.8", "8.8.8.0/24"],
    [original, args[1]!],
    [...args, "--unsafe"],
  ])
    expect(() => updateHttpsIp(invalid, dir)).toThrow();
  expect(snapshot()).toEqual(initial);
  const caddy = get("Caddyfile"),
    dns = get("dns.txt");
  for (const [c, d] of [
    [caddy + "bind " + original, dns],
    [caddy.replace("bind ", "missing "), dns],
    [caddy.replace("@outside not remote_ip", "@outside not remote_ip 10.0.0.0/8"), dns],
    [caddy, dns + dns],
    [caddy, dns.replace(original, "192.168.10.1")],
    [caddy, ""],
  ] as const) {
    put("Caddyfile", c);
    put("dns.txt", d);
    const before = snapshot();
    expect(() => updateHttpsIp(args, dir)).toThrow();
    expect(snapshot()).toEqual(before);
  }
  rmSync(path("dns.txt"));
  expect(() => updateHttpsIp(args, dir)).toThrow();
  expect(existsSync(path(".update-ip.lock"))).toBe(false);
  expect(() => updateHttpsIp(args, path("missing"))).toThrow();
});

it("refuses a directory link and a hard-linked file", () => {
  const { dir, path, get } = setup();
  const alias = join(dir, "..", "alias");
  symlinkSync(dir, alias, "junction");
  expect(() => updateHttpsIp(args, alias)).toThrow(/without links/);
  linkSync(path("dns.txt"), path("duplicate"));
  expect(() => updateHttpsIp(args, dir)).toThrow(/unlinked/);
  expect(get("Caddyfile")).toContain("bind " + original);
});

it("restores the first file if publishing the second one fails", () => {
  const { dir, path, get } = setup();
  const caddy = get("Caddyfile"),
    dns = get("dns.txt");
  let attempted = 0;
  expect(() =>
    updateHttpsIp(args, dir, (from, to) => {
      if (++attempted === 2) throw Error("simulated second rename failure");
      renameSync(from, to);
    }),
  ).toThrow(/No changes/);
  expect(attempted).toBe(2);
  expect(get("Caddyfile")).toBe(caddy);
  expect(get("dns.txt")).toBe(dns);
  expect(existsSync(path(".update-ip.lock"))).toBe(false);
});
