import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export function AdminPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [form, setForm] = useState({ fullName: '', email: '', password: '', role: 'seo_manager' });
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch('/admin/users').then((res) => setUsers(res.users || []));
    apiFetch('/admin/overview').then(setOverview);
  };

  useEffect(load, []);

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/admin/users', { method: 'POST', body: JSON.stringify(form) });
      setForm({ fullName: '', email: '', password: '', role: 'seo_manager' });
      setMsg('Authorized user created.');
      load();
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Super Admin Panel</h1>
          <p className="text-sm text-slate-500">Manage authorized Skenetic Digital accounts, AI usage, integrations, and backups.</p>
        </div>
        <a href="/api/admin/backup" className="px-4 py-2 text-xs bg-slate-950 text-white rounded-md">
          Export JSON Backup
        </a>
      </div>

      {msg && <div className="p-3 bg-blue-50 border border-blue-200 rounded text-sm text-blue-800">{msg}</div>}

      {overview && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">AI Calls Logged</div><div className="text-xl font-semibold mt-1">{overview.aiUsage?.total_calls || 0}</div></div>
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">OpenAI API</div><div className="text-sm font-semibold mt-1">{overview.integrations?.openaiConfigured ? 'Configured' : 'Fallback Mode'}</div></div>
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">Google OAuth</div><div className="text-sm font-semibold mt-1">{overview.integrations?.googleOAuthConfigured ? 'Configured' : 'Not Configured'}</div></div>
          <div className="bg-white border border-slate-200 rounded-lg p-4"><div className="text-xs text-slate-500">Recent Audits</div><div className="text-xl font-semibold mt-1">{overview.recentAudits?.length || 0}</div></div>
        </div>
      )}

      <form onSubmit={createUser} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold">Create Authorized User Account</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input required placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <input required type="password" minLength={8} placeholder="Password (min 8)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="px-3 py-2 text-sm border border-slate-300 rounded-md">
            <option value="seo_manager">SEO Manager</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </div>
        <button type="submit" className="px-4 py-2 bg-slate-950 text-white text-sm rounded-md">Create Account</button>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs text-slate-500 uppercase">
            <tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Role</th><th className="p-3">Status</th></tr>
          </thead>
          <tbody className="divide-y">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="p-3 font-medium">{u.full_name}</td>
                <td className="p-3 text-slate-600">{u.email}</td>
                <td className="p-3">{u.role}</td>
                <td className="p-3">{u.is_active ? 'Active' : 'Disabled'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
