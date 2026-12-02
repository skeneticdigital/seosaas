import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function ReportsPage() {
  const [websites, setWebsites] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [reports, setReports] = useState<any[]>([]);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    apiFetch('/websites').then((res) => {
      const list = res.websites || [];
      setWebsites(list);
      if (list.length) setSelectedId(String(list[0].id));
    });
  }, []);

  const loadReports = () => {
    if (!selectedId) return;
    apiFetch(`/reports/${selectedId}/monthly`).then((res) => setReports(res.reports || []));
  };

  useEffect(loadReports, [selectedId]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await apiFetch(`/reports/${selectedId}/monthly/generate`, {
        method: 'POST',
        body: JSON.stringify({ reportMonth: month }),
      });
      loadReports();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Monthly Performance &amp; PDF Reports</h1>
        <p className="text-sm text-slate-500 mt-1">
          Generate monthly SEO performance summaries, next-month AI strategies, and Skenetic Digital branded PDFs.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1 min-w-[220px] flex-1 max-w-xs">
          <label className="text-xs font-medium text-slate-600">Select Website</label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {websites.length === 0 ? (
              <option value="">No websites added yet</option>
            ) : (
              websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-slate-600">Report Month</label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <button
          onClick={handleGenerate}
          disabled={!selectedId || generating}
          className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white text-sm font-medium rounded-md disabled:opacity-50"
        >
          {generating ? 'Generating...' : 'Generate Monthly Report'}
        </button>
      </div>

      {selectedId && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold mb-3">Download Skenetic Digital Branded PDF Reports</h2>
          <div className="flex flex-wrap gap-2">
            {['audit', 'day1', 'onpage', 'local', 'monthly', 'roadmap', 'competitor'].map((type) => (
              <a
                key={type}
                href={`/api/reports/${selectedId}/pdf?type=${type}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-300 rounded-md hover:bg-slate-50 capitalize"
              >
                <Download className="w-3.5 h-3.5" />
                {type} PDF
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        {reports.map((r) => {
          const rep = typeof r.report_json === 'string' ? JSON.parse(r.report_json) : r.report_json;
          const strat = typeof r.next_month_strategy_json === 'string' ? JSON.parse(r.next_month_strategy_json) : r.next_month_strategy_json;
          return (
            <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">Report: {r.report_month}</h3>
                <span className="text-xs text-slate-500">Health Score: {rep?.healthScore ?? 'N/A'}/100</span>
              </div>
              <div className="text-xs text-slate-600">
                GSC: {rep?.dataAvailability?.searchConsole} · GA4: {rep?.dataAvailability?.analytics4}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 bg-slate-50 rounded">Clicks: <strong>{rep?.metrics?.organicClicks ?? 'Insufficient data'}</strong></div>
                <div className="p-2.5 bg-slate-50 rounded">Impressions: <strong>{rep?.metrics?.impressions ?? 'Insufficient data'}</strong></div>
                <div className="p-2.5 bg-slate-50 rounded">Total Leads: <strong>{rep?.metrics?.totalLeads ?? 0}</strong></div>
                <div className="p-2.5 bg-slate-50 rounded">Tasks Done: <strong>{rep?.tasks?.completed ?? 0}</strong></div>
              </div>
              {strat?.focus_summary && (
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded text-xs">
                  <div className="font-semibold text-blue-900 mb-1">Next Month AI SEO Strategy</div>
                  <p className="text-blue-800">{strat.focus_summary}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
