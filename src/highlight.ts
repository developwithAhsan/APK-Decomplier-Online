import Prism from "prismjs";
import "prismjs/components/prism-java";
import "prismjs/components/prism-json";
import "prismjs/components/prism-kotlin";
export function highlight(pre, ext) {
  let language = ext === "kt" ? "kotlin" : ext;
  if (Prism.languages[language]) {
    pre.className = "language-" + language;
    Prism.highlightElement(pre);
  }
}
