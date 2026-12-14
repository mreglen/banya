import { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useGetReservationsRangeQuery } from '../../../redux/slices/reservationSlice';

const STATUS_COLORS = {
  'в ожидании': 'bg-amber-100 text-amber-900 border-amber-300',
  'в работе': 'bg-purple-100 text-purple-900 border-purple-300',
  'закрыт': 'bg-gray-200 text-gray-600 border-gray-300',
  'подтверждено': 'bg-sky-100 text-sky-900 border-sky-300',
  'подтверждён': 'bg-sky-100 text-sky-900 border-sky-300',
  'отменено': 'bg-red-50 text-red-400 border-red-200 line-through',
};

const formatLocalYmd = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getMonday = (date) => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

const DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function statusColor(status) {
  const key = String(status || '').toLowerCase();
  return STATUS_COLORS[key] || 'bg-green-100 text-green-900 border-green-300';
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Недельный календарь: строки — бани, колонки — дни недели.
 */
function WeekCalendar({ baths, weekOffset, onWeekChange, onBookingClick, onCellClick }) {
  const weekStart = useMemo(() => {
    const monday = getMonday(new Date());
    monday.setDate(monday.getDate() + weekOffset * 7);
    return monday;
  }, [weekOffset]);

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(weekStart);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [weekStart]
  );

  const dateFrom = formatLocalYmd(days[0]);
  const dateTo = formatLocalYmd(days[6]);
  const todayYmd = formatLocalYmd(new Date());

  const { data: reservations = [], isLoading } = useGetReservationsRangeQuery({
    dateFrom,
    dateTo,
  });

  const bookingsByBathAndDay = useMemo(() => {
    const map = {};
    for (const res of reservations) {
      if (!res?.bath_id || !res.start_datetime) continue;
      const dayKey = formatLocalYmd(new Date(res.start_datetime));
      const key = `${res.bath_id}_${dayKey}`;
      if (!map[key]) map[key] = [];
      map[key].push(res);
    }
    Object.values(map).forEach((list) =>
      list.sort((a, b) => new Date(a.start_datetime) - new Date(b.start_datetime))
    );
    return map;
  }, [reservations]);

  const weekLabel = useMemo(() => {
    const start = days[0];
    const end = days[6];
    const opts = { day: 'numeric', month: 'long' };
    return `${start.toLocaleDateString('ru-RU', opts)} — ${end.toLocaleDateString('ru-RU', { ...opts, year: 'numeric' })}`;
  }, [days]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onWeekChange(weekOffset - 1)}
          className="rounded-lg p-2 text-gray-600 hover:bg-gray-100"
          aria-label="Предыдущая неделя"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => onWeekChange(0)}
          className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
        >
          {weekLabel}
        </button>
        <button
          type="button"
          onClick={() => onWeekChange(weekOffset + 1)}
          className="rounded-lg p-2 text-gray-600 hover:bg-gray-100"
          aria-label="Следующая неделя"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
        {isLoading && <span className="text-sm text-gray-400">Загрузка...</span>}
      </div>

      <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-gray-100">
        <table className="w-full min-w-[800px] table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-32 border-b border-gray-200 px-3 py-2 text-left text-xs font-semibold uppercase text-gray-500">
                Баня
              </th>
              {days.map((day, i) => {
                const ymd = formatLocalYmd(day);
                const isToday = ymd === todayYmd;
                return (
                  <th
                    key={ymd}
                    className={`border-b border-l border-gray-200 px-2 py-2 text-center ${
                      isToday ? 'bg-green-50' : ''
                    }`}
                  >
                    <div className={`text-xs font-semibold uppercase ${isToday ? 'text-green-700' : 'text-gray-500'}`}>
                      {DAY_NAMES[i]}
                    </div>
                    <div className={`text-sm font-bold ${isToday ? 'text-green-700' : 'text-gray-800'}`}>
                      {day.getDate()}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {baths.map((bath) => {
              const bathId = bath.bath_id ?? bath.id;
              return (
                <tr key={bathId}>
                  <td className="border-b border-gray-100 px-3 py-2 align-top font-medium text-gray-800">
                    {bath.name}
                  </td>
                  {days.map((day) => {
                    const ymd = formatLocalYmd(day);
                    const key = `${bathId}_${ymd}`;
                    const items = bookingsByBathAndDay[key] || [];
                    const isToday = ymd === todayYmd;
                    return (
                      <td
                        key={ymd}
                        className={`group border-b border-l border-gray-100 px-1 py-1 align-top ${
                          isToday ? 'bg-green-50/50' : ''
                        }`}
                      >
                        <div className="flex min-h-[3.5rem] flex-col gap-1">
                          {items.map((res) => (
                            <button
                              key={res.reservation_id}
                              type="button"
                              onClick={() => onBookingClick(res)}
                              className={`w-full truncate rounded border px-1.5 py-0.5 text-left text-xs leading-tight transition hover:opacity-80 ${statusColor(res.status)}`}
                              title={`${res.client_name} • ${formatTime(res.start_datetime)}–${formatTime(res.end_datetime)}`}
                            >
                              <span className="font-semibold">{formatTime(res.start_datetime)}</span>{' '}
                              {res.client_name}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => onCellClick(bathId, ymd)}
                            className="flex items-center justify-center rounded border border-dashed border-gray-200 py-0.5 text-gray-300 opacity-0 transition group-hover:opacity-100 hover:border-green-300 hover:text-green-500 focus:opacity-100"
                            aria-label="Создать бронь"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-400">
        Нажмите на бронь, чтобы открыть её. Плюс — создать бронь на эту дату и баню.
      </p>
    </div>
  );
}

export default WeekCalendar;
