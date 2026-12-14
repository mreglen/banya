import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  Globe,
  ClipboardList,
  AlertTriangle,
  Wallet,
  PackageSearch,
  ArrowRight,
} from 'lucide-react';
import { useGetWorkspaceQuery } from '../../redux/slices/apiSlice';
import { Card, Badge, EmptyState } from '../../components/ui-admin';

const STATUS_COLORS = {
  'в ожидании': 'amber',
  'в работе': 'purple',
  'закрыт': 'gray',
  'подтверждено': 'blue',
  'отменено': 'red',
};

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function formatMoney(value) {
  return `${Math.round(value || 0).toLocaleString('ru-RU')} ₽`;
}

function statusBadgeColor(status) {
  return STATUS_COLORS[String(status || '').toLowerCase()] || 'green';
}

function AdminDashboard() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useGetWorkspaceQuery(undefined, {
    pollingInterval: 60000,
  });

  if (isLoading) {
    return <p className="text-gray-500">Загрузка рабочего стола...</p>;
  }
  if (error) {
    return <p className="text-red-600">Не удалось загрузить данные рабочего стола</p>;
  }

  const todayReservations = data?.today_reservations || [];
  const tasks = data?.tasks || {};
  const money = data?.money || {};
  const lowStock = data?.low_stock || [];
  const unreadBookings = tasks.unread_bookings || [];

  const hasTasks =
    unreadBookings.length > 0 || tasks.pending_request_items > 0 || tasks.overdue_closing > 0;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">
        Главная · {new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' })}
      </h1>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Брони на сегодня */}
        <Card
          title={
            <span className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-green-600" />
              Брони сегодня ({todayReservations.length})
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => navigate('/admin/reservations')}
              className="flex items-center gap-1 text-sm text-green-700 hover:underline"
            >
              Все брони <ArrowRight className="h-4 w-4" />
            </button>
          }
          className="xl:row-span-2"
        >
          {todayReservations.length === 0 ? (
            <EmptyState icon={CalendarDays} title="На сегодня броней нет" />
          ) : (
            <div className="divide-y divide-gray-100">
              {todayReservations.map((res) => (
                <div key={res.reservation_id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-gray-900">
                      {formatTime(res.start_datetime)}–{formatTime(res.end_datetime)} · {res.client_name}
                    </p>
                    <p className="text-sm text-gray-500">
                      {res.bath_name} · {formatMoney(res.total_cost)}
                      {res.prepayment > 0 && ` · предоплата ${formatMoney(res.prepayment)}`}
                    </p>
                  </div>
                  <Badge color={statusBadgeColor(res.status)}>{res.status || '—'}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Требуют действий */}
        <Card
          title={
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Требуют действий
            </span>
          }
        >
          {!hasTasks ? (
            <EmptyState icon={AlertTriangle} title="Всё обработано" hint="Новых задач нет" />
          ) : (
            <div className="space-y-2">
              {unreadBookings.length > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/admin/reservations')}
                  className="flex w-full items-center justify-between rounded-lg bg-red-50 px-3 py-2.5 text-left transition hover:bg-red-100"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-red-800">
                    <Globe className="h-4 w-4" />
                    Новые заявки с сайта
                  </span>
                  <Badge color="red">{unreadBookings.length}</Badge>
                </button>
              )}
              {tasks.pending_request_items > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/admin/documents/product-requests')}
                  className="flex w-full items-center justify-between rounded-lg bg-amber-50 px-3 py-2.5 text-left transition hover:bg-amber-100"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-amber-800">
                    <ClipboardList className="h-4 w-4" />
                    Позиции в заявках на закупку
                  </span>
                  <Badge color="yellow">{tasks.pending_request_items}</Badge>
                </button>
              )}
              {tasks.overdue_closing > 0 && (
                <button
                  type="button"
                  onClick={() => navigate('/admin/reservations')}
                  className="flex w-full items-center justify-between rounded-lg bg-purple-50 px-3 py-2.5 text-left transition hover:bg-purple-100"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-purple-800">
                    <CalendarDays className="h-4 w-4" />
                    Брони ждут закрытия
                  </span>
                  <Badge color="purple">{tasks.overdue_closing}</Badge>
                </button>
              )}
            </div>
          )}
        </Card>

        {/* Деньги */}
        <Card
          title={
            <span className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-emerald-600" />
              Деньги
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => navigate('/admin/finance')}
              className="flex items-center gap-1 text-sm text-green-700 hover:underline"
            >
              Финансы <ArrowRight className="h-4 w-4" />
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-xs text-gray-500">Выручка сегодня</p>
              <p className="mt-1 text-lg font-bold text-gray-900">{formatMoney(money.revenue?.today)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Выручка за месяц</p>
              <p className="mt-1 text-lg font-bold text-green-600">{formatMoney(money.revenue?.month)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Расходы за месяц</p>
              <p className="mt-1 text-lg font-bold text-red-600">{formatMoney(money.expense_month)}</p>
            </div>
          </div>
        </Card>

        {/* Складские алерты */}
        <Card
          title={
            <span className="flex items-center gap-2">
              <PackageSearch className="h-5 w-5 text-orange-500" />
              Заканчивается ({lowStock.length})
            </span>
          }
          actions={
            <button
              type="button"
              onClick={() => navigate('/admin/documents/product-requests/add')}
              className="flex items-center gap-1 text-sm text-green-700 hover:underline"
            >
              В заявку <ArrowRight className="h-4 w-4" />
            </button>
          }
        >
          {lowStock.length === 0 ? (
            <EmptyState icon={PackageSearch} title="Все товары в норме" />
          ) : (
            <div className="divide-y divide-gray-100">
              {lowStock.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2">
                  <span className="truncate text-sm text-gray-800">{p.name}</span>
                  <span className="shrink-0 text-sm">
                    <span className="font-semibold text-red-600">{p.total_quantity}</span>
                    <span className="text-gray-400"> / мин. {p.min_stock}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default AdminDashboard;
