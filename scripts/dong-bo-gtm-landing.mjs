// Chép đoạn tải GTM trễ (src/lib/gtm.ts) vào các landing tĩnh public/<slug>/index.html.
// Chạy: node scripts/dong-bo-gtm-landing.mjs
import { readFileSync, writeFileSync, globSync } from "node:fs";
import { GTM_SCRIPT } from "../src/lib/gtm.ts";

const TAG = `<script id="gtm">${GTM_SCRIPT}</script>`;
const CU = /<script(?: id="gtm")?>\(function\(w,d,(?:s,l,i|id)\)\{[\s\S]*?'GTM-W9TVBQKV'\);<\/script>/;
for (const f of globSync("public/*/index.html")) {
  const html = readFileSync(f, "utf8");
  if (!html.includes("GTM-W9TVBQKV")) continue;
  if (!CU.test(html)) throw new Error(`Không thấy đoạn GTM trong ${f}`);
  writeFileSync(f, html.replace(CU, () => TAG));
  console.log("ok", f);
}
