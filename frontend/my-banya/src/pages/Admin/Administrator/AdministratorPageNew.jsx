import { useState, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import { useGetAuditLogsQuery, useGetUsersQuery } from '../../../redux/slices/apiSlice';
import AuditLogDetailsModal from './AuditLogDetailsModal';
import {
  PageHeader,
  Card,
  Badge,
  Button,
  Spinner,
  Table,
  Tr,
  Td,
  EmptyState,
} from '../../../components/ui-admin';

const formatDate = (dateString) => {
  const date = new Date(dateString);
  return date.toLocaleString('ru-RU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const ACTION_COLORS = {
  CREATE: 'green',
  UPDATE: 'blue',
  DELETE: 'red',
  LOGIN: 'green',
  LOGIN_FAILED: 'red',
  LOGOUT: 'gray',
  TOKEN_REFRESH: 'blue',
  TOKEN_REFRESH_FAILED: 'red',
  SESSION_REVOKE: 'red',
  PASSWORD_RESET_REQUEST: 'blue',
  PASSWORD_RESET_VERIFY: 'blue',
  PASSWORD_RESET_COMPLETE: 'green',
  PASSWORD_RESET_FAILED: 'red',
  MARK_FOR_DELETION: 'yellow',
  UNMARK_FOR_DELETION: 'green',
};
const ACTION_LABELS = {
  CREATE: 'Создание',
  UPDATE: 'Изменение',
  DELETE: 'Удаление',
  LOGIN: 'Вход',
  LOGIN_FAILED: 'Ошибка входа',
  LOGOUT: 'Выход',
  TOKEN_REFRESH: 'Обновление сессии',
  TOKEN_REFRESH_FAILED: 'Ошибка обновления сессии',
  SESSION_REVOKE: 'Отзыв сессии',
  PASSWORD_RESET_REQUEST: 'Запрос сброса пароля',
  PASSWORD_RESET_VERIFY: 'Проверка кода сброса',
  PASSWORD_RESET_COMPLETE: 'Пароль изменён',
  PASSWORD_RESET_FAILED: 'Ошибка сброса пароля',
  MARK_FOR_DELETION: 'Пометка на удаление',
  UNMARK_FOR_DELETION: 'Снятие пометки на удаление',
};

const ENTITY_NAMES = {
  auth: 'Авторизация',
  reservation: 'Бронь',
  reservations: 'Брони',
  user: 'Пользователь',
  users: 'Пользователи',
  role: 'Роль',
  product: 'Товар',
  products: 'Товары',
  category: 'Категория',
  categories: 'Категории',
  bath: 'Баня',
  baths: 'Бани',
  promotion: 'Акция',
  promotions: 'Акции',
  booking: 'Заявка',
  bookings: 'Заявки',
  settings: 'Настройки',
  finance: 'Финансы',
  finance_account: 'Касса/счёт',
  finance_operation: 'Финансовая операция',
  documents: 'Документы',
  company: 'Сотрудники/роли',
};

const ENTITY_OPTIONS = [
  ['auth', 'Авторизация'],
  ['reservation', 'Брони'],
  ['user', 'Пользователи'],
  ['role', 'Роли'],
  ['product', 'Товары'],
  ['products', 'Товары API'],
  ['category', 'Категории'],
  ['baths', 'Бани'],
  ['promotions', 'Акции'],
  ['finance', 'Финансы'],
  ['finance_account', 'Кассы'],
  ['finance_operation', 'Финансовые операции'],
  ['documents', 'Документы'],
  ['settings', 'Настройки'],
  ['bookings', 'Заявки сайта'],
];

const INITIAL_FILTERS = {
  skip: 0,
  limit: 50,
  entity_type: '',
  action: '',
  user_id: '',
};

function AdministratorPageNew() {
  const { user } = useSelector((state) => state.auth);
  const { data: users = [] } = useGetUsersQuery();
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const { data: auditLogs = [], isLoading, error } = useGetAuditLogsQuery(filters);
  const [selectedLog, setSelectedLog] = useState(null);

  const handleFilterChange = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, skip: 0 }));
  }, []);

  const currentPage = Math.floor(filters.skip / filters.limit) + 1;
  const hasNextPage = auditLogs.length === filters.limit;

  if (!user?.is_admin) {
    return <Navigate to="/admin/reservations" replace />;
  }

  const selectClass =
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none';

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader title="Журнал аудита" />

      {/* Фильтры */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        <select
          value={filters.user_id}
          onChange={(e) => handleFilterChange('user_id', e.target.value)}
          className={selectClass}
        >
          <option value="">Все сотрудники</option>
          {users.map((u) => (
            <option key={u.user_id} value={u.user_id}>
              {u.full_name}
            </option>
          ))}
        </select>
        <select
          value={filters.entity_type}
          onChange={(e) => handleFilterChange('entity_type', e.target.value)}
          className={selectClass}
        >
          <option value="">Все сущности</option>
          {ENTITY_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select
          value={filters.action}
          onChange={(e) => handleFilterChange('action', e.target.value)}
          className={selectClass}
        >
          <option value="">Все действия</option>
          {Object.entries(ACTION_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <Button variant="ghost" onClick={() => setFilters(INITIAL_FILTERS)}>
          Сбросить
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : error ? (
        <Card>
          <EmptyState title="Ошибка загрузки" hint="Не удалось загрузить журнал аудита" />
        </Card>
      ) : auditLogs.length === 0 ? (
        <Card>
          <EmptyState title="Записей нет" hint="Действия сотрудников появятся здесь" />
        </Card>
      ) : (
        <>
          <Card className="p-0">
            <Table columns={['Дата', 'Сотрудник', 'Действие', 'Сущность', 'Описание']}>
              {auditLogs.map((log) => (
                <Tr key={log.id} onClick={() => setSelectedLog(log)}>
                  <Td className="whitespace-nowrap text-gray-500">{formatDate(log.created_at)}</Td>
                  <Td className="whitespace-nowrap">{log.user_full_name || 'Система/гость'}</Td>
                  <Td>
                    <Badge color={ACTION_COLORS[log.action] || 'gray'}>
                      {ACTION_LABELS[log.action] || log.action || '—'}
                    </Badge>
                  </Td>
                  <Td>
                    {ENTITY_NAMES[log.entity_type] || log.entity_type || '—'}
                    {log.entity_id ? ` #${log.entity_id}` : ''}
                  </Td>
                  <Td className="max-w-64 truncate text-gray-600">{log.summary || '—'}</Td>
                </Tr>
              ))}
            </Table>
          </Card>

          {/* Пагинация */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              Страница {currentPage}
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={filters.skip === 0}
                onClick={() =>
                  setFilters((prev) => ({ ...prev, skip: Math.max(0, prev.skip - prev.limit) }))
                }
              >
                ← Назад
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!hasNextPage}
                onClick={() => setFilters((prev) => ({ ...prev, skip: prev.skip + prev.limit }))}
              >
                Вперёд →
              </Button>
            </div>
          </div>
        </>
      )}

      {selectedLog && (
        <AuditLogDetailsModal log={selectedLog} onClose={() => setSelectedLog(null)} />
      )}
    </div>
  );
}

export default AdministratorPageNew;
