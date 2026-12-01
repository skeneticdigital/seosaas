import OpenAIPkg from 'openai';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';

const OpenAI = (OpenAIPkg as any).default ?? OpenAIPkg;

let openaiClient: any = null;
function getOpenAI(): any {
  if (!env.OPENAI_API_KEY) return null;
  if (!openaiClient) {
    openaiClient = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  return openaiClient;
}

async function callStructuredAI<T>(params: {
  websiteId: number;
  userId?: number | null;
  analysisType: string;
  systemPrompt: string;
  userPrompt: string;
  fallback: () => T;
}): Promise<{ data: T; modelUsed: string; tokensUsed: number }> {
  const client = getOpenAI();
  if (!client) {
    const data = params.fallback();
    await pool.query(
      `INSERT INTO ai_analysis_history (website_id, user_id, analysis_type, prompt_summary, response_json, model_used, tokens_used)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.websiteId,
        params.userId ?? null,
        params.analysisType,
        params.userPrompt.slice(0, 500),
        JSON.stringify(data),
        'rule-engine-fallback (no OPENAI_API_KEY)',
        0,
      ]
    );
    return { data, modelUsed: 'rule-engine-fallback', tokensUsed: 0 };
  }

  try {
    const completion = await client.chat.completions.create({
      model: env.OPENAI_MODEL,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    });
    const raw = completion.choices[0]?.message?.content || '{}';
    const parsed = JSON.parse(raw) as T;
    const tokens = completion.usage?.total_tokens || 0;

    await pool.query(
      `INSERT INTO ai_analysis_history (website_id, user_id, analysis_type, prompt_summary, response_json, model_used, tokens_used)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.websiteId,
        params.userId ?? null,
        params.analysisType,
        params.userPrompt.slice(0, 500),
        JSON.stringify(parsed),
        env.OPENAI_MODEL,
        tokens,
      ]
    );
    return { data: parsed, modelUsed: env.OPENAI_MODEL, tokensUsed: tokens };
  } catch (err) {
    console.error('[AI] OpenAI call failed, using deterministic fallback:', (err as Error).message);
    const data = params.fallback();
    return { data, modelUsed: 'rule-engine-fallback', tokensUsed: 0 };
  }
}

export function buildPlatformGuide(website: any, tech: any) {
  const platform = tech?.detected_platform || 'Custom-coded website';
  const frontend = tech?.frontend_tech || 'HTML/CSS/JavaScript';
  const plugins: string[] = Array.isArray(tech?.detected_plugins)
    ? tech.detected_plugins
    : typeof tech?.detected_plugins === 'string'
      ? JSON.parse(tech.detected_plugins || '[]')
      : [];

  if (platform === 'WordPress') {
    const existingSeo = plugins.find((p) => ['Yoast SEO', 'Rank Math', 'All in One SEO'].includes(p));
    const recommendedPlugins = [];

    if (!existingSeo) {
      recommendedPlugins.push({
        name: 'Yoast SEO (or Rank Math — install ONLY one)',
        whyNeeded: 'Manages meta titles, meta descriptions, canonicals, XML sitemaps, Open Graph, and Schema markup.',
        installSteps: 'WordPress Admin -> Plugins -> Add New -> Search "Yoast SEO" -> Install Now -> Activate.',
        configSteps: 'Run First-Time Configuration -> Set Organization/LocalBusiness details -> Enable XML Sitemaps.',
        settingsToEnable: ['XML Sitemaps', 'Open Graph metadata', 'Breadcrumbs', 'Canonical URLs'],
        validation: 'Visit /sitemap_index.xml and inspect <meta name="description"> in page source.',
      });
    } else {
      recommendedPlugins.push({
        name: `${existingSeo} (Already Installed — Do NOT install a second SEO plugin)`,
        whyNeeded: 'Your site already uses this SEO plugin. Installing another will cause duplicate meta tags and schema conflicts.',
        installSteps: 'Already installed. Verify it is updated to the latest version.',
        configSteps: `Open ${existingSeo} settings -> Verify Site Representation, Sitemaps, and per-page SEO Title/Meta Description.`,
        settingsToEnable: ['XML Sitemaps', 'Open Graph', 'Breadcrumbs', 'Schema'],
        validation: 'Inspect homepage source to confirm single <title>, single meta description, and valid JSON-LD.',
      });
    }

    if (!plugins.includes('Google Site Kit')) {
      recommendedPlugins.push({
        name: 'Google Site Kit',
        whyNeeded: 'Safely connects Google Search Console and Google Analytics 4 without editing theme PHP files.',
        installSteps: 'Plugins -> Add New -> Search "Site Kit by Google" -> Install -> Activate.',
        configSteps: 'Connect Google account -> Verify Search Console property -> Link GA4 measurement ID.',
        settingsToEnable: ['Search Console', 'Analytics 4'],
        validation: 'Check Realtime report in GA4 and verified status in Search Console.',
      });
    }

    if (!plugins.includes('WP Rocket')) {
      recommendedPlugins.push({
        name: 'WP Rocket (or LiteSpeed Cache if on LiteSpeed server)',
        whyNeeded: 'Improves Core Web Vitals (LCP/INP) via page caching, CSS/JS minification, and lazy loading.',
        installSteps: 'Upload/Install caching plugin (only ONE caching plugin at a time).',
        configSteps: 'Enable Page Caching, GZIP, Browser Caching, and LazyLoad for images.',
        settingsToEnable: ['Page Cache', 'Minify CSS/JS', 'Image LazyLoad'],
        validation: 'Run PageSpeed Insights and verify improved LCP and TTFB.',
      });
    }

    return {
      mode: 'wordpress',
      platform,
      detectedPlugins: plugins,
      recommendedPlugins,
      checklist: [
        'Configure Homepage Meta Title & Description in SEO plugin',
        'Verify /sitemap_index.xml and submit to Google Search Console',
        'Verify /robots.txt does not block CSS/JS or key pages',
        'Configure LocalBusiness Schema with exact NAP details',
        'Add descriptive alt text to all Media Library images',
        'Enable Breadcrumbs and verify internal linking structure',
      ],
    };
  }

  const isNext = /next\.js/i.test(frontend);
  const isReact = /react/i.test(frontend) && !isNext;

  return {
    mode: 'custom_code',
    platform,
    frontendTech: frontend,
    note: 'Repository source access is not connected. File paths below are standard conventions for your detected stack; confirm exact paths in your codebase.',
    tasks: [
      {
        task: 'Configure Dynamic Meta Title, Description & Canonical',
        likelyFile: isNext ? 'src/app/layout.tsx and src/app/page.tsx' : isReact ? 'src/pages/Home.tsx (with react-helmet-async)' : 'index.html',
        problem: 'Static or missing metadata prevents pages from ranking for targeted service and city keywords.',
        recommendedCode: isNext
          ? `import type { Metadata } from 'next';\n\nexport const metadata: Metadata = {\n  title: '${website.business_name} | ${website.business_category} in ${website.target_city}',\n  description: '${website.business_name} provides ${website.primary_services || website.business_category} in ${website.target_city}, ${website.target_country}. Contact us today.',\n  alternates: { canonical: '${website.url}' },\n  openGraph: { title: '${website.business_name}', url: '${website.url}', type: 'website' },\n};`
          : isReact
            ? `import { Helmet } from 'react-helmet-async';\n\n<Helmet>\n  <title>${website.business_name} | ${website.business_category} in ${website.target_city}</title>\n  <meta name="description" content="${website.business_name} provides ${website.primary_services || website.business_category} in ${website.target_city}." />\n  <link rel="canonical" href="${website.url}" />\n</Helmet>`
            : `<title>${website.business_name} | ${website.business_category} in ${website.target_city}</title>\n<meta name="description" content="${website.business_name} provides ${website.primary_services || website.business_category} in ${website.target_city}." />\n<link rel="canonical" href="${website.url}" />`,
        howToTest: 'Deploy or run locally, open View Page Source, and verify <title>, <meta name="description">, and <link rel="canonical">.',
      },
      {
        task: 'Add LocalBusiness JSON-LD Structured Data',
        likelyFile: isNext ? 'src/app/layout.tsx' : isReact ? 'src/components/LocalSchema.tsx' : 'index.html (inside <head>)',
        problem: 'Missing JSON-LD schema reduces local entity clarity for Google Search.',
        recommendedCode: `<script type="application/ld+json">\n${JSON.stringify(
          {
            '@context': 'https://schema.org',
            '@type': 'LocalBusiness',
            name: website.business_name,
            url: website.url,
            address: {
              '@type': 'PostalAddress',
              streetAddress: website.business_address || '',
              addressLocality: website.target_city,
              addressCountry: website.target_country,
            },
            telephone: website.contact_info || '',
          },
          null,
          2
        )}\n</script>`,
        howToTest: 'Paste the live URL into Google Rich Results Test and confirm 0 errors.',
      },
      {
        task: 'Generate sitemap.xml and robots.txt',
        likelyFile: isNext ? 'src/app/sitemap.ts and src/app/robots.ts' : 'public/sitemap.xml and public/robots.txt',
        problem: 'Search engines need a clean sitemap and robots directives to crawl efficiently.',
        recommendedCode: `User-agent: *\nAllow: /\nSitemap: ${website.url.replace(/\/$/, '')}/sitemap.xml`,
        howToTest: `Visit ${website.url.replace(/\/$/, '')}/robots.txt and /sitemap.xml in a browser.`,
      },
    ],
  };
}

export async function generateDay1ActionPlan(website: any, tech: any, auditIssues: any[], userId?: number) {
  const platform = tech?.detected_platform || 'Custom-coded website';
  const topIssues = auditIssues.slice(0, 8).map((i) => `${i.severity}: ${i.issue_name} (${i.page_url})`);

  const fallback = () => {
    const tasks = [
      {
        title: 'Verify Technology Stack & Backup Access',
        description: `Confirm ${platform} (${tech?.frontend_tech || 'Unknown'}) admin/repository access and take a backup before SEO edits.`,
        priority: 'Critical',
        estimated_time: '20 mins',
        implementation_guide: 'Confirm CMS admin login or Git repository access and verify staging/backup availability.',
        platform_instructions: platform === 'WordPress' ? 'Verify WordPress Admin login and UpdraftPlus/host backup.' : 'Verify Git repository write access and deployment pipeline.',
        verification_method: 'Successful login and confirmed recent backup timestamp.',
      },
      {
        title: 'Connect Google Search Console & Submit Sitemap',
        description: 'Verify domain ownership in GSC and submit /sitemap.xml to establish baseline indexing data.',
        priority: 'Critical',
        estimated_time: '25 mins',
        implementation_guide: 'Add domain property via DNS TXT record, then connect GSC inside Skenetic Digital SEO Intelligence.',
        platform_instructions: 'Use DNS TXT verification at your domain registrar; submit sitemap URL in GSC -> Sitemaps.',
        verification_method: 'GSC shows verified property and sitemap status "Success".',
      },
      {
        title: 'Connect Google Analytics 4 & Define Key Events',
        description: 'Ensure GA4 tracks organic sessions separately and records form submissions / phone clicks as Key Events.',
        priority: 'High',
        estimated_time: '30 mins',
        implementation_guide: 'Install GA4 measurement tag and mark thank-you / lead form submission events as Key Events.',
        platform_instructions: platform === 'WordPress' ? 'Connect via Google Site Kit plugin.' : 'Add gtag.js or GTM container in root layout.',
        verification_method: 'GA4 Realtime view shows active session and test key event.',
      },
      {
        title: `Optimize Homepage Title & Meta Description for ${website.target_city}`,
        description: `Align homepage metadata with ${website.business_category} and ${website.target_city} search intent.`,
        priority: 'High',
        estimated_time: '20 mins',
        implementation_guide: 'Apply the recommended 50–60 char title and 140–160 char meta description from On-Page SEO module.',
        platform_instructions: platform === 'WordPress' ? 'Edit Home page -> Yoast/Rank Math SEO snippet.' : 'Update metadata export in root page component.',
        verification_method: 'Inspect <title> and <meta name="description"> in View Page Source.',
      },
      {
        title: 'Audit & Standardize Google Business Profile (NAP)',
        description: `Verify exact Name, Address, Phone consistency for ${website.business_name} in ${website.target_city}.`,
        priority: 'High',
        estimated_time: '30 mins',
        implementation_guide: 'Match GBP business name, address, phone, categories, hours, and website URL with website footer.',
        platform_instructions: 'Log in to Google Business Profile Manager and update profile fields manually.',
        verification_method: 'GBP NAP matches website footer and LocalBusiness JSON-LD 100%.',
      },
    ];

    if (auditIssues.some((i) => i.severity === 'Critical')) {
      const crit = auditIssues.find((i) => i.severity === 'Critical');
      tasks.unshift({
        title: `Fix Critical Issue: ${crit.issue_name}`,
        description: crit.why_it_matters,
        priority: 'Critical',
        estimated_time: '30 mins',
        implementation_guide: crit.recommended_solution,
        platform_instructions: crit.implementation_instructions,
        verification_method: 'Re-run SEO Audit in Skenetic Digital and confirm issue is resolved.',
      });
    }

    return { tasks };
  };

  return callStructuredAI({
    websiteId: website.id,
    userId,
    analysisType: 'day1_action_plan',
    systemPrompt:
      'You are an experienced Senior SEO Consultant at Skenetic Digital. Return ONLY valid JSON with key "tasks" (array of 6-8 objects with keys: title, description, priority [Critical|High|Medium|Low], estimated_time, implementation_guide, platform_instructions, verification_method). Never guarantee rankings. Base tasks strictly on the actual audit issues and detected platform.',
    userPrompt: `Website: ${website.name} (${website.url})\nBusiness: ${website.business_name} (${website.business_category}) in ${website.target_city}, ${website.target_country}\nServices: ${website.primary_services}\nPlatform: ${platform}, Frontend: ${tech?.frontend_tech}\nActual Audit Issues:\n${topIssues.join('\n') || 'Initial crawl completed.'}`,
    fallback,
  });
}

export async function generateLongTermRoadmap(website: any, tech: any, healthScore: number | null, userId?: number) {
  const fallback = () => ({
    disclaimer:
      'This roadmap is a customized execution framework based on current audit findings. Search rankings depend on competition, algorithm updates, and consistent execution; no specific ranking position is guaranteed.',
    phases: [
      {
        phase: 'Month 1: Technical & On-Page Foundation',
        goals: ['Resolve all Critical & High audit issues', 'Optimize Homepage & core service pages', 'Establish GSC, GA4 & GBP baselines'],
        deliverables: [
          `Fix technical crawl issues on ${tech?.detected_platform || 'website'}`,
          `Optimize titles, meta descriptions, H1s, and schema for ${website.primary_services || website.business_category}`,
          `Complete Local SEO NAP audit for ${website.target_city}`,
        ],
      },
      {
        phase: 'Month 2: Internal Linking, Local Signals & Intent Content',
        goals: ['Strengthen internal link architecture', 'Publish bottom-of-funnel service & local content', 'Grow Google Business Profile engagement'],
        deliverables: [
          `Create dedicated ${website.target_city} service landing pages`,
          'Implement structured internal linking between blogs and service pages',
          'Launch customer review generation & response workflow',
        ],
      },
      {
        phase: 'Month 3: Performance Review & Competitor Gap Execution',
        goals: ['Analyze first 90 days of GSC query data', 'Improve CTR on high-impression pages', 'Close competitor content gaps'],
        deliverables: [
          'Refresh underperforming pages using actual GSC query impressions',
          'Publish 2–4 search-intent articles targeting competitor keyword gaps',
          'Technical re-audit and Core Web Vitals optimization',
        ],
      },
      {
        phase: 'Months 4–6: Topical Authority & Relevant Backlinks',
        goals: ['Build topical clusters around core services', 'Earn relevant local & industry backlinks', 'Expand surrounding city/service coverage'],
        deliverables: [
          'Publish authoritative guides, case studies, and FAQ hubs',
          'Local citations, industry directories, and digital PR outreach',
          'Conversion rate optimization (CRO) on top organic landing pages',
        ],
      },
      {
        phase: 'Months 7–12: Compounding Growth & Content Refresh',
        goals: ['Defend and expand top-performing keywords', 'Refresh aging content', 'Scale lead attribution & ROI'],
        deliverables: [
          'Quarterly content decay audit and refresh',
          'Advanced competitor gap analysis and new service cluster expansion',
          'Monthly executive reporting and 30-day iterative sprint plans',
        ],
      },
    ],
  });

  return callStructuredAI({
    websiteId: website.id,
    userId,
    analysisType: 'long_term_roadmap',
    systemPrompt:
      'You are a Senior SEO Strategist at Skenetic Digital. Return ONLY valid JSON with keys: "disclaimer" (string stating no rankings are guaranteed) and "phases" (array of 5 objects for Month 1, Month 2, Month 3, Months 4-6, Months 7-12, each with keys: phase, goals [string[]], deliverables [string[]]).',
    userPrompt: `Create a customized 12-month SEO roadmap for ${website.business_name} (${website.url}), category: ${website.business_category}, location: ${website.target_city}, ${website.target_country}, services: ${website.primary_services}, platform: ${tech?.detected_platform}, current health score: ${healthScore ?? 'Not yet audited'}.`,
    fallback,
  });
}

export async function askAiSeoSpecialist(params: {
  website: any;
  tech: any;
  question: string;
  issues: any[];
  tasks: any[];
  userId?: number;
}) {
  const { website, tech, question, issues, tasks, userId } = params;
  const platform = tech?.detected_platform || 'Custom-coded website';

  const fallback = () => ({
    problem: `Addressing your SEO query: "${question}" for ${website.business_name} (${website.url}).`,
    where_exactly: `Primary target: ${website.url} (${platform} / ${tech?.frontend_tech || 'Unknown frontend'}).`,
    why_fix: `Fixing this improves crawlability, relevance for ${website.business_category} in ${website.target_city}, and organic conversion potential.`,
    what_to_change:
      issues.length > 0
        ? `Prioritize resolving "${issues[0].issue_name}" on ${issues[0].page_url} alongside optimizing metadata and local entity signals.`
        : 'Ensure unique title tags, meta descriptions, single H1, LocalBusiness JSON-LD schema, and fast page load.',
    how_to_change:
      'Review the affected URL in the On-Page SEO or Audit tab, apply the exact recommended copy/markup, and avoid duplicate plugins or conflicting tags.',
    platform_method:
      platform === 'WordPress'
        ? 'Use your active WordPress SEO plugin (Yoast SEO / Rank Math) inside WP Admin -> Pages -> Edit.'
        : `Update the corresponding ${tech?.frontend_tech || 'HTML/React/Next.js'} page component or template file and redeploy.`,
    verification:
      'Clear cache, inspect View Page Source / Google Rich Results Test, and re-run the SEO Audit inside Skenetic Digital.',
    next_steps:
      tasks.filter((t) => t.status !== 'Completed').length > 0
        ? `Continue with your next pending task: "${tasks.find((t) => t.status !== 'Completed')?.title}".`
        : 'Monitor Google Search Console impressions and clicks over the next 14–28 days.',
  });

  return callStructuredAI({
    websiteId: website.id,
    userId,
    analysisType: 'ai_specialist_qa',
    systemPrompt:
      'You are an experienced human SEO consultant at Skenetic Digital. Answer practically and specifically — no generic fluff. Return ONLY valid JSON with exact keys: problem, where_exactly, why_fix, what_to_change, how_to_change, platform_method, verification, next_steps.',
    userPrompt: `Website: ${website.name} (${website.url})\nBusiness: ${website.business_name} (${website.business_category}) in ${website.target_city}, ${website.target_country}\nPlatform: ${platform} (${tech?.frontend_tech})\nPending Issues: ${issues.slice(0, 5).map((i) => i.issue_name).join('; ')}\nQuestion: ${question}`,
    fallback,
  });
}

export async function generateOnPageSuggestion(website: any, page: any, userId?: number) {
  const fallback = () => {
    const city = website.target_city || '';
    const service = website.primary_services?.split(',')[0]?.trim() || website.business_category;
    const recTitle =
      page.page_type === 'homepage'
        ? `${service} in ${city} | ${website.business_name}`.slice(0, 60)
        : `${page.h1_text || page.title || service} | ${website.business_name}`.slice(0, 60);
    const recDesc = `Looking for trusted ${service.toLowerCase()} in ${city}? ${website.business_name} delivers results-driven solutions. Contact us today for a consultation.`.slice(0, 158);

    return {
      recommended_title: recTitle,
      recommended_meta_description: recDesc,
      primary_keyword: `${service.toLowerCase()} ${city.toLowerCase()}`.trim(),
      secondary_keywords: [
        `best ${service.toLowerCase()} in ${city.toLowerCase()}`,
        `${website.business_category.toLowerCase()} ${city.toLowerCase()}`,
        `${service.toLowerCase()} near me`,
      ],
      h1_recommendation: `${service} in ${city} — ${website.business_name}`,
      content_recommendations: [
        `Include "${service} in ${city}" naturally in the first 100 words.`,
        'Add a clear FAQ section answering pricing, process, and turnaround time.',
        'Include trust signals (client testimonials, certifications, local address).',
      ],
      internal_linking_suggestions: [
        'Link from Homepage hero/services grid to this URL with descriptive anchor text.',
        'Add contextual links to Contact page and related service pages.',
      ],
      schema_recommendation: page.page_type === 'homepage' ? 'Organization + LocalBusiness JSON-LD' : 'Service + BreadcrumbList JSON-LD',
    };
  };

  return callStructuredAI({
    websiteId: website.id,
    userId,
    analysisType: 'on_page_optimization',
    systemPrompt:
      'You are an On-Page SEO Specialist. Return ONLY valid JSON with keys: recommended_title (50-60 chars), recommended_meta_description (140-160 chars), primary_keyword, secondary_keywords (string[]), h1_recommendation, content_recommendations (string[]), internal_linking_suggestions (string[]), schema_recommendation.',
    userPrompt: `Business: ${website.business_name} (${website.business_category}) in ${website.target_city}, ${website.target_country}\nServices: ${website.primary_services}\nPage URL: ${page.url}\nPage Type: ${page.page_type}\nCurrent Title: ${page.title || 'MISSING'}\nCurrent Meta Description: ${page.meta_description || 'MISSING'}\nCurrent H1: ${page.h1_text || 'MISSING'}\nWord Count: ${page.word_count}`,
    fallback,
  });
}

export async function generateNextMonthStrategy(website: any, monthlyReport: any, userId?: number) {
  const fallback = () => ({
    focus_summary: `30-day SEO execution strategy for ${website.business_name} based on ${monthlyReport.reportMonth} performance.`,
    keywords_to_improve: monthlyReport.declinedKeywords?.slice(0, 5) || [],
    high_impression_low_ctr_pages: monthlyReport.topPages?.filter((p: any) => p.impressions > 50 && p.ctr < 0.03) || [],
    technical_priorities: monthlyReport.remainingTechnicalIssues?.slice(0, 5) || ['Maintain HTTPS, sitemap, and Core Web Vitals'],
    local_keywords_to_target: [
      `${website.business_category} ${website.target_city}`,
      `best ${website.business_category} in ${website.target_city}`,
      `${website.primary_services?.split(',')[0]?.trim() || website.business_category} near me`,
    ],
    new_content_ideas: [
      `Complete Guide to ${website.business_category} in ${website.target_city}`,
      `How to Choose the Right ${website.business_category} Provider`,
      `Client Case Study: ${website.primary_services?.split(',')[0]?.trim() || website.business_category} Results`,
    ],
    weekly_plan: [
      { week: 'Week 1', tasks: ['Fix remaining high-priority technical/audit issues', 'Rewrite titles/metas for high-impression low-CTR pages'] },
      { week: 'Week 2', tasks: ['Publish 1 search-intent service/local article', 'Update Google Business Profile posts & photos'] },
      { week: 'Week 3', tasks: ['Add internal links to underperforming service pages', 'Build 3–5 relevant local citations'] },
      { week: 'Week 4', tasks: ['Review GSC query movements & GA4 key events', 'Audit lead attribution and prepare next month report'] },
    ],
  });

  return callStructuredAI({
    websiteId: website.id,
    userId,
    analysisType: 'next_month_strategy',
    systemPrompt:
      'You are a Senior SEO Strategist. Based strictly on the provided monthly performance report, return ONLY valid JSON with keys: focus_summary, keywords_to_improve, high_impression_low_ctr_pages, technical_priorities, local_keywords_to_target, new_content_ideas, weekly_plan (array of {week, tasks: string[]}). Never invent metrics.',
    userPrompt: `Website: ${website.business_name} (${website.url})\nMonthly Report Data:\n${JSON.stringify(monthlyReport).slice(0, 3500)}`,
    fallback,
  });
}
