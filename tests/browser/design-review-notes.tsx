import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { chromium, expect } from "@playwright/test";

const origin = "https://design-notes.test";
const notes = `## VistaPrint pricing
**CAD totals. Tax and delivery extra.**

| Copies | Glossy | Matte | Uncoated |
| --- | ---: | ---: | ---: |
| 25 | $40.29 | $45.49 | $57.19 |
| 500 | $272.99 | $311.99 | $393.89 |

[VistaPrint Canada](https://www.vistaprint.ca/marketing-materials/brochures/tri-fold)`;

async function main() {
  const css = await postcss([tailwind()]).process(await readFile("src/app/globals.css", "utf8"), { from: "src/app/globals.css" });
  const bundle = await build({
    stdin: {
      contents: `import React, {useState} from "react"; import {createRoot} from "react-dom/client";
        import {DesignArtworkBar} from "./src/components/workspace/DesignReviewBoard";
        function Fixture() {
          const [artwork, setArtwork] = useState({id: "fixture", title: "Cover 2 selected", description: ${JSON.stringify(notes)}, sourceName: "brochure.pdf"});
          window.saveArtwork = (draft) => setArtwork((old) => ({...old, ...draft}));
          return <main className="mx-auto grid max-w-5xl gap-4 p-3">
            <DesignArtworkBar artwork={artwork} projectId="fixture" />
            <figure id="brochure" className="bg-card p-6 text-fg">Two-page brochure</figure>
          </main>;
        }
        createRoot(document.getElementById("root")).render(<Fixture />);`,
      resolveDir: process.cwd(), loader: "tsx",
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "review-mocks", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|navigation)$|^@\/lib\/design-review\/(actions|render)$/ }, ({ path }) => ({ path, namespace: "fixture" }));
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({ loader: "tsx", resolveDir: process.cwd(), contents:
        path === "next/navigation" ? "export const useRouter = () => ({refresh() {}, push() {}});"
          : path === "next/link" ? "export default function Link({href, ...p}) {return <a href={href} {...p}/>;}"
          : path.endsWith("/render") ? "export async function uploadFile() {throw Error('not part of this test');}"
          : `export async function updateDesignArtwork(id, draft) {window.saveArtwork(draft); return {ok:true};}
             export const createDesignArtwork = blocked, createDesignProject = blocked, deleteDesignArtwork = blocked,
               deleteDesignProject = blocked, moveDesignArtwork = blocked, replaceDesignArtworkPages = blocked, updateDesignProject = blocked;
             function blocked() {throw Error('unexpected review mutation');}`,
      }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER_EXECUTABLE });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(origin + "/**", (route) => new URL(route.request().url()).pathname === "/app.js"
      ? route.fulfill({ contentType: "application/javascript", body: bundle.outputFiles[0].text })
      : route.fulfill({ contentType: "text/html", body: `<html><head><style>${css.css}body{margin:0;background:var(--bg)}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>` }));
    await page.goto(origin);
    for (const theme of ["light", "hitech"]) {
      await page.locator("html").evaluate((el, value) => el.setAttribute("data-theme", value), theme);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.getByRole("table")).toBeVisible();
        const layout = await page.evaluate(() => {
          const table = document.querySelector("table")!;
          const headers = [...table.querySelectorAll("th")].slice(1);
          return {
            tableBottom: table.getBoundingClientRect().bottom,
            brochureTop: document.querySelector("#brochure")!.getBoundingClientRect().top,
            colors: headers.map((el) => getComputedStyle(el).backgroundColor),
            font: getComputedStyle(table.querySelector("td")!).fontSize,
            overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        assert(layout.tableBottom < layout.brochureTop, "native pricing stays above the brochure");
        assert.equal(new Set(layout.colors).size, 3, "paper finishes have distinct color blocks");
        assert.equal(layout.font, width === 390 ? "20px" : "24px");
        assert.equal(layout.overflow, false, "mobile table cannot widen the page");
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/review-pricing-${theme}-${width}.png`, fullPage: true });
      }
    }
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Notes for reviewers (optional)").fill(notes.replace("$40.29", "$41.00"));
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("cell", { name: "$41.00", exact: true })).toBeVisible();
    assert.deepEqual(errors, []);
    console.log("PASS: actual DesignArtworkBar native pricing above brochure, distinct stocks, desktop/mobile light/dark, no page overflow, existing notes edit/save; mocked data only");
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
