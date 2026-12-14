// src/pages/Admin/Documents/DocumentsWriteOff/WriteOffCreate.jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  useGetProductsQuery,
  useGetUnitsOfMeasurementQuery,
  useCreateWriteOffDocumentMutation,
} from '../../../../redux/slices/productsApiSlice';
import { toast } from 'react-hot-toast';

function WriteOffCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const presetProductId = searchParams.get('productId')
    ? Number(searchParams.get('productId'))
    : null;

  const { data: products = [], isLoading: loadingProducts } = useGetProductsQuery();
  const { data: units = [] } = useGetUnitsOfMeasurementQuery();
  const [createWriteOff, { isLoading: isSaving }] = useCreateWriteOffDocumentMutation();

  const [items, setItems] = useState([]);
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('damage');
  const [productSearch, setProductSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchRef = useRef(null);

  const unitName = (unitId) => units.find((u) => u.id === unitId)?.name || 'шт.';

  const countableProducts = useMemo(
    () => (products || []).filter((p) => p.is_countable),
    [products]
  );

  const searchResults = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const available = countableProducts.filter(
      (p) => !items.some((i) => i.productId === p.id)
    );
    if (!q) return available.slice(0, 30);
    return available.filter((p) => (p.name || '').toLowerCase().includes(q)).slice(0, 30);
  }, [productSearch, countableProducts, items]);

  const addProduct = (product) => {
    if (!product?.is_countable) {
      toast.error('Неисчисляемый товар нельзя списать');
      return;
    }
    if (items.some((i) => i.productId === product.id)) {
      toast.error('Товар уже в списке');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        key: `p-${product.id}-${Date.now()}`,
        productId: product.id,
        name: product.name,
        stock: Number(product.total_quantity) || 0,
        quantity: '',
        unitId: product.unit_id || null,
      },
    ]);
    setProductSearch('');
    setDropdownOpen(false);
  };

  // Предвыбор товара из query (?productId=N — кнопка «Списать» из карточки)
  useEffect(() => {
    if (!presetProductId || loadingProducts || !products.length) return;
    const product = products.find((p) => p.id === presetProductId);
    if (product) addProduct(product);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetProductId, loadingProducts, products]);

  useEffect(() => {
    const onDown = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const updateItem = (index, value) => {
    setItems((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        quantity: value
          .replace(',', '.')
          .replace(/[^\d.]/g, '')
          .replace(/(\..*)\./g, '$1'),
      };
      return next;
    });
  };

  const removeItem = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (!items.length) {
      toast.error('Добавьте хотя бы один товар');
      return;
    }
    for (const item of items) {
      const qty = parseFloat(item.quantity);
      if (!(qty > 0)) {
        toast.error('Укажите количество для всех товаров');
        return;
      }
      if (qty > item.stock) {
        toast.error(`«${item.name}»: нельзя списать больше остатка (${item.stock})`);
        return;
      }
    }
    try {
      await createWriteOff({
        date: new Date().toISOString().slice(0, 10),
        reason,
        comment: comment || null,
        items: items.map((item) => ({
          product_id: item.productId,
          quantity: parseFloat(item.quantity),
        })),
      }).unwrap();
      toast.success('Списание проведено');
      navigate('/admin/documents/writeoff');
    } catch (err) {
      toast.error(err?.data?.detail || 'Не удалось списать');
    }
  };

  if (loadingProducts) {
    return (
      <div className="min-h-screen bg-gray-50 p-4 flex items-center justify-center text-gray-600">
        Загрузка...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">Списать товары</h1>
          <button
            type="button"
            onClick={() => navigate('/admin/documents/writeoff')}
            className="text-sm text-gray-600 hover:text-gray-900 px-3 py-2"
          >
            Назад
          </button>
        </div>

        <div className="bg-white rounded-xl shadow p-4 space-y-3">
          <div ref={searchRef} className="relative">
            <input
              type="search"
              value={productSearch}
              onChange={(e) => {
                setProductSearch(e.target.value);
                setDropdownOpen(true);
              }}
              onFocus={() => setDropdownOpen(true)}
              placeholder="Найти товар..."
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-500 focus:border-transparent [&::-webkit-search-cancel-button]:hidden"
            />
            {dropdownOpen && searchResults.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg">
                {searchResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProduct(p)}
                    className="w-full text-left px-3 py-2.5 text-sm hover:bg-gray-50 border-b border-gray-50 last:border-0"
                  >
                    <div className="font-medium text-gray-900">{p.name}</div>
                    <div className="text-xs text-gray-500">
                      Остаток: {p.total_quantity || 0} {unitName(p.unit_id)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {items.length === 0 ? (
            <p className="text-sm text-gray-500 py-4 text-center">Добавьте товары для списания</p>
          ) : (
            <div className="space-y-3">
              {items.map((item, index) => (
                <div key={item.key} className="border border-gray-200 rounded-lg p-3 space-y-2">
                  <div className="flex justify-between gap-2">
                    <div className="font-medium text-gray-900 text-sm leading-snug">{item.name}</div>
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      className="text-gray-400 hover:text-red-600 text-sm shrink-0"
                    >
                      Убрать
                    </button>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">
                      Кол-во ({unitName(item.unitId)}), в наличии {item.stock}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.quantity}
                      onChange={(e) => updateItem(index, e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl shadow p-4 space-y-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Причина списания</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="damage">Порча / брак</option>
              <option value="bath_needs">Расход на нужды бани</option>
              <option value="staff">Персонал</option>
              <option value="other">Другое</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Комментарий (необязательно)</label>
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              placeholder="Например: разбили бутылку, истёк срок"
            />
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSaving}
              className="bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl font-medium text-sm"
            >
              {isSaving ? 'Сохранение...' : 'Списать'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default WriteOffCreate;
