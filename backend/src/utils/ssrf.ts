import dns from 'dns/promises';
import net from 'net';

const PRIVATE_IP_RANGES = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\./,
  /^::1$/,
  /^fc/i,
  /^fd/i,
  /^fe80:/i,
];

function isPrivateIp(ip: string): boolean {
  return PRIVATE_IP_RANGES.some((re) => re.test(ip));
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let normalized = rawUrl.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Invalid website URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Local or internal hostnames are blocked for security (SSRF protection).');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private IP addresses are blocked for security (SSRF protection).');
    }
    return parsed;
  }

  try {
    const addresses = await dns.lookup(hostname, { all: true });
    if (!addresses.length) {
      throw new Error('Unable to resolve hostname.');
    }
    for (const addr of addresses) {
      if (isPrivateIp(addr.address)) {
        throw new Error('Target domain resolves to a private IP address (SSRF protection).');
      }
    }
  } catch (err) {
    if ((err as Error).message.includes('SSRF')) {
      throw err;
    }
    throw new Error(`DNS lookup failed for ${hostname}. Verify the domain exists.`);
  }

  return parsed;
}
