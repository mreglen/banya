/**
 * Единая конфигурация навигации админки — десктоп и мобайл.
 * Права проверяются через permission / adminOnly.
 *
 * icon — строковый ключ, разрешается в компонентах (см. ADMIN_NAV_ICONS в Admin.jsx).
 */

export const MOBILE_HOME_PATH = '/admin/reservations';

export const ADMIN_NAV_SECTIONS = {
  operations: 'Операции',
  storage: 'Товары и склад',
  system: 'Настройки',
};

/** @typedef {'employee'|'director'|'admin'} MobileRoleProfile */

/**
 * @param {{ is_admin?: boolean, is_director?: boolean }} user
 * @returns {MobileRoleProfile}
 */
export function getMobileRoleProfile(user) {
  if (user?.is_admin) return 'admin';
  if (user?.is_director) return 'director';
  return 'employee';
}

/**
 * @param {object} item
 * @param {(code: string|string[]) => boolean} hasAccess
 * @param {{ is_admin?: boolean }} user
 */
export function isNavItemVisible(item, hasAccess, user) {
  if (item.adminOnly && !user?.is_admin) return false;
  if (item.permission && !hasAccess(item.permission)) return false;
  return true;
}

/**
 * Десктопный сайдбар: секции с пунктами.
 * section: null — без заголовка (основные, ежедневные).
 */
export const DESKTOP_NAV = [
  {
    section: null,
    items: [
      { id: 'home', path: '/admin/', label: 'Главная', icon: 'dashboard', matchExact: true },
      { id: 'reservations', path: '/admin/reservations', label: 'Брони', icon: 'calendar', permission: 'reservations:view' },
      { id: 'bookings', path: '/admin/bookings', label: 'Заявки с сайта', icon: 'globe', permission: 'bookings:view', badge: 'bookings' },
      { id: 'sales', path: '/admin/documents/realization', label: 'Продажи', icon: 'cart', permission: 'documents:view', matchPrefix: '/admin/documents/realization' },
      { id: 'finance', path: '/admin/finance', label: 'Финансы', icon: 'wallet', permission: 'finance:view' },
    ],
  },
  {
    section: 'Товары и склад',
    items: [
      { id: 'storage', path: '/admin/storage/nomenclature', label: 'Все товары', icon: 'barcode', permission: 'storage:view', matchPrefix: '/admin/storage', excludePrefix: '/admin/storage/deletion-requests' },
      { id: 'deletionRequests', path: '/admin/storage/deletion-requests', label: 'Товары на удаление', icon: 'trash', permission: 'storage:manage', adminOnly: true },
      { id: 'entrance', path: '/admin/documents/entrance', label: 'Приём товара', icon: 'filePlus', permission: 'documents:view', matchPrefix: '/admin/documents/entrance' },
      { id: 'writeoff', path: '/admin/documents/writeoff', label: 'Списания', icon: 'fileMinus', permission: 'documents:view', matchPrefix: '/admin/documents/writeoff' },
      { id: 'requests', path: '/admin/documents/product-requests', label: 'Заявки на закупку', icon: 'clipboard', permission: 'documents:view', matchPrefix: '/admin/documents/product-requests' },
    ],
  },
  {
    section: 'Управление',
    items: [
      { id: 'promotions', path: '/admin/promotions', label: 'Акции', icon: 'tag', permission: 'promotions:view' },
      { id: 'baths', path: '/admin/baths', label: 'Бани', icon: 'home', permission: 'baths:view' },
    ],
  },
  {
    section: 'Настройки',
    adminOnly: true,
    items: [
      { id: 'users', path: '/admin/company/user', label: 'Пользователи', icon: 'users', permission: 'staff:view', adminOnly: true, matchPrefix: '/admin/company/user' },
      { id: 'roles', path: '/admin/administrator/roles', label: 'Роли и права', icon: 'shield', adminOnly: true },
      { id: 'audit', path: '/admin/administrator/audit', label: 'Журнал аудита', icon: 'history', adminOnly: true },
      { id: 'organization', path: '/admin/company/organization', label: 'Организация', icon: 'hotel', adminOnly: true },
      { id: 'settings', path: '/admin/settings', label: 'Настройки', icon: 'settings', adminOnly: true },
    ],
  },
];

/** Нижняя панель мобильной навигации: id совпадает с ключом профиля */
export const MOBILE_BOTTOM_NAV = {
  employee: [
    { id: 'reservations', path: '/admin/reservations', label: 'Брони', permission: 'reservations:view' },
    { id: 'bookings', path: '/admin/bookings', label: 'Заявки', permission: 'bookings:view', badge: 'bookings' },
    { id: 'storage', path: '/admin/storage/nomenclature', label: 'Склад', permission: 'storage:view', matchPrefix: '/admin/storage' },
    { id: 'sales', path: '/admin/documents/realization', label: 'Продажи', permission: 'documents:view', matchPrefix: '/admin/documents/realization' },
  ],
  director: [
    { id: 'reservations', path: '/admin/reservations', label: 'Брони', permission: 'reservations:view' },
    { id: 'summary', path: '/admin/summary', label: 'Сводка', matchPrefix: '/admin/summary' },
    { id: 'finance', path: '/admin/finance', label: 'Финансы', permission: 'finance:view' },
    { id: 'storage', path: '/admin/storage/nomenclature', label: 'Склад', permission: 'storage:view', matchPrefix: '/admin/storage' },
  ],
  admin: [
    { id: 'reservations', path: '/admin/reservations', label: 'Брони', permission: 'reservations:view' },
    { id: 'summary', path: '/admin/summary', label: 'Сводка', matchPrefix: '/admin/summary' },
    { id: 'finance', path: '/admin/finance', label: 'Финансы', permission: 'finance:view' },
    { id: 'storage', path: '/admin/storage/nomenclature', label: 'Склад', permission: 'storage:view', matchPrefix: '/admin/storage' },
  ],
};

/** Пункты меню «Ещё» — не дублируют основные вкладки профиля */
export const MOBILE_MORE_ITEMS = [
  { path: '/admin/reservations', label: 'Брони', section: 'operations', permission: 'reservations:view' },
  { path: '/admin/bookings', label: 'Заявки с сайта', section: 'operations', permission: 'bookings:view', badge: 'bookings' },
  { path: '/admin/documents/realization', label: 'Продажи', section: 'operations', permission: 'documents:view' },
  { path: '/admin/finance', label: 'Финансы', section: 'operations', permission: 'finance:view' },
  { path: '/admin/baths', label: 'Бани', section: 'operations', permission: 'baths:view' },
  { path: '/admin/promotions', label: 'Акции', section: 'operations', permission: 'promotions:view' },
  { path: '/admin/storage/nomenclature', label: 'Все товары', section: 'storage', permission: 'storage:view' },
  { path: '/admin/storage/deletion-requests', label: 'Товары на удаление', section: 'storage', permission: 'storage:manage', adminOnly: true },
  { path: '/admin/documents/entrance', label: 'Приём товара', section: 'storage', permission: 'documents:view' },
  { path: '/admin/documents/writeoff', label: 'Списания', section: 'storage', permission: 'documents:view' },
  { path: '/admin/documents/product-requests', label: 'Заявки на закупку', section: 'storage', permission: 'documents:view' },
  { path: '/admin/company/user', label: 'Пользователи', section: 'system', permission: 'staff:view', adminOnly: true },
  { path: '/admin/administrator/roles', label: 'Роли и права', section: 'system', adminOnly: true },
  { path: '/admin/administrator/audit', label: 'Журнал аудита', section: 'system', adminOnly: true },
  { path: '/admin/company/organization', label: 'Организация', section: 'system', adminOnly: true },
  { path: '/admin/settings', label: 'Настройки', section: 'system', adminOnly: true },
];

/**
 * @param {string} pathname
 * @param {object} item
 */
export function isNavPathActive(pathname, item) {
  if (item.excludePrefix && pathname.startsWith(item.excludePrefix)) return false;
  if (item.matchExact) {
    return pathname === item.path || pathname === `${item.path}/`;
  }
  const prefix = item.matchPrefix || item.path;
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * @param {MobileRoleProfile} profile
 * @param {(code: string|string[]) => boolean} hasAccess
 * @param {{ is_admin?: boolean }} user
 */
export function getMobileBottomNavItems(profile, hasAccess, user) {
  const items = MOBILE_BOTTOM_NAV[profile] || MOBILE_BOTTOM_NAV.employee;
  return items.filter((item) => isNavItemVisible(item, hasAccess, user));
}

/**
 * @param {MobileRoleProfile} profile
 * @param {(code: string|string[]) => boolean} hasAccess
 * @param {{ is_admin?: boolean }} user
 */
export function getMobileMoreItems(profile, hasAccess, user) {
  const bottomPaths = new Set(
    (MOBILE_BOTTOM_NAV[profile] || []).map((item) => item.path)
  );

  const visible = MOBILE_MORE_ITEMS.filter((item) => {
    if (!isNavItemVisible(item, hasAccess, user)) return false;
    if (bottomPaths.has(item.path)) return false;
    return true;
  });

  const bySection = {};
  visible.forEach((item) => {
    const section = item.section || 'operations';
    if (!bySection[section]) bySection[section] = [];
    bySection[section].push(item);
  });

  return bySection;
}

/**
 * Десктопные секции с учётом прав.
 * @param {(code: string|string[]) => boolean} hasAccess
 * @param {{ is_admin?: boolean }} user
 */
export function getDesktopNavSections(hasAccess, user) {
  return DESKTOP_NAV.map((section) => {
    if (section.adminOnly && !user?.is_admin) return null;
    const items = section.items.filter((item) => isNavItemVisible(item, hasAccess, user));
    if (!items.length) return null;
    return { ...section, items };
  }).filter(Boolean);
}

/** Заголовки страниц */
export const ADMIN_PAGE_TITLES = {
  '/admin/': 'Главная',
  '/admin/summary': 'Сводка',
  '/admin/administrator': 'Система',
  '/admin/reservations': 'Брони',
  '/admin/company/user': 'Пользователи',
  '/admin/company/organization': 'Организация',
  '/admin/documents/entrance': 'Приём товара',
  '/admin/documents/entrance/receive': 'Принять товар',
  '/admin/documents/writeoff': 'Списания',
  '/admin/documents/writeoff/new': 'Списать товар',
  '/admin/documents/realization': 'Продажи',
  '/admin/documents/product-requests': 'Заявки на закупку',
  '/admin/storage/nomenclature': 'Склад',
  '/admin/storage/deletion-requests': 'Товары на удаление',
  '/admin/settings': 'Настройки',
  '/admin/bookings': 'Заявки с сайта',
  '/admin/baths': 'Бани',
  '/admin/promotions': 'Акции',
  '/admin/finance': 'Финансы',
  '/admin/administrator/audit': 'Журнал аудита',
  '/admin/administrator/roles': 'Роли и права',
};

export function getAdminPageTitle(pathname) {
  if (ADMIN_PAGE_TITLES[pathname]) return ADMIN_PAGE_TITLES[pathname];
  for (const [route, title] of Object.entries(ADMIN_PAGE_TITLES)) {
    if (pathname.startsWith(route) && route !== '/admin/') return title;
  }
  return 'Админ';
}
