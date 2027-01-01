import type { MetadataRoute } from "next";

import { getSiteOrigin, getSiteUrl } from "@/lib/seo/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/help/"],
        // Not /lists: a crawler has to load a public list to see its noindex.
        disallow: [
          "/api/",
          "/auth",
          "/auth/",
          "/calendar",
          "/dashboard",
          "/profile",
        ],
      },
    ],
    sitemap: getSiteUrl("/sitemap.xml"),
    host: getSiteOrigin(),
  };
}
