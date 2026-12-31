// Вкладає веб-збірку гри в сам Worker: окреме сховище для ~10 МБ не потрібне.
// Запускається сам перед wrangler dev і wrangler deploy.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

const here = import.meta.dirname;
const from = join(here, "../build/web");
const to = join(here, "files");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png" };

mkdirSync(to, { recursive: true });
const names = readdirSync(from).filter((n) => !n.startsWith(".")).sort();
if (!names.includes("index.html")) throw new Error("Немає веб-збірки: спершу tools/build_web.sh");
const imports = [], rows = [];
names.forEach((name, i) => {
	copyFileSync(join(from, name), join(to, name + ".bin"));
	const tag = createHash("sha256").update(readFileSync(join(from, name))).digest("hex").slice(0, 16);
	imports.push(`import f${i} from "./${name}.bin";`);
	rows.push(`\t${JSON.stringify("/" + name)}: { body: f${i}, type: ${JSON.stringify(TYPES[extname(name)] ?? "application/octet-stream")}, etag: '"${tag}"' },`);
});
writeFileSync(join(to, "index.js"), `${imports.join("\n")}\nexport default {\n${rows.join("\n")}\n};\n`);
