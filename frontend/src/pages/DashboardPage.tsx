import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Clock, Globe, MousePointerClick, TrendingUp, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/dashboard/overview')
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="animate-pulse space-y-4"><div className="h-8 bg-slate-200 rounded w-64" /><div className="grid grid-cols-2 md:grid-cols-5 gap-4">{Array.from({ length: 10 }).map((_, i) => <div key={i} className="h-24 bg-slate-200 rounded-lg" />)}</div></div>;
  }

  if (error) {
    return <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>;
  }

  const k = data.kpis;
  const kpiCards = [
    { label: 'Total Websites', value: k.totalWebsites, icon: Globe },
    { label: 'Active SEO Projects', value: k.activeProjects, icon: TrendingUp },
    { label: 'Under Audit', value: k.websitesUnderAudit, icon: Clock },
    { label: 'Completed Tasks', value: k.completedTasks, icon: CheckCircle2 },
    { label: 'Pending Tasks', value: k.pendingTasks, icon: AlertTriangle },
    { label: 'Organic Clicks (30d)', value: k.totalOrganicClicks.toLocaleString(), icon: MousePointerClick },
    { label: 'Impressions (30d)', value: k.totalImpressions.toLocaleString(), icon: TrendingUp },
    { label: 'Avg Search Position', value: k.avgSearchPosition ?? 'No GSC Data', icon: TrendingUp },
    { label: 'Total Leads', value: k.totalLeads, icon: Users },
    { label: 'Avg SEO Health', value: k.avgHealthScore !== null ? `${k.avgHealthScore}/100` : 'N/A', icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">SEO Operations Dashboard</h1>
          <p className="text-sm text-slate-500">Live metrics from Skenetic Digital database and connected Google APIs.</p>
        </div>
        <Link
          to="/websites"
          className="px-4 py-2 bg-slate-950 text-white text-sm font-medium rounded-md hover:bg-slate-800"
        >
          + Add Website
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-medium">{c.label}</span>
                <Icon className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-xl font-semibold text-slate-900">{c.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Monthly Organic Progress (Google Search Console)</h2>
          {data.monthlyProgress.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-400 border border-dashed border-slate-200 rounded-md">
              No Search Console data synced yet. Connect GSC in the GSC &amp; GA4 tab.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.monthlyProgress}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="clicks" stroke="#2563eb" strokeWidth={2} name="Clicks" />
                  <Line type="monotone" dataKey="impressions" stroke="#0f172a" strokeWidth={2} name="Impressions" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Websites Requiring Attention</h2>
          {data.attentionWebsites.length === 0 ? (
            <p className="text-sm text-slate-400">No websites currently flagged for urgent attention.</p>
          ) : (
            <div className="space-y-3">
              {data.attentionWebsites.map((w: any) => (
                <Link
                  key={w.id}
                  to={`/websites/${w.id}`}
                  className="block p-3 rounded-md border border-slate-200 hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-900 truncate">{w.name}</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                      Score: {w.health_score ?? 'N/A'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {w.urgent_issues} critical/high open issues
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Upcoming SEO Tasks</h2>
          {data.upcomingTasks.length === 0 ? (
            <p className="text-sm text-slate-400">No pending tasks. Add a website to generate a Day 1 SEO plan.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.upcomingTasks.map((t: any) => (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link to={`/websites/${t.website_id}`} className="text-sm font-medium text-slate-900 hover:text-blue-600 block truncate">
                      {t.title}
                    </Link>
                    <span className="text-xs text-slate-500">{t.website_name} · {t.phase}</span>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">{t.priority}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Recent SEO Activities</h2>
          {data.recentActivities.length === 0 ? (
            <p className="text-sm text-slate-400">No activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentActivities.map((a: any) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-medium text-slate-800">{a.action}</span>
                    {a.website_name && <span className="text-slate-500"> · {a.website_name}</span>}
                  </div>
                  <span className="text-slate-400">{new Date(a.created_at).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
