import { build } from "esbuild";
import fs from "node:fs";
const outdir = "public/runtime";
fs.rmSync(outdir, { recursive: true, force: true });
const { metafile } = await build({
  entryPoints: ["src/engine.ts", "src/ui.ts"],
  bundle: true,
  format: "esm",
  splitting: true,
  outdir,
  metafile: true,
  minify: true,
  target: "es2022",
  legalComments: "inline",
});
const packages = new Set(["astro", "esbuild", "@run-slicer/vf"]);
for (const file of Object.keys(metafile.inputs)) {
  const m = file.match(/^(.*node_modules\/)((?:@[^/]+\/)?[^/]+)/);
  if (m) packages.add(m[1].slice(13) + m[2]);
}
let text =
  "Modified static parsers and disassembler from androguard-js 0.1.1 • https://github.com/SQU4NCH/androguard-js • MIT\n" +
  fs.readFileSync("src/vendor/LICENSE");
for (const name of packages) {
  const dir = "node_modules/" + name + "/",
    p = JSON.parse(fs.readFileSync(dir + "package.json"));
  text +=
    "\n\n" +
    p.name +
    " " +
    p.version +
    " • " +
    p.license +
    " • https://www.npmjs.com/package/" +
    p.name +
    "\n";
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => /^(license|notice|copyright)/i.test(f)))
    text += fs.readFileSync(dir + file) + "\n";
}
fs.writeFileSync(outdir + "/licenses.txt", text);
fs.copyFileSync(
  "node_modules/@run-slicer/vf/vf.runtime.js",
  outdir + "/vf.runtime.js",
);
