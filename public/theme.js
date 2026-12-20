const root = document.documentElement;
try {
  root.dataset.theme =
    localStorage.theme ||
    (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light");
} catch {}
addEventListener("DOMContentLoaded", () => {
  document.querySelector("#theme").onclick = () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.theme = root.dataset.theme;
    } catch {}
  };
  document.querySelector("#menu").onclick = () =>
    document.querySelector("header nav").classList.toggle("visible");
  const search = document.querySelector("#search");
  if (search)
    search.oninput = () => {
      let q = search.value.toLowerCase().trim(),
        n = 0;
      for (let section of document.querySelectorAll(".category")) {
        let found = 0;
        for (let a of section.querySelectorAll(".card")) {
          a.hidden = !a.textContent.toLowerCase().includes(q);
          if (!a.hidden) found++;
        }
        section.hidden = !found || (!!q && section.id === "featured");
        if (!section.hidden) n += found;
      }
      document.querySelector("#empty").hidden = !!n;
    };
});
