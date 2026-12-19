import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(mobileDir, "..");
const wwwDir = path.join(mobileDir, "www");

const rootFiles = ["index.html", "app.css", "manifest.json"];
const rootDirs = ["js", "brand"];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === ".DS_Store") continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function rewriteWebPathsForCapacitor(html) {
  return html
    .replaceAll('href="/app.css', 'href="./app.css')
    .replaceAll('href="/manifest.json', 'href="./manifest.json')
    .replaceAll('href="/brand/', 'href="./brand/')
    .replaceAll('src="/brand/', 'src="./brand/')
    .replaceAll('href="/apple-touch-icon.png"', 'href="./brand/apple-touch-icon.png"')
    .replaceAll('src="/js/', 'src="./js/');
}

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(wwwDir, { recursive: true });

for (const file of rootFiles) {
  const src = path.join(repoRoot, file);
  const dest = path.join(wwwDir, file);
  if (!fs.existsSync(src)) continue;
  if (file === "index.html") {
    const raw = fs.readFileSync(src, "utf8");
    fs.writeFileSync(dest, rewriteWebPathsForCapacitor(raw), "utf8");
  } else {
    fs.copyFileSync(src, dest);
  }
}

for (const dir of rootDirs) {
  const src = path.join(repoRoot, dir);
  const dest = path.join(wwwDir, dir);
  if (!fs.existsSync(src)) continue;
  copyRecursive(src, dest);
}

console.log(`MastoSky web assets synced to ${wwwDir}`);
