import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { chromium, expect } from "@playwright/test";

const origin = "https://design-notes.test";
const notes = `### Glossy printing - CAD

| Quantity | Glossy total |
| --- | ---: |
| 25 | **$40.29** |
| 100 | **$109.19** |
| 250 | **$197.59** |
| 500 | **$272.99** |
| 1,000 | **$382.19** |

[VistaPrint Canada](https://www.vistaprint.ca/marketing-materials/brochures/tri-fold). CAD; tax and delivery extra.`;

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
          const cells = [...table.querySelectorAll("th, td")];
          const quantity = table.querySelector("td")!;
          const price = table.querySelector("td strong")!;
          return {
            tableBottom: table.getBoundingClientRect().bottom,
            brochureTop: document.querySelector("#brochure")!.getBoundingClientRect().top,
            tableWidth: table.getBoundingClientRect().width,
            tableHeight: table.getBoundingClientRect().height,
            cellBackgrounds: cells.map((el) => getComputedStyle(el).backgroundColor),
            font: getComputedStyle(quantity).fontSize,
            quantityWeight: Number(getComputedStyle(quantity).fontWeight),
            priceWeight: Number(getComputedStyle(price).fontWeight),
            columns: table.querySelectorAll("th").length,
            quantities: [...table.querySelectorAll("tbody tr td:first-child")].map(el => el.getBoundingClientRect().left),
            totals: [...table.querySelectorAll("tbody tr td:last-child")].map(el => el.getBoundingClientRect().right),
            overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        assert(layout.tableBottom < layout.brochureTop, "native pricing stays above the brochure");
        assert.equal(layout.columns, 2);
        assert(layout.tableWidth <= 320, "pricing does not stretch across the review");
        assert(layout.tableHeight < 210, "five quantities fit in a compact table");
        assert(layout.cellBackgrounds.every(color => color === "rgba(0, 0, 0, 0)"), "no colored cell blocks");
        assert.equal(layout.font, "14px");
        assert(layout.priceWeight > layout.quantityWeight, "prices alone are emphasized");
        assert.equal(new Set(layout.quantities).size, 1, "quantities align left");
        assert.equal(new Set(layout.totals).size, 1, "totals align right");
        assert.equal(layout.overflow, false, "mobile table cannot widen the page");
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/review-pricing-${theme}-${width}.png`, fullPage: true });
      }
    }
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.getByLabel("Notes for reviewers (optional)").fill(notes.replace("$40.29", "$41.00"));
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("cell", { name: "$41.00", exact: true })).toBeVisible();
    assert.deepEqual(errors, []);
    console.log("PASS: compact two-column pricing above brochure, aligned quantities/totals, only prices emphasized, no color blocks, desktop/mobile light/dark, existing notes edit/save; mocked data only");
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
