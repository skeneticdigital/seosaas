import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';

export function WebsitesPage() {
  const [websites, setWebsites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    url: '',
    businessName: '',
    businessCategory: '',
    targetCountry: '',
    targetCity: '',
    businessAddress: '',
    primaryServices: '',
    targetAudience: '',
    contactInfo: '',
    targetKeywords: '',
  });

  const load = () => {
    setLoading(true);
    apiFetch('/websites')
      .then((res) => setWebsites(res.websites || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/websites', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowForm(false);
      setForm({
        name: '', url: '', businessName: '', businessCategory: '', targetCountry: '',
        targetCity: '', businessAddress: '', primaryServices: '', targetAudience: '',
        contactInfo: '', targetKeywords: '',
      });
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this website and all its SEO audit data?')) return;
    await apiFetch(`/websites/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Client Websites</h1>
          <p className="text-sm text-slate-500">Add a website to run automatic CMS/tech detection, SEO audit, Day 1 plan, and 12-month roadmap.</p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-950 text-white text-sm font-medium rounded-md hover:bg-slate-800"
        >
          <Plus className="w-4 h-4" />
          Add Website
        </button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">{error}</div>}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Add &amp; Analyze Website</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <input required placeholder="Website Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input required placeholder="Website URL (https://example.com) *" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input required placeholder="Business Name *" value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input required placeholder="Business Category (e.g. Digital Marketing Agency) *" value={form.businessCategory} onChange={(e) => setForm({ ...form, businessCategory: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input required placeholder="Target Country *" value={form.targetCountry} onChange={(e) => setForm({ ...form, targetCountry: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input required placeholder="Target City *" value={form.targetCity} onChange={(e) => setForm({ ...form, targetCity: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input placeholder="Business Address" value={form.businessAddress} onChange={(e) => setForm({ ...form, businessAddress: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input placeholder="Contact Info (Phone / Email)" value={form.contactInfo} onChange={(e) => setForm({ ...form, contactInfo: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input placeholder="Primary Services (comma-separated)" value={form.primaryServices} onChange={(e) => setForm({ ...form, primaryServices: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
            <input placeholder="Target Audience" value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <input placeholder="Target Keywords (optional, comma-separated)" value={form.targetKeywords} onChange={(e) => setForm({ ...form, targetKeywords: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md">Cancel</button>
            <button type="submit" disabled={submitting} className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
              {submitting ? 'Scanning & Auditing...' : 'Analyze Website'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading websites...</div>
        ) : websites.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Globe className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            No websites added yet. Click &ldquo;Add Website&rdquo; to start your first SEO audit.
          </div>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Website</th>
                <th className="px-4 py-3">Platform / Stack</th>
                <th className="px-4 py-3">Market</th>
                <th className="px-4 py-3">Health</th>
                <th className="px-4 py-3">Open Issues</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {websites.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`/websites/${w.id}`} className="font-medium text-blue-600 hover:underline">{w.name}</Link>
                    <div className="text-xs text-slate-500">{w.url}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-800">{w.detected_platform || 'Pending'}</div>
                    <div className="text-xs text-slate-500">{w.frontend_tech || ''}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{w.target_city}, {w.target_country}</td>
                  <td className="px-4 py-3 font-semibold">{w.health_score !== null ? `${w.health_score}/100` : 'N/A'}</td>
                  <td className="px-4 py-3">{w.open_issues ?? 0}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <Link to={`/websites/${w.id}`} className="px-3 py-1 text-xs bg-slate-900 text-white rounded">Open</Link>
                    <button onClick={() => handleDelete(w.id)} className="p-1 text-slate-400 hover:text-red-600" title="Delete">
                      <Trash2 className="w-4 h-4 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
