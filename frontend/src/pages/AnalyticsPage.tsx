import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export function AnalyticsPage() {
  const [websites, setWebsites] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [data, setData] = useState<any>(null);
  const [gscProp, setGscProp] = useState('');
  const [ga4Prop, setGa4Prop] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    apiFetch('/websites').then((res) => {
      const list = res.websites || [];
      setWebsites(list);
      if (list.length) setSelectedId(String(list[0].id));
    });
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    apiFetch(`/integrations/${selectedId}/metrics`).then((res) => {
      setData(res);
      setGscProp(res.connections?.gsc?.property_url || '');
      setGa4Prop(res.connections?.ga4?.ga4_property_id || '');
    });
  }, [selectedId]);

  const connectGoogle = async (service: 'gsc' | 'ga4' | 'both') => {
    setMsg('');
    try {
      const res = await apiFetch<{ url: string }>(`/integrations/google/auth-url?websiteId=${selectedId}&service=${service}`);
      window.location.href = res.url;
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  const syncGsc = async () => {
    setMsg('');
    try {
      await apiFetch(`/integrations/${selectedId}/gsc/property`, { method: 'POST', body: JSON.stringify({ propertyUrl: gscProp }) });
      const res = await apiFetch<{ syncedDays: number }>(`/integrations/${selectedId}/gsc/sync`, { method: 'POST' });
      setMsg(`Synced ${res.syncedDays} days of real Search Console metrics.`);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Google Search Console &amp; GA4</h1>
          <p className="text-sm text-slate-500">Connect official Google APIs via OAuth 2.0. Only real synced data is displayed.</p>
        </div>
        <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="min-w-[220px] px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
          {websites.length === 0 ? (
            <option value="">No websites added yet</option>
          ) : (
            websites.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)
          )}
        </select>
      </div>

      {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded text-sm text-blue-800">{msg}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold">Google Search Console</h2>
          <div className="text-xs text-slate-600">
            Status: {data?.connections?.gsc ? `Connected (${data.connections.gsc.google_email})` : 'Not connected'}
          </div>
          <div className="flex gap-2">
            <input placeholder="Property URL (e.g. sc-domain:example.com)" value={gscProp} onChange={(e) => setGscProp(e.target.value)} className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md" />
            <button onClick={syncGsc} className="px-3 py-2 text-xs bg-slate-950 text-white rounded-md">Sync 30d</button>
          </div>
          <button onClick={() => connectGoogle('gsc')} className="px-4 py-2 text-xs border border-slate-300 rounded-md hover:bg-slate-50">
            Connect Google Search Console (OAuth)
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-semibold">Google Analytics 4</h2>
          <div className="text-xs text-slate-600">
            Status: {data?.connections?.ga4 ? `Connected (${data.connections.ga4.google_email})` : 'Not connected'}
          </div>
          <div className="flex gap-2">
            <input placeholder="GA4 Property ID (e.g. 123456789)" value={ga4Prop} onChange={(e) => setGa4Prop(e.target.value)} className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md" />
            <button
              onClick={() => apiFetch(`/integrations/${selectedId}/ga4/property`, { method: 'POST', body: JSON.stringify({ ga4PropertyId: ga4Prop }) }).then(() => setMsg('GA4 Property ID saved.'))}
              className="px-3 py-2 text-xs bg-slate-950 text-white rounded-md"
            >
              Save ID
            </button>
          </div>
          <button onClick={() => connectGoogle('ga4')} className="px-4 py-2 text-xs border border-slate-300 rounded-md hover:bg-slate-50">
            Connect Google Analytics 4 (OAuth)
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold mb-3">Synced Search Console Daily Metrics ({data?.gscMetrics?.length || 0} days)</h2>
        {!data?.gscMetrics?.length ? (
          <p className="text-sm text-slate-400">No Search Console records synced yet for this website.</p>
        ) : (
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b text-slate-500">
              <tr><th className="p-2">Date</th><th className="p-2">Clicks</th><th className="p-2">Impressions</th><th className="p-2">CTR</th><th className="p-2">Avg Position</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.gscMetrics.slice(-14).map((m: any) => (
                <tr key={m.id}>
                  <td className="p-2">{String(m.metric_date).slice(0, 10)}</td>
                  <td className="p-2 font-medium">{m.clicks}</td>
                  <td className="p-2">{m.impressions}</td>
                  <td className="p-2">{(Number(m.ctr) * 100).toFixed(2)}%</td>
                  <td className="p-2">{m.avg_position}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
