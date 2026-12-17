import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { allowed, download, pageUrl } from "./policy.mjs";

async function render(value) {
  let url = pageUrl(value);
  const budget = { left: 18000000 };
  const signal = AbortSignal.timeout(12500);
  let doc;
  for (let n = 0; n < 4; n++) {
    doc = await download(url, budget, signal);
    if (doc.status === 200) break;
    if (!doc.location || doc.status < 300 || doc.status > 399) throw Error();
    const target = pageUrl(new URL(doc.location, url));
    if (
      target.hostname.replace(/^www\./, "") !==
      url.hostname.replace(/^www\./, "")
    )
      throw Error();
    url = target;
  }
  if (doc.status !== 200 || !/^text\/html\b/i.test(doc.type)) throw Error();
  const browser = await chromium.launch({
    executablePath: "/opt/google/chrome/chrome",
    chromiumSandbox: true,
    timeout: 4500,
    args: [
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--proxy-server=http://127.0.0.1:1",
    ],
  });
  try {
    const ctx = await browser.newContext({
      javaScriptEnabled: /^(www\.)?airbnb\.(ca|com)$/.test(url.hostname),
      serviceWorkers: "block",
      acceptDownloads: false,
      viewport: { width: 1280, height: 1800 },
      locale: "en-CA",
    });
    const page = await ctx.newPage();
    let loaded = false,
      requests = 0;
    await ctx.route("**/*", async (route) => {
      try {
        const req = route.request(),
          u = new URL(req.url());
        if (
          !loaded &&
          req.url() === url.href &&
          req.resourceType() === "document"
        ) {
          loaded = true;
          return await route.fulfill({
            body: doc.body,
            contentType: doc.type,
            headers: {
              "Content-Security-Policy":
                "default-src 'none'; script-src 'unsafe-inline' https://a0.muscache.com https://d0a7e.airbnb.com; style-src 'unsafe-inline' https:; img-src data: https:; font-src data: https:; base-uri 'none'; form-action 'none'",
            },
          });
        }
        if (
          !allowed(u, false) ||
          req.method() !== "GET" ||
          !["image", "stylesheet", "font", "script"].includes(
            req.resourceType(),
          ) ||
          ++requests > 128 ||
          budget.left <= 0
        )
          throw Error();
        const asset = await download(u, budget, signal);
        if (
          asset.status !== 200 ||
          !/^(image\/(jpeg|png|avif|webp|gif)|text\/css|font\/woff2?|(?:application|text)\/javascript)\b/i.test(
            asset.type,
          )
        )
          throw Error();
        await route.fulfill({
          body: asset.body,
          contentType: asset.type,
          headers: { "access-control-allow-origin": "*" },
        });
      } catch {
        await route.abort().catch(() => {});
      }
    });
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 7000 });
    await page.waitForLoadState("load", { timeout: 3600 }).catch(() => {});
    const heading = page.locator("h1").first();
    await heading.waitFor({ state: "visible", timeout: 5500 });
    const rect = await heading.boundingBox();
    if (
      !rect ||
      rect.y < 0 ||
      rect.y > 1700 ||
      !(await heading.innerText()).trim()
    )
      throw Error();
    const text = await page.locator("body").innerText({ timeout: 1200 });
    if (
      !loaded ||
      text.trim().length < 140 ||
      /captcha|access denied|verify (you|that)|enable javascript|without javascript|just a moment|sign in to continue|are you a robot|unusual traffic|security check|page not found/i.test(
        text.slice(0, 1300),
      )
    )
      throw Error();
    const img = await page.screenshot({
      type: "jpeg",
      quality: 85,
      timeout: 2400,
    });
    if (img.length > 4194304 || img.length < 10000) throw Error();
    return img;
  } finally {
    await browser.close();
  }
}

let running = false,
  recent = [];
createServer({ requestTimeout: 3000 }, async (req, res) => {
  recent = recent.filter((t) => Date.now() - t < 60000);
  if (req.method !== "POST" || running || recent.length >= 12)
    return res.writeHead(429).end();
  running = true;
  recent.push(Date.now());
  const timer = setTimeout(() => process.exit(1), 18000);
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 12000) throw Error();
    }
    const image = await render(body);
    res.writeHead(200, { "content-type": "image/jpeg" }).end(image);
  } catch {
    res.writeHead(422).end();
  } finally {
    clearTimeout(timer);
    running = false;
  }
}).listen({ fd: 3 });
