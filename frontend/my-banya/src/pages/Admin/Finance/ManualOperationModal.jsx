import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { Modal, Button, Input, Select } from '../../../components/ui-admin';
import {
  useCreateManualFinanceOperationMutation,
  useGetFinanceAccountsQuery,
} from '../../../redux/slices/apiSlice';

const EXPENSE_CATEGORIES = ['Инкассация', 'Коммунальные', 'Зарплата', 'Хоз. нужды', 'Прочее'];
const INCOME_CATEGORIES = ['Внесение в кассу', 'Возврат', 'Прочее'];

function ManualOperationModal({ onClose, defaultAccountId }) {
  const { data: accounts = [] } = useGetFinanceAccountsQuery({ active_only: true });
  const [createOperation, { isLoading }] = useCreateManualFinanceOperationMutation();

  const [form, setForm] = useState({
    operation_type: 'expense',
    amount: '',
    category: 'Инкассация',
    comment: '',
    account_id: defaultAccountId || '',
    date: new Date().toISOString().slice(0, 10),
  });

  const categories = form.operation_type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(amount > 0)) {
      toast.error('Укажите сумму больше 0');
      return;
    }
    try {
      await createOperation({
        operation_type: form.operation_type,
        amount,
        category: form.category,
        comment: form.comment || null,
        account_id: form.account_id ? Number(form.account_id) : null,
        date: form.date,
      }).unwrap();
      toast.success('Операция добавлена');
      onClose();
    } catch (err) {
      toast.error(err?.data?.detail || 'Не удалось добавить операцию');
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Ручная операция"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button type="submit" form="manual-op-form" disabled={isLoading}>
            {isLoading ? 'Сохранение...' : 'Добавить'}
          </Button>
        </>
      }
    >
      <form id="manual-op-form" onSubmit={handleSubmit} className="space-y-3">
        <Select label="Тип" value={form.operation_type} onChange={(e) => {
          const value = e.target.value;
          setForm((prev) => ({
            ...prev,
            operation_type: value,
            category: value === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0],
          }));
        }}>
          <option value="expense">Расход (из кассы)</option>
          <option value="income">Приход (в кассу)</option>
        </Select>

        <Select label="Категория" value={form.category} onChange={set('category')}>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </Select>

        <Input
          label="Сумма, ₽"
          type="number"
          min="0"
          step="0.01"
          value={form.amount}
          onChange={set('amount')}
          placeholder="0"
          required
        />

        <Select label="Касса" value={form.account_id} onChange={set('account_id')}>
          <option value="">— не указана —</option>
          {accounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name || acc.bank_name || `Касса #${acc.id}`}
            </option>
          ))}
        </Select>

        <Input label="Дата" type="date" value={form.date} onChange={set('date')} />

        <Input
          label="Комментарий (необязательно)"
          value={form.comment}
          onChange={set('comment')}
          placeholder="Например: оплата счёта за свет"
        />
      </form>
    </Modal>
  );
}

export default ManualOperationModal;
