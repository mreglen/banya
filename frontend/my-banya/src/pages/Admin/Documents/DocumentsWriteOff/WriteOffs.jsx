// src/pages/Admin/Documents/DocumentsWriteOff/WriteOffs.jsx
import { useMemo, useState, Fragment } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useGetWriteOffDocumentsQuery,
  useStornoWriteOffDocumentMutation,
} from '../../../../redux/slices/productsApiSlice';
import ActionDropdown from '../../../../components/UI/ActionDropdown/ActionDropdown';
import DocumentItemModal from '../DocumentItemModal';
import { useHasAccess } from '../../../../hooks/useHasAccess';
import { toast } from 'react-hot-toast';

function WriteOffs() {
  const navigate = useNavigate();
  const hasAccess = useHasAccess();
  const canCreate = hasAccess(['documents:create', 'documents:manage']);
  const canManage = hasAccess(['documents:edit', 'documents:manage']);

  const {
    data: documents = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useGetWriteOffDocumentsQuery();

  const [stornoDocument, { isLoading: isStorno }] = useStornoWriteOffDocumentMutation();
  const [expandedId, setExpandedId] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);

  const handleStorno = async (id) => {
    if (!window.confirm('Отменить списание? Остатки будут возвращены.')) return;
    try {
      await stornoDocument(id).unwrap();
      toast.success('Списание сторнировано');
      refetch();
    } catch (err) {
      toast.error(err?.data?.detail || 'Не удалось сторнировать');
    }
  };

  const REASON_LABELS = {
    damage: 'Порча / брак',
    bath_needs: 'Нужды бани',
    staff: 'Персонал',
    other: 'Другое',
  };

  const sortedDocs = useMemo(
    () => [...documents].sort((a, b) => b.id - a.id),
    [documents]
  );

  const statusBadge = (doc) => {
    if (doc.reverses_id) {
      return <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">Отмена #{doc.reverses_id}</span>;
    }
    if (doc.reversed_by_id || doc.status === 'reversed') {
      return <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Отменено</span>;
    }
    return <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">Проведено</span>;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 p-4 flex items-center justify-center text-gray-600">
        Загрузка...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-gray-50 p-4 sm:p-6">
        <div className="max-w-3xl mx-auto">
          <div className="bg-white rounded-xl shadow p-6 border border-red-100">
            <h1 className="text-xl font-bold text-gray-800 mb-3">Списания</h1>
            <p className="text-red-700 mb-3">Не удалось загрузить журнал списаний.</p>
            <p className="text-sm text-gray-600 mb-4">
              {error?.data?.detail || error?.error || 'Проверьте доступность API.'}
            </p>
            <button
              onClick={() => refetch()}
              className="px-4 py-2 rounded-lg bg-orange-600 text-white hover:bg-orange-700 transition"
            >
              Повторить
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800">Списания</h1>
          {canCreate && (
            <button
              onClick={() => navigate('/admin/documents/writeoff/new')}
              className="bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 sm:px-6 sm:py-3 rounded-lg sm:rounded-xl font-medium shadow transition flex items-center justify-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span className="text-sm sm:text-base">Списать</span>
            </button>
          )}
        </div>

        {sortedDocs.length === 0 ? (
          <div className="bg-white rounded-xl sm:rounded-2xl shadow p-6 sm:p-12 text-center">
            <p className="text-gray-500 text-base sm:text-lg">Пока нет списаний</p>
            {canCreate && (
              <button
                onClick={() => navigate('/admin/documents/writeoff/new')}
                className="mt-4 text-orange-600 hover:text-orange-800 font-medium text-sm"
              >
                Списать товары
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="hidden md:block bg-white rounded-2xl shadow-lg mb-6 overflow-hidden">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">ID</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Дата</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Статус</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Позиции</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Причина</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 uppercase">Ответственный</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-700 uppercase">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {sortedDocs.map((doc) => {
                    const open = expandedId === doc.id;
                    return (
                      <Fragment key={doc.id}>
                        <tr
                          className="hover:bg-gray-50 cursor-pointer"
                          onClick={() => setExpandedId(open ? null : doc.id)}
                        >
                          <td className="px-4 py-3 text-sm text-gray-900">#{doc.id}</td>
                          <td className="px-4 py-3 text-sm text-gray-900">
                            {new Date(doc.date).toLocaleDateString('ru-RU')}
                          </td>
                          <td className="px-4 py-3">{statusBadge(doc)}</td>
                          <td className="px-4 py-3 text-sm text-gray-700">{doc.items?.length || 0}</td>
                          <td className="px-4 py-3 text-sm text-gray-700 max-w-[200px] truncate">{doc.comment || REASON_LABELS[doc.reason] || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-900">{doc.created_by?.full_name || '—'}</td>
                          <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            {canManage && !doc.reversed_by_id && !doc.reverses_id && (
                              <ActionDropdown
                                actions={[
                                  {
                                    label: isStorno ? 'Отмена...' : 'Отменить',
                                    icon: '',
                                    color: 'red',
                                    onClick: () => handleStorno(doc.id),
                                    disabled: isStorno,
                                  },
                                ]}
                              />
                            )}
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-gray-50">
                            <td colSpan={7} className="px-4 py-3">
                              <div className="text-sm space-y-1">
                                {(doc.items || []).map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setSelectedItem({ item, doc })}
                                    className="w-full flex justify-between gap-4 text-gray-700 hover:text-orange-800 hover:bg-orange-50 rounded px-2 py-1 -mx-2 text-left transition-colors"
                                  >
                                    <span>{item.product?.name || `Товар #${item.product_id}`}</span>
                                    <span className="shrink-0">{item.quantity}</span>
                                  </button>
                                ))}
                                <div className="text-gray-500 pt-1">
                                  Причина: {REASON_LABELS[doc.reason] || 'Другое'}
                                  {doc.comment ? ` — ${doc.comment}` : ''}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {sortedDocs.map((doc) => {
                const open = expandedId === doc.id;
                return (
                  <div key={doc.id} className="bg-white rounded-xl shadow p-4">
                    <button
                      type="button"
                      className="w-full text-left"
                      onClick={() => setExpandedId(open ? null : doc.id)}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <div className="text-sm font-medium text-gray-900">#{doc.id}</div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            {new Date(doc.date).toLocaleDateString('ru-RU')} · {doc.items?.length || 0} поз.
                          </div>
                          <div className="mt-1">{statusBadge(doc)}</div>
                        </div>
                      </div>
                      <div className="mt-2 text-sm text-gray-600">{doc.created_by?.full_name || '—'}</div>
                      {doc.comment && (
                        <div className="mt-1 text-xs text-gray-500">{doc.comment}</div>
                      )}
                    </button>
                    {open && (
                      <div className="mt-3 pt-3 border-t border-gray-100 text-sm space-y-1">
                        {(doc.items || []).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedItem({ item, doc })}
                            className="w-full flex justify-between gap-2 text-gray-700 hover:text-orange-800 text-left py-1"
                          >
                            <span>{item.product?.name || `Товар #${item.product_id}`}</span>
                            <span className="shrink-0">{item.quantity}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {canManage && !doc.reversed_by_id && !doc.reverses_id && (
                      <button
                        type="button"
                        onClick={() => handleStorno(doc.id)}
                        disabled={isStorno}
                        className="mt-3 w-full text-sm bg-red-50 text-red-800 px-3 py-2 rounded-lg min-h-[44px] hover:bg-red-100 disabled:opacity-50"
                      >
                        {isStorno ? 'Отмена...' : 'Отменить списание'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <DocumentItemModal
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        item={selectedItem?.item}
        document={selectedItem?.doc}
        type="writeoff"
      />
    </div>
  );
}

export default WriteOffs;
