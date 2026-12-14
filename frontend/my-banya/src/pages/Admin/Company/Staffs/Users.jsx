import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  useGetUsersQuery,
  useDeleteUserMutation,
} from '../../../../redux/slices/apiSlice';
import {
  PageHeader,
  Card,
  Badge,
  Button,
  EmptyState,
  Spinner,
  Table,
  Tr,
  Td,
} from '../../../../components/ui-admin';

function Users() {
  const navigate = useNavigate();
  const { data: users = [], isLoading, isError } = useGetUsersQuery();
  const [deleteUser] = useDeleteUserMutation();

  const [search, setSearch] = useState('');

  const filteredUsers = users.filter((user) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (user.full_name || '').toLowerCase().includes(q) ||
      (user.email || '').toLowerCase().includes(q) ||
      (user.phone || '').includes(q)
    );
  });

  const handleDelete = async (user) => {
    if (!window.confirm(`Удалить пользователя «${user.full_name}»?`)) return;
    try {
      await deleteUser(user.user_id).unwrap();
      toast.success('Пользователь удалён');
    } catch (err) {
      toast.error('Не удалось удалить пользователя');
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    return new Date(dateString).toLocaleDateString('ru-RU');
  };

  const roleLabel = (user) => {
    if (user.is_admin) return { text: 'Администратор', color: 'purple' };
    if (user.is_director) return { text: 'Директор', color: 'blue' };
    if (user.role_rel?.name) return { text: user.role_rel.name, color: 'gray' };
    return { text: 'Менеджер', color: 'gray' };
  };

  if (isError) {
    return (
      <Card>
        <EmptyState title="Ошибка загрузки" hint="Не удалось загрузить пользователей. Попробуйте позже." />
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader
        title="Пользователи"
        actions={<Button onClick={() => navigate('/admin/company/user/add')}>+ Добавить</Button>}
      />

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Поиск по имени, email или телефону..."
        className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-green-500 focus:outline-none"
      />

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : filteredUsers.length === 0 ? (
        <Card>
          <EmptyState
            title={search ? 'Никого не найдено' : 'Нет пользователей'}
            hint={search ? 'Попробуйте изменить запрос' : 'Добавьте первого сотрудника'}
          />
        </Card>
      ) : (
        <Card className="p-0">
          <Table columns={['ФИО', 'Контакты', 'Роль', 'Дата рождения', '']}>
            {filteredUsers.map((user) => {
              const role = roleLabel(user);
              return (
                <Tr key={user.user_id}>
                  <Td>
                    <span className="font-medium text-gray-900">{user.full_name}</span>
                  </Td>
                  <Td>
                    <div className="text-sm">
                      <p className="text-gray-900">{user.email || '—'}</p>
                      <p className="text-gray-500">{user.phone || ''}</p>
                    </div>
                  </Td>
                  <Td>
                    <Badge color={role.color}>{role.text}</Badge>
                  </Td>
                  <Td>{formatDate(user.birth_date)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigate(`/admin/company/user/edit/${user.user_id}`)}
                      >
                        Изменить
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => handleDelete(user)}>
                        Удалить
                      </Button>
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </Table>
        </Card>
      )}
    </div>
  );
}

export default Users;
