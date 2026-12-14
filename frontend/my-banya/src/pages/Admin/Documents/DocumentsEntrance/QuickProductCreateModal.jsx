// src/pages/Admin/Documents/DocumentsEntrance/QuickProductCreateModal.jsx
// Быстрое создание товара прямо из документа поступления:
// минимум полей — название уже вбито из строки поиска.
import { useEffect, useMemo, useState } from 'react';
import {
  useCreateProductMutation,
  useGetCategoriesQuery,
  useGetUnitsOfMeasurementQuery,
} from '../../../../redux/slices/productsApiSlice';
import { toast } from 'react-hot-toast';

const flattenCategories = (cats, depth = 0, acc = []) => {
  for (const cat of cats || []) {
    acc.push({ id: cat.id, name: cat.name, depth });
    if (cat.children?.length) flattenCategories(cat.children, depth + 1, acc);
  }
  return acc;
};

function QuickProductCreateModal({ isOpen, initialName, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [unitId, setUnitId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [isCountable, setIsCountable] = useState(true);

  const { data: units = [] } = useGetUnitsOfMeasurementQuery();
  const { data: categories = [] } = useGetCategoriesQuery();
  const [createProduct, { isLoading }] = useCreateProductMutation();

  const flatCategories = useMemo(() => flattenCategories(categories), [categories]);

  useEffect(() => {
    if (!isOpen) return;
    setName(initialName || '');
    setCategoryId('');
    setIsCountable(true);
    const pieces = units.find((u) => (u.name || '').toLowerCase() === 'шт.');
    setUnitId((pieces || units[0])?.id ? String((pieces || units[0]).id) : '');
  }, [isOpen, initialName, units]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!name.trim()) {
      toast.error('Укажите название товара');
      return;
    }
    try {
      const payload = {
        name: name.trim(),
        description: '',
        category_id: categoryId ? Number(categoryId) : null,
        unit_id: unitId ? Number(unitId) : null,
        is_countable: isCountable,
        is_visible_on_website: false,
      };
      const created = await createProduct(payload).unwrap();
      toast.success(`Товар «${created.name}» создан`);
      onCreated(created);
    } catch (err) {
      toast.error(err?.data?.detail || 'Не удалось создать товар');
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-[60] p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-lg font-semibold text-gray-900">Новый товар</h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
        </div>

        <div>
          <label className="block text-sm text-gray-700 mb-1">Название *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-green-500 focus:border-transparent"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm text-gray-700 mb-1">Единица</label>
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">шт.</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-700 mb-1">Категория</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">Без категории</option>
              {flatCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {' '.repeat(c.depth * 2)}{c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={!isCountable}
            onChange={(e) => setIsCountable(!e.target.checked)}
            className="rounded border-gray-300"
          />
          Неисчисляемый товар
        </label>

        <div className="flex gap-2 justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg bg-gray-100 text-gray-800 text-sm font-medium"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={isLoading}
            className="px-4 py-2.5 rounded-lg bg-green-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {isLoading ? 'Создание...' : 'Создать и добавить'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default QuickProductCreateModal;
