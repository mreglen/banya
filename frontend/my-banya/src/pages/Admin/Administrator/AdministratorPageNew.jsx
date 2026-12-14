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

const ACTION_COLORS = { CREATE: 'green', UPDATE: 'blue', DELETE: 'red' };
const ACTION_LABELS = { CREATE: 'Создание', UPDATE: 'Изменение', DELETE: 'Удаление' };

const ENTITY_NAMES = {
  reservation: 'Бронь',
  user: 'Пользователь',
  product: 'Товар',
  category: 'Категория',
  bath: 'Баня',
  promotion: 'Акция',
  booking: 'Заявка',
  settings: 'Настройки',
};

const ENTITY_OPTIONS = [
  ['reservation', 'Брони'],
  ['user', 'Пользователи'],
  ['product', 'Товары'],
  ['category', 'Категории'],
  ['bath', 'Бани'],
  ['promotion', 'Акции'],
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
                  <Td className="whitespace-nowrap">{log.user_name || log.user_email || '—'}</Td>
                  <Td>
                    <Badge color={ACTION_COLORS[log.action] || 'gray'}>
                      {ACTION_LABELS[log.action] || log.action || '—'}
                    </Badge>
                  </Td>
                  <Td>
                    {ENTITY_NAMES[log.entity_type] || log.entity_type || '—'}
                    {log.entity_id ? ` #${log.entity_id}` : ''}
                  </Td>
                  <Td className="max-w-64 truncate text-gray-600">{log.description || '—'}</Td>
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
