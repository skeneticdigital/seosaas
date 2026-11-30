import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export function LeadsPage() {
  const [websites, setWebsites] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [form, setForm] = useState({
    websiteId: '',
    leadName: '',
    contactInfo: '',
    source: 'Organic Google Search',
    landingPage: '',
    leadDate: new Date().toISOString().slice(0, 10),
    keyword: '',
    notes: '',
  });

  const load = () => {
    apiFetch('/leads').then((res) => {
      setLeads(res.leads || []);
      setSummary(res.summary);
    });
  };

  useEffect(() => {
    apiFetch('/websites').then((res) => {
      const list = res.websites || [];
      setWebsites(list);
      if (list.length) setForm((f) => ({ ...f, websiteId: String(list[0].id) }));
    });
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/leads', {
      method: 'POST',
      body: JSON.stringify({ ...form, websiteId: Number(form.websiteId) }),
    });
    setForm((f) => ({ ...f, leadName: '', contactInfo: '', landingPage: '', keyword: '', notes: '' }));
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">SEO Leads &amp; Attribution</h1>
        <p className="text-sm text-slate-500">Track real inbound leads separately from traffic metrics.</p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">Total Leads</div><div className="text-xl font-semibold mt-1">{summary.totalLeads}</div></div>
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">Organic + GBP Leads</div><div className="text-xl font-semibold mt-1">{summary.organicLeads}</div></div>
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">Converted Leads</div><div className="text-xl font-semibold mt-1">{summary.convertedLeads}</div></div>
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">Conversion Rate</div><div className="text-xl font-semibold mt-1">{summary.conversionRate}%</div></div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
        <select required value={form.websiteId} onChange={(e) => setForm({ ...form, websiteId: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md">
          <option value="">Select Website *</option>
          {websites.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <input required placeholder="Lead Name *" value={form.leadName} onChange={(e) => setForm({ ...form, leadName: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <input required placeholder="Contact (Email / Phone) *" value={form.contactInfo} onChange={(e) => setForm({ ...form, contactInfo: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md">
          <option>Organic Google Search</option>
          <option>Google Business Profile</option>
          <option>Direct</option>
          <option>Referral</option>
          <option>Paid Advertising</option>
          <option>Other</option>
        </select>
        <input placeholder="Landing Page URL" value={form.landingPage} onChange={(e) => setForm({ ...form, landingPage: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <input type="date" value={form.leadDate} onChange={(e) => setForm({ ...form, leadDate: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <input placeholder="Attributed Keyword (only if verified)" value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <input placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
        <button type="submit" className="px-4 py-2 bg-slate-950 text-white text-sm font-medium rounded-md">Record Lead</button>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs text-slate-500 uppercase">
            <tr><th className="p-3">Lead</th><th className="p-3">Website</th><th className="p-3">Source</th><th className="p-3">Date</th><th className="p-3">Status</th></tr>
          </thead>
          <tbody className="divide-y">
            {leads.map((l) => (
              <tr key={l.id}>
                <td className="p-3"><div className="font-medium">{l.lead_name}</div><div className="text-xs text-slate-500">{l.contact_info}</div></td>
                <td className="p-3 text-slate-600">{l.website_name}</td>
                <td className="p-3">{l.source}</td>
                <td className="p-3 text-xs">{String(l.lead_date).slice(0, 10)}</td>
                <td className="p-3">
                  <select
                    value={l.lead_status}
                    onChange={(e) => apiFetch(`/leads/${l.id}`, { method: 'PATCH', body: JSON.stringify({ leadStatus: e.target.value }) }).then(load)}
                    className="text-xs border border-slate-300 rounded px-2 py-1"
                  >
                    <option>New</option><option>Contacted</option><option>Qualified</option><option>Converted</option><option>Lost</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
