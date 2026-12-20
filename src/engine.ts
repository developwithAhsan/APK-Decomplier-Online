import {
  BlobReader,
  ZipReader,
  ZipWriter,
  BlobWriter,
  configure,
} from "@zip.js/zip.js";
import { Buffer as B } from "buffer";
configure({ useWebWorkers: false, maxWorkers: 2, chunkSize: 262144 });
const M = 1048576,
  cap = ((navigator.deviceMemory || 4) <= 2 ? 32 : 128) * M;
const files = new Map(),
  warnings = [],
  details = [];
let expanded = 0,
  count = 0,
  generated = 0,
  nested = 0,
  mode,
  source,
  recurse,
  credentials;
const status = (message) => postMessage({ message });
function guard(ok, why) {
  if (!ok) throw Error(why);
}
const bytes = async (f) => B.from(await f.arrayBuffer());
function safe(path) {
  const segments = path.replace(/\/$/, "").split("/");
  guard(
    path.length <= 1024 &&
      segments.length <= 48 &&
      segments.every(
        (p) =>
          p &&
          p !== "." &&
          p !== ".." &&
          !/[\x00-\x1f\\:*?"<>|\u202a-\u202e]/.test(p) &&
          !/[. ]$/.test(p) &&
          !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(p),
      ),
    "Unsafe or unsupported path: " + path.slice(0, 120),
  );
}
function add(path, value) {
  safe(path);
  guard(
    !files.has(path) && files.size < 60000,
    "Duplicate output or too many paths: " + path,
  );
  if (typeof value === "string") {
    value = new Blob([value], { type: "text/plain" });
    guard(
      (generated += value.size) <= cap,
      "Generated data exceeds device budget. Try extraction.",
    );
  }
  files.set(path, value);
}
const size = (e) => e.size ?? e.uncompressedSize;
async function stream(e, out, progress) {
  if (e instanceof Blob) return e.stream().pipeTo(out);
  let written = 0;
  const limit = new TransformStream({
    transform(c, ctl) {
      written += c.length;
      guard(written <= e.uncompressedSize, "Entry exceeded declared size");
      ctl.enqueue(c);
      progress?.(written);
    },
  });
  await Promise.all([
    limit.readable.pipeTo(out),
    e.getData(limit.writable, { checkSignature: true }),
  ]);
  guard(written === e.uncompressedSize, "Incorrect entry size");
}
async function blob(e, limit = cap) {
  guard(
    size(e) <= limit,
    "File exceeds memory budget. Use direct disk export.",
  );
  if (e instanceof Blob) return e;
  const chunks = [];
  await stream(
    e,
    new WritableStream({
      write(c) {
        chunks.push(c);
      },
    }),
  );
  return new Blob(chunks);
}
async function read(e) {
  return bytes(await blob(e, 32 * M));
}
async function directory(file) {
  guard(
    file.size >= 22 && file.size <= 1024 * M,
    "File size must be between 22 bytes and 1 GiB",
  );
  let tail = await bytes(file.slice(-65557));
  for (let i = tail.length - 22; i >= 0; i--)
    if (
      tail.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + tail.readUInt16LE(i + 20) === tail.length
    ) {
      let end = tail.subarray(i);
      guard(
        end.readUInt32LE(12) <= 16 * M &&
          end.readUInt16LE(10) <= 30000 &&
          end.readUInt32LE(4) === 0 &&
          end.readUInt32LE(12) + end.readUInt32LE(16) ===
            file.size - end.length,
        "Unsupported, oversized or multi-volume ZIP directory",
      );
      return end;
    }
  throw Error(
    "Missing ZIP directory. Encrypted containers and damaged packages are unsupported.",
  );
}
async function index(file, format) {
  const end = await directory(file);
  guard(
    (await bytes(file.slice(0, 4))).readUInt32LE() === 0x04034b50,
    "Empty or invalid ZIP signature",
  );
  const z = new ZipReader(new BlobReader(file)),
    entries = [],
    names = new Set();
  for await (const e of z.getEntriesGenerator()) {
    const p = e.filename,
      key = p.normalize("NFC").replace(/\/$/, "");
    safe(p);
    guard(!names.has(key), "Duplicate archive entry: " + p);
    names.add(key);
    guard(
      (!e.directory || !e.uncompressedSize) &&
        !e.encrypted &&
        [0, 8].includes(e.compressionMethod) &&
        ((e.externalFileAttributes >>> 16) & 61440) !== 40960,
      "Encrypted, linked or unsupported entry: " + p,
    );
    guard(
      ++count <= 30000 &&
        (expanded += e.uncompressedSize) <= 2 * 1024 * M &&
        e.uncompressedSize <= Math.max(M, 250 * e.compressedSize),
      "Archive expansion or item limit exceeded",
    );
    entries.push(e);
  }
  guard(
    entries.length === end.readUInt16LE(10) &&
      entries.some((e) => !e.directory),
    "Empty or inconsistent archive",
  );
  let has = (re) => entries.some((e) => !e.directory && re.test(e.filename));
  const actual =
    has(/^BundleConfig\.pb$/) && has(/^base\/manifest\/AndroidManifest.xml$/)
      ? "aab"
      : has(/^AndroidManifest.xml$/)
        ? has(/^classes\.jar$|^R\.txt$|^public\.txt$|^jni\//)
          ? "aar"
          : "apk"
        : has(/\.apk$/i)
          ? has(/^toc.pb$/)
            ? "apks"
            : has(/^info.json$/)
              ? "apkm"
              : has(/^manifest.json$|\.obb$/i)
                ? "xapk"
                : "container"
          : has(/\.class$|^META-INF\/MANIFEST.MF$/i)
            ? "jar"
            : "unknown";
  guard(
    actual === format ||
      (actual === "container" && ["apkm", "apks", "xapk"].includes(format)),
    "Structure does not match ." + format + " (detected " + actual + ")",
  );
  return { entries, end };
}
async function hashes(file) {
  const h = await import("hash-wasm");
  const list = await Promise.all([
    h.createSHA256(),
    h.createSHA384(),
    h.createSHA512(),
    h.createSHA1(),
    h.createMD5(),
  ]);
  for (let i = 0; i < file.size; i += M) {
    let b = await bytes(file.slice(i, i + M));
    list.forEach((x) => x.update(b));
    status("Hashing " + (i + b.length) + " / " + file.size + " bytes");
  }
  return Object.fromEntries(
    ["SHA-256", "SHA-384", "SHA-512", "SHA-1 (legacy)", "MD5 (legacy)"].map(
      (k, i) => [k, list[i].digest()],
    ),
  );
}
const sensitive = {
  CAMERA: "Capture photos and video",
  RECORD_AUDIO: "Use microphone",
  ACCESS_FINE_LOCATION: "Precise location",
  ACCESS_COARSE_LOCATION: "Approximate location",
  READ_CONTACTS: "Read address book",
  READ_SMS: "Read messages",
  CALL_PHONE: "Place calls",
  READ_CALENDAR: "Read calendar",
  POST_NOTIFICATIONS: "Send notifications on recent Android",
  READ_MEDIA_IMAGES: "Read shared images",
};
function permission(name) {
  const key = name?.split(".").pop();
  return {
    name,
    ...(name?.startsWith("android.permission.") && Object.hasOwn(sensitive, key)
      ? { category: "Sensitive", level: "dangerous", use: sensitive[key] }
      : name === "android.permission.INTERNET"
        ? { level: "normal", use: "Open network sockets" }
        : { level: "Unclassified • check target Android release" }),
  };
}
async function analyze(file, format, prefix = "", depth = 0) {
  const out = (p, x) => add(prefix + "Analysis/" + p, x);
  const note = (path, e) => warnings.push(path + " • " + e.message);
  if (format === "dex") {
    guard(file.size <= 32 * M, "DEX parsing limited to 32 MiB");
    const { dex } = await import("./decode");
    dex(await bytes(file), source, out);
    add("Original/input.dex", file);
    return;
  }
  status("Reading " + format.toUpperCase() + " directory");
  const { entries, end } = await index(file, format);
  const paths = entries.map((e) => e.filename);
  const meta: any = {
    archive: prefix || format,
    bytes: file.size,
    entries: entries.length,
    dex: paths.filter((p) => /\.dex$/i.test(p)),
    architectures: [
      ...new Set(
        paths
          .filter((p) => /^lib\/[^/]+\/.*\.so$/.test(p))
          .map((p) => p.split("/")[1]),
      ),
    ],
  };
  details.push(meta);
  if (mode === "hash-generator") {
    meta.hashes = await hashes(file);
    return;
  }
  if (mode === "size-analyzer") {
    let total = entries.reduce((a, e) => a + e.compressedSize, 0),
      folders = new Map();
    meta.compressedPayload = total;
    meta.files = entries
      .filter((e) => !e.directory)
      .sort((a, b) => b.compressedSize - a.compressedSize)
      .map((e) => {
        let folder = e.filename.split("/").slice(0, -1).join("/") || "/";
        folders.set(folder, (folders.get(folder) || 0) + e.compressedSize);
        return {
          path: e.filename,
          compressed: e.compressedSize,
          expanded: e.uncompressedSize,
          percent: +((100 * e.compressedSize) / (total || 1)).toFixed(3),
        };
      });
    meta.folders = Object.fromEntries([...folders].sort((a, b) => b[1] - a[1]));
    meta.review =
      "Check " +
      meta.files[0].path +
      " first. Compare ABI variants before removing any library.";
    return;
  }
  if (
    [
      "signer",
      "signature-verifier",
      "certificate-viewer",
      "information-viewer",
    ].includes(mode) ||
    (source && format === "apk")
  ) {
    try {
      if (mode === "signer") {
        guard(
          !paths.some((p) => /^META-INF\/.*\.(RSA|DSA|EC|SF)$/i.test(p)),
          "Existing signature detected.",
        );
        const { xml } = await import("./decode");
        guard(
          xml(
            await read(
              entries.find((e) => e.filename === "AndroidManifest.xml"),
            ),
          ).tags[0].name === "manifest",
          "Invalid Android manifest",
        );
      }
      meta.signing = await (
        await import("./sign")
      ).signing(file, end, mode, credentials, out, status);
    } catch (e) {
      if (["signer", "signature-verifier", "certificate-viewer"].includes(mode))
        throw e;
      note("Certificates", e);
    }
    if (["signer", "signature-verifier", "certificate-viewer"].includes(mode))
      return;
  }
  const all = source || mode === "extractor";
  let iconPaths = new Set(),
    table;
  if (
    source ||
    [
      "resources-extractor",
      "icon-extractor",
      "information-viewer",
      "manifest-viewer",
      "permission-analyzer",
    ].includes(mode)
  ) {
    const { xml, resources } = await import("./decode");
    const ar = entries.find((e) => e.filename === "resources.arsc");
    if (ar && mode !== "permission-analyzer" && mode !== "manifest-viewer")
      try {
        table = resources(await read(ar));
        if (source || mode === "resources-extractor")
          out("resources.json", JSON.stringify(table, null, 2));
      } catch (e) {
        note("Resource table", e);
      }
    function values(id) {
      let a = [];
      for (let pkg of table?.packages || [])
        for (let configs of Object.values(pkg.resources) as any[])
          for (let c of configs) {
            let v = c.entries[String(id).slice(1)]?.value;
            if (typeof v === "string") a.push(v);
          }
      return a;
    }
    if (format === "aab") {
      meta.modules = [
        ...new Set(
          paths
            .filter((p) => p.includes("/manifest/"))
            .map((p) => p.split("/")[0]),
        ),
      ];
      warnings.push(
        "Bundle protobuf resources remain in their original format.",
      );
    }
    for (let e of entries) {
      const p = e.filename;
      if (
        format === "aab" ||
        !(
          ((source || mode === "resources-extractor") && p.endsWith(".xml")) ||
          p === "AndroidManifest.xml"
        )
      )
        continue;
      try {
        const b = await read(e);
        if (b[0] !== 3 && (p !== "AndroidManifest.xml" || format === "aar"))
          continue;
        const { tags, text } = xml(b);
        if (mode !== "permission-analyzer") out("xml/" + p, text);
        if (p === "AndroidManifest.xml") {
          guard(tags[0].name === "manifest", "Missing manifest root");
          const app = tags.find((t) => t.name === "application")?.attrs || {};
          Object.assign(meta, {
            manifest: tags[0].attrs,
            application: app,
            labels: values(app["android:label"]),
            sdk: tags.find((t) => t.name === "uses-sdk")?.attrs,
            components: tags
              .filter((t) =>
                /^(activity|activity-alias|service|receiver|provider)$/.test(
                  t.name,
                ),
              )
              .map((t) => ({ kind: t.name, ...t.attrs })),
            permissions: tags
              .filter((t) => t.name.startsWith("uses-permission"))
              .map((t) => permission(t.attrs["android:name"])),
          });
          for (let key of ["android:icon", "android:roundIcon"])
            for (let v of values(app[key])) iconPaths.add(v);
        }
      } catch (err) {
        if (
          p === "AndroidManifest.xml" &&
          !source &&
          mode !== "resources-extractor"
        )
          throw err;
        note(p, err);
      }
    }
    if (mode === "icon-extractor") {
      for (let p of [...iconPaths] as string[])
        if (p.endsWith(".xml"))
          try {
            let data = xml(await read(entries.find((e) => e.filename === p)));
            out("adaptive/" + p, data.text);
            for (let t of data.tags)
              for (let v of values(t.attrs["android:drawable"]))
                iconPaths.add(v);
          } catch (e) {
            note(p, e);
          }
      meta.iconFiles = [...iconPaths];
      guard(
        iconPaths.size,
        "No icon path resolved from manifest and resource table. Try Resources Extractor.",
      );
    }
  }
  if (mode === "native-library-extractor") meta.libraries = [];
  for (let e of entries) {
    let p = e.filename;
    if (
      all ||
      (mode === "assets-extractor" && /^assets\//.test(p)) ||
      (mode === "resources-extractor" && /^(res\/|resources.arsc$)/.test(p)) ||
      (mode === "icon-extractor" && iconPaths.has(p)) ||
      (mode === "native-library-extractor" && /^lib\/[^/]+\/[^/]+\.so$/.test(p))
    )
      add(prefix + (source || recurse ? "Original/" : "") + p, e);
    if (e.directory) continue;
    if (mode === "native-library-extractor" && files.has(p))
      try {
        let b = await blob(e),
          h = await bytes(b.slice(0, 64));
        guard(h.readUInt32BE() === 0x7f454c46, "No ELF signature");
        meta.libraries.push({
          path: p,
          bits: h[4] === 2 ? 64 : 32,
          machine: h[5] === 1 ? h.readUInt16LE(18) : h.readUInt16BE(18),
        });
      } catch (err) {
        note(p, err);
      }
    if (source && /\.dex$/i.test(p))
      try {
        status("Decoding " + p);
        (await import("./decode")).dex(await read(e), true, (n, v) =>
          out(p + "/" + n, v),
        );
      } catch (err) {
        note(p, err);
      }
    if ((source || recurse) && /\.(apk|jar|aar)$/i.test(p)) {
      guard(
        depth < 3 && (nested += size(e)) <= cap,
        "Nested package budget exceeded. Extract the outer archive first.",
      );
      await analyze(
        await blob(e),
        p.split(".").pop().toLowerCase(),
        prefix + "Nested/" + p + "/",
        depth + 1,
      );
    }
  }
  if (source && paths.some((p) => p.endsWith(".class")))
    try {
      status("Reconstructing Java • Vineflower");
      await (
        await import("./decode")
      ).java(
        entries.filter((e) => e.filename.endsWith(".class")),
        read,
        out,
      );
    } catch (err) {
      note("Java", err);
    }
}
async function exportFiles(paths, handle, folder) {
  const total = paths.reduce((a, p) => a + size(files.get(p)), 0);
  guard(
    handle || total <= cap,
    "Choose Save ZIP to disk for larger exports or select fewer files",
  );
  if (folder)
    guard(
      !(await handle.values().next()).value,
      "Choose an empty directory to avoid overwriting files",
    );
  const target = folder
    ? null
    : handle
      ? await handle.createWritable()
      : new BlobWriter();
  const writer = folder ? null : new ZipWriter(target, { level: 0 });
  let done = 0,
    i = 0,
    last = 0;
  for (let p of paths) {
    let e = files.get(p);
    const progress = (n = 0) => {
      if (!n || Date.now() - last > 120) {
        status(
          "Exporting " +
            i +
            " / " +
            paths.length +
            " • " +
            (done + n) +
            " / " +
            total +
            " bytes",
        );
        last = Date.now();
      }
    };
    progress();
    if (folder) {
      let parts = p.split("/"),
        name = parts.pop(),
        dir = handle;
      for (let segment of parts)
        dir = await dir.getDirectoryHandle(segment, { create: true });
      if (name) {
        try {
          await dir.getFileHandle(name);
          throw Error("File already exists: " + name);
        } catch (err) {
          if (err.name !== "NotFoundError") throw err;
        }
        await stream(
          e,
          await (
            await dir.getFileHandle(name, { create: true })
          ).createWritable(),
          progress,
        );
      }
    } else if (e.directory) await writer.add(p, undefined, { directory: true });
    else {
      const pipe = new TransformStream();
      await Promise.all([
        writer.add(p, pipe.readable),
        stream(e, pipe.writable, progress),
      ]);
    }
    i++;
    done += size(e);
  }
  status("Finalizing " + i + " / " + paths.length + " • " + done + " bytes");
  let result = await writer?.close();
  postMessage({
    saved: true,
    blob: handle ? null : result,
    name: "export.zip",
  });
}
onmessage = async ({ data: d }) => {
  try {
    if (d.action === "export")
      return await exportFiles(d.paths, d.handle, d.folder);
    if (d.action === "get") {
      let e = files.get(d.path);
      postMessage({
        blob: await blob(e, d.preview ? 16 * M : cap),
        name: d.path.split("/").pop(),
        preview: d.preview,
      });
      return;
    }
    const { file, tool } = d;
    globalThis.steps = 4000000;
    mode =
      tool.endsWith("-decompiler") || tool === "decompiler"
        ? "decompiler"
        : tool === "extractor" ||
            /^(apk|aar|jar|dex|aab|xapk|apkm|apks)-extractor$/.test(tool)
          ? "extractor"
          : tool.slice(4);
    source = mode === "decompiler";
    recurse = d.recurse;
    credentials = d.credentials;
    const format = file.name.split(".").pop().toLowerCase();
    guard(
      ["apk", "dex", "jar", "aar", "apks", "apkm", "xapk", "aab"].includes(
        format,
      ) &&
        (!tool.includes("-") || tool.startsWith(format + "-")),
      "Wrong file extension for this tool",
    );
    await analyze(file, format);
    credentials = null;
    if (!files.size && mode.endsWith("extractor"))
      warnings.push("No matching files found.");
    postMessage({
      list: [...files].map(([path, e]) => ({ path, size: size(e) })),
      report: {
        input: file.name,
        bytes: file.size,
        details,
        warnings,
        outputs: files.size,
      },
    });
  } catch (e) {
    postMessage({ error: e.message || String(e) });
  }
};
