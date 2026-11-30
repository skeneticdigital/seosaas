import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Globe,
  BarChart3,
  Users,
  FileText,
  Shield,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Layout() {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/websites', label: 'Websites & SEO', icon: Globe },
    { to: '/analytics', label: 'GSC & GA4', icon: BarChart3 },
    { to: '/leads', label: 'SEO Leads', icon: Users },
    { to: '/reports', label: 'Monthly & PDF Reports', icon: FileText },
  ];

  if (user?.role === 'super_admin') {
    navItems.push({ to: '/admin', label: 'Super Admin', icon: Shield });
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`${
          collapsed ? 'w-16' : 'w-64'
        } bg-slate-950 text-slate-200 flex flex-col transition-all duration-200 shrink-0`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
          {!collapsed && (
            <div className="truncate">
              <div className="text-sm font-semibold text-white tracking-tight">Skenetic Digital</div>
              <div className="text-[11px] text-slate-400">SEO Intelligence</div>
            </div>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 py-4 px-2 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          {!collapsed && user && (
            <div className="mb-2 px-2">
              <div className="text-xs font-medium text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {user.role === 'super_admin' ? 'Super Admin' : 'SEO Manager'}
              </div>
            </div>
          )}
          <button
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="max-w-7xl mx-auto p-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
