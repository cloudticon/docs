import type { APIRoute } from "astro";
import { getCollection } from "astro:content";

// A list of the documentation pages for language models (https://llmstxt.org).
// It is generated from the content collection, so a new page appears by itself.

/** Section titles by directory; a directory without one gets its own name. */
const sections: Record<string, string> = {
  home: "Getting Started",
  ct: "CT CLI",
  "ct-dev": "CT Dev",
  patterns: "Patterns",
  "ct-vscode": "Visual Studio Code",
  comparisons: "Comparisons",
  "ct-operator": "CT Operator",
  manifesto: "Manifesto",
};

const summary =
  "ct is a CLI that renders Kubernetes packages written in TypeScript (main.ct), validates every object against the Kubernetes API at render time and applies it with server-side apply. These pages document the CLI, the resource factories and the development mode.";

/** Pages that only point to a new address. */
const moved = /^:::note\n.*\b(?:has moved|has been moved)\b/m;

export const GET: APIRoute = async ({ site }) => {
  const pages = (await getCollection("docs"))
    .map((page) => ({ ...page, id: page.id.replace(/\.mdx?$/, "") }))
    .filter(({ id, body, data }) => id !== "index" && !data.draft && !moved.test(body ?? ""))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

  const order = Object.keys(sections);
  const directories = [...new Set([...order, ...pages.map(({ id }) => id.split("/")[0])])];

  const blocks = directories.flatMap((directory) => {
    const links = pages
      .filter(({ id }) => id.split("/")[0] === directory)
      .map(({ id, data }) => {
        const link = `- [${data.title}](${new URL(`/${id}/`, site)})`;
        return data.description ? `${link}: ${data.description}` : link;
      });
    return links.length > 0 ? [`## ${sections[directory] ?? directory}\n\n${links.join("\n")}`] : [];
  });

  return new Response(`${["# Cloudticon", `> ${summary}`, ...blocks].join("\n\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
