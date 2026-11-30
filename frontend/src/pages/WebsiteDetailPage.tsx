import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { RefreshCw, Download, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';

type Tab = 'tech' | 'audit' | 'onpage' | 'local' | 'tasks' | 'ai' | 'competitors';

export function WebsiteDetailPage() {
  const { id } = useParams();
  const [tab, setTab] = useState<Tab>('tech');
  const [detail, setDetail] = useState<any>(null);
  const [issues, setIssues] = useState<any[]>([]);
  const [pages, setPages] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [roadmap, setRoadmap] = useState<any>(null);
  const [localSeo, setLocalSeo] = useState<any>(null);
  const [competitors, setCompetitors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [auditing, setAuditing] = useState(false);

  // AI Specialist state
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Competitor form
  const [compName, setCompName] = useState('');
  const [compUrl, setCompUrl] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [d, iss, pgs, tks, rm, loc, cmp] = await Promise.all([
        apiFetch(`/websites/${id}`),
        apiFetch(`/seo/${id}/issues`),
        apiFetch(`/seo/${id}/pages`),
        apiFetch(`/seo/${id}/tasks`),
        apiFetch(`/seo/${id}/roadmap`),
        apiFetch(`/seo/${id}/local-seo`),
        apiFetch(`/seo/${id}/competitors`),
      ]);
      setDetail(d);
      setIssues(iss.issues || []);
      setPages(pgs.pages || []);
      setTasks(tks.tasks || []);
      setRoadmap(rm.roadmap?.roadmap_json ? (typeof rm.roadmap.roadmap_json === 'string' ? JSON.parse(rm.roadmap.roadmap_json) : rm.roadmap.roadmap_json) : null);
      setLocalSeo(loc);
      setCompetitors(cmp.competitors || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [id]);

  const handleReAudit = async () => {
    setAuditing(true);
    try {
      await apiFetch(`/websites/${id}/audit`, { method: 'POST' });
      await loadAll();
    } finally {
      setAuditing(false);
    }
  };

  const updateIssueStatus = async (issueId: number, status: string, verificationStatus?: string) => {
    await apiFetch(`/seo/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, verificationStatus }),
    });
    loadAll();
  };

  const optimizePage = async (pageId: number) => {
    await apiFetch(`/seo/${id}/pages/${pageId}/optimize`, { method: 'POST' });
    loadAll();
  };

  const updateTask = async (taskId: number, status: string, verify?: boolean) => {
    await apiFetch(`/seo/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, verify }),
    });
    loadAll();
  };

  const askAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim()) return;
    setAiLoading(true);
    try {
      const res = await apiFetch(`/seo/${id}/ai-specialist`, {
        method: 'POST',
        body: JSON.stringify({ question: aiQuestion }),
      });
      setAiAnswer(res.answer);
    } finally {
      setAiLoading(false);
    }
  };

  const addCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/seo/${id}/competitors`, {
      method: 'POST',
      body: JSON.stringify({ name: compName, url: compUrl }),
    });
    setCompName('');
    setCompUrl('');
    loadAll();
  };

  if (loading || !detail) {
    return <div className="p-6 text-sm text-slate-500">Loading SEO workspace...</div>;
  }

  const { website, technology, platformGuide } = detail;
  const tabs: Array<{ key: Tab; label: string }> = [
    { key: 'tech', label: 'Tech & Platform Guide' },
    { key: 'audit', label: `SEO Audit (${issues.length})` },
    { key: 'onpage', label: `On-Page SEO (${pages.length})` },
    { key: 'local', label: 'Local SEO' },
    { key: 'tasks', label: `Action Plan & Roadmap (${tasks.length})` },
    { key: 'ai', label: 'AI SEO Specialist' },
    { key: 'competitors', label: `Competitors (${competitors.length})` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{website.name}</h1>
          <p className="text-xs text-slate-500">
            {website.url} · {website.business_category} · {website.target_city}, {website.target_country}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="px-3 py-1.5 rounded-md bg-slate-100 text-sm font-semibold">
            Health Score: {website.health_score ?? 'N/A'}/100
          </div>
          <button
            onClick={handleReAudit}
            disabled={auditing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-950 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
            {auditing ? 'Auditing...' : 'Re-Run Audit'}
          </button>
          <a
            href={`/api/reports/${id}/pdf?type=audit`}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </a>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.key
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'tech' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-base font-semibold mb-4">Technology Detection Report</h2>
            {technology ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-xs text-slate-500">Detected Platform</div>
                  <div className="font-semibold mt-1">{technology.detected_platform}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Confidence: {technology.platform_confidence}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-xs text-slate-500">Frontend Technology</div>
                  <div className="font-semibold mt-1">{technology.frontend_tech}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Status: {technology.frontend_status}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-xs text-slate-500">Backend Technology</div>
                  <div className="font-semibold mt-1">{technology.backend_tech}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Status: {technology.backend_status}</div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-xs text-slate-500">Database Technology</div>
                  <div className="font-semibold mt-1">{technology.database_tech}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Status: {technology.database_status}</div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No technology report yet. Click Re-Run Audit.</p>
            )}
          </div>

          {platformGuide && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="text-base font-semibold">
                Platform-Specific Implementation Guide ({platformGuide.mode === 'wordpress' ? 'WordPress' : platformGuide.frontendTech})
              </h2>
              {platformGuide.mode === 'wordpress' ? (
                <div className="space-y-4">
                  {platformGuide.recommendedPlugins.map((p: any, idx: number) => (
                    <div key={idx} className="p-4 border border-slate-200 rounded-md space-y-1 text-sm">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <p className="text-slate-600"><strong>Why:</strong> {p.whyNeeded}</p>
                      <p className="text-slate-600"><strong>Install:</strong> {p.installSteps}</p>
                      <p className="text-slate-600"><strong>Configure:</strong> {p.configSteps}</p>
                      <p className="text-slate-600"><strong>Verify:</strong> {p.validation}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-3 rounded">{platformGuide.note}</p>
                  {platformGuide.tasks.map((t: any, idx: number) => (
                    <div key={idx} className="p-4 border border-slate-200 rounded-md space-y-2 text-sm">
                      <div className="font-semibold text-slate-900">{t.task}</div>
                      <div className="text-xs text-slate-500">Likely file: <code>{t.likelyFile}</code></div>
                      <pre className="p-3 bg-slate-950 text-slate-100 rounded text-xs overflow-x-auto">{t.recommendedCode}</pre>
                      <div className="text-xs text-slate-600"><strong>Test:</strong> {t.howToTest}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Issue &amp; Affected URL</th>
                <th className="px-4 py-3">Implementation Guide</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {issues.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-3 align-top">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      i.severity === 'Critical' ? 'bg-red-100 text-red-700' :
                      i.severity === 'High' ? 'bg-amber-100 text-amber-800' :
                      'bg-slate-100 text-slate-700'
                    }`}>{i.severity}</span>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-slate-900">{i.issue_name}</div>
                    <div className="text-xs text-slate-500 break-all">{i.page_url}</div>
                    <div className="text-xs text-slate-600 mt-1">{i.why_it_matters}</div>
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-slate-600 whitespace-pre-line max-w-md">
                    {i.implementation_instructions}
                  </td>
                  <td className="px-4 py-3 align-top space-y-1">
                    <select
                      value={i.status}
                      onChange={(e) => updateIssueStatus(i.id, e.target.value)}
                      className="text-xs border border-slate-300 rounded px-2 py-1"
                    >
                      <option>Pending</option>
                      <option>In Progress</option>
                      <option>Completed</option>
                    </select>
                    <div className="text-[11px] text-slate-500">Verify: {i.verification_status}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'onpage' && (
        <div className="space-y-4">
          {pages.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="text-xs uppercase font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 mr-2">{p.page_type}</span>
                  <span className="text-sm font-medium text-blue-600 break-all">{p.url}</span>
                </div>
                <button
                  onClick={() => optimizePage(p.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Generate AI Optimization
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="font-semibold text-slate-500 mb-1">BEFORE (Current Live)</div>
                  <div><strong>Title:</strong> {p.title || 'MISSING'}</div>
                  <div className="mt-1"><strong>Meta:</strong> {p.meta_description || 'MISSING'}</div>
                  <div className="mt-1"><strong>H1:</strong> {p.h1_text || 'MISSING'} · <strong>Words:</strong> {p.word_count} · <strong>Missing Alt:</strong> {p.images_missing_alt}</div>
                </div>
                <div className="p-3 bg-emerald-50/60 rounded border border-emerald-200">
                  <div className="font-semibold text-emerald-800 mb-1">AFTER (Recommended — Manual Approval)</div>
                  <div><strong>Title:</strong> {p.recommended_title || 'Click Generate AI Optimization'}</div>
                  <div className="mt-1"><strong>Meta:</strong> {p.recommended_meta_description || '—'}</div>
                  <div className="mt-1"><strong>Primary Keyword:</strong> {p.primary_keyword || '—'}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'local' && localSeo && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-base font-semibold mb-2">Google Business Profile &amp; NAP Checklist</h2>
            <p className="text-xs text-slate-500 mb-4">{localSeo.gbpApiStatus}</p>
            <div className="space-y-2">
              {localSeo.gbpChecklist.map((c: any, idx: number) => (
                <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded text-sm">
                  <div className="font-medium text-slate-900">{c.step}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{c.detail}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-base font-semibold mb-3">LocalBusiness JSON-LD Schema</h2>
            <pre className="p-3 bg-slate-950 text-slate-100 rounded text-xs overflow-x-auto">
              {JSON.stringify(localSeo.localBusinessSchema, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold">Day 1 &amp; Active SEO Action Plan</h2>
            {tasks.map((t) => (
              <div key={t.id} className="p-4 border border-slate-200 rounded-md flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 font-medium">{t.priority}</span>
                    <span className="font-medium text-sm text-slate-900">{t.title}</span>
                  </div>
                  <p className="text-xs text-slate-600">{t.description}</p>
                  <p className="text-xs text-slate-500"><strong>Platform Guide:</strong> {t.platform_instructions}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={t.status}
                    onChange={(e) => updateTask(t.id, e.target.value)}
                    className="text-xs border border-slate-300 rounded px-2 py-1"
                  >
                    <option>Pending</option>
                    <option>In Progress</option>
                    <option>Completed</option>
                  </select>
                </div>
              </div>
            ))}
          </div>

          {roadmap && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="text-base font-semibold">3–12 Month Customized SEO Roadmap</h2>
              <p className="text-xs text-slate-500">{roadmap.disclaimer}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(roadmap.phases || []).map((ph: any, idx: number) => (
                  <div key={idx} className="p-4 border border-slate-200 rounded-md space-y-2">
                    <div className="font-semibold text-sm text-slate-900">{ph.phase}</div>
                    <ul className="list-disc pl-4 text-xs text-slate-600 space-y-1">
                      {(ph.deliverables || []).map((d: string, j: number) => <li key={j}>{d}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'ai' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold">AI SEO Specialist Consultant</h2>
          <form onSubmit={askAi} className="flex gap-2">
            <input
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Ask a specific SEO question (e.g., How should we optimize our service page metadata?)"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
            <button type="submit" disabled={aiLoading} className="px-4 py-2 bg-slate-950 text-white text-sm rounded-md">
              {aiLoading ? 'Analyzing...' : 'Ask Specialist'}
            </button>
          </form>
          {aiAnswer && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm pt-2">
              {Object.entries(aiAnswer).map(([k, v]) => (
                <div key={k} className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-xs font-semibold uppercase text-slate-500 mb-1">{k.replace(/_/g, ' ')}</div>
                  <div className="text-slate-800 whitespace-pre-line">{String(v)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'competitors' && (
        <div className="space-y-4">
          <form onSubmit={addCompetitor} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap gap-3">
            <input required placeholder="Competitor Name" value={compName} onChange={(e) => setCompName(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input required placeholder="https://competitor.com" value={compUrl} onChange={(e) => setCompUrl(e.target.value)} className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <button type="submit" className="px-4 py-2 bg-slate-950 text-white text-sm rounded-md">Analyze Competitor</button>
          </form>
          {competitors.map((c) => {
            const analysis = typeof c.analysis_json === 'string' ? JSON.parse(c.analysis_json) : c.analysis_json;
            return (
              <div key={c.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-sm">
                <div className="font-semibold">{c.name} <span className="text-xs text-slate-500 font-normal">({c.url})</span></div>
                <div className="text-xs text-slate-600"><strong>Title:</strong> {analysis?.title || 'N/A'}</div>
                <div className="text-xs text-slate-600"><strong>H1:</strong> {analysis?.h1 || 'N/A'} · <strong>Words:</strong> {analysis?.wordCount || 0}</div>
                <div className="text-xs text-slate-500">{analysis?.note}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
