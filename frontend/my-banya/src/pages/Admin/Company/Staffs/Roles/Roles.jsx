import { useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import {
  useGetRolesQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
  useGetNewPermissionsQuery,
} from '../../../../../redux/slices/apiSlice';
import {
  PageHeader,
  Card,
  Button,
  Input,
  Modal,
  Spinner,
  Table,
  Tr,
  Td,
  EmptyState,
} from '../../../../../components/ui-admin';

function Roles() {
  const { data: roles = [], isLoading } = useGetRolesQuery();
  const { data: permissions = [] } = useGetNewPermissionsQuery();
  const [createRole] = useCreateRoleMutation();
  const [updateRole] = useUpdateRoleMutation();
  const [deleteRole] = useDeleteRoleMutation();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [roleName, setRoleName] = useState('');
  const [selectedPermissionIds, setSelectedPermissionIds] = useState([]);
  const [error, setError] = useState('');

  const getActionKey = (permission) => {
    if (permission.code?.includes(':')) return permission.code.split(':')[1];
    if (permission.code?.includes('_')) return permission.code.split('_').pop();
    return permission.code || permission.name || '';
  };

  const getCategoryName = (category) => {
    const names = {
      reservations: 'Брони',
      bookings: 'Заявки с сайта',
      baths: 'Бани',
      storage: 'Склад',
      staff: 'Сотрудники',
      documents: 'Документы',
      finance: 'Финансы',
      promotions: 'Акции',
      administrator: 'Администрирование',
    };
    return names[category] || category;
  };

  const getActionName = (action) => {
    const names = {
      view: 'Просмотр',
      create: 'Создание',
      edit: 'Редактирование',
      update: 'Редактирование',
      delete: 'Удаление',
      manage: 'Управление',
      notify: 'Звук о заявках',
      roles: 'Роли',
      audit: 'Аудит',
    };
    return names[action] || action;
  };

  const permissionsGrid = useMemo(() => {
    const pages = [];
    const pagesSet = new Set();
    const actions = [];
    const actionsSet = new Set();
    const matrix = {};

    permissions.forEach((permission) => {
      if (['clients', 'partners'].includes(permission.category)) return;
      const page = permission.category || 'other';
      const action = getActionKey(permission);
      if (!pagesSet.has(page)) {
        pagesSet.add(page);
        pages.push(page);
      }
      if (!actionsSet.has(action)) {
        actionsSet.add(action);
        actions.push(action);
      }
      if (!matrix[page]) matrix[page] = {};
      if (!matrix[page][action]) matrix[page][action] = [];
      matrix[page][action].push(permission);
    });

    return { pages, actions, matrix };
  }, [permissions]);

  const openCreateModal = () => {
    setEditingRole(null);
    setRoleName('');
    setSelectedPermissionIds([]);
    setError('');
    setModalOpen(true);
  };

  const openEditModal = (role) => {
    setEditingRole(role);
    setRoleName(role.name || '');
    setSelectedPermissionIds((role.permissions || []).map((p) => p.id));
    setError('');
    setModalOpen(true);
  };

  const togglePermission = (permissionId, checked) => {
    setSelectedPermissionIds((prev) => {
      if (checked) return prev.includes(permissionId) ? prev : [...prev, permissionId];
      return prev.filter((id) => id !== permissionId);
    });
  };

  const handleSaveRole = async () => {
    if (!roleName.trim()) {
      setError('Имя роли обязательно');
      return;
    }
    try {
      const payload = { name: roleName.trim(), permission_ids: selectedPermissionIds };
      if (editingRole) {
        await updateRole({ id: editingRole.id, ...payload }).unwrap();
      } else {
        await createRole(payload).unwrap();
      }
      toast.success(editingRole ? 'Роль обновлена' : 'Роль создана');
      setModalOpen(false);
      setEditingRole(null);
    } catch (err) {
      setError(err?.data?.detail || 'Не удалось сохранить роль');
    }
  };

  const handleDeleteRole = async (role) => {
    if (!window.confirm(`Удалить роль «${role.name}»? Если роль назначена сотрудникам, сервер отклонит удаление — сначала переназначьте их роль.`)) return;
    try {
      await deleteRole(role.id).unwrap();
      toast.success('Роль удалена');
    } catch (err) {
      toast.error(err?.data?.detail || 'Не удалось удалить роль');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        title="Роли и права"
        actions={<Button onClick={openCreateModal}>+ Добавить роль</Button>}
      />

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : roles.length === 0 ? (
        <Card>
          <EmptyState
            title="Роли не созданы"
            hint="Создайте роль, чтобы ограничить доступ менеджерам"
            action={<Button onClick={openCreateModal}>Создать роль</Button>}
          />
        </Card>
      ) : (
        <Card className="p-0">
          <Table columns={['Название роли', 'Прав', '']}>
            {roles.map((role) => (
              <Tr key={role.id}>
                <Td>
                  <button
                    type="button"
                    className="font-medium text-gray-900 hover:text-green-700"
                    onClick={() => openEditModal(role)}
                  >
                    {role.name}
                  </button>
                </Td>
                <Td>{(role.permissions || []).length}</Td>
                <Td className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button variant="secondary" size="sm" onClick={() => openEditModal(role)}>
                      Изменить
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => handleDeleteRole(role)}>
                      Удалить
                    </Button>
                  </div>
                </Td>
              </Tr>
            ))}
          </Table>
        </Card>
      )}

      {modalOpen && (
        <Modal
          isOpen
          onClose={() => setModalOpen(false)}
          title={editingRole ? 'Редактировать роль' : 'Новая роль'}
          size="xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setModalOpen(false)}>Отмена</Button>
              <Button onClick={handleSaveRole}>Сохранить</Button>
            </>
          }
        >
          <div className="space-y-4">
            <Input
              label="Название роли"
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              placeholder="Например: Менеджер"
            />
            <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200">
              <table className="min-w-[640px] w-full text-sm">
                <thead className="border-b border-gray-200 bg-gray-50">
                  <tr>
                    <th className="sticky left-0 z-10 border-r border-gray-200 bg-gray-50 px-3 py-2 text-left font-semibold text-gray-700">
                      Раздел
                    </th>
                    {permissionsGrid.actions.map((action) => (
                      <th key={action} className="whitespace-nowrap px-3 py-2 text-center font-semibold text-gray-700">
                        {getActionName(action)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {permissionsGrid.pages.map((page) => (
                    <tr key={page} className="border-b border-gray-100 last:border-b-0">
                      <td className="sticky left-0 z-10 border-r border-gray-200 bg-white px-3 py-2 font-medium text-gray-800">
                        {getCategoryName(page)}
                      </td>
                      {permissionsGrid.actions.map((action) => {
                        const cellPermissions = permissionsGrid.matrix[page]?.[action] || [];
                        return (
                          <td key={`${page}-${action}`} className="px-3 py-2 text-center">
                            {cellPermissions.length > 0 ? (
                              <input
                                type="checkbox"
                                checked={cellPermissions.every((perm) => selectedPermissionIds.includes(perm.id))}
                                onChange={(e) => {
                                  cellPermissions.forEach((perm) => togglePermission(perm.id, e.target.checked));
                                }}
                                className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
                              />
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}

export default Roles;
