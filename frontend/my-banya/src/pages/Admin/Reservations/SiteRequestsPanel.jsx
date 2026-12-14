import { useState } from 'react';
import { Globe, Phone, CheckCheck, CalendarPlus } from 'lucide-react';
import {
  useGetBookingsQuery,
  useMarkBookingAsReadMutation,
  useLinkBookingToReservationMutation,
} from '../../../redux/slices/apiSlice';
import { EmptyState, Badge } from '../../../components/ui-admin';
import { formatYmdToRu } from '../../../utils/dateLocal';

function formatSubmittedAt(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Заявки с сайта внутри раздела «Брони».
 * onCreateReservation(booking, onLinked) — открыть форму брони с предзаполнением;
 * после создания родитель вызывает onLinked(reservationId).
 */
function SiteRequestsPanel({ onCreateReservation }) {
  const { data: bookings = [], isLoading } = useGetBookingsQuery();
  const [markAsRead] = useMarkBookingAsReadMutation();
  const [linkBooking] = useLinkBookingToReservationMutation();
  const [showProcessed, setShowProcessed] = useState(false);

  const active = bookings.filter((b) => !b.reservation_id && !b.is_read);
  const waitingCall = bookings.filter((b) => !b.reservation_id && b.is_read);
  const processed = bookings.filter((b) => b.reservation_id);

  const handleLinked = async (bookingId, reservationId) => {
    try {
      await linkBooking({ bookingId, reservationId }).unwrap();
    } catch (err) {
      console.error('Не удалось привязать заявку к брони:', err);
    }
  };

  const renderBooking = (booking, actions) => (
    <div
      key={booking.booking_id}
      className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-gray-100"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-gray-900">{booking.name}</p>
          {!booking.is_read && <Badge color="red">Новая</Badge>}
        </div>
        <p className="mt-0.5 text-sm text-gray-600">
          {booking.bath?.name || 'Баня'} · {formatYmdToRu(booking.date)}
          {booking.start_time ? ` · ${booking.start_time}` : ''} · {booking.duration_hours} ч · {booking.guests} гостей
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-sm text-gray-500">
          <Phone className="h-3.5 w-3.5" />
          <a href={`tel:${booking.phone}`} className="hover:text-green-700 hover:underline">
            {booking.phone}
          </a>
          <span className="text-gray-300">·</span>
          <span className="text-xs text-gray-400">подана {formatSubmittedAt(booking.created_at)}</span>
        </p>
        {booking.notes && <p className="mt-1 text-xs text-gray-500 italic">{booking.notes}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </div>
  );

  if (isLoading) {
    return <p className="text-gray-500">Загрузка заявок...</p>;
  }

  return (
    <div className="space-y-5">
      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Требуют звонка ({active.length})
        </h3>
        {active.length === 0 ? (
          <EmptyState
            icon={Globe}
            title="Новых заявок нет"
            hint="Когда клиент оставит заявку на сайте, она появится здесь"
          />
        ) : (
          <div className="space-y-2">
            {active.map((booking) =>
              renderBooking(booking, (
                <>
                  <button
                    type="button"
                    onClick={() => markAsRead(booking.booking_id)}
                    className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
                  >
                    <CheckCheck className="h-4 w-4" />
                    Обзвонили
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCreateReservation(booking, (reservationId) =>
                        handleLinked(booking.booking_id, reservationId)
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    Создать бронь
                  </button>
                </>
              ))
            )}
          </div>
        )}
      </div>

      {waitingCall.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
            Обзвонили, бронь не создана ({waitingCall.length})
          </h3>
          <div className="space-y-2">
            {waitingCall.map((booking) =>
              renderBooking(booking, (
                <button
                  type="button"
                  onClick={() =>
                    onCreateReservation(booking, (reservationId) =>
                      handleLinked(booking.booking_id, reservationId)
                    )
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700"
                >
                  <CalendarPlus className="h-4 w-4" />
                  Создать бронь
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {processed.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowProcessed((v) => !v)}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            {showProcessed ? '▾' : '▸'} Обработанные ({processed.length})
          </button>
          {showProcessed && (
            <div className="mt-2 space-y-2 opacity-70">
              {processed.map((booking) =>
                renderBooking(booking, (
                  <span className="text-xs text-gray-400">
                    Бронь #{booking.reservation_id}
                  </span>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default SiteRequestsPanel;
