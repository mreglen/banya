// src/pages/Admin/Documents/DocumentItemModal.jsx
// Модалка с подробностями позиции документа (поступление / списание).
// Обязательно показывает ответственного пользователя, завёдшего позицию.
import { useGetUnitsOfMeasurementQuery } from '../../../redux/slices/productsApiSlice';

const TYPE_LABELS = {
  entrance: 'Поступление',
  writeoff: 'Списание',
};

const fmtDateTime = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const fmtQty = (qty) => {
  const n = Number(qty);
  if (!Number.isFinite(n)) return String(qty ?? '—');
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

function DocumentItemModal({ isOpen, onClose, item, document: doc, type = 'entrance', units }) {
  const { data: fetchedUnits = [] } = useGetUnitsOfMeasurementQuery(undefined, { skip: Boolean(units?.length) });
  const unitList = units?.length ? units : fetchedUnits;

  if (!isOpen || !item) return null;

  const product = item.product || {};
  const unitName = unitList.find((u) => u.id === product.unit_id)?.name || 'шт.';
  const qty = Number(item.quantity) || 0;
  const price = item.purchase_price != null ? Number(item.purchase_price) : null;
  const sum = price != null ? qty * price : null;

  // Ответственный за позицию: автор позиции, иначе автор документа, иначе legacy responsible_name
  const responsible =
    item.created_by?.full_name ||
    doc?.created_by?.full_name ||
    doc?.responsible_name ||
    null;

  const createdAt = fmtDateTime(item.created_at || doc?.created_at);
  const docDate = doc?.date ? new Date(doc.date).toLocaleDateString('ru-RU') : null;

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-[60] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-gray-500">{TYPE_LABELS[type] || 'Документ'} #{doc?.id}</div>
            <h3 className="text-lg font-semibold text-gray-900 leading-snug mt-0.5">
              {product.name || `Товар #${item.product_id}`}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
        </div>

        <div className="divide-y divide-gray-100 text-sm">
          <div className="flex justify-between py-2.5">
            <span className="text-gray-500">Количество</span>
            <span className="font-medium text-gray-900">{fmtQty(qty)} {unitName}</span>
          </div>
          {price != null && (
            <div className="flex justify-between py-2.5">
              <span className="text-gray-500">Цена закупки</span>
              <span className="font-medium text-gray-900">{price.toFixed(2)} ₽</span>
            </div>
          )}
          {sum != null && (
            <div className="flex justify-between py-2.5">
              <span className="text-gray-500">Сумма</span>
              <span className="font-semibold text-gray-900">{sum.toFixed(2)} ₽</span>
            </div>
          )}
          <div className="flex justify-between py-2.5 gap-3">
            <span className="text-gray-500 shrink-0">Завёл позицию</span>
            <span className="font-medium text-gray-900 text-right">{responsible || '—'}</span>
          </div>
          {createdAt && (
            <div className="flex justify-between py-2.5">
              <span className="text-gray-500">Создана</span>
              <span className="text-gray-900">{createdAt}</span>
            </div>
          )}
          {docDate && (
            <div className="flex justify-between py-2.5">
              <span className="text-gray-500">Дата документа</span>
              <span className="text-gray-900">{docDate}</span>
            </div>
          )}
          {doc?.created_by?.full_name && doc.created_by.full_name !== responsible && (
            <div className="flex justify-between py-2.5 gap-3">
              <span className="text-gray-500 shrink-0">Документ создал</span>
              <span className="text-gray-900 text-right">{doc.created_by.full_name}</span>
            </div>
          )}
          {product.category?.name && (
            <div className="flex justify-between py-2.5">
              <span className="text-gray-500">Категория</span>
              <span className="text-gray-900">{product.category.name}</span>
            </div>
          )}
          {doc?.comment && (
            <div className="py-2.5">
              <div className="text-gray-500 mb-1">Комментарий</div>
              <div className="text-gray-900">{doc.comment}</div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-gray-100 text-gray-800 text-sm font-medium hover:bg-gray-200"
        >
          Закрыть
        </button>
      </div>
    </div>
  );
}

export default DocumentItemModal;
