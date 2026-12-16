import {
  ArrowLeftRight,
  BarChart3,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  PiggyBank,
  Settings,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import type { NavSection, UserProfile } from '../types/expense';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  profile: UserProfile;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'transactions', label: 'Giao dịch', icon: ArrowLeftRight },
  { id: 'budgets', label: 'Ngân sách', icon: PiggyBank },
  { id: 'reports', label: 'Báo cáo', icon: BarChart3 },
  { id: 'goals', label: 'Mục tiêu tiết kiệm', icon: Target },
  { id: 'categories', label: 'Danh mục', icon: FolderKanban },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  profile,
  mobileOpen,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const initials =
    profile.name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'ND';

  const handleSelect = (id: NavSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200/90">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('overview')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0"
          >
            <Wallet className="w-4 h-4" />
          </span>
          <span>Sổ Chi Tiêu</span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Đóng menu điều hướng"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[42px] px-3 py-2 flex items-center gap-3 rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-teal-50 text-teal-800 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
              }`}
            >
              <Icon
                aria-hidden="true"
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-teal-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom User Profile & Sign Out */}
      <div className="p-3.5 border-t border-slate-100 shrink-0 space-y-2">
        <button
          type="button"
          onClick={() => handleSelect('settings')}
          className="w-full p-2 flex items-center gap-3 rounded-lg hover:bg-slate-50 transition-colors text-left cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0"
          >
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {profile.name}
            </p>
            <p className="text-xs text-slate-500 truncate">{profile.email}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onLogout();
          }}
          className="w-full min-h-[36px] px-3 py-1.5 flex items-center gap-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Đăng xuất</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-[248px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-xl">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
