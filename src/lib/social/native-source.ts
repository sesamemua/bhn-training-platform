// An activity ID is not a share ID. Never guess the parent from a short link.
export function nativeSource(body: string) {
  const footer = /\nOriginal LinkedIn post:[ \t]*(https:\/\/(?:www\.)?linkedin\.com\/[^\s\\]+)$/i.exec(body.trimEnd());
  if (!footer) return null;
  const caption = body.slice(0, footer.index).trim();
  if (!caption || caption.length > 3000 || /(?:linkedin\.com\/(?:posts|feed\/update)\/|lnkd\.in\/p\/)/i.test(caption)) return null;
  const url = URL.parse(footer[1]);
  if (!url || url.searchParams.has("updateEntityUrn")) return null;
  const feed = /^\/feed\/update\/(urn:li:(?:share|ugcPost):\d{15,20})\/?$/.exec(url.pathname);
  const share = /^\/posts\/[\w-]+-share-(\d{15,20})(?:-[\w]{1,16})?\/?$/.exec(url.pathname);
  if (!feed && !share) return null;
  return { parent: feed?.[1] ?? "urn:li:share:" + share![1], caption, href: footer[1] };
}
