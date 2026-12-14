import { useState } from 'react';
import { Modal, Button, Input, Select, Badge } from '../../../components/ui-admin';
import {
  useCreateFinanceAccountMutation,
  useDeleteFinanceAccountMutation,
  useGetFinanceAccountsQuery,
  useUpdateFinanceAccountMutation,
} from '../../../redux/slices/apiSlice';

const KIND_LABELS = {
  cash: 'Наличные',
  card: 'Карта / перевод',
  qr: 'QR / онлайн',
  bank: 'Расчётный счёт',
};

const KIND_COLORS = {
  cash: 'green',
  card: 'blue',
  qr: 'purple',
  bank: 'gray',
};

const EMPTY_FORM = {
  name: '',
  kind: 'cash',
  bank_name: '',
  account_number: '',
  is_active: true,
};

function AccountsModal({ onClose }) {
  const { data: accounts = [], isLoading } = useGetFinanceAccountsQuery();
  const [createAccount, { isLoading: isCreating }] = useCreateFinanceAccountMutation();
  const [updateAccount, { isLoading: isUpdating }] = useUpdateFinanceAccountMutation();
  const [deleteAccount, { isLoading: isDeleting }] = useDeleteFinanceAccountMutation();

  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);

  const isBusy = isCreating || isUpdating || isDeleting;

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;

    if (editingId) {
      await updateAccount({ account_id: editingId, ...form }).unwrap();
    } else {
      await createAccount(form).unwrap();
    }

    setForm(EMPTY_FORM);
    setEditingId(null);
  };

  const onEdit = (account) => {
    setEditingId(account.id);
    setForm({
      name: account.name || '',
      kind: account.kind || 'cash',
      bank_name: account.bank_name || '',
      account_number: account.account_number || '',
      is_active: !!account.is_active,
    });
  };

  const onDelete = async (accountId) => {
    if (!window.confirm('Удалить кассу? Операции по ней останутся в истории.')) return;
    await deleteAccount(accountId).unwrap();
    if (editingId === accountId) {
      setEditingId(null);
      setForm(EMPTY_FORM);
    }
  };

  const set = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <Modal isOpen onClose={onClose} title="Кассы и счета" size="lg">
      <form onSubmit={onSubmit} className="mb-5 space-y-3 rounded-xl bg-gray-50 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Input label="Название" value={form.name} onChange={set('name')} placeholder="Например: Касса наличные" required />
          <Select label="Тип" value={form.kind} onChange={set('kind')}>
            {Object.entries(KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </div>
        {form.kind === 'bank' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Input label="Банк" value={form.bank_name} onChange={set('bank_name')} placeholder="Название банка" />
            <Input label="Номер счёта" value={form.account_number} onChange={set('account_number')} placeholder="40702..." />
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={form.is_active} onChange={set('is_active')} />
            Активна
          </label>
          <Button type="submit" disabled={isBusy || !form.name.trim()}>
            {editingId ? 'Сохранить' : 'Добавить кассу'}
          </Button>
        </div>
      </form>

      {isLoading ? (
        <p className="text-gray-600">Загрузка...</p>
      ) : (
        <div className="space-y-2">
          {accounts.map((account) => (
            <div key={account.id} className="flex items-center justify-between gap-2 rounded-xl ring-1 ring-gray-200 p-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-gray-900 truncate">
                    {account.name || account.bank_name || `Касса #${account.id}`}
                  </p>
                  <Badge color={KIND_COLORS[account.kind] || 'gray'}>
                    {KIND_LABELS[account.kind] || account.kind}
                  </Badge>
                  {!account.is_active && <Badge color="gray">неактивна</Badge>}
                </div>
                {account.kind === 'bank' && account.account_number && (
                  <p className="mt-0.5 text-xs text-gray-500">
                    {account.bank_name} · {account.account_number}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="secondary" size="sm" onClick={() => onEdit(account)}>
                  Изменить
                </Button>
                <Button variant="danger" size="sm" disabled={isBusy} onClick={() => onDelete(account.id)}>
                  Удалить
                </Button>
              </div>
            </div>
          ))}
          {!accounts.length && (
            <p className="text-sm text-gray-500">
              Кассы пока не добавлены. Создайте хотя бы «Наличные», чтобы разделять деньги по способам оплаты.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

export default AccountsModal;
