import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  useGetSettingsQuery,
  useUpdateSettingsMutation,
  useGetPaymentQrCodeQuery,
  useUploadPaymentQrCodeMutation,
} from '../../../redux/slices/settingsApiSlice';
import {
  useAdminGetOrganizationQuery,
  useAdminUpdateOrganizationMutation,
} from '../../../redux/slices/apiSlice';
import {
  useGetUnitsOfMeasurementQuery,
  useCreateUnitMutation,
  useUpdateUnitMutation,
  useDeleteUnitMutation,
} from '../../../redux/slices/productsApiSlice';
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
} from '../../../components/ui-admin';
import { formatSitePhone, normalizeSitePhone } from '../../../utils/sitePhone';
import SEO from '../../../config/seo';

const SERVER_BASE_URL = process.env.REACT_APP_API_URL
  ? process.env.REACT_APP_API_URL.replace('/api', '')
  : (window.location.origin || 'http://127.0.0.1:8000');

function SettingsPage() {
  const currentUser = useSelector((state) => state.auth?.user);
  const isSystemAdmin = Boolean(currentUser?.is_admin);

  const { data: settings, isLoading, isError, refetch } = useGetSettingsQuery(undefined, {
    skip: !isSystemAdmin,
  });
  const [updateSettings, { isLoading: isUpdating }] = useUpdateSettingsMutation();
  const { data: organization, isLoading: isLoadingOrg, refetch: refetchOrg } = useAdminGetOrganizationQuery(undefined, {
    skip: !isSystemAdmin,
  });
  const [updateOrganization, { isLoading: isUpdatingOrg }] = useAdminUpdateOrganizationMutation();
  const { data: paymentQr, isLoading: isLoadingQr, refetch: refetchQr } = useGetPaymentQrCodeQuery(undefined, {
    skip: !isSystemAdmin,
  });
  const [uploadPaymentQrCode, { isLoading: isUploadingQr }] = useUploadPaymentQrCodeMutation();
  const qrFileInputRef = useRef(null);

  const { data: units = [], isLoading: isLoadingUnits } = useGetUnitsOfMeasurementQuery(undefined, {
    skip: !isSystemAdmin,
  });
  const [createUnit, { isLoading: isCreatingUnit }] = useCreateUnitMutation();
  const [updateUnit, { isLoading: isUpdatingUnit }] = useUpdateUnitMutation();
  const [deleteUnit, { isLoading: isDeletingUnit }] = useDeleteUnitMutation();

  const [cleaningTime, setCleaningTime] = useState('30');
  const [bookingInterval, setBookingInterval] = useState('30');
  const [markupPercent, setMarkupPercent] = useState('0');
  const [contactPhone, setContactPhone] = useState(SEO.telephoneDisplay);

  const lastSavedMarkup = useRef(0);
  const pendingSettingsPayload = useRef(null);
  const [showMarkupConfirmModal, setShowMarkupConfirmModal] = useState(false);
  const [updateManualPrices, setUpdateManualPrices] = useState(false);

  const [unitFormOpen, setUnitFormOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState(null);
  const [unitName, setUnitName] = useState('');
  const [unitDescription, setUnitDescription] = useState('');

  useEffect(() => {
    if (settings) {
      setCleaningTime(String(settings.cleaning_time_minutes || 30));
      setBookingInterval(String(settings.booking_interval_minutes || 30));
      const m =
        settings.markup_percent !== undefined && settings.markup_percent !== null
          ? Number(settings.markup_percent)
          : 0;
      setMarkupPercent(String(m));
      lastSavedMarkup.current = m;
    }
  }, [settings]);

  useEffect(() => {
    if (!organization) return;
    setContactPhone(organization.phone || SEO.telephoneDisplay);
  }, [organization]);

  const handlePhoneSave = async (e) => {
    e.preventDefault();
    const trimmed = String(contactPhone || '').trim();
    if (!trimmed) {
      toast.error('Укажите номер телефона');
      return;
    }
    if (!normalizeSitePhone(trimmed)) {
      toast.error('Некорректный номер телефона');
      return;
    }
    try {
      await updateOrganization({ phone: formatSitePhone(trimmed) }).unwrap();
      toast.success('Номер телефона сохранён');
      refetchOrg();
    } catch (err) {
      const detail = err?.data?.detail;
      const text = Array.isArray(detail)
        ? detail[0]?.msg || JSON.stringify(detail)
        : detail || 'Ошибка при сохранении телефона';
      toast.error(text);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const cleaningTimeValue = parseInt(cleaningTime, 10);
    const bookingIntervalValue = parseInt(bookingInterval, 10);
    const markupStr = String(markupPercent).trim().replace(',', '.');
    const markupNum = parseFloat(markupStr);

    if (cleaningTime === '' || bookingInterval === '' || markupStr === '') {
      toast.error('Пожалуйста, заполните все поля');
      return;
    }
    if (isNaN(cleaningTimeValue) || isNaN(bookingIntervalValue) || Number.isNaN(markupNum)) {
      toast.error('Значения должны быть числами');
      return;
    }
    if (cleaningTimeValue < 0 || bookingIntervalValue < 0) {
      toast.error('Время уборки и промежуток должны быть неотрицательными числами');
      return;
    }
    if (markupNum < 0) {
      toast.error('Наценка не может быть отрицательной');
      return;
    }

    const basePayload = {
      cleaning_time_minutes: cleaningTimeValue,
      booking_interval_minutes: bookingIntervalValue,
    };

    const markupChanged = Math.abs(markupNum - lastSavedMarkup.current) > 1e-9;

    if (markupChanged) {
      pendingSettingsPayload.current = { ...basePayload, markup_percent: markupNum };
      setUpdateManualPrices(false);
      setShowMarkupConfirmModal(true);
      return;
    }

    try {
      await updateSettings(basePayload).unwrap();
      toast.success('Настройки сохранены');
      refetch();
    } catch (err) {
      toast.error(err.data?.detail || 'Ошибка при сохранении настроек');
    }
  };

  const handleConfirmMarkupSave = async () => {
    if (!pendingSettingsPayload.current) return;
    try {
      await updateSettings({
        ...pendingSettingsPayload.current,
        update_manual_prices: updateManualPrices,
      }).unwrap();
      setShowMarkupConfirmModal(false);
      pendingSettingsPayload.current = null;
      toast.success('Настройки сохранены');
      refetch();
    } catch (err) {
      toast.error(err.data?.detail || 'Ошибка при сохранении настроек');
    }
  };

  const openAddUnit = () => {
    setEditingUnit(null);
    setUnitName('');
    setUnitDescription('');
    setUnitFormOpen(true);
  };

  const openEditUnit = (unit) => {
    setEditingUnit(unit);
    setUnitName(unit.name);
    setUnitDescription(unit.description || '');
    setUnitFormOpen(true);
  };

  const handleUnitSubmit = async (e) => {
    e.preventDefault();
    if (!unitName.trim()) {
      toast.error('Введите название единицы измерения');
      return;
    }
    try {
      const payload = { name: unitName.trim(), description: unitDescription.trim() || null };
      if (editingUnit) {
        await updateUnit({ id: editingUnit.id, ...payload }).unwrap();
      } else {
        await createUnit(payload).unwrap();
      }
      setUnitFormOpen(false);
      setEditingUnit(null);
      toast.success(editingUnit ? 'Единица обновлена' : 'Единица добавлена');
    } catch (err) {
      toast.error(err.data?.detail || 'Ошибка при сохранении единицы измерения');
    }
  };

  const handleDeleteUnit = async (unit) => {
    if (!window.confirm(`Удалить единицу «${unit.name}»?`)) return;
    try {
      await deleteUnit(unit.id).unwrap();
      toast.success('Единица измерения удалена');
    } catch (err) {
      toast.error(err.data?.detail || 'Ошибка при удалении единицы измерения');
    }
  };

  const paymentQrImageUrl = paymentQr?.image_url
    ? `${SERVER_BASE_URL}${paymentQr.image_url}`
    : null;

  const handleQrFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await uploadPaymentQrCode(file).unwrap();
      toast.success('QR-код загружен');
      refetchQr();
    } catch (err) {
      toast.error(err.data?.detail || 'Ошибка при загрузке QR-кода');
    } finally {
      if (qrFileInputRef.current) qrFileInputRef.current.value = '';
    }
  };

  if (!isSystemAdmin) {
    return <Navigate to="/admin/documents/realization" replace />;
  }

  if (isLoading || isLoadingOrg) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  if (isError) {
    return (
      <Card>
        <EmptyState title="Ошибка загрузки настроек" hint="Попробуйте обновить страницу" />
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="Настройки" />

      {/* Телефон на сайте */}
      <Card>
        <h2 className="mb-1 text-lg font-semibold text-gray-900">Телефон на сайте</h2>
        <p className="mb-3 text-sm text-gray-500">
          Показывается на лендинге: контакты, подвал, страница бань.
        </p>
        <form onSubmit={handlePhoneSave} className="flex flex-wrap items-end gap-3">
          <div className="min-w-52 flex-1">
            <Input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+7 (343) 344-87-55"
              required
            />
          </div>
          <Button type="submit" disabled={isUpdatingOrg}>
            {isUpdatingOrg ? 'Сохранение...' : 'Сохранить'}
          </Button>
        </form>
      </Card>

      {/* Параметры бронирования и наценка */}
      <Card>
        <h2 className="mb-1 text-lg font-semibold text-gray-900">Бронирование и цены</h2>
        <p className="mb-3 text-sm text-gray-500">
          Наценка: цена товара = закупка × (1 + наценка / 100).
        </p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Уборка после брони, мин"
              type="number"
              min="0"
              value={cleaningTime}
              onChange={(e) => setCleaningTime(e.target.value)}
              required
            />
            <Input
              label="Шаг бронирования, мин"
              type="number"
              min="0"
              value={bookingInterval}
              onChange={(e) => setBookingInterval(e.target.value)}
              required
            />
            <Input
              label="Наценка на товары, %"
              type="text"
              inputMode="decimal"
              value={markupPercent}
              onChange={(e) => {
                const v = e.target.value;
                if (v === '' || /^-?\d*[.,]?\d*$/.test(v)) setMarkupPercent(v.replace(',', '.'));
              }}
              required
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={isUpdating}>
              {isUpdating ? 'Сохранение...' : 'Сохранить настройки'}
            </Button>
          </div>
        </form>
      </Card>

      {/* QR-код для оплаты */}
      <Card>
        <h2 className="mb-1 text-lg font-semibold text-gray-900">QR-код для оплаты</h2>
        <p className="mb-3 text-sm text-gray-500">
          Показывается при выборе оплаты по QR в бронировании.
        </p>
        {isLoadingQr ? (
          <div className="flex justify-center py-6"><Spinner /></div>
        ) : (
          <div className="space-y-3">
            {paymentQrImageUrl ? (
              <img
                src={paymentQrImageUrl}
                alt="QR-код для оплаты"
                className="w-full max-w-2xs rounded-xl ring-1 ring-gray-200"
              />
            ) : (
              <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-sm text-gray-500">
                QR-код ещё не загружен
              </div>
            )}
            <div>
              <input
                ref={qrFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleQrFileChange}
              />
              <Button
                variant="secondary"
                onClick={() => qrFileInputRef.current?.click()}
                disabled={isUploadingQr}
              >
                {isUploadingQr ? 'Загрузка...' : paymentQrImageUrl ? 'Заменить QR-код' : 'Загрузить QR-код'}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Единицы измерения */}
      <Card className="p-0">
        <div className="flex items-center justify-between gap-3 p-4 pb-0">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Единицы измерения</h2>
            <p className="text-sm text-gray-500">Для товаров на складе</p>
          </div>
          <Button size="sm" onClick={openAddUnit}>+ Добавить</Button>
        </div>
        <div className="p-4">
          {isLoadingUnits ? (
            <div className="flex justify-center py-6"><Spinner /></div>
          ) : units.length === 0 ? (
            <EmptyState title="Нет единиц измерения" hint="Например: штуки, литры, килограммы" />
          ) : (
            <Table columns={['Название', 'Сокращение', '']}>
              {units.map((unit) => (
                <Tr key={unit.id}>
                  <Td><span className="font-medium text-gray-900">{unit.name}</span></Td>
                  <Td>{unit.description || '—'}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" size="sm" onClick={() => openEditUnit(unit)}>
                        Изменить
                      </Button>
                      <Button variant="danger" size="sm" disabled={isDeletingUnit} onClick={() => handleDeleteUnit(unit)}>
                        Удалить
                      </Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </Table>
          )}
        </div>
      </Card>

      {/* Модалка единицы измерения */}
      {unitFormOpen && (
        <Modal
          isOpen
          onClose={() => setUnitFormOpen(false)}
          title={editingUnit ? 'Редактировать единицу' : 'Добавить единицу'}
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setUnitFormOpen(false)}>Отмена</Button>
              <Button type="submit" form="unit-form" disabled={isCreatingUnit || isUpdatingUnit}>
                {isCreatingUnit || isUpdatingUnit ? 'Сохранение...' : 'Сохранить'}
              </Button>
            </>
          }
        >
          <form id="unit-form" onSubmit={handleUnitSubmit} className="space-y-3">
            <Input
              label="Название"
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              placeholder="например: Штуки"
              required
            />
            <Input
              label="Сокращение"
              value={unitDescription}
              onChange={(e) => setUnitDescription(e.target.value)}
              placeholder="например: шт"
            />
          </form>
        </Modal>
      )}

      {/* Модалка подтверждения наценки */}
      {showMarkupConfirmModal && (
        <Modal
          isOpen
          onClose={() => {
            setShowMarkupConfirmModal(false);
            pendingSettingsPayload.current = null;
          }}
          title="Изменение наценки"
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowMarkupConfirmModal(false);
                  pendingSettingsPayload.current = null;
                }}
              >
                Отмена
              </Button>
              <Button onClick={handleConfirmMarkupSave} disabled={isUpdating}>
                {isUpdating ? 'Сохранение...' : 'Сохранить'}
              </Button>
            </>
          }
        >
          <p className="mb-3 text-sm text-gray-600">
            Для товаров без ручной цены пересчёт выполнится автоматически.
          </p>
          <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
            <input
              type="checkbox"
              checked={updateManualPrices}
              onChange={(e) => setUpdateManualPrices(e.target.checked)}
              className="mt-1"
            />
            <span>Также пересчитать товары с ценой, изменённой вручную (признак «ручная цена» будет снят)</span>
          </label>
        </Modal>
      )}
    </div>
  );
}

export default SettingsPage;
