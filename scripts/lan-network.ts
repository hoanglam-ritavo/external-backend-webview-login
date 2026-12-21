import { isIPv4 } from "node:net";

function privatePrefix(ip: string) {
  if (!isIPv4(ip)) return 0;
  if (ip.startsWith("10.")) return 8;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 12;
  return ip.startsWith("192.168.") ? 16 : 0;
}
function numeric(ip: string) {
  return ip.split(".").reduce((value, part) => value * 256 + Number(part), 0);
}

export function validateNetwork(ip: string, cidr: string) {
  const [network = "", prefix = ""] = cidr.split("/");
  const bits = Number(prefix);
  const size = 2 ** (32 - bits);
  const minimum = privatePrefix(ip);
  if (
    !minimum ||
    !isIPv4(network) ||
    !/^\d{1,2}$/.test(prefix) ||
    cidr !== network + "/" + bits ||
    bits < minimum ||
    bits > 32 ||
    Math.floor(numeric(ip) / size) * size !== numeric(network) ||
    (bits < 31 && [0, size - 1].includes(numeric(ip) % size))
  )
    throw Error(
      "Expected a private IPv4 host and a matching private network, e.g. 172.16.6.76 172.16.6.0/24",
    );
}
