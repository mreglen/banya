import {
  getMobileRoleProfile,
  getMobileBottomNavItems,
  getMobileMoreItems,
  isNavPathActive,
  MOBILE_HOME_PATH,
} from '../config/adminNavConfig';

const mockHasAccess = (code) => {
  const employeePerms = [
    'reservations:view',
    'bookings:view',
    'storage:view',
    'documents:view',
    'documents:manage',
  ];
  return employeePerms.includes(code);
};

describe('adminNavConfig', () => {
  test('employee profile', () => {
    expect(getMobileRoleProfile({})).toBe('employee');
    expect(getMobileRoleProfile({ is_director: true })).toBe('director');
    expect(getMobileRoleProfile({ is_admin: true })).toBe('admin');
  });

  test('employee bottom nav items', () => {
    const user = { is_admin: false, is_director: false };
    const items = getMobileBottomNavItems('employee', mockHasAccess, user);
    expect(items.map((i) => i.id)).toEqual(['reservations', 'bookings', 'storage', 'sales']);
  });

  test('director bottom nav includes summary and finance', () => {
    const user = { is_director: true };
    const hasAccess = () => true;
    const items = getMobileBottomNavItems('director', hasAccess, user);
    expect(items.some((i) => i.id === 'summary')).toBe(true);
    expect(items.some((i) => i.id === 'finance')).toBe(true);
  });

  test('admin bottom nav includes operations tabs', () => {
    const user = { is_admin: true };
    const hasAccess = () => true;
    const items = getMobileBottomNavItems('admin', hasAccess, user);
    expect(items.some((i) => i.id === 'reservations')).toBe(true);
    expect(items.some((i) => i.id === 'finance')).toBe(true);
  });

  test('more menu excludes bottom nav duplicates for employee', () => {
    const user = {};
    const sections = getMobileMoreItems('employee', mockHasAccess, user);
    const paths = Object.values(sections).flat().map((i) => i.path);
    expect(paths).not.toContain('/admin/bookings');
    expect(paths).not.toContain('/admin/storage/nomenclature');
    expect(paths).toContain('/admin/documents/product-requests');
  });

  test('company section hidden for director in more menu', () => {
    const user = { is_director: true };
    const hasAccess = () => true;
    const sections = getMobileMoreItems('director', hasAccess, user);
    expect(sections.system).toBeUndefined();
  });

  test('company section visible for admin in more menu', () => {
    const user = { is_admin: true };
    const hasAccess = () => true;
    const sections = getMobileMoreItems('admin', hasAccess, user);
    expect(sections.system?.some((i) => i.path === '/admin/company/user')).toBe(true);
  });

  test('settings hidden for director in more menu', () => {
    const user = { is_director: true };
    const hasAccess = () => true;
    const sections = getMobileMoreItems('director', hasAccess, user);
    const paths = Object.values(sections).flat().map((i) => i.path);
    expect(paths).not.toContain('/admin/settings');
  });

  test('settings visible for admin in more menu', () => {
    const user = { is_admin: true };
    const hasAccess = () => true;
    const sections = getMobileMoreItems('admin', hasAccess, user);
    const paths = Object.values(sections).flat().map((i) => i.path);
    expect(paths).toContain('/admin/settings');
  });

  test('mobile home path', () => {
    expect(MOBILE_HOME_PATH).toBe('/admin/reservations');
  });

  test('isNavPathActive respects matchExact', () => {
    expect(isNavPathActive('/admin/summary', { path: '/admin/summary', matchPrefix: '/admin/summary' })).toBe(true);
    expect(isNavPathActive('/admin/documents/realization', { path: '/admin', matchExact: true })).toBe(false);
  });
});
