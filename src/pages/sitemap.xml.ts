import { tools, site } from "../catalog";
import { docs, articles } from "../docs";
export function GET() {
  return new Response(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      [
        "",
        ...tools.filter((t) => !t.offline).map((t) => t.id),
        ...Object.keys(docs),
        "blog",
        ...articles.map((a) => "blog/" + a.slug),
      ]
        .map(
          (p) =>
            "<url><loc>" + site + "/" + (p ? p + "/" : "") + "</loc></url>",
        )
        .join("") +
      "</urlset>",
  );
}
