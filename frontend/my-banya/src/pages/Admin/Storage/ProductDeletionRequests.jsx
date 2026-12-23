import React from 'react';
import { toast } from 'react-hot-toast';
import {
    useGetProductsMarkedForDeletionQuery,
    useUnmarkProductForDeletionMutation,
    useDeleteProductMutation,
    useGetCategoriesQuery,
    useGetUnitsOfMeasurementQuery,
} from '../../../redux/slices/productsApiSlice';

const findCategoryName = (categories, categoryId) => {
    for (const cat of categories || []) {
        if (cat.id === categoryId) return cat.name;
        if (cat.children?.length) {
            const found = findCategoryName(cat.children, categoryId);
            if (found) return found;
        }
    }
    return null;
};

const formatDateTime = (value) => {
    if (!value) return '—';
    return new Date(value).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const ProductDeletionRequests = () => {
    const { data: requests = [], isLoading, error } = useGetProductsMarkedForDeletionQuery();
    const { data: categories = [] } = useGetCategoriesQuery();
    const { data: units = [] } = useGetUnitsOfMeasurementQuery();
    const [unmarkProduct, { isLoading: isUnmarking }] = useUnmarkProductForDeletionMutation();
    const [deleteProduct, { isLoading: isDeleting }] = useDeleteProductMutation();

    const findUnitName = (unitId) => units.find((unit) => unit.id === unitId)?.name || 'шт.';
    const busy = isUnmarking || isDeleting;

    const handleUnmark = async (product) => {
        try {
            await unmarkProduct(product.id).unwrap();
            toast.success('Пометка на удаление снята');
        } catch (err) {
            toast.error(err?.data?.detail || 'Не удалось снять пометку');
        }
    };

    const handleDelete = async (product) => {
        const confirmed = window.confirm(
            `Удалить товар «${product.name}» безвозвратно?\n\nЭто действие нельзя отменить.`
        );
        if (!confirmed) return;

        try {
            await deleteProduct(product.id).unwrap();
            toast.success('Товар удалён');
        } catch (err) {
            toast.error(err?.data?.detail || 'Не удалось удалить товар');
        }
    };

    if (isLoading) {
        return <div className="p-6 text-gray-500">Загрузка товаров на удаление...</div>;
    }

    if (error) {
        return (
            <div className="p-6 text-red-600">
                {error?.data?.detail || 'Не удалось загрузить товары на удаление'}
            </div>
        );
    }

    const renderProduct = ({ product, marked_by: markedBy }) => ({
        product,
        markedBy,
        categoryName: findCategoryName(categories, product.category_id) || '—',
        stock: product.is_countable
            ? `${product.total_quantity || 0} ${findUnitName(product.unit_id)}`
            : 'не исчисляемый',
    });

    const rows = requests.map(renderProduct);

    return (
        <div className="p-4 md:p-6">
            <div className="mb-5">
                <h1 className="text-2xl font-semibold text-gray-900">Товары на удаление</h1>
                <p className="text-sm text-gray-500 mt-1">
                    Здесь полноценный администратор подтверждает удаление товаров или снимает пометку.
                </p>
            </div>

            {rows.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-gray-500">
                    Нет товаров, помеченных на удаление
                </div>
            ) : (
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                    <table className="hidden md:table w-full table-fixed">
                        <thead className="bg-gray-50 text-left text-xs text-gray-600 uppercase">
                            <tr>
                                <th className="px-4 py-3 w-[24%]">Товар</th>
                                <th className="px-4 py-3 w-[16%]">Категория</th>
                                <th className="px-4 py-3 w-[12%] text-right">Остаток</th>
                                <th className="px-4 py-3 w-[10%] text-right">Цена</th>
                                <th className="px-4 py-3 w-[13%]">Кто пометил</th>
                                <th className="px-4 py-3 w-[12%]">Когда</th>
                                <th className="px-4 py-3 w-[13%] text-center">Действия</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-200 text-sm">
                            {rows.map(({ product, markedBy, categoryName, stock }) => (
                                <tr key={product.id} className="hover:bg-gray-50">
                                    <td className="px-4 py-3 font-medium text-gray-900">{product.name}</td>
                                    <td className="px-4 py-3 text-gray-700">{categoryName}</td>
                                    <td className="px-4 py-3 text-right text-gray-900">{stock}</td>
                                    <td className="px-4 py-3 text-right text-gray-900">{(product.price ?? 0).toFixed(2)} ₽</td>
                                    <td className="px-4 py-3 text-gray-700">{markedBy?.full_name || '—'}</td>
                                    <td className="px-4 py-3 text-gray-700">{formatDateTime(product.deletion_marked_at)}</td>
                                    <td className="px-4 py-3">
                                        <div className="flex justify-center gap-2">
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => handleUnmark(product)}
                                                className="px-3 py-1.5 rounded-lg border border-green-200 text-green-700 hover:bg-green-50 disabled:opacity-50"
                                            >
                                                Снять
                                            </button>
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => handleDelete(product)}
                                                className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                                            >
                                                Удалить
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <div className="md:hidden divide-y divide-gray-200">
                        {rows.map(({ product, markedBy, categoryName, stock }) => (
                            <div key={product.id} className="p-4 space-y-3">
                                <div>
                                    <div className="font-semibold text-gray-900">{product.name}</div>
                                    <div className="text-sm text-gray-500">{categoryName}</div>
                                </div>
                                <div className="grid grid-cols-2 gap-2 text-sm">
                                    <div>
                                        <div className="text-gray-500">Остаток</div>
                                        <div className="text-gray-900">{stock}</div>
                                    </div>
                                    <div>
                                        <div className="text-gray-500">Цена</div>
                                        <div className="text-gray-900">{(product.price ?? 0).toFixed(2)} ₽</div>
                                    </div>
                                    <div>
                                        <div className="text-gray-500">Кто пометил</div>
                                        <div className="text-gray-900">{markedBy?.full_name || '—'}</div>
                                    </div>
                                    <div>
                                        <div className="text-gray-500">Когда</div>
                                        <div className="text-gray-900">{formatDateTime(product.deletion_marked_at)}</div>
                                    </div>
                                </div>
                                <div className="flex gap-2 pt-1">
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleUnmark(product)}
                                        className="flex-1 px-3 py-2 rounded-lg border border-green-200 text-green-700 hover:bg-green-50 disabled:opacity-50"
                                    >
                                        Снять пометку
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleDelete(product)}
                                        className="flex-1 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50"
                                    >
                                        Удалить
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ProductDeletionRequests;
