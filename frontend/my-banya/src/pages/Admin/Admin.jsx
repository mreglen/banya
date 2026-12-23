// src/pages/Admin/Admin.jsx
import { useMemo } from 'react';
import { Outlet, useLocation, NavLink } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useUnreadBookingsCount } from '../../hooks/useUnreadBookingsCount';
import { useBookingNotifyAlerts } from '../../hooks/useBookingNotifyAlerts';
import { useHasAccess } from '../../hooks/useHasAccess';
import { getAdminPageTitle, getDesktopNavSections, isNavPathActive } from '../../config/adminNavConfig';
import AdminMobileEntryRedirect from '../../components/Admin/AdminMobileEntryRedirect';
import MobileBottomNav from '../../components/Admin/MobileBottomNav';
import SeoHead from '../../components/Seo/SeoHead';
import { logout } from '../../redux/slices/adminApi';
import {
  LayoutDashboard,
  CalendarDays,
  Globe,
  ShoppingCart,
  Wallet,
  Barcode,
  FilePlus2,
  FileMinus2,
  Trash2,
  ClipboardList,
  Tag,
  Home,
  Users,
  ShieldCheck,
  History,
  Hotel,
  Settings,
  LogOut,
} from 'lucide-react';

const ICONS = {
  dashboard: LayoutDashboard,
  calendar: CalendarDays,
  globe: Globe,
  cart: ShoppingCart,
  wallet: Wallet,
  barcode: Barcode,
  filePlus: FilePlus2,
  fileMinus: FileMinus2,
  trash: Trash2,
  clipboard: ClipboardList,
  tag: Tag,
  home: Home,
  users: Users,
  shield: ShieldCheck,
  history: History,
  hotel: Hotel,
  settings: Settings,
};

function NavItem({ item, pathname, badge }) {
  const Icon = ICONS[item.icon] || LayoutDashboard;
  const active = isNavPathActive(pathname, item);

  return (
    <NavLink
      to={item.path}
      end={item.matchExact}
      className={`flex items-center px-4 py-2.5 rounded-xl transition ${
        active
          ? 'bg-green-100 text-green-800 border border-green-200 font-medium'
          : 'text-gray-700 hover:bg-green-50 hover:text-green-700'
      }`}
    >
      <Icon className="w-5 h-5 mr-3 shrink-0" />
      <span className="flex-1 truncate">{item.label}</span>
      {badge > 0 && (
        <span className="ml-2 min-w-[1.25rem] h-5 px-1.5 rounded-full bg-red-500 text-white text-xs font-semibold flex items-center justify-center">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </NavLink>
  );
}

function Admin() {
  const location = useLocation();
  const { user } = useSelector((state) => state.auth);
  const hasAccess = useHasAccess();

  const pageTitle = getAdminPageTitle(location.pathname);

  const handleLogout = async () => {
    await logout();
    window.location.replace('/admin/login');
  };

  const canViewBookings = hasAccess('bookings:view');
  const unreadBookingsCount = useUnreadBookingsCount({ skip: !canViewBookings });
  useBookingNotifyAlerts();

  const sections = useMemo(
    () => getDesktopNavSections(hasAccess, user),
    [hasAccess, user]
  );

  const DesktopSidebar = () => (
    <aside className="hidden md:flex w-64 shrink-0 h-screen sticky top-0 bg-white shadow-lg border-r border-gray-200 flex-col overflow-hidden">
      <div className="p-6 border-b border-gray-200 shrink-0">
        <NavLink to="/admin/" className="text-2xl font-bold text-gray-800 hover:text-green-700 transition">
          Админ панель
        </NavLink>
        <NavLink to="/" className="text-sm text-gray-500 mt-1 hover:underline block">
          Николаевские бани
        </NavLink>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-hide p-4">
        {sections.map((section, idx) => (
          <div key={section.section || 'main'} className={idx > 0 ? 'mt-5' : ''}>
            {section.section && (
              <p className="px-4 mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">
                {section.section}
              </p>
            )}
            <div className="space-y-1">
              {section.items.map((item) => (
                <NavItem
                  key={item.id}
                  item={item}
                  pathname={location.pathname}
                  badge={item.badge === 'bookings' ? unreadBookingsCount : 0}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-gray-200 shrink-0">
        <div className="px-4 pb-2 text-sm text-gray-500 truncate">
          {user?.full_name || 'Пользователь'}
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition"
        >
          <LogOut className="w-5 h-5 mr-3" />
          Выйти
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-gray-50 flex">
      <SeoHead title="Админ-панель" noindex />
      <AdminMobileEntryRedirect />
      <DesktopSidebar />

      <header className="md:hidden fixed top-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-b border-gray-100 px-4 py-3 flex items-center justify-center"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <h1 className="text-base font-bold text-gray-900 truncate">{pageTitle}</h1>
      </header>

      <main className="flex-1 min-w-0 min-h-0 md:h-screen md:overflow-y-auto overscroll-contain pt-14 md:pt-0 px-3 md:px-8 py-3 md:py-8 pb-20 md:pb-8">
        <Outlet />
      </main>

      <MobileBottomNav />
    </div>
  );
}

export default Admin;
