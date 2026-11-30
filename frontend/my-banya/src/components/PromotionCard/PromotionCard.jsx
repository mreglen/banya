import React from 'react';

const WEEKDAY_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

function PromotionCard({ promotion, onClick }) {
  const endDate = promotion.valid_until ? new Date(promotion.valid_until) : null;
  const now = new Date();
  const daysLeft = endDate && endDate > now ? Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)) : null;

  const formatDate = (ymd) => {
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-');
    return `${d}.${m}.${y}`;
  };

  return (
    <div
      onClick={onClick}
      className="bg-white rounded-2xl shadow-lg overflow-hidden hover:shadow-2xl transition-shadow duration-300 cursor-pointer flex flex-col"
    >
      {promotion.image_url ? (
        <div className="h-48 w-full relative">
          <img
            src={`${window.location.origin}${promotion.image_url}`}
            alt={promotion.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute top-3 left-3 bg-green-600 text-white text-xs font-medium px-3 py-1 rounded-full">
            Специальная цена
          </div>
        </div>
      ) : (
        <div className="h-48 w-full bg-gradient-to-br from-green-50 to-green-100 flex items-center justify-center">
          <span className="text-4xl">🎁</span>
        </div>
      )}

      <div className="p-5 flex-1 flex flex-col">
        <h3 className="text-lg font-medium text-gray-800 mb-2 line-clamp-2">{promotion.name}</h3>
        <p className="text-xs text-green-600 font-medium mb-3">Специальная акция</p>

        {daysLeft != null && daysLeft >= 0 && (
          <p className="text-xs text-gray-500 mb-3">
            Осталось {daysLeft} {daysLeft === 1 ? 'день' : daysLeft <= 4 ? 'дня' : 'дней'}, до {formatDate(promotion.valid_until)}
          </p>
        )}

        {promotion.description && (
          <p className="text-sm text-gray-600 line-clamp-3 mb-3 whitespace-pre-line">{promotion.description}</p>
        )}

        <div className="mt-auto pt-3 border-t border-gray-100 text-xs text-gray-500 space-y-1">
          {promotion.min_hours && <p>Минимум {promotion.min_hours} ч</p>}
          {promotion.min_guests && <p>Минимум {promotion.min_guests} гостей</p>}
          {promotion.applicable_weekdays?.length > 0 && (
            <p>Дни: {promotion.applicable_weekdays.map((d) => WEEKDAY_SHORT[d - 1]).join(', ')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default PromotionCard;
