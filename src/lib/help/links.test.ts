import fs from "node:fs";
import path from "node:path";

import GithubSlugger from "github-slugger";
import { describe, expect, it } from "vitest";

import { getHelpDocBySlug, getHelpStaticSlugs } from "./service";

// Dead-link check for content/help. Every link in a help page must resolve to
// another help page, a file under public/, or a heading anchor that exists on
// the target page. External links (http, mailto, tel) are not fetched.

const PUBLIC_ROOT = path.join(process.cwd(), "public");

// Fenced blocks and inline code are not rendered as links, so blank them out
// before matching anything.
function stripCode(markdown: string): string {
  return markdown
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, "")
    .replace(/`[^`\n]*`/g, "");
}

function extractLinks(markdown: string): string[] {
  const links: string[] = [];
  // Inline links and images: [text](target "optional title")
  for (const m of markdown.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    links.push(m[1]!);
  }
  // Reference definitions: [label]: target
  for (const m of markdown.matchAll(/^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)/gm)) {
    links.push(m[1]!);
  }
  return links;
}

// Mirrors rehype-slug, which runs github-slugger over each heading's text
// content in document order, so we have to strip inline markup first.
function extractAnchors(markdown: string): Set<string> {
  const slugger = new GithubSlugger();
  const anchors = new Set<string>();
  for (const m of markdown.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const text = m[1]!
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_~]/g, "");
    anchors.add(slugger.slug(text));
  }
  return anchors;
}

function isExternal(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}

describe("help content links", () => {
  it("has no dead internal links", async () => {
    const slugs = [[], ...(await getHelpStaticSlugs())];
    const docs = await Promise.all(slugs.map((s) => getHelpDocBySlug(s)));

    const anchorsByPath = new Map<string, Set<string>>();
    for (const doc of docs) {
      const key = ["", "help", ...doc.slug].join("/");
      anchorsByPath.set(key, extractAnchors(stripCode(doc.markdown)));
    }

    const problems: string[] = [];

    for (const doc of docs) {
      const source = ["", "help", ...doc.slug].join("/");
      for (const href of extractLinks(stripCode(doc.markdown))) {
        if (isExternal(href)) continue;

        const [rawPath = "", fragment] = href.split("#", 2);
        const targetPath =
          rawPath === "" ? source : decodeURI(rawPath).replace(/\/$/, "");

        if (!targetPath.startsWith("/")) {
          problems.push(`${source}: relative link "${href}" (use /help/...)`);
          continue;
        }

        const anchors = anchorsByPath.get(targetPath);
        if (!anchors) {
          const asset = path.join(PUBLIC_ROOT, targetPath);
          if (fs.existsSync(asset) && fs.statSync(asset).isFile()) continue;
          // Non-help app routes can't be resolved from content alone.
          if (!targetPath.startsWith("/help")) continue;
          problems.push(`${source}: dead link "${href}"`);
          continue;
        }

        if (fragment && !anchors.has(decodeURIComponent(fragment))) {
          problems.push(`${source}: missing anchor "${href}"`);
        }
      }
    }

    expect(problems).toEqual([]);
  });
});
