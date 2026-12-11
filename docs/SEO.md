# Search visibility

Amaterasu Esports is positioned as a Ukrainian esports organisation, tournament organiser
and Dota 2 / Counter-Strike 2 community. The homepage introduction and Ukrainian/English
metadata use this positioning. Existing custom CMS copy is preserved; the original
homepage introduction is upgraded automatically.

Public pages have individual titles, descriptions, canonical URLs and social previews.
News metadata follows the same translation fallback as the visible article. Organization
and WebSite JSON-LD use the public site URL and published social links; articles add
NewsArticle and BreadcrumbList. JSON-LD escapes HTML and carries the request CSP nonce.

`/sitemap.xml` reads published website news and visible events, regulations, staff and
winner profiles at request time. It excludes local drafts and account pages, uses real
publication/update timestamps and fails on a content outage instead of silently returning
an incomplete map. `/robots.txt` advertises it. Account, administration and event
registration pages use noindex; authorization continues to control access independently.

The default indexable language is Ukrainian. English metadata follows the existing
language cookie. Separate language URLs and hreflang require a routing migration and
are not advertised until those URLs exist.

## After deployment

1. Verify `PUBLIC_SITE_URL` is the public HTTPS origin.
2. Fetch the homepage, one article, `/robots.txt` and `/sitemap.xml`; confirm published
   URLs, canonical addresses, descriptions and JSON-LD in the server HTML.
3. Check HTTP redirects to HTTPS on the public hostname. The public Caddy listener
   already redirects HTTP. For Cloudflare Tunnel, enable **Always Use HTTPS** at the
   Cloudflare edge: the tunnel origin uses HTTP for both HTTP and HTTPS visitors, so
   redirecting every origin request would create a loop. Repository changes do not
   configure the Cloudflare account.
4. Check whether Cloudflare Managed robots.txt content is enabled. Preserve the
   intended crawler policy and ensure the deployed response includes the sitemap.
5. Submit the sitemap in Google Search Console, inspect the homepage and an article,
   and validate structured data with Google's Rich Results Test / Schema Markup Validator.
6. Compare indexed pages, impressions and clicks over time. A third-party audit score
   does not establish actual search rankings.

Run `node scripts/check-seo.cjs` for metadata, canonical, publication, translation and
JSON-LD regression checks. No tracking pixels, llms.txt or artificial social profiles
are required by this implementation.
