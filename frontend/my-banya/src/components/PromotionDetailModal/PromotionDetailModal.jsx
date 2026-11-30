import React from 'react';

const WEEKDAY_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

function PromotionDetailModal({ promotion, isOpen, onClose }) {
  if (!isOpen || !promotion) return null;

  const formatDate = (ymd) => {
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-');
    return `${d}.${m}.${y}`;
  };

  const discountLabel = () => {
    const parts = [];
    if (promotion.discount_percent) parts.push(`${promotion.discount_percent}%`);
    if (promotion.discount_amount) parts.push(`${promotion.discount_amount} ₽`);
    return parts.length ? parts.join(' + ') : null;
  };

  const giftLabel = () => {
    const parts = [];
    if (promotion.bonus_minutes) parts.push(`+${promotion.bonus_minutes} мин`);
    if (promotion.gift_products?.length) {
      parts.push(promotion.gift_products.map((gp) => `${gp.product_name} × ${gp.quantity}`).join(', '));
    }
    return parts.length ? parts.join(', ') : null;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {promotion.image_url ? (
          <div className="h-64 w-full relative">
            <img
              src={`${window.location.origin}${promotion.image_url}`}
              alt={promotion.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute top-4 left-4 bg-green-600 text-white text-sm font-medium px-4 py-2 rounded-full">
              Специальная цена
            </div>
          </div>
        ) : (
          <div className="h-64 w-full bg-gradient-to-br from-green-50 to-green-100 flex items-center justify-center">
            <span className="text-6xl">🎁</span>
          </div>
        )}

        <div className="p-6 md:p-8">
          <h2 className="text-2xl font-medium text-gray-800 mb-2">{promotion.name}</h2>
          <p className="text-sm text-green-600 font-medium mb-4">Специальная акция</p>

          {promotion.description && (
            <p className="text-gray-600 mb-6 whitespace-pre-line">{promotion.description}</p>
          )}

          <div className="space-y-4 mb-6">
            <div className="flex items-center gap-3">
              <span className="text-gray-500">Период действия:</span>
              <span className="font-medium text-gray-800">
                {promotion.valid_from ? formatDate(promotion.valid_from) : 'без ограничения'}
                {' — '}
                {promotion.valid_until ? formatDate(promotion.valid_until) : 'без ограничения'}
              </span>
            </div>

            {promotion.min_hours && (
              <div className="flex items-center gap-3">
                <span className="text-gray-500">Минимальная длительность:</span>
                <span className="font-medium text-gray-800">{promotion.min_hours} ч</span>
              </div>
            )}

            {promotion.min_guests && (
              <div className="flex items-center gap-3">
                <span className="text-gray-500">Минимальное количество гостей:</span>
                <span className="font-medium text-gray-800">{promotion.min_guests}</span>
              </div>
            )}

            {promotion.applicable_weekdays?.length > 0 && (
              <div className="flex items-center gap-3">
                <span className="text-gray-500">Дни недели:</span>
                <span className="font-medium text-gray-800">
                  {promotion.applicable_weekdays.map((d) => WEEKDAY_SHORT[d - 1]).join(', ')}
                </span>
              </div>
            )}

            {discountLabel() && (
              <div className="flex items-center gap-3">
                <span className="text-gray-500">Скидка:</span>
                <span className="font-medium text-green-600">{discountLabel()}</span>
              </div>
            )}

            {giftLabel() && (
              <div className="flex items-center gap-3">
                <span className="text-gray-500">Подарок:</span>
                <span className="font-medium text-green-600">{giftLabel()}</span>
              </div>
            )}
          </div>

          <button
            onClick={onClose}
            className="w-full py-3 bg-green-600 hover:bg-green-700 text-white rounded-xl font-medium transition"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}

export default PromotionDetailModal;
