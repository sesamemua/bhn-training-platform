import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIPv4 } from "node:net";

export function publicV4(ip) {
  if (!isIPv4(ip)) return false;
  const [a, b, c] = ip.split(".").map(Number);
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && [0, 88, 168].includes(b)) ||
    (a === 198 && [18, 19, 51].includes(b)) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export function allowed(url, main = true) {
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.href.length > 16000
  )
    return false;
  const host = url.hostname.replace(/^www\./, "");
  if (!main)
    return /(^|\.)(bstatic\.com|muscache\.com|trvl-media\.com|vrbo\.com|airbnb\.com|booking\.com|expedia\.com|hotels\.com)$/.test(
      host,
    );
  const p = url.pathname;
  if (/%2[ef]|%5c/i.test(p)) return false;
  if (host === "booking.com")
    return /^\/hotel\/[a-z]{2}\/[\w.-]+\.html$/.test(p);
  if (/^airbnb\.(ca|com|co\.uk|fr|de|com\.au)$/.test(host))
    return /^\/rooms\/\d+\/?$/.test(p);
  if (/^expedia\.(ca|com|co\.uk)$/.test(host))
    return /^\/[^/]+\.h\d+\.Hotel-Information\/?$/i.test(p);
  if (/^(ca\.)?hotels\.com$/.test(host)) return /^\/ho\d+\//.test(p);
  return (
    host === "vrbo.com" &&
    /^\/(?:en-ca\/(?:cottage-rental\/)?p?)?\d+\w*\/?$/.test(p)
  );
}

// Keep the original URL in the private application, but never forward
// opaque session/share tokens, tracking values, or guest contact details.
export function pageUrl(value) {
  const u = new URL(value);
  if (!allowed(u)) throw Error();
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) {
    if (
      !/^(check_?in|check_?out|startDate|endDate|dates|group_adults|adults|guests|rooms|no_rooms|children|group_children|currency|selected_currency|lang|d1|d2)$/i.test(
        k,
      ) ||
      u.searchParams
        .getAll(k)
        .some(
          (v) =>
            !/^([0-9,: -]{1,48}|[A-Z]{3}|[a-z]{2}(-[A-Za-z]{2})?)$/.test(v),
        )
    )
      u.searchParams.delete(k);
  }
  if (u.href.length > 4096) throw Error();
  return u;
}

export async function download(url, budget, signal) {
  const addresses = await lookup(url.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some((a) => !publicV4(a.address)))
    throw Error();
  return new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        agent: false,
        family: 4,
        signal,
        lookup: (_name, _opts, cb) => cb(null, addresses[0].address, 4),
        headers: {
          "User-Agent": "BioHubNet public listing snapshot/1.0",
          "Accept-Language": "en-CA,en;q=0.9",
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        const parts = [];
        let bytes = 0;
        res.on("error", reject);
        res.on("data", (data) => {
          bytes += data.length;
          budget.left -= data.length;
          if (bytes > 5000000 || budget.left < 0) res.destroy(Error());
          else parts.push(data);
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            type: res.headers["content-type"] || "",
            body: Buffer.concat(parts),
            location: res.headers.location,
          }),
        );
      },
    );
    req.on("error", reject);
  });
}
