import * as cheerio from 'cheerio';
import { env } from '../config/env.js';
import { validatePublicUrl } from '../utils/ssrf.js';

export interface CrawledPage {
  url: string;
  pageType: 'homepage' | 'service' | 'about' | 'contact' | 'blog' | 'other';
  httpStatus: number;
  title: string;
  metaDescription: string;
  h1Text: string;
  h1Count: number;
  headings: { h2: string[]; h3: string[] };
  wordCount: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  internalLinksCount: number;
  externalLinksCount: number;
  canonicalUrl: string;
  hasOgTags: boolean;
  hasSchema: boolean;
  schemaTypes: string[];
  loadTimeMs: number;
  isIndexable: boolean;
}

export interface AuditIssue {
  pageUrl: string;
  category: 'on_page' | 'technical' | 'local' | 'content';
  issueName: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  whyItMatters: string;
  recommendedSolution: string;
  implementationInstructions: string;
}

export interface CrawlAuditResult {
  pages: CrawledPage[];
  issues: AuditIssue[];
  healthScore: number;
  hasHttps: boolean;
  hasRobotsTxt: boolean;
  hasXmlSitemap: boolean;
  summary: {
    pagesCrawled: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    scoringFormula: string;
  };
}

function classifyPageType(url: URL, isHome: boolean): CrawledPage['pageType'] {
  if (isHome) return 'homepage';
  const p = url.pathname.toLowerCase();
  if (/about|who-we-are|company|team/.test(p)) return 'about';
  if (/contact|get-in-touch|reach-us/.test(p)) return 'contact';
  if (/blog|article|news|insights|post/.test(p)) return 'blog';
  if (/service|solution|product|offering|pricing/.test(p)) return 'service';
  return 'other';
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPlatformInstruction(
  platform: string,
  frontendTech: string,
  plugins: string[],
  issueKey: string
): string {
  const isWP = platform === 'WordPress';
  const seoPlugin = plugins.find((p) => ['Yoast SEO', 'Rank Math', 'All in One SEO'].includes(p)) || 'Yoast SEO';

  if (isWP) {
    switch (issueKey) {
      case 'missing_title':
      case 'title_length':
        return `1. Log in to WordPress Admin.\n2. Open Pages/Posts and edit this URL.\n3. Scroll to the ${seoPlugin} meta box.\n4. Update the SEO Title field (50–60 chars, primary keyword near start).\n5. Click Update and verify <title> in page source.`;
      case 'missing_desc':
      case 'desc_length':
        return `1. Log in to WordPress Admin and edit this page.\n2. In ${seoPlugin}, locate the Meta Description field.\n3. Write a compelling 140–160 character description with primary keyword and CTA.\n4. Save/Update and inspect <meta name="description"> in page source.`;
      case 'missing_h1':
      case 'multiple_h1':
        return `1. Edit this page in WordPress Block Editor or Elementor.\n2. Ensure exactly one <h1> tag exists (typically the main page title).\n3. Convert extra <h1> elements to <h2> or <h3>.\n4. Update and verify in browser DevTools.`;
      case 'missing_alt':
        return `1. Go to WordPress Media Library or edit the page.\n2. Select each image missing alt text.\n3. Add descriptive, natural alt text in the Alternative Text field.\n4. Save and re-crawl to verify.`;
      case 'missing_canonical':
        return `1. Open this page in WordPress Admin.\n2. In ${seoPlugin} -> Advanced tab -> Canonical URL, confirm the self-referencing canonical URL.\n3. Save and verify <link rel="canonical"> in page source.`;
      case 'missing_schema':
        return `1. In ${seoPlugin} -> Settings -> Site Representation, configure Organization/LocalBusiness details.\n2. On this page, select the appropriate Schema type (WebPage / Service / Article).\n3. Validate using Google Rich Results Test.`;
      default:
        return `Review this setting in WordPress Admin (${seoPlugin}) or hosting configuration, apply the fix, clear cache, and verify in page source.`;
    }
  }

  const isNext = /next\.js/i.test(frontendTech);
  const isReact = /react/i.test(frontendTech) && !isNext;

  if (isNext) {
    switch (issueKey) {
      case 'missing_title':
      case 'title_length':
      case 'missing_desc':
      case 'desc_length':
      case 'missing_canonical':
        return `File (likely): src/app/<route>/page.tsx (App Router) or pages/<route>.tsx.\nExport a Next.js Metadata object:\nexport const metadata = {\n  title: 'Optimized Page Title | Brand',\n  description: 'Compelling 150-char meta description.',\n  alternates: { canonical: 'https://yourdomain.com/route' }\n};\nVerify via View Source or curl after build.`;
      case 'missing_schema':
        return `File (likely): src/app/<route>/page.tsx.\nRender a <script type="application/ld+json"> block containing valid LocalBusiness/Service/WebPage JSON-LD.\nValidate with Google Rich Results Test.`;
      default:
        return `Locate the corresponding Next.js route component, update the semantic HTML / metadata / next.config.js, rebuild, and verify in browser DevTools.`;
    }
  }

  if (isReact) {
    return `File (likely): src/pages/<PageComponent>.tsx.\nUse react-helmet-async (<Helmet>) to set <title>, <meta name="description">, <link rel="canonical">, Open Graph tags, and JSON-LD <script type="application/ld+json">. Verify in rendered DOM.`;
  }

  return `File (likely): index.html or the corresponding route template.\nUpdate the <head> tags (<title>, <meta name="description">, <link rel="canonical">, JSON-LD) or semantic HTML body tags, deploy, and verify via View Source.`;
}

export async function runSeoAuditCrawl(
  startUrl: URL,
  platform: string,
  frontendTech: string,
  detectedPlugins: string[],
  maxPages = env.CRAWLER_MAX_PAGES
): Promise<CrawlAuditResult> {
  const visited = new Set<string>();
  const queue: string[] = [startUrl.origin + (startUrl.pathname || '/')];
  const pages: CrawledPage[] = [];
  const issues: AuditIssue[] = [];

  const hasHttps = startUrl.protocol === 'https:';
  let hasRobotsTxt = false;
  let hasXmlSitemap = false;

  // Check robots.txt
  try {
    const robotsRes = await fetch(`${startUrl.origin}/robots.txt`, {
      signal: AbortSignal.timeout(env.CRAWLER_TIMEOUT_MS),
    });
    if (robotsRes.ok) {
      const txt = await robotsRes.text();
      if (txt.toLowerCase().includes('user-agent')) {
        hasRobotsTxt = true;
      }
    }
  } catch {
    // ignore
  }

  // Check sitemap.xml
  try {
    const smRes = await fetch(`${startUrl.origin}/sitemap.xml`, {
      signal: AbortSignal.timeout(env.CRAWLER_TIMEOUT_MS),
    });
    if (smRes.ok) {
      const txt = await smRes.text();
      if (txt.includes('<urlset') || txt.includes('<sitemapindex')) {
        hasXmlSitemap = true;
      }
    }
  } catch {
    // ignore
  }

  if (!hasHttps) {
    issues.push({
      pageUrl: startUrl.origin,
      category: 'technical',
      issueName: 'Website Not Served Over HTTPS',
      severity: 'Critical',
      whyItMatters: 'HTTPS is a confirmed Google ranking signal and essential for user trust and security.',
      recommendedSolution: 'Install an SSL/TLS certificate and enforce 301 redirects from HTTP to HTTPS.',
      implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'https'),
    });
  }

  if (!hasRobotsTxt) {
    issues.push({
      pageUrl: `${startUrl.origin}/robots.txt`,
      category: 'technical',
      issueName: 'Missing robots.txt File',
      severity: 'Medium',
      whyItMatters: 'robots.txt guides search engine crawlers and declares your XML sitemap location.',
      recommendedSolution: 'Create a valid robots.txt at the domain root allowing public pages and referencing sitemap.xml.',
      implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'robots'),
    });
  }

  if (!hasXmlSitemap) {
    issues.push({
      pageUrl: `${startUrl.origin}/sitemap.xml`,
      category: 'technical',
      issueName: 'Missing XML Sitemap',
      severity: 'High',
      whyItMatters: 'An XML sitemap helps Google discover and index all important pages efficiently.',
      recommendedSolution: 'Generate and publish /sitemap.xml and submit it in Google Search Console.',
      implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'sitemap'),
    });
  }

  const limit = Math.min(Math.max(1, maxPages), 30);

  while (queue.length > 0 && pages.length < limit) {
    const current = queue.shift()!;
    const cleanUrl = current.split('#')[0];
    if (visited.has(cleanUrl)) continue;
    visited.add(cleanUrl);

    let parsedUrl: URL;
    try {
      parsedUrl = await validatePublicUrl(cleanUrl);
      if (parsedUrl.origin !== startUrl.origin) continue;
    } catch {
      continue;
    }

    const startTime = Date.now();
    try {
      const res = await fetch(parsedUrl.toString(), {
        redirect: 'follow',
        signal: AbortSignal.timeout(env.CRAWLER_TIMEOUT_MS),
        headers: {
          'User-Agent': 'SkeneticSEOIntelligenceBot/1.0 (+https://skeneticdigital.com)',
        },
      });
      const loadTimeMs = Date.now() - startTime;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) continue;

      const html = await res.text();
      const $ = cheerio.load(html);

      const title = $('title').first().text().trim();
      const metaDescription = $('meta[name="description"]').attr('content')?.trim() || '';
      const h1Els = $('h1');
      const h1Count = h1Els.length;
      const h1Text = h1Els.first().text().trim();
      const h2 = $('h2').map((_, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 15);
      const h3 = $('h3').map((_, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 15);

      const bodyText = $('body').clone().find('script,style,noscript').remove().end().text().replace(/\s+/g, ' ').trim();
      const wordCount = bodyText ? bodyText.split(' ').length : 0;

      const imgs = $('img');
      const imagesTotal = imgs.length;
      let imagesMissingAlt = 0;
      imgs.each((_, el) => {
        const alt = $(el).attr('alt');
        if (!alt || !alt.trim()) imagesMissingAlt++;
      });

      let internalLinksCount = 0;
      let externalLinksCount = 0;
      $('a[href]').each((_, el) => {
        const href = $(el).attr('href')?.trim();
        if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
        try {
          const resolved = new URL(href, parsedUrl.toString());
          if (resolved.origin === startUrl.origin) {
            internalLinksCount++;
            const nextUrl = resolved.origin + resolved.pathname;
            if (!visited.has(nextUrl) && queue.length < limit * 3 && !/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|css|js)$/i.test(resolved.pathname)) {
              queue.push(nextUrl);
            }
          } else {
            externalLinksCount++;
          }
        } catch {
          // ignore malformed href
        }
      });

      const canonicalUrl = $('link[rel="canonical"]').attr('href')?.trim() || '';
      const hasOgTags = Boolean($('meta[property="og:title"]').attr('content'));
      const schemaScripts = $('script[type="application/ld+json"]');
      const schemaTypes: string[] = [];
      schemaScripts.each((_, el) => {
        try {
          const parsed = JSON.parse($(el).text());
          const t = parsed?.['@type'];
          if (typeof t === 'string') schemaTypes.push(t);
          else if (Array.isArray(t)) schemaTypes.push(...t.map(String));
        } catch {
          // ignore invalid json-ld
        }
      });

      const robotsMeta = ($('meta[name="robots"]').attr('content') || '').toLowerCase();
      const xRobots = (res.headers.get('x-robots-tag') || '').toLowerCase();
      const isIndexable = !robotsMeta.includes('noindex') && !xRobots.includes('noindex');

      const pageType = classifyPageType(parsedUrl, pages.length === 0);

      pages.push({
        url: parsedUrl.toString(),
        pageType,
        httpStatus: res.status,
        title,
        metaDescription,
        h1Text,
        h1Count,
        headings: { h2, h3 },
        wordCount,
        imagesTotal,
        imagesMissingAlt,
        internalLinksCount,
        externalLinksCount,
        canonicalUrl,
        hasOgTags,
        hasSchema: schemaScripts.length > 0,
        schemaTypes,
        loadTimeMs,
        isIndexable,
      });

      // Evaluate page-level issues
      if (res.status >= 400) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'technical',
          issueName: `HTTP ${res.status} Error Page`,
          severity: 'Critical',
          whyItMatters: 'Broken pages waste crawl budget and harm user experience and rankings.',
          recommendedSolution: 'Restore the page or configure a 301 redirect to the most relevant live page.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'http_error'),
        });
      }

      if (!title) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'on_page',
          issueName: 'Missing Page Title Tag',
          severity: 'Critical',
          whyItMatters: 'The title tag is one of the strongest on-page ranking and CTR signals.',
          recommendedSolution: 'Add a unique, keyword-focused title between 50 and 60 characters.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_title'),
        });
      } else if (title.length < 30 || title.length > 65) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'on_page',
          issueName: `Suboptimal Title Length (${title.length} chars)`,
          severity: 'Medium',
          whyItMatters: 'Titles under 30 chars miss keyword opportunities; titles over 65 chars get truncated in SERPs.',
          recommendedSolution: 'Refine the title to 50–60 characters with primary keyword and brand.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'title_length'),
        });
      }

      if (!metaDescription) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'on_page',
          issueName: 'Missing Meta Description',
          severity: 'High',
          whyItMatters: 'Meta descriptions influence organic click-through rate (CTR) from search results.',
          recommendedSolution: 'Write a unique 140–160 character meta description summarizing the page value.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_desc'),
        });
      }

      if (h1Count === 0) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'on_page',
          issueName: 'Missing H1 Heading',
          severity: 'High',
          whyItMatters: 'The H1 tag communicates the primary topic of the page to users and search engines.',
          recommendedSolution: 'Add a single descriptive H1 heading containing the primary keyword.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_h1'),
        });
      } else if (h1Count > 1) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'on_page',
          issueName: `Multiple H1 Headings (${h1Count} found)`,
          severity: 'Medium',
          whyItMatters: 'Using multiple H1s dilutes heading hierarchy clarity.',
          recommendedSolution: 'Keep one primary H1 and demote secondary headings to H2/H3.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'multiple_h1'),
        });
      }

      if (imagesMissingAlt > 0) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'on_page',
          issueName: `${imagesMissingAlt} Image(s) Missing Alt Text`,
          severity: 'Medium',
          whyItMatters: 'Alt attributes improve accessibility and help images rank in Google Image Search.',
          recommendedSolution: 'Add concise, descriptive alt attributes to all meaningful images.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_alt'),
        });
      }

      if (!canonicalUrl) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'technical',
          issueName: 'Missing Canonical Tag',
          severity: 'Medium',
          whyItMatters: 'Canonical tags prevent duplicate content issues across URL parameters and trailing slashes.',
          recommendedSolution: 'Add a self-referencing <link rel="canonical"> tag.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_canonical'),
        });
      }

      if (pageType === 'homepage' && schemaScripts.length === 0) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'local',
          issueName: 'Missing Structured Data (JSON-LD Schema)',
          severity: 'High',
          whyItMatters: 'LocalBusiness / Organization schema helps Google understand entity details and local relevance.',
          recommendedSolution: 'Implement Organization and LocalBusiness JSON-LD schema on the homepage.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_schema'),
        });
      }

      if (wordCount < 250 && (pageType === 'homepage' || pageType === 'service')) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'content',
          issueName: `Thin Content (${wordCount} words)`,
          severity: 'High',
          whyItMatters: 'Core landing and service pages with thin copy struggle to rank for competitive commercial queries.',
          recommendedSolution: 'Expand the page with helpful, search-intent-aligned copy, FAQs, and proof points (600+ words).',
          implementationInstructions: 'Update the main page content sections with structured H2/H3 subsections addressing customer questions.',
        });
      }

      if (loadTimeMs > 2500) {
        issues.push({
          pageUrl: parsedUrl.toString(),
          category: 'technical',
          issueName: `Slow Server Response (${loadTimeMs}ms)`,
          severity: 'Medium',
          whyItMatters: 'Slow TTFB degrades Core Web Vitals (LCP) and user engagement.',
          recommendedSolution: 'Enable full-page caching, CDN, and optimize server/database queries.',
          implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'speed'),
        });
      }

      if (pages.length < limit && queue.length > 0) {
        await sleep(env.CRAWLER_DELAY_MS);
      }
    } catch {
      // skip unreachable page
    }
  }

  // Cross-page duplicate title & meta description checks
  const titleMap = new Map<string, string[]>();
  const descMap = new Map<string, string[]>();
  for (const p of pages) {
    if (p.title) {
      titleMap.set(p.title, [...(titleMap.get(p.title) || []), p.url]);
    }
    if (p.metaDescription) {
      descMap.set(p.metaDescription, [...(descMap.get(p.metaDescription) || []), p.url]);
    }
  }
  for (const [t, urls] of titleMap.entries()) {
    if (urls.length > 1) {
      issues.push({
        pageUrl: urls[0],
        category: 'on_page',
        issueName: `Duplicate Title Across ${urls.length} Pages`,
        severity: 'High',
        whyItMatters: 'Duplicate titles cause keyword cannibalization and confuse search engines.',
        recommendedSolution: `Differentiate the title "${t.slice(0, 60)}" across: ${urls.join(', ')}`,
        implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_title'),
      });
    }
  }
  for (const [, urls] of descMap.entries()) {
    if (urls.length > 1) {
      issues.push({
        pageUrl: urls[0],
        category: 'on_page',
        issueName: `Duplicate Meta Description Across ${urls.length} Pages`,
        severity: 'Medium',
        whyItMatters: 'Unique meta descriptions improve CTR for each page.',
        recommendedSolution: `Write unique descriptions for: ${urls.join(', ')}`,
        implementationInstructions: getPlatformInstruction(platform, frontendTech, detectedPlugins, 'missing_desc'),
      });
    }
  }

  // Transparent Health Score Calculation
  const critical = issues.filter((i) => i.severity === 'Critical').length;
  const high = issues.filter((i) => i.severity === 'High').length;
  const medium = issues.filter((i) => i.severity === 'Medium').length;
  const low = issues.filter((i) => i.severity === 'Low').length;

  const penalty = Math.min(90, critical * 15 + high * 8 + medium * 3 + low * 1);
  const healthScore = pages.length === 0 ? 0 : Math.max(10, 100 - penalty);

  return {
    pages,
    issues,
    healthScore,
    hasHttps,
    hasRobotsTxt,
    hasXmlSitemap,
    summary: {
      pagesCrawled: pages.length,
      critical,
      high,
      medium,
      low,
      scoringFormula: '100 - min(90, Critical*15 + High*8 + Medium*3 + Low*1)',
    },
  };
}
