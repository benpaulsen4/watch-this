import fs from "node:fs";
import path from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Markdown } from "@/components/help/Markdown";

import { getHelpDocBySlug, getHelpStaticSlugs } from "./service";

// Dead-link check for content/help. Each page is rendered through the same
// Markdown component the site uses, so the hrefs and heading ids checked here
// are exactly the ones a browser sees. Every link must resolve to a published
// help page, a file under public/, or a heading id on the target page.
// External links are not fetched, and app routes outside /help are not checked.

const PUBLIC_ROOT = path.join(process.cwd(), "public");
const ORIGIN = "https://help.invalid";

function render(markdown: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(createElement(Markdown, { markdown }));
  return container;
}

function pagePath(slug: string[]): string {
  return ["", "help", ...slug].join("/");
}

function isPublicFile(pathname: string): boolean {
  const filePath = path.join(PUBLIC_ROOT, pathname);
  return fs.existsSync(filePath) && fs.statSync(filePath).isFile();
}

describe("help content links", () => {
  it("has no dead internal links", async () => {
    // Outside production, getHelpStaticSlugs includes drafts. They are still
    // checked as link sources, but production drops them (and dynamicParams is
    // off), so a link to one is a 404 there.
    const slugs = [[], ...(await getHelpStaticSlugs())];
    const docs = await Promise.all(slugs.map((s) => getHelpDocBySlug(s)));

    const pages = docs.map((doc) => ({
      path: pagePath(doc.slug),
      draft: doc.meta.draft === true,
      html: render(doc.markdown),
    }));

    const idsByPath = new Map<string, Set<string>>();
    for (const page of pages) {
      if (page.draft) continue;
      const ids = [...page.html.querySelectorAll("[id]")].map((el) => el.id);
      idsByPath.set(page.path, new Set(ids));
    }

    const problems: string[] = [];

    for (const page of pages) {
      const refs = [
        ...[...page.html.querySelectorAll("a[href]")].map((el) => el.getAttribute("href")!),
        ...[...page.html.querySelectorAll("img[src]")].map((el) => el.getAttribute("src")!),
      ];

      for (const href of refs) {
        let pathname: string;
        let fragment: string;
        try {
          const url = new URL(href, ORIGIN + page.path);
          if (url.origin !== ORIGIN) continue;
          pathname = decodeURIComponent(url.pathname).replace(/(.)\/$/, "$1");
          fragment = decodeURIComponent(url.hash.slice(1));
        } catch {
          problems.push(`${page.path}: malformed link "${href}"`);
          continue;
        }

        const ids = idsByPath.get(pathname);
        if (!ids) {
          if (isPublicFile(pathname)) continue;
          if (pathname !== "/help" && !pathname.startsWith("/help/")) continue;
          problems.push(`${page.path}: dead link "${href}"`);
          continue;
        }

        if (fragment && !ids.has(fragment)) {
          problems.push(`${page.path}: missing anchor "${href}"`);
        }
      }
    }

    expect(problems).toEqual([]);
  });
});
