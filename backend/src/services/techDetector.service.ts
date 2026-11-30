import * as cheerio from 'cheerio';
import { env } from '../config/env.js';

export interface TechDetectionResult {
  detectedPlatform:
    | 'WordPress'
    | 'Shopify'
    | 'Wix'
    | 'Webflow'
    | 'Custom-coded website'
    | 'Other CMS'
    | 'Unknown / unable to determine';
  platformConfidence: 'high' | 'medium' | 'low' | 'unknown';
  frontendTech: string;
  frontendStatus: 'Detected' | 'Likely' | 'Unknown' | 'Not publicly detectable';
  backendTech: string;
  backendStatus: 'Detected' | 'Likely' | 'Unknown' | 'Not publicly detectable';
  databaseTech: string;
  databaseStatus: 'Detected' | 'Likely' | 'Unknown' | 'Not publicly detectable';
  serverInfo: string | null;
  detectedPlugins: string[];
  evidence: Array<{ signal: string; value: string; weight: 'strong' | 'moderate' | 'weak' }>;
}

async function safeFetch(url: string, method: 'GET' | 'HEAD' = 'GET') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.CRAWLER_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'SkeneticSEOIntelligenceBot/1.0 (+https://skeneticdigital.com)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function detectWebsiteTechnology(targetUrl: URL): Promise<TechDetectionResult> {
  const evidence: TechDetectionResult['evidence'] = [];
  const detectedPlugins: string[] = [];

  const res = await safeFetch(targetUrl.toString(), 'GET');
  const html = await res.text();
  const $ = cheerio.load(html);

  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });

  const serverHeader = headers['server'] || null;
  const poweredBy = headers['x-powered-by'] || '';
  const generatorMeta = $('meta[name="generator"]').attr('content') || '';

  if (serverHeader) {
    evidence.push({ signal: 'HTTP Server Header', value: serverHeader, weight: 'moderate' });
  }
  if (poweredBy) {
    evidence.push({ signal: 'X-Powered-By Header', value: poweredBy, weight: 'strong' });
  }
  if (generatorMeta) {
    evidence.push({ signal: 'Meta Generator', value: generatorMeta, weight: 'strong' });
  }

  // Platform scoring via multiple signals
  const scores: Record<string, number> = {
    WordPress: 0,
    Shopify: 0,
    Wix: 0,
    Webflow: 0,
    'Other CMS': 0,
  };

  // WordPress signals
  if (/wordpress/i.test(generatorMeta)) {
    scores.WordPress += 2;
  }
  if (html.includes('/wp-content/') || html.includes('/wp-includes/')) {
    scores.WordPress += 2;
    evidence.push({ signal: 'HTML Asset Path', value: '/wp-content/ or /wp-includes/', weight: 'strong' });
  }
  if (headers['link'] && headers['link'].includes('api.w.org')) {
    scores.WordPress += 2;
    evidence.push({ signal: 'HTTP Link Header', value: 'api.w.org REST API', weight: 'strong' });
  }

  // WordPress plugin detection
  if (/yoast seo/i.test(html) || html.includes('yoast-schema-graph')) {
    detectedPlugins.push('Yoast SEO');
    evidence.push({ signal: 'WordPress Plugin', value: 'Yoast SEO detected in HTML', weight: 'strong' });
  }
  if (/rank math/i.test(html) || html.includes('rank-math-schema')) {
    detectedPlugins.push('Rank Math');
    evidence.push({ signal: 'WordPress Plugin', value: 'Rank Math detected in HTML', weight: 'strong' });
  }
  if (/all in one seo/i.test(html) || html.includes('aioseo-schema')) {
    detectedPlugins.push('All in One SEO');
    evidence.push({ signal: 'WordPress Plugin', value: 'All in One SEO detected in HTML', weight: 'strong' });
  }
  if (/wp-rocket/i.test(html) || /wpr-lazyload/i.test(html)) {
    detectedPlugins.push('WP Rocket');
  }
  if (/google-site-kit/i.test(html) || /Site Kit by Google/i.test(html)) {
    detectedPlugins.push('Google Site Kit');
  }

  // Shopify signals
  if (headers['x-shopify-stage'] || headers['x-shopid']) {
    scores.Shopify += 2;
    evidence.push({ signal: 'Shopify HTTP Header', value: 'x-shopify-stage / x-shopid', weight: 'strong' });
  }
  if (html.includes('cdn.shopify.com') || html.includes('Shopify.theme')) {
    scores.Shopify += 2;
    evidence.push({ signal: 'Shopify Asset/JS', value: 'cdn.shopify.com / Shopify.theme', weight: 'strong' });
  }

  // Wix signals
  if (headers['x-wix-request-id'] || /wix\.com/i.test(generatorMeta)) {
    scores.Wix += 2;
    evidence.push({ signal: 'Wix Header/Generator', value: 'x-wix-request-id or Wix generator', weight: 'strong' });
  }
  if (html.includes('wixstatic.com') || html.includes('wix-dropdown-menu')) {
    scores.Wix += 2;
    evidence.push({ signal: 'Wix Asset Pattern', value: 'wixstatic.com', weight: 'strong' });
  }

  // Webflow signals
  if (/webflow/i.test(generatorMeta) || $('html').attr('data-wf-site')) {
    scores.Webflow += 2;
    evidence.push({ signal: 'Webflow Signature', value: 'data-wf-site / Webflow generator', weight: 'strong' });
  }
  if (html.includes('assets.website-files.com') || html.includes('webflow.js')) {
    scores.Webflow += 2;
    evidence.push({ signal: 'Webflow Assets', value: 'website-files.com / webflow.js', weight: 'strong' });
  }

  // Other CMS signals
  if (/drupal|joomla|squarespace|ghost|hubspot/i.test(generatorMeta)) {
    scores['Other CMS'] += 2;
  }

  // Frontend stack detection
  let frontendTech = 'HTML/CSS/JavaScript';
  let frontendStatus: TechDetectionResult['frontendStatus'] = 'Likely';

  if (html.includes('/_next/static/') || html.includes('__NEXT_DATA__')) {
    frontendTech = 'Next.js (React)';
    frontendStatus = 'Detected';
    evidence.push({ signal: 'Frontend Framework', value: '/_next/static/ or __NEXT_DATA__', weight: 'strong' });
  } else if (html.includes('data-reactroot') || html.includes('__REACT_DEVTOOLS') || /react-dom/i.test(html)) {
    frontendTech = 'React';
    frontendStatus = 'Detected';
    evidence.push({ signal: 'Frontend Framework', value: 'React runtime markers', weight: 'moderate' });
  } else if (html.includes('__NUXT__') || html.includes('/_nuxt/')) {
    frontendTech = 'Nuxt.js (Vue.js)';
    frontendStatus = 'Detected';
    evidence.push({ signal: 'Frontend Framework', value: '__NUXT__ / /_nuxt/', weight: 'strong' });
  } else if (html.includes('data-v-') || /vue(\.runtime)?(\.min)?\.js/i.test(html)) {
    frontendTech = 'Vue.js';
    frontendStatus = 'Likely';
    evidence.push({ signal: 'Frontend Framework', value: 'Vue.js markers', weight: 'moderate' });
  } else if ($('[ng-version]').length > 0 || html.includes('ng-version=')) {
    frontendTech = 'Angular';
    frontendStatus = 'Detected';
    evidence.push({ signal: 'Frontend Framework', value: 'ng-version attribute', weight: 'strong' });
  }

  // Backend stack detection (never invent!)
  let backendTech = 'Not publicly detectable';
  let backendStatus: TechDetectionResult['backendStatus'] = 'Not publicly detectable';

  if (/express/i.test(poweredBy)) {
    backendTech = 'Node.js / Express';
    backendStatus = 'Detected';
  } else if (/next\.js/i.test(poweredBy)) {
    backendTech = 'Node.js / Next.js';
    backendStatus = 'Detected';
  } else if (/php/i.test(poweredBy) || scores.WordPress >= 2) {
    backendTech = scores.WordPress >= 2 ? 'PHP (WordPress)' : `PHP (${poweredBy})`;
    backendStatus = /php/i.test(poweredBy) ? 'Detected' : 'Likely';
  } else if (/asp\.net/i.test(poweredBy) || headers['x-aspnet-version']) {
    backendTech = 'ASP.NET';
    backendStatus = 'Detected';
  } else if (/django|python|gunicorn|uvicorn/i.test(`${serverHeader || ''} ${poweredBy}`)) {
    backendTech = 'Python (Django / FastAPI / Flask)';
    backendStatus = 'Likely';
  } else if (headers['set-cookie'] && /laravel_session/i.test(headers['set-cookie'])) {
    backendTech = 'PHP / Laravel';
    backendStatus = 'Likely';
    evidence.push({ signal: 'Session Cookie', value: 'laravel_session', weight: 'moderate' });
  } else if (headers['set-cookie'] && /JSESSIONID/i.test(headers['set-cookie'])) {
    backendTech = 'Java / Spring Boot';
    backendStatus = 'Likely';
    evidence.push({ signal: 'Session Cookie', value: 'JSESSIONID', weight: 'moderate' });
  }

  // Database is almost never publicly detectable — be strictly honest
  const databaseTech = scores.WordPress >= 2 ? 'MySQL / MariaDB (standard WordPress stack)' : 'Not publicly detectable';
  const databaseStatus: TechDetectionResult['databaseStatus'] =
    scores.WordPress >= 2 ? 'Likely' : 'Not publicly detectable';

  // Determine final platform
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [topPlatform, topScore] = sorted[0];

  let detectedPlatform: TechDetectionResult['detectedPlatform'] = 'Unknown / unable to determine';
  let platformConfidence: TechDetectionResult['platformConfidence'] = 'unknown';

  if (topScore >= 4) {
    detectedPlatform = topPlatform as TechDetectionResult['detectedPlatform'];
    platformConfidence = 'high';
  } else if (topScore >= 2) {
    detectedPlatform = topPlatform as TechDetectionResult['detectedPlatform'];
    platformConfidence = 'medium';
  } else if (frontendStatus === 'Detected' || backendStatus === 'Detected') {
    detectedPlatform = 'Custom-coded website';
    platformConfidence = 'medium';
  } else if (html.length > 200) {
    detectedPlatform = 'Custom-coded website';
    platformConfidence = 'low';
  }

  return {
    detectedPlatform,
    platformConfidence,
    frontendTech,
    frontendStatus,
    backendTech,
    backendStatus,
    databaseTech,
    databaseStatus,
    serverInfo: serverHeader,
    detectedPlugins,
    evidence,
  };
}
