const $ = (id) => document.getElementById(id) as any;
const btn = (title, fn) => {
  let b = document.createElement("button");
  b.type = "button";
  b.textContent = title;
  b.onclick = fn;
  return b;
};
const icon = (name: string) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("entry-icon", name + "-icon");
  const shapes: Record<string, string> = {
    folder:
      '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 4 17.5v-8A2 2 0 0 0 3 7.5Z" fill="#F5C542" stroke="#B7791F" stroke-width="1.2"/><path d="M3.8 10h16.8l-1.5 7.2a1.6 1.6 0 0 1-1.6 1.3H5.6a1.6 1.6 0 0 1-1.6-1.8L3.8 10Z" fill="#FFD86B" stroke="#B7791F" stroke-width="1"/>',
    file:
      '<path d="M6 2.8h7l5 5v13.4H6a1.5 1.5 0 0 1-1.5-1.5V4.3A1.5 1.5 0 0 1 6 2.8Z" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-width="1.4"/><path d="M13 2.8v5h5M8 12h7M8 15.5h7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  };
  svg.innerHTML = shapes[name] || shapes.file;
  return svg;
};
const fmt = (n) =>
  n < 1024
    ? n + " B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KB"
      : (n / 1048576).toFixed(2) + " MB";
const status = (msg) => ($("status").textContent = msg);
const tool = $("studio").dataset.tool;
let worker,
  file,
  items = [],
  selected = new Set<string>(),
  open = new Set<string>(),
  folder = "",
  historyPaths = [""],
  historyIndex = 0,
  limit = 150,
  url,
  watch,
  report,
  busy = false,
  view = "";
function clear() {
  if (url) URL.revokeObjectURL(url);
  $("preview").replaceChildren();
  view = "";
  $("copy").hidden = true;
}
function reset() {
  worker?.terminate();
  worker = null;
  report = file = null;
  $("warnings").textContent =
    $("subtitle").textContent =
    $("title").textContent =
      "";
  $("tree").replaceChildren();
  $("crumb").replaceChildren();
  $("compare").value = "";
  $("compare").oninput = null;
  clearTimeout(watch);
  clear();
  items = [];
  selected.clear();
  open.clear();
  folder = "";
  historyPaths = [""];
  historyIndex = 0;
  busy = false;
  $("progress").hidden = true;
  $("file-info").hidden = true;
  $("results").hidden = true;
  $("file").value = "";
  $("cancel").hidden = true;
  status("Ready for a local file");
}
function save(blob, name) {
  const a = document.createElement("a"),
    href = URL.createObjectURL(blob);
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}
function request(data) {
  if (busy) return status("An operation is running. Wait or cancel.");
  busy = true;
  const progress = $("progress");
  progress.hidden = false;
  progress.removeAttribute("value");
  worker.postMessage(data);
  timer();
}
function timer() {
  clearTimeout(watch);
  watch = setTimeout(() => {
    reset();
    status(
      "Stopped after 90 seconds without progress. Try a smaller selection.",
    );
  }, 90000);
}
function showText(s, language = "") {
  view = s;
  $("copy").hidden = false;
  let pre = document.createElement("pre");
  pre.textContent = s;
  $("preview").append(pre);
  if (language && s.length < 24000)
    import("./highlight").then(({ highlight }) => highlight(pre, language));
}
function showReport() {
  clear();
  $("title").textContent = "Processing report";
  let text = JSON.stringify(report, null, 2);
  showText(
    text.length > 262144
      ? text.slice(0, 262144) + "… [download report for full data]"
      : text,
    "json",
  );
}
async function preview(blob, name) {
  clear();
  $("title").textContent = name;
  let ext = name.split(".").pop().toLowerCase();
  let type = /^(jpg|jpeg|png|webp|gif)$/.test(ext)
    ? "img"
    : /^(mp3|ogg|wav|flac|m4a)$/.test(ext)
      ? "audio"
      : /^(mp4|webm)$/.test(ext)
        ? "video"
        : "";
  if (type) {
    let el = document.createElement(type) as any;
    el.controls = true;
    el.src = url = URL.createObjectURL(blob);
    el.alt = name;
    el.onerror = () =>
      status("Media format unsupported. Download the original.");
    $("preview").append(el);
    return;
  }
  const text =
    /^(java|kt|kts|smali|xml|json|html|css|js|txt|csv|properties|conf|config|cfg|ini|md|mf|yaml|yml|pro)$/i.test(
      ext,
    );
  const part = blob.slice(0, text ? 262144 : 4096);
  if (part.size < blob.size)
    status(
      "Preview limited to " + fmt(part.size) + " • download for full content",
    );
  if (text) showText(await part.text(), ext);
  else {
    let b = new Uint8Array(await part.arrayBuffer()),
      lines = [];
    for (let i = 0; i < b.length; i += 16)
      lines.push(
        i.toString(16).padStart(6, "0") +
          "  " +
          Array.from(b.slice(i, i + 16), (x) =>
            x.toString(16).padStart(2, "0"),
          ).join(" "),
      );
    showText(lines.join("\n"));
  }
}
function navigate(path: string, remember = true) {
  if (remember && historyPaths[historyIndex] !== path) {
    historyPaths = historyPaths.slice(0, historyIndex + 1);
    historyPaths.push(path);
    historyIndex = historyPaths.length - 1;
  }
  folder = path;
  render();
}
function travel(delta: number) {
  const next = historyIndex + delta;
  if (next < 0 || next >= historyPaths.length) return;
  historyIndex = next;
  folder = historyPaths[historyIndex];
  render();
}
function render() {
  const tree = $("tree"),
    crumb = $("crumb"),
    q = $("query").value.toLowerCase(),
    ext = $("filter").value.toLowerCase().replace(/^\./, "");
  tree.replaceChildren();
  const back = btn("←", () => travel(-1));
  back.className = "history-button";
  back.title = "Back";
  back.setAttribute("aria-label", "Back");
  back.disabled = historyIndex <= 0;
  const forward = btn("→", () => travel(1));
  forward.className = "history-button";
  forward.title = "Forward";
  forward.setAttribute("aria-label", "Forward");
  forward.disabled = historyIndex >= historyPaths.length - 1;
  crumb.replaceChildren(back, forward);
  const root = btn("Root", () => navigate(""));
  root.className = "crumb-root";
  crumb.append(root);
  let prefix = "";
  for (let s of folder.split("/").filter(Boolean)) {
    prefix += s + "/";
    const path = prefix;
    crumb.append(btn("› " + s, () => navigate(path)));
  }
  const groups = new Map(),
    rows = [];
  let list = items.filter(
    (x) =>
      x.path.startsWith(folder) &&
      x.path.toLowerCase().includes(q) &&
      (!ext || x.path.toLowerCase().endsWith("." + ext)),
  );
  if ($("sort").value === "size") list.sort((a, b) => b.size - a.size);
  else list.sort((a, b) => a.path.localeCompare(b.path));
  for (let item of list) {
    let parts = item.path.slice(folder.length).split("/"),
      p = folder,
      visible = true;
    for (let s of parts.slice(0, -1)) {
      p += s + "/";
      if (!groups.has(p)) {
        groups.set(p, []);
        if (visible) rows.push({ path: p, dir: true });
      }
      groups.get(p).push(item);
      if (!open.has(p) && !q && !ext) visible = false;
    }
    if (visible && parts.at(-1)) rows.push(item);
  }
  for (let { path, dir, size } of rows.slice(0, limit)) {
    const row = document.createElement("div"),
      box = document.createElement("input"),
      name = path.split("/").at(dir ? -2 : -1);
    row.className = dir ? "row is-folder" : "row is-file";
    row.style.paddingLeft =
      Math.min(
        60,
        12 * (path.slice(folder.length).split("/").length - (dir ? 2 : 1)),
      ) + "px";
    box.type = "checkbox";
    box.setAttribute("aria-label", "Select " + path);
    let group = dir ? items.filter((x) => x.path.startsWith(path)) : [{ path }];
    box.checked = group.length > 0 && group.every((x) => selected.has(x.path));
    box.indeterminate = !box.checked && group.some((x) => selected.has(x.path));
    box.onchange = () => {
      for (let x of group)
        box.checked ? selected.add(x.path) : selected.delete(x.path);
      render();
    };
    row.append(box);
    if (dir) {
      const toggle = btn(open.has(path) ? "▾" : "▸", () => {
        open.has(path) ? open.delete(path) : open.add(path);
        render();
      });
      toggle.className = "tree-toggle";
      toggle.title = open.has(path) ? "Collapse folder" : "Expand folder";
      toggle.setAttribute("aria-label", toggle.title + " " + name);
      row.append(toggle);
    } else {
      const spacer = document.createElement("span");
      spacer.className = "tree-spacer";
      row.append(spacer);
    }
    row.append(icon(dir ? "folder" : "file"));
    let b = btn(name, () => {
      if (dir) navigate(path);
      else request({ action: "get", path, preview: true });
    });
    b.className = "filename";
    b.title = path;
    row.append(b);
    let small = document.createElement("small");
    small.className = "entry-meta";
    small.textContent = dir ? group.length + " files" : fmt(size);
    row.append(small);
    row.append(
      btn(dir ? "ZIP" : "↓", () =>
        dir
          ? pack(items.filter((x) => x.path.startsWith(path)))
          : request({ action: "get", path }),
      ),
    );
    tree.append(row);
  }
  if (rows.length > limit)
    tree.append(
      btn("Show more", () => {
        limit += 150;
        render();
      }),
    );
  if (!rows.length) tree.textContent = "No matching entries";
  $("selected").textContent = "ZIP selected (" + selected.size + ")";
  $("selected").disabled = !selected.size;
}
function pack(list, handle = null, folder = false) {
  request({ action: "export", paths: list.map((x) => x.path), handle, folder });
}
function run(f) {
  reset();
  file = f;
  if (!f) return;
  $("file-info").hidden = false;
  $("file-info").textContent =
    f.name + " • " + fmt(f.size) + " • ready for local processing";
  if (!window.Worker || !crypto.subtle || !window.TransformStream)
    return status("Use a recent browser over HTTPS with workers and streams.");
  if (f.size > 1073741824) return status("File exceeds 1 GiB");
  let credentials = null;
  if ($("key") && ($("key").files.length || $("cert").files.length)) {
    credentials = [$("key").files[0], $("cert").files[0]];
    if (credentials.some((c) => !c || c.size > 65536))
      return status("Choose both DER files, up to 64 KiB each.");
    $("key").value = $("cert").value = "";
  }
  worker = new Worker("/runtime/engine.js", { type: "module" });
  $("cancel").hidden = false;
  status("Opening " + f.name + " • " + fmt(f.size));
  $("progress").hidden = false;
  $("progress").removeAttribute("value");
  worker.onerror = (e) => {
    reset();
    status("Worker failed. " + e.message);
  };
  worker.onmessage = ({ data: d }) => {
    if (d.message) {
      timer();
      const progressMessage = d.message;
      const bar = $("progress") as HTMLProgressElement;
      const match = progressMessage.match(/•\s*([\d,]+)\s*\/\s*([\d,]+)\s*bytes/i);
      if (match) {
        const current = Number(match[1].replaceAll(",", ""));
        const total = Number(match[2].replaceAll(",", ""));
        if (total > 0) {
          bar.max = 100;
          bar.value = Math.min(100, (current / total) * 100);
        } else bar.removeAttribute("value");
      } else bar.removeAttribute("value");
      return status(progressMessage);
    }
    clearTimeout(watch);
    busy = false;
    $("progress").hidden = true;
    if (d.error) {
      if ($("results").hidden) reset();
      return status("Error • " + d.error);
    }
    if (d.list) {
      items = d.list;
      report = d.report;
      historyPaths = [""];
      historyIndex = 0;
      folder = "";
      $("results").hidden = false;
      $("explorer").hidden = !items.length;
      $("subtitle").textContent = f.name + " • " + items.length + " outputs";
      $("explorer-hint").textContent =
        "Browse folders, preview individual files, or export selected items. " +
        items.length + " outputs are ready.";
      $("file-info").hidden = false;
      $("file-info").textContent =
        f.name + " • " + fmt(f.size) + " • processed locally on this device";
      $("warnings").textContent = report.warnings.join("\n");
      $("query").value = $("filter").value = "";
      limit = 150;
      render();
      showReport();
      let hashes = report.details[0]?.hashes;
      $("compare").hidden = !hashes;
      if (hashes) {
        $("compare").oninput = () =>
          status(
            Object.keys(hashes).find(
              (k) => hashes[k] === $("compare").value.trim().toLowerCase(),
            ) || "No matching hash",
          );
      }
      status(
        report.warnings.length
          ? "Review warnings below"
          : "Ready • processed locally",
      );
    } else {
      status("Ready");
      if (d.blob) d.preview ? preview(d.blob, d.name) : save(d.blob, d.name);
    }
  };
  request({ file: f, tool, recurse: $("recursive")?.checked, credentials });
}
$("file").onchange = (e) => run(e.target.files[0]);
$("drop").ondragover = (e) => {
  e.preventDefault();
  $("drop").classList.add("dragging");
};
$("drop").ondragleave = (e) => {
  if (!$("drop").contains(e.relatedTarget)) $("drop").classList.remove("dragging");
};
$("drop").ondrop = (e) => {
  e.preventDefault();
  $("drop").classList.remove("dragging");
  run(e.dataTransfer.files[0]);
};
$("cancel").onclick = reset;
$("original").onclick = () => save(file, file.name);
$("report").onclick = () =>
  save(new Blob([JSON.stringify(report, null, 2)]), "report.json");
$("back").onclick = showReport;
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(view);
    status("Copied preview");
  } catch {
    status("Select the text to copy manually");
  }
};
$("all").onclick = () => pack(items);
$("selected").onclick = () => pack(items.filter((x) => selected.has(x.path)));
$("expand").onclick = () => {
  for (let { path } of items) {
    let p = "";
    for (let s of path.split("/").slice(0, -1)) open.add((p += s + "/"));
  }
  render();
};
$("collapse").onclick = () => {
  open.clear();
  historyPaths = [""];
  historyIndex = 0;
  folder = "";
  $("query").value = $("filter").value = "";
  render();
};
for (let k of ["query", "filter", "sort"])
  $(k).oninput = () => {
    limit = 150;
    render();
  };
for (let k of ["disk", "directory"]) {
  let directory = k === "directory",
    fn = directory ? "showDirectoryPicker" : "showSaveFilePicker";
  $(k).hidden = !window[fn];
  $(k).onclick = async () => {
    try {
      pack(
        items,
        await window[fn](
          directory ? { mode: "readwrite" } : { suggestedName: "export.zip" },
        ),
        directory,
      );
    } catch (e) {
      status(e.message);
    }
  };
}
