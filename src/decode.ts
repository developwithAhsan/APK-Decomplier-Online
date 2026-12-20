import { parseDEX } from "./vendor/dex/parser";
import { parse } from "./vendor/axml";
import { parse as resources } from "./vendor/arsc";
import { decompileClass } from "./vendor/decompiler";
import { disassembleToString } from "./vendor/disassembler";
import { accessFlagsToString } from "./vendor/utils";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
export function xml(bytes) {
  const { root, namespaces } = parse(bytes);
  if (!root) throw Error("Missing binary XML root");
  const tags = [];
  function write(n, p = "") {
    if (!n.name) return p + esc(n.text);
    tags.push(n);
    const attrs = { ...n.attrs };
    if (!p)
      for (let [uri, k] of Object.entries(namespaces))
        attrs[k ? "xmlns:" + k : "xmlns"] = uri;
    return (
      p +
      "<" +
      n.name +
      Object.entries(attrs)
        .map(([k, v]) => " " + k + '="' + esc(v) + '"')
        .join("") +
      (n.children.length
        ? ">\n" +
          n.children.map((c) => write(c, p + "  ")).join("\n") +
          "\n" +
          p +
          "</" +
          n.name +
          ">"
        : "/>")
    );
  }
  return { text: write(root), tags };
}
export { resources };
export function dex(bytes, source, put) {
  if (
    bytes.length < 112 ||
    !/^dex\n0(35|37|38|39|40)\x00/.test(bytes.toString("latin1", 0, 8)) ||
    bytes.readUInt32LE(32) !== bytes.length ||
    bytes.readUInt32LE(36) !== 112 ||
    bytes.readUInt32LE(40) !== 0x12345678
  )
    throw Error("Invalid or unsupported DEX header");
  const d = parseDEX(bytes);
  for (let k of ["header", "types", "methods", "fields", "strings"])
    put(k + ".json", JSON.stringify(d[k], null, 2));
  put("classes.txt", d.classes.map((c) => c.type).join("\n"));
  if (!source) return;
  for (let c of d.classes) {
    let path = c.type.slice(1, -1);
    put(
      "pseudo/" + path + ".java",
      "// Approximate pseudo-Java only. Check branch targets and registers.\n" +
        decompileClass(c, d),
    );
    const data = c.classData;
    let lines = [
      "# Partial Smali listing • not for assembly",
      ".class " + accessFlagsToString(c.accessFlags) + " " + c.type,
      ".super " + c.superclass,
    ];
    if (data)
      for (let { code, method: m, accessFlags: f } of [
        ...data.directMethods,
        ...data.virtualMethods,
      ]) {
        lines.push(
          ".method " +
            accessFlagsToString(f) +
            " " +
            m.name +
            "(" +
            m.proto.parameters.join("") +
            ")" +
            m.proto.returnType,
        );
        if (code)
          lines.push(
            ".registers " + code.registersSize,
            disassembleToString(code, d),
          );
        lines.push(".end method");
      }
    put("listing/" + path + ".smali", lines.join("\n"));
  }
}
export async function java(entries, read, put) {
  const classes = new Map();
  let total = 0;
  for (let e of entries) {
    if ((total += e.uncompressedSize) > 16777216 || classes.size >= 1000)
      throw Error(
        "Class analysis limited to 16 MiB / 1,000 classes per archive",
      );
    let b = await read(e);
    if (b.readUInt32BE() !== 0xcafebabe || b.readUInt16BE(6) > 69)
      throw Error("Invalid class or newer than Java 25");
    classes.set(e.filename.slice(0, -6), b);
  }
  const url = "/runtime/vf.runtime.js";
  const { decompile } = await import(url);
  const result = await decompile([...classes.keys()], {
    source: async (n) => classes.get(n) ?? null,
  });
  if (!Object.keys(result).length)
    throw Error("No Java output from Vineflower");
  for (let [name, code] of Object.entries(result))
    put("java/" + name + ".java", code);
}
