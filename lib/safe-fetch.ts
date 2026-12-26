const ALLOWED_HOSTS = new Set([
  "api.coingecko.com",
  "api.llama.fi",
  "ultrasound.money",
  "www.validatorqueue.com",
  "cryptodataapi.com",
  "feeds.feedburner.com",
  "www.theblock.co",
  "decrypt.co",
  "www.decrypt.co",
  "blog.ethereum.org",
  "vitalik.eth.limo",
  "api.kraken.com",
  "api.exchange.coinbase.com",
  "www.okx.com",
  "www.deribit.com",
  "api.mainnet.solana.com",
  "api.mainnet-beta.solana.com",
  "status.solana.com",
  "www.solanafloor.com",
  "solanafloor.com",
  "fsapi.gold.org",
  "www.gold.org",
  "api.gold-api.com",
  "gold-api.com",
  "alfred.stlouisfed.org",
  "api.stlouisfed.org",
  "fred.stlouisfed.org",
  "home.treasury.gov",
  "www.treasury.gov",
  "treasury.gov",
]);

const MAX_BYTES = 2_500_000;
const TIMEOUT_MS = 12_000;

export async function fetchAllowed(
  url: string,
  init?: { accept?: string; maxBytes?: number; timeoutMs?: number },
): Promise<string> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS sources are allowed");
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error("Host is not on the allowlist");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? TIMEOUT_MS);
  try {
    const response = await fetch(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: init?.accept ?? "application/json, text/html, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        "User-Agent": "ETHRadar/1.0 (+https://localhost; ethereum dashboard)",
      },
      cache: "no-store",
    });

    const finalHost = new URL(response.url).hostname;
    if (!ALLOWED_HOSTS.has(finalHost) && finalHost !== parsed.hostname) {
      // Allow known feed redirects that stay on related first-party hosts.
      const redirectOk =
        (parsed.hostname === "blog.ethereum.org" && finalHost === "blog.ethereum.org") ||
        (parsed.hostname === "decrypt.co" && (finalHost === "decrypt.co" || finalHost === "www.decrypt.co")) ||
        (parsed.hostname === "www.theblock.co" && finalHost === "www.theblock.co") ||
        ((parsed.hostname === "www.solanafloor.com" || parsed.hostname === "solanafloor.com") &&
          (finalHost === "solanafloor.com" || finalHost === "www.solanafloor.com")) ||
        ((parsed.hostname === "home.treasury.gov" || parsed.hostname === "www.treasury.gov") &&
          (finalHost === "home.treasury.gov" || finalHost === "www.treasury.gov" || finalHost === "treasury.gov")) ||
        ((parsed.hostname === "alfred.stlouisfed.org" || parsed.hostname === "fred.stlouisfed.org") &&
          (finalHost === "alfred.stlouisfed.org" || finalHost === "fred.stlouisfed.org"));
      if (!redirectOk && !ALLOWED_HOSTS.has(finalHost)) {
        throw new Error("Redirect left the allowlist");
      }
    }

    if (!response.ok) {
      throw new Error(`Upstream ${response.status}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > (init?.maxBytes ?? MAX_BYTES)) {
      throw new Error("Upstream payload too large");
    }
    return buffer.toString("utf8");
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllowedPost(
  url: string,
  body: unknown,
  init?: { maxBytes?: number; timeoutMs?: number },
): Promise<string> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS sources are allowed");
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname)) {
    throw new Error("Host is not on the allowlist");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? TIMEOUT_MS);
  try {
    const response = await fetch(parsed.toString(), {
      method: "POST",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "ETHRadar/1.0 (+https://localhost; ethereum dashboard)",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });

    const finalHost = new URL(response.url).hostname;
    if (!ALLOWED_HOSTS.has(finalHost) && finalHost !== parsed.hostname) {
      throw new Error("Redirect left the allowlist");
    }
    if (!response.ok) {
      throw new Error(`Upstream ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > (init?.maxBytes ?? MAX_BYTES)) {
      throw new Error("Upstream payload too large");
    }
    return buffer.toString("utf8");
  } finally {
    clearTimeout(timer);
  }
}

export function safeExternalUrl(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function stripTags(value: string): string {
  return decodeEntities(value)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
