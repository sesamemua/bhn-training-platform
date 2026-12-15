import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { chromium, expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

const origin = "https://design-sidebar.test";
const actions = "addDesignPin deleteDesignPin editDesignPin lockDesignRound replyDesignPin requestDesignReview resolveDesignPin setDesignApproval setDesignOk startDesignRound";

async function main() {
  const css = await postcss([tailwind()]).process(await readFile("src/app/globals.css", "utf8"), { from: "src/app/globals.css" });
  const bundle = await build({
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {DesignArtworkView} from "./src/components/workspace/DesignArtworkView";
      const params = new URLSearchParams(location.search), mode = params.get("mode"), wide = params.get("shape") === "wide";
      const artwork = {id:"fixture", title:"Program one-pagers",description:"",project:"Fixture",round:2,locked:false,
        versions:[{round:1,pages:[{url:"/asset.svg",key:"design-review/old.jpg",w:800,h:1100}]}],
        pages:[{url:"/asset.svg",key:"design-review/fixture.svg",w:wide?3200:800,h:wide?828:1100}],
        approval:"pending",approvalNote:"",approvalAt:null,reviewers:[{id:"author",name:"Author",state:"viewed",asked:false}],
        pins:[{id:"pin",round:2,page:0,x:.4,y:.4,parentId:null,authorId:"author",authorName:"Author",body:"Check the program copy",status:"open",createdAt:"2026-12-11"}]};
      createRoot(document.getElementById("root")).render(<main className="mx-auto max-w-7xl p-4">
        <DesignArtworkView embedded={mode === "embedded"} fullPage={mode === "full"} artwork={artwork} me={{id:"author",name:"Author",admin:true}} approver={null}/>
      </main>);` },
    jsx: "automatic", bundle: true, write: false, format: "iife",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "review-mocks", setup(builder) {
      builder.onResolve({ filter: /^(next\/navigation|@\/lib\/(design-review\/(actions|review-tools)|newsletter\/review-invites))$/ }, ({ path }) => ({ path, namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ contents:
        path === "next/navigation" ? "export const useRouter = () => ({refresh() {}});"
          : path.endsWith("/actions") ? `export async function markDesignSeen(){return {ok:true};}\n${actions.split(" ").map(name => `export async function ${name}(){throw Error('unexpected review mutation');}`).join("\n")}`
          : path.endsWith("/review-tools") ? "export const designReviewSentHistory=async()=>[]; export const sendDesignReviewGroup=async()=>{throw Error('unexpected invitation');};"
          : "export const newsletterReviewTeam=async()=>({groups:[]});",
      }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_EXECUTABLE });
  try {
    const page = await browser.newPage();
    const sample = await PDFDocument.create();
    sample.addPage([792, 612]);
    const body = Buffer.from(await sample.save());
    const outputs: string[] = [];
    // Intercept printing in the isolated browser. Never call a system printer.
    await page.addInitScript(() => {
      window.print = () => { throw new Error("Do not print the review UI"); };
      const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow")!;
      Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", { get() {
        if (this.title !== "Print review PDF") return descriptor.get!.call(this);
        const frame = this;
        return { focus() {}, print() { frame.dataset.printed = "yes"; } };
      } });
    });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route(origin + "/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/workspace/design-review/fixture/output") {
        outputs.push(url.search);
        const round = url.searchParams.get("round");
        return route.fulfill({ body, contentType: "application/pdf", headers: { "Content-Disposition": `attachment; filename="Test-R${round}.pdf"` } });
      }
      if (url.pathname === "/app.js") return route.fulfill({ contentType: "application/javascript", body: bundle.outputFiles[0].text });
      if (url.pathname === "/asset.svg") {
        const wide = route.request().headers().referer?.includes("shape=wide");
        return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${wide ? 3200 : 800}" height="${wide ? 828 : 1100}"><rect width="100%" height="100%" fill="#075963"/><text x="40" y="110" fill="white" font-size="60">Program artwork fixture</text></svg>` });
      }
      return route.fulfill({ contentType: "text/html", body: `<html data-theme="${url.searchParams.get("theme")}"><head><style>${css.css}body{margin:0;background:var(--bg)}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>` });
    });
    for (const mode of ["workspace", "full", "embedded"]) {
      for (const shape of ["wide", "portrait"]) {
        for (const width of [1280, 820, 390]) {
          const theme = width === 390 ? "hitech" : "light";
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${origin}/?mode=${mode}&shape=${shape}&theme=${theme}`);
          await expect(page.getByRole("img", { name: "Program one-pagers", exact: true })).toBeVisible();
          const layout = await page.evaluate(() => {
            const artwork = document.querySelector("[data-design-review-artwork]")!.getBoundingClientRect();
            const sidebar = document.querySelector("[data-design-review-sidebar]")!;
            const s = sidebar.getBoundingClientRect();
            return { artwork: { left: artwork.left, right: artwork.right, top: artwork.top, bottom: artwork.bottom },
              sidebar: { left: s.left, top: s.top }, position: getComputedStyle(sidebar).position,
              overflow: document.documentElement.scrollWidth > innerWidth };
          });
          if (mode !== "embedded" && width >= 768) {
            assert(layout.sidebar.left >= layout.artwork.right + 8, `${mode}/${shape}: sidebar docks to the right`);
            assert(Math.abs(layout.sidebar.top - layout.artwork.top) < 20, "sidebar does not push artwork below it");
            assert.equal(layout.position, "sticky");
          } else {
            assert(layout.sidebar.top >= layout.artwork.bottom, "mobile/embedded comments stay below artwork, never above");
            assert.equal(layout.position, "static");
          }
          assert.equal(layout.overflow, false);
          const actions = page.getByRole("group", { name: "Round 2 PDF" });
          await expect(actions.getByRole("button", { name: "Download PDF" })).toBeVisible();
          await expect(actions.getByRole("button", { name: "Print" })).toBeVisible();
          if (width === 1280 && shape === "wide") {
            const current = page.waitForEvent("download");
            await actions.getByRole("button", { name: "Download PDF" }).click();
            assert.equal((await current).suggestedFilename(), "Test-R2.pdf");
            await actions.getByRole("button", { name: "Print" }).click();
            await expect(page.locator("iframe[data-printed=yes]")).toHaveCount(1);
            assert.deepEqual(outputs.splice(0), ["?round=2", "?round=2"]);
          }
          if (mode === "embedded") await expect(page.getByRole("heading", { name: "Approval", exact: true })).toBeHidden();
          else await expect(page.getByRole("heading", { name: "Approval", exact: true })).toBeVisible();
          if (process.env.SHOT && shape === "wide" && mode !== "embedded") await page.screenshot({ path: `${process.env.SHOT}/design-sidebar-${mode}-${width}.png`, fullPage: true });
          await page.getByRole("button", { name: "Show me comment 1", exact: true }).click();
          await expect(page.locator("[data-card]")).toBeVisible();
          await page.getByRole("button", { name: "Float comments", exact: true }).click();
          await expect(page.getByRole("button", { name: "Move comments panel", exact: true })).toBeVisible();
          await page.getByRole("button", { name: "Dock comments", exact: true }).click();
          await expect(page.getByRole("button", { name: "Float comments", exact: true })).toBeVisible();
        }
      }
    }
    await page.goto(origin + "/?mode=full");
    await page.getByRole("button", { name: "Before / after comparison" }).click();
    const dialog = page.getByRole("dialog");
    const previous = page.waitForEvent("download");
    await dialog.getByRole("group", { name: "Round 1 PDF" }).getByText("Download PDF").click();
    assert.equal((await previous).suggestedFilename(), "Test-R1.pdf");
    assert.deepEqual(outputs, ["?round=1"]);
    await dialog.getByRole("button", { name: "Close comparison" }).click();
    await page.route("**/output?round=2", route => route.fulfill({ status: 403 }));
    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(/Sign in again/);
    await expect(page.locator("iframe")).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log("PASS: landscape/portrait workspace and full-page reviews dock right on desktop/tablet; mobile and embedded social stack below; pins and float/dock still work; no review mutations");
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exit(1); });
