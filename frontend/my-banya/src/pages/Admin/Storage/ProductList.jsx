// src/pages/Admin/Storage/ProductList.jsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    useGetUnitsOfMeasurementQuery,
    useCreateWriteOffDocumentMutation,
    useMarkProductForDeletionMutation,
    useUnmarkProductForDeletionMutation,
} from '../../../redux/slices/productsApiSlice';
import ActionDropdown from '../../../components/UI/ActionDropdown/ActionDropdown';
import { useHasAccess } from '../../../hooks/useHasAccess';
import { toast } from 'react-hot-toast';

const findCategoryName = (categories, categoryId) => {
    for (const cat of categories) {
        if (cat.id === categoryId) return cat.name;
        if (cat.children?.length) {
            const found = findCategoryName(cat.children, categoryId);
            if (found) return found;
        }
    }
    return null;
};

const getProductsForSelectedCategory = (selectedCategoryPath, categoriesTree, storageData) => {
    if (selectedCategoryPath.length === 0) return storageData;

    const lastCategory = selectedCategoryPath[selectedCategoryPath.length - 1];
    const categoryId = lastCategory.id;

    const findCategoryById = (categories, id) => {
        for (const cat of categories) {
            if (cat.id === id) return cat;
            if (cat.children && cat.children.length > 0) {
                const found = findCategoryById(cat.children, id);
                if (found) return found;
            }
        }
        return null;
    };

    const collectSubcategoryIds = (category) => {
        let ids = [category.id];
        if (category.children && category.children.length > 0) {
            for (const child of category.children) {
                ids = [...ids, ...collectSubcategoryIds(child)];
            }
        }
        return ids;
    };

    const rootCategory = findCategoryById(categoriesTree, categoryId);
    if (!rootCategory) return [];

    const allCategoryIds = collectSubcategoryIds(rootCategory);
    return storageData.filter(item => allCategoryIds.includes(item.category_id));
};

const formatStockLabel = (product, unitName) => {
    if (!product.is_countable) return 'не исчисляемый';
    return `${product.total_quantity || 0} ${unitName}`;
};

const ProductList = ({
    selectedCategoryPath,
    categoriesTree,
    storageData,
    handleEdit,
    filterType,
    searchQuery = '',
}) => {
    const navigate = useNavigate();
    const hasAccess = useHasAccess();
    const canCreateRequest = hasAccess(['documents:create', 'documents:manage']);
    const canManageStorage = hasAccess('storage:manage');
    const { data: units = [] } = useGetUnitsOfMeasurementQuery();
    const [createWriteOff, { isLoading: isWritingOff }] = useCreateWriteOffDocumentMutation();
    const [markProductForDeletion] = useMarkProductForDeletionMutation();
    const [unmarkProductForDeletion] = useUnmarkProductForDeletionMutation();

    const [writeOffProductItem, setWriteOffProductItem] = useState(null);
    const [writeOffQty, setWriteOffQty] = useState('');
    const [writeOffReason, setWriteOffReason] = useState('');

    const findUnitName = (unitId) => {
        if (!unitId) return 'шт.';
        const unit = units.find(u => u.id === unitId);
        return unit ? unit.name : 'шт.';
    };

    const filteredProducts = getProductsForSelectedCategory(
        selectedCategoryPath,
        categoriesTree,
        storageData
    );

    const lowStockFilteredProducts = filterType === 'min_stock'
        ? filteredProducts.filter(p => p.is_countable && (p.total_quantity || 0) < (p.min_stock || 0))
        : filteredProducts;

    const normalizedSearch = searchQuery.trim().toLowerCase();
    const finalProducts = normalizedSearch
        ? lowStockFilteredProducts.filter((product) => {
            const categoryName = (findCategoryName(categoriesTree, product.category_id) || '').toLowerCase();
            const name = (product.name || '').toLowerCase();
            const description = (product.description || '').toLowerCase();
            return (
                name.includes(normalizedSearch) ||
                description.includes(normalizedSearch) ||
                categoryName.includes(normalizedSearch)
            );
        })
        : lowStockFilteredProducts;

    const openWriteOff = (product) => {
        setWriteOffProductItem(product);
        setWriteOffQty('');
        setWriteOffReason('');
    };

    const closeWriteOff = () => {
        setWriteOffProductItem(null);
        setWriteOffQty('');
        setWriteOffReason('');
    };

    const handleWriteOffSubmit = async (e) => {
        e.preventDefault();
        if (!writeOffProductItem) return;
        const qty = parseFloat(writeOffQty);
        const stock = Number(writeOffProductItem.total_quantity) || 0;
        if (!qty || qty <= 0) {
            toast.error('Укажите количество');
            return;
        }
        if (qty > stock) {
            toast.error(`Нельзя списать больше остатка (${stock})`);
            return;
        }
        try {
            await createWriteOff({
                date: new Date().toISOString().slice(0, 10),
                comment: writeOffReason || null,
                items: [{ product_id: writeOffProductItem.id, quantity: qty }],
            }).unwrap();
            toast.success('Списание проведено');
            closeWriteOff();
        } catch (err) {
            toast.error(err?.data?.detail || 'Не удалось списать');
        }
    };

    const handleToggleDeletion = async (product) => {
        try {
            if (product.marked_for_deletion) {
                await unmarkProductForDeletion(product.id).unwrap();
                toast.success('Пометка на удаление снята');
            } else {
                await markProductForDeletion(product.id).unwrap();
                toast.success('Товар помечен на удаление');
            }
        } catch (err) {
            toast.error(err?.data?.detail || 'Не удалось изменить пометку на удаление');
        }
    };

    const buildActions = (product, markedForDeletion) => [
        {
            label: 'Редактировать',
            icon: '',
            color: 'blue',
            onClick: (e) => {
                e?.stopPropagation?.();
                handleEdit(product.id);
            },
        },
        ...(canManageStorage && product.is_countable
            ? [
                {
                    label: 'Принять',
                    icon: '',
                    color: 'green',
                    onClick: (e) => {
                        e?.stopPropagation?.();
                        navigate(`/admin/documents/entrance/receive?productId=${product.id}`);
                    },
                },
                {
                    label: 'Списать',
                    icon: '',
                    color: 'orange',
                    onClick: (e) => {
                        e?.stopPropagation?.();
                        openWriteOff(product);
                    },
                },
            ]
            : []),
        ...(canCreateRequest
            ? [
                {
                    label: 'Создать заявку',
                    icon: '',
                    color: 'green',
                    onClick: (e) => {
                        e?.stopPropagation?.();
                        navigate(`/admin/documents/product-requests/add?productId=${product.id}`);
                    },
                },
            ]
            : []),
        ...(canManageStorage
            ? [
                {
                    label: markedForDeletion ? 'Снять с удаления' : 'Пометить на удаление',
                    icon: markedForDeletion ? '✓' : '',
                    color: markedForDeletion ? 'green' : 'red',
                    onClick: (e) => {
                        e?.stopPropagation?.();
                        handleToggleDeletion(product);
                    },
                },
            ]
            : []),
    ];

    const writeOffUnit = writeOffProductItem
        ? findUnitName(writeOffProductItem.unit_id)
        : 'шт.';

    return (
        <div className="bg-white rounded-xl shadow-md">
            <div className="p-4 border-b">
                <h2 className="text-lg font-semibold text-gray-800">
                    {selectedCategoryPath.length > 0
                        ? selectedCategoryPath[selectedCategoryPath.length - 1].name
                        : 'Все товары'}
                </h2>
            </div>

            {finalProducts.length === 0 ? (
                <div className="p-8 text-center text-gray-500">Нет товаров</div>
            ) : (
                <div>
                    <table className="hidden md:table w-full table-fixed">
                        <thead className="bg-gray-50 text-left text-xs text-gray-600 uppercase">
                            <tr>
                                <th className="px-4 py-3 w-[32%]">Наименование</th>
                                <th className="px-4 py-3 w-[24%]">Категория</th>
                                <th className="px-4 py-3 w-[14%] text-right">Остаток</th>
                                <th className="px-4 py-3 w-[12%] text-right">Цена</th>
                                <th className="px-4 py-3 w-[8%] text-center">Сайт</th>
                                <th className="px-4 py-3 w-[10%] text-center">Действия</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 text-sm">
                            {finalProducts.map((product) => {
                                const categoryName = findCategoryName(categoriesTree, product.category_id);
                                const markedForDeletion = Boolean(product.marked_for_deletion);
                                const unitName = findUnitName(product.unit_id);
                                const isLowStock = product.is_countable
                                    && (product.total_quantity || 0) < (product.min_stock || 0);

                                return (
                                    <tr
                                        key={product.id}
                                        className="hover:bg-gray-50 cursor-pointer"
                                        onDoubleClick={() => handleEdit(product.id)}
                                    >
                                        <td className="px-4 py-3 font-medium text-gray-900 w-[32%]">
                                            <div className="flex items-center gap-2">
                                                <span>{product.name}</span>
                                                {markedForDeletion && (
                                                    <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-semibold border border-red-100">
                                                        На удаление
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-gray-700 w-[24%]">{categoryName || '—'}</td>
                                        <td className={`px-4 py-3 w-[14%] text-right ${
                                            !product.is_countable
                                                ? 'text-gray-500'
                                                : isLowStock
                                                    ? 'text-red-600 font-semibold'
                                                    : 'text-gray-900'
                                        }`}>
                                            {formatStockLabel(product, unitName)}
                                        </td>
                                        <td className="px-4 py-3 text-gray-900 w-[12%] text-right">{(product.price ?? 0).toFixed(2)} ₽</td>
                                        <td className="px-4 py-3 w-[8%] text-center">
                                            <input
                                                type="checkbox"
                                                checked={Boolean(product.is_visible_on_website)}
                                                readOnly
                                                disabled
                                                tabIndex={-1}
                                                aria-label={product.is_visible_on_website ? 'На сайте' : 'Не на сайте'}
                                                className="cursor-not-allowed opacity-80"
                                            />
                                        </td>
                                        <td className="px-4 py-3 w-[10%] text-center overflow-visible">
                                            <ActionDropdown
                                                buttonText="⋮"
                                                actions={buildActions(product, markedForDeletion)}
                                            />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>

                    <div className="md:hidden p-2 space-y-2">
                        {finalProducts.map((product) => {
                            const categoryName = findCategoryName(categoriesTree, product.category_id);
                            const markedForDeletion = Boolean(product.marked_for_deletion);
                            const unitName = findUnitName(product.unit_id);
                            const isLowStock = product.is_countable
                                && (product.total_quantity || 0) < (product.min_stock || 0);

                            return (
                                <div
                                    key={product.id}
                                    className="border border-gray-200 rounded-lg p-3 bg-white cursor-pointer"
                                    onDoubleClick={() => handleEdit(product.id)}
                                >
                                    <div className="font-semibold text-gray-900 leading-snug flex items-center gap-2 flex-wrap">
                                        <span>{product.name}</span>
                                        {markedForDeletion && (
                                            <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-semibold border border-red-100">
                                                На удаление
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-sm text-gray-500 mt-0.5">
                                        {categoryName || 'Без категории'}
                                    </div>
                                    <div className="flex justify-between items-center mt-2 text-sm gap-2">
                                        <span className={
                                            !product.is_countable
                                                ? 'text-gray-500'
                                                : isLowStock
                                                    ? 'text-red-600 font-semibold'
                                                    : 'text-gray-800'
                                        }>
                                            {product.is_countable
                                                ? `Остаток: ${formatStockLabel(product, unitName)}`
                                                : 'не исчисляемый'}
                                        </span>
                                        <span className="font-medium text-gray-900 shrink-0">{(product.price ?? 0).toFixed(2)} ₽</span>
                                    </div>
                                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100">
                                        <div className="text-sm text-gray-500 flex items-center gap-2">
                                            <span>Сайт</span>
                                            <input
                                                type="checkbox"
                                                checked={Boolean(product.is_visible_on_website)}
                                                readOnly
                                                disabled
                                                tabIndex={-1}
                                                className="cursor-not-allowed opacity-80"
                                            />
                                        </div>
                                        <ActionDropdown
                                            buttonText="Действия"
                                            actions={buildActions(product, markedForDeletion)}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {writeOffProductItem && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <form
                        onSubmit={handleWriteOffSubmit}
                        className="bg-white rounded-xl shadow-xl w-full max-w-sm p-5 space-y-4"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-semibold text-gray-900">Списать</h3>
                        <div className="text-sm text-gray-800">
                            <div className="font-medium">{writeOffProductItem.name}</div>
                            <div className="text-gray-600 mt-1">
                                Сейчас: {Number(writeOffProductItem.total_quantity) || 0} {writeOffUnit}
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm text-gray-700 mb-1">Списать</label>
                            <input
                                type="text"
                                inputMode="decimal"
                                value={writeOffQty}
                                onChange={(e) => setWriteOffQty(
                                    e.target.value
                                        .replace(',', '.')
                                        .replace(/[^\d.]/g, '')
                                        .replace(/(\..*)\./g, '$1')
                                )}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                                placeholder="0"
                                autoFocus
                            />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-700 mb-1">Причина</label>
                            <input
                                type="text"
                                value={writeOffReason}
                                onChange={(e) => setWriteOffReason(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                                placeholder="Порча, расход, ..."
                            />
                        </div>
                        <div className="flex gap-2 justify-end">
                            <button
                                type="button"
                                onClick={closeWriteOff}
                                className="px-4 py-2 rounded-lg bg-gray-200 text-gray-800"
                            >
                                Отмена
                            </button>
                            <button
                                type="submit"
                                disabled={isWritingOff}
                                className="px-4 py-2 rounded-lg bg-orange-600 text-white disabled:opacity-50"
                            >
                                {isWritingOff ? '...' : 'Списать'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default ProductList;
