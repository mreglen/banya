import { useMemo, useState } from 'react';
import {
  useGetFinanceOperationsQuery,
  useGetFinanceSummaryQuery,
  useGetFinanceAccountBalancesQuery,
  useGetFinanceAccountsQuery,
} from '../../../redux/slices/apiSlice';
import OperationDetailsModal from './OperationDetailsModal';
import AccountsModal from './AccountsModal';
import ManualOperationModal from './ManualOperationModal';
import {
  formatFinanceCurrency,
  getOperationListTitle,
  getOperationSubtitle,
} from './financeHelpers';

const initialFilters = {
  operation_type: 'all',
  period: 'month',
  date_from: '',
  date_to: '',
  account_id: '',
  skip: 0,
  limit: 50,
};

const KIND_LABELS = {
  cash: 'Наличные',
  card: 'Карта',
  qr: 'QR',
  bank: 'Счёт',
  none: '—',
};

function Finance() {
  const [filters, setFilters] = useState(initialFilters);
  const [selectedOperation, setSelectedOperation] = useState(null);

  const queryParams = useMemo(() => {
    const params = {
      operation_type: filters.operation_type,
      period: filters.period,
      skip: filters.skip,
      limit: filters.limit,
    };
    if (filters.account_id) params.account_id = filters.account_id;

    if (filters.period === 'custom') {
      params.date_from = filters.date_from || undefined;
      params.date_to = filters.date_to || undefined;
    }
    return params;
  }, [filters]);

  const { data: operationsData, isLoading: operationsLoading } = useGetFinanceOperationsQuery(queryParams);
  const { data: summary, isLoading: summaryLoading } = useGetFinanceSummaryQuery(queryParams);
  const { data: balances = [] } = useGetFinanceAccountBalancesQuery();
  const { data: accounts = [] } = useGetFinanceAccountsQuery({ active_only: true });
  const [showAccounts, setShowAccounts] = useState(false);
  const [showManualOp, setShowManualOp] = useState(false);

  const operations = operationsData?.items || [];
  const total = operationsData?.total || 0;

  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, skip: 0 }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-gray-900">Финансы</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowAccounts(true)}
            className="rounded-lg px-3 py-2 text-sm text-gray-600 ring-1 ring-gray-300 transition hover:bg-gray-50"
          >
            Кассы
          </button>
          <button
            type="button"
            onClick={() => setShowManualOp(true)}
            className="rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-green-700"
          >
            + Операция
          </button>
        </div>
      </div>

      {balances.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {balances.map((acc) => (
            <button
              key={acc.id ?? 'none'}
              type="button"
              onClick={() =>
                handleFilterChange('account_id', filters.account_id === String(acc.id) ? '' : String(acc.id ?? ''))
              }
              className={`rounded-xl px-3 py-2 text-left ring-1 transition ${
                filters.account_id === String(acc.id)
                  ? 'bg-green-50 ring-green-300'
                  : 'bg-white ring-gray-200 hover:ring-gray-300'
              }`}
            >
              <span className="block text-xs text-gray-500">
                {acc.name}
                {KIND_LABELS[acc.kind] ? ` · ${KIND_LABELS[acc.kind]}` : ''}
              </span>
              <span className={`block text-base font-bold ${acc.balance >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
                {formatFinanceCurrency(acc.balance)}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={filters.operation_type}
          onChange={(e) => handleFilterChange('operation_type', e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
        >
          <option value="all">Все операции</option>
          <option value="income">Приходы</option>
          <option value="expense">Расходы</option>
        </select>
        <select
          value={filters.period}
          onChange={(e) => handleFilterChange('period', e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
        >
          <option value="month">Текущий месяц</option>
          <option value="all">За всё время</option>
          <option value="custom">Произвольный период</option>
        </select>
        {accounts.length > 0 && (
          <select
            value={filters.account_id}
            onChange={(e) => handleFilterChange('account_id', e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
          >
            <option value="">Все кассы</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name || acc.bank_name || `Касса #${acc.id}`}
              </option>
            ))}
          </select>
        )}
        {filters.period === 'custom' ? (
          <>
            <input
              type="date"
              value={filters.date_from}
              onChange={(e) => handleFilterChange('date_from', e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
            />
            <input
              type="date"
              value={filters.date_to}
              onChange={(e) => handleFilterChange('date_to', e.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
            />
          </>
        ) : (
          <button
            type="button"
            onClick={() => setFilters(initialFilters)}
            className="rounded-lg px-3 py-2 text-sm text-gray-500 transition hover:bg-gray-100"
          >
            Сбросить
          </button>
        )}
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <p className="text-sm text-gray-500">Приходы</p>
          <p className="mt-1 text-xl font-bold text-green-600">
            {summaryLoading ? '...' : formatFinanceCurrency(summary?.income)}
          </p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <p className="text-sm text-gray-500">Расходы</p>
          <p className="mt-1 text-xl font-bold text-red-600">
            {summaryLoading ? '...' : formatFinanceCurrency(summary?.expense)}
          </p>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
          <p className="text-sm text-gray-500">Итог</p>
          <p
            className={`mt-1 text-xl font-bold ${
              (summary?.result || 0) >= 0 ? 'text-gray-900' : 'text-red-600'
            }`}
          >
            {summaryLoading ? '...' : formatFinanceCurrency(summary?.result)}
          </p>
        </div>
      </div>

      <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-gray-900">Операции</h2>
          <p className="text-sm text-gray-400">{operations.length} из {total}</p>
        </div>

        {operationsLoading ? (
          <p className="text-gray-600">Загрузка операций...</p>
        ) : !operations.length ? (
          <p className="rounded-lg bg-gray-50 p-6 text-center text-sm text-gray-500">
            Операций за выбранный период нет
          </p>
        ) : (
          <div className="divide-y divide-gray-100">
            {operations.map((operation) => {
              const isIncome = operation.operation_type === 'income';
              return (
                <button
                  key={`${operation.source}-${operation.id}`}
                  type="button"
                  onClick={() => setSelectedOperation(operation)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-gray-50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        isIncome ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {isIncome ? '+' : '−'}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-gray-900">
                        {getOperationListTitle(operation)}
                      </p>
                      <p className="truncate text-sm text-gray-500">
                        {getOperationSubtitle(operation)}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`font-bold ${isIncome ? 'text-green-600' : 'text-red-600'}`}>
                      {isIncome ? '+' : '−'}
                      {formatFinanceCurrency(operation.amount)}
                    </p>
                    <p className="text-xs text-gray-400">
                      {new Date(operation.date).toLocaleDateString('ru-RU')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedOperation && (
        <OperationDetailsModal
          operation={selectedOperation}
          onClose={() => setSelectedOperation(null)}
        />
      )}
      {showAccounts && <AccountsModal onClose={() => setShowAccounts(false)} />}
      {showManualOp && (
        <ManualOperationModal
          onClose={() => setShowManualOp(false)}
          defaultAccountId={filters.account_id}
        />
      )}
    </div>
  );
}

export default Finance;
