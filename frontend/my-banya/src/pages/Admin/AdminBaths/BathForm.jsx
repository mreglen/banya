import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useGetBathsQuery,
  useGetBathByIdQuery,
  useCreateBathMutation,
  useUpdateBathMutation,
  useUploadBathPhotosMutation,
  useDeleteBathPhotoMutation,
} from '../../../redux/slices/apiSlice';
import { useGetPromotionsQuery } from '../../../redux/slices/promotionsApiSlice';
import { prepareImageForUpload } from '../../../utils/imageProcessing';
import { isVideoFile, isVideoUrl } from '../../../utils/mediaHelpers';
import MediaLightbox from '../../../components/UI/MediaLightbox/MediaLightbox';
import { toast } from 'react-hot-toast';
import {
  DEFAULT_TARIFF_GROUPS,
  cloneTariffGroups,
  getTariffGroups,
  buildTariffGroupsFromFlatCosts,
  groupDaysLabel,
  priceRangeFromSlots,
  WEEKDAY_SHORT,
} from '../../../utils/bathPricing';

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

const resolveInitialGroups = (bath) => {
  const groups = getTariffGroups(bath?.time_tariffs);
  if (groups.length > 0) {
    return cloneTariffGroups(groups);
  }
  if (bath?.cost_weekday || bath?.cost_weekend) {
    return buildTariffGroupsFromFlatCosts(bath.cost_weekday || 2000, bath.cost_weekend || 2500);
  }
  return cloneTariffGroups(DEFAULT_TARIFF_GROUPS);
};

function TimeTariffEditor({ title, slots, onChange }) {
  const updateSlot = (index, field, value) => {
    const next = slots.map((slot, idx) => (
      idx === index ? { ...slot, [field]: value } : slot
    ));
    onChange(next);
  };

  const addSlot = () => {
    onChange([...slots, { from: '00:00', to: '00:00', price: 0 }]);
  };

  const removeSlot = (index) => {
    if (slots.length <= 1) return;
    onChange(slots.filter((_, idx) => idx !== index));
  };

  return (
    <div className="border border-gray-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
        <button
          type="button"
          onClick={addSlot}
          className="text-sm text-green-600 hover:text-green-700 font-medium"
        >
          + интервал
        </button>
      </div>
      {slots.map((slot, index) => (
        <div key={`${title}-${index}`} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-gray-500 mb-1">С</label>
            <input
              type="time"
              value={slot.from}
              onChange={(e) => updateSlot(index, 'from', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">До</label>
            <input
              type="time"
              value={slot.to}
              onChange={(e) => updateSlot(index, 'to', e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">₽/ч</label>
            <input
              type="number"
              min="1"
              value={slot.price}
              onChange={(e) => updateSlot(index, 'price', Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
              required
            />
          </div>
          <div>
            {slots.length > 1 && (
              <button
                type="button"
                onClick={() => removeSlot(index)}
                className="w-full px-3 py-2 text-sm text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
              >
                Удалить
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function TariffGroupEditor({ index, group, allGroups, onChange, onRemove }) {
  const toggleDay = (day) => {
    const days = group.days || [];
    const nextDays = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b);
    onChange({ ...group, days: nextDays });
  };

  const updateSlots = (slots) => {
    onChange({ ...group, slots });
  };

  const slots = group.slots || [];
  const isFlat =
    slots.length === 1 && slots[0].from === '00:00' && slots[0].to === '00:00';
  const flatPrice = isFlat ? slots[0].price : '';

  const toggleFlat = (enabled) => {
    if (enabled) {
      const price = isFlat ? slots[0].price : slots.find((s) => s.from < s.to)?.price || slots[0]?.price || 0;
      updateSlots([{ from: '00:00', to: '00:00', price }]);
    } else {
      const price = isFlat ? slots[0].price : slots.find((s) => s.from < s.to)?.price || 0;
      updateSlots([
        { from: '08:00', to: '17:00', price },
        { from: '17:00', to: '08:00', price },
      ]);
    }
  };

  const daysLabel = groupDaysLabel(group.days);
  const canRemove = allGroups.length > 1;

  return (
    <div className="border border-gray-200 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-sm font-semibold text-gray-800">
            Группа {index + 1}{daysLabel ? ` — ${daysLabel}` : ''}
          </span>
          <div className="flex gap-1">
            {ALL_WEEKDAYS.map((day) => {
              const active = (group.days || []).includes(day);
              const usedElsewhere = allGroups.some(
                (g, gi) => gi !== index && (g.days || []).includes(day)
              );
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  title={usedElsewhere ? 'День уже в другой группе' : undefined}
                  className={`px-2 py-1 text-xs rounded-lg border transition ${
                    active
                      ? 'bg-green-600 text-white border-green-600'
                      : usedElsewhere
                        ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                        : 'bg-white text-gray-600 border-gray-300 hover:border-green-400'
                  }`}
                >
                  {WEEKDAY_SHORT[day - 1]}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {group.slots?.length > 0 && (
            <span className="text-xs text-gray-500">
              {priceRangeFromSlots(group.slots)} ₽/час
            </span>
          )}
          {canRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="text-sm text-red-600 hover:text-red-700 font-medium"
            >
              Удалить группу
            </button>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id={`flat-${index}`}
          checked={isFlat}
          onChange={(e) => toggleFlat(e.target.checked)}
          className="w-4 h-4 text-green-600 rounded focus:ring-green-500"
        />
        <label htmlFor={`flat-${index}`} className="text-sm text-gray-700 cursor-pointer">
          Одна цена на весь день (круглосуточно)
        </label>
      </div>
      {isFlat ? (
        <div className="max-w-xs">
          <label className="block text-xs text-gray-500 mb-1">Цена, ₽/час</label>
          <input
            type="number"
            min="1"
            value={flatPrice}
            onChange={(e) => updateSlots([{ from: '00:00', to: '00:00', price: Number(e.target.value) }])}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
            required
          />
        </div>
      ) : (
        <TimeTariffEditor
          title="Тарифы по времени"
          slots={slots}
          onChange={updateSlots}
        />
      )}
    </div>
  );
}

const formatApiError = (detail, fallback = 'Ошибка при сохранении бани') => {
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((e) => e.msg || JSON.stringify(e)).join('; ');
  }
  return String(detail);
};

function BathForm() {
  const { id: slug } = useParams();
  const navigate = useNavigate();
  const isEditing = !!slug;

  // Для фото используем базовый URL сервера (без /api)
  const SERVER_BASE_URL = process.env.REACT_APP_API_URL ? process.env.REACT_APP_API_URL.replace('/api', '') : (window.location.origin || 'http://127.0.0.1:8000');

  const { data: bathsList = [], isLoading: isLoadingList } = useGetBathsQuery(undefined, { skip: !isEditing });
  const {
    data: bathFromApi,
    isLoading: isLoadingBath,
    isError: isBathError,
    refetch: refetchBath,
  } = useGetBathByIdQuery(slug, { skip: !isEditing });

  const bathFromList = bathsList.find(
    (b) => b.slug === slug || String(b.bath_id) === String(slug)
  );
  const bath = bathFromApi || bathFromList;
  const bathId = bath?.bath_id ?? null;
  const [createBath] = useCreateBathMutation();
  const [updateBath] = useUpdateBathMutation();
  const [uploadPhotos] = useUploadBathPhotosMutation();
  const [deletePhoto] = useDeleteBathPhotoMutation();
  const { data: promotions = [] } = useGetPromotionsQuery();

  const [formData, setFormData] = useState({
    name: '',
    title: '',
    min_booking_hours: 1,
    description: '',
    base_guests: 4,
    extra_guest_price: 500,
  });
  const [tariffGroups, setTariffGroups] = useState(() => cloneTariffGroups(DEFAULT_TARIFF_GROUPS));
  const [datePrices, setDatePrices] = useState([]);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedPromotionIds, setSelectedPromotionIds] = useState([]);
  const [uploadProgress, setUploadProgress] = useState(null); // Track upload progress
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const formHydratedForRef = useRef(null);

  const normalizeGroupsForSave = (groups) =>
    (groups || []).map((group) => ({
      days: [...new Set((group.days || []).map(Number))].sort((a, b) => a - b),
      slots: (group.slots || []).map((slot) => ({
        from: slot.from,
        to: slot.to,
        price: Number(slot.price),
      })),
    }));

  // Дневная цена для «буднего» (пн) и «выходного» (сб) representative-дня
  const daytimePriceForIsoDay = (groups, isoDay) => {
    const group = (groups || []).find((g) => (g.days || []).includes(isoDay));
    if (!group) return 0;
    const slots = group.slots || [];
    if (slots.length === 1 && slots[0].from === '00:00' && slots[0].to === '00:00') {
      return Number(slots[0].price) || 0;
    }
    const daytime = slots.find((s) => s.from === '08:00' && s.to === '17:00');
    if (daytime) return Number(daytime.price) || 0;
    const regular = slots.find((s) => s.from < s.to);
    return regular ? Number(regular.price) || 0 : 0;
  };

  const lightboxItems = useMemo(() => {
    if (!bath?.photos?.length) return [];
    return bath.photos.map((photo, idx) => ({
      url: `${SERVER_BASE_URL}${photo.image_url}`,
      isVideo: isVideoUrl(photo.image_url),
      alt: `${bath.name || 'Баня'} — медиа ${idx + 1}`,
    }));
  }, [bath, SERVER_BASE_URL]);

  useEffect(() => {
    formHydratedForRef.current = null;
  }, [slug]);

  // Заполняем форму один раз при загрузке бани с API (не сбрасываем при refetch)
  useEffect(() => {
    if (!bathFromApi?.bath_id) return;
    if (formHydratedForRef.current === bathFromApi.bath_id) return;
    formHydratedForRef.current = bathFromApi.bath_id;
    setFormData({
      name: bathFromApi.name || '',
      title: bathFromApi.title || '',
      min_booking_hours: bathFromApi.min_booking_hours || 1,
      description: bathFromApi.description || '',
      base_guests: bathFromApi.base_guests ?? 4,
      extra_guest_price: bathFromApi.extra_guest_price ?? 500,
    });
    setTariffGroups(resolveInitialGroups(bathFromApi));
    setDatePrices(
      (bathFromApi.time_tariffs?.date_prices || []).map((e) => ({
        name: e.name || '',
        start: e.start || '',
        end: e.end || '',
        price: e.price != null ? String(e.price) : '',
      }))
    );
  }, [bathFromApi]);

  // Акции инициализируем только при открытии другой бани, не при каждом refetch
  useEffect(() => {
    if (!bathFromApi?.bath_id) return;
    setSelectedPromotionIds(
      (bathFromApi.promotions || []).map((p) => Number(p.id))
    );
  }, [bathFromApi?.bath_id]);

  // Старые ссылки /edit/1 → /edit/slug
  useEffect(() => {
    if (bath?.slug && slug && String(slug) !== bath.slug) {
      navigate(`/admin/baths/edit/${bath.slug}`, { replace: true });
    }
  }, [bath, slug, navigate]);

  // Очистка URL превью при размонтировании
  useEffect(() => {
    return () => {
      selectedFiles.forEach(item => URL.revokeObjectURL(item.preview));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.name) {
      toast.error('Введите название бани');
      return;
    }
    if (!formData.title) {
      toast.error('Введите заголовок');
      return;
    }
    if (!tariffGroups.length) {
      toast.error('Добавьте хотя бы одну группу тарифов');
      return;
    }
    const seenDays = new Set();
    for (const group of tariffGroups) {
      if (!group.days || group.days.length === 0) {
        toast.error('В каждой группе тарифов выберите хотя бы один день недели');
        return;
      }
      for (const day of group.days) {
        if (seenDays.has(day)) {
          toast.error('Каждый день недели может входить только в одну группу тарифов');
          return;
        }
        seenDays.add(day);
      }
      if (!group.slots || group.slots.length === 0) {
        toast.error('В каждой группе тарифов добавьте хотя бы один интервал');
        return;
      }
    }
    const uncovered = ALL_WEEKDAYS.filter((d) => !seenDays.has(d));
    if (uncovered.length > 0) {
      toast.error(`Не все дни недели покрыты тарифами: ${uncovered.map((d) => WEEKDAY_SHORT[d - 1]).join(', ')}`);
      return;
    }
    const costWeekday = daytimePriceForIsoDay(tariffGroups, 1);
    const costWeekend = daytimePriceForIsoDay(tariffGroups, 6);
    if (!costWeekday || costWeekday <= 0) {
      toast.error('Укажите корректную дневную цену для группы с понедельником');
      return;
    }
    if (!costWeekend || costWeekend <= 0) {
      toast.error('Укажите корректную дневную цену для группы с субботой');
      return;
    }
    const hasInvalidSlot = tariffGroups.some((group) =>
      (group.slots || []).some(
        (slot) => !slot.from || !slot.to || !slot.price || Number(slot.price) <= 0
      )
    );
    if (hasInvalidSlot) {
      toast.error('Заполните все интервалы тарифов и укажите цену больше 0');
      return;
    }
    const normalizedDatePrices = [];
    for (const entry of datePrices) {
      if (!entry.start && !entry.end && !entry.price && !entry.name) continue;
      if (!entry.start || !entry.end) {
        toast.error('Укажите обе даты для каждого периода');
        return;
      }
      if (!entry.name || !entry.name.trim()) {
        toast.error('Укажите название для каждого периода');
        return;
      }
      if (entry.start > entry.end) {
        toast.error('Дата начала периода не может быть позже даты окончания');
        return;
      }
      const price = Number(entry.price);
      if (!Number.isFinite(price) || price <= 0) {
        toast.error('Цена в периоде должна быть больше 0');
        return;
      }
      normalizedDatePrices.push({ name: entry.name.trim(), start: entry.start, end: entry.end, price });
    }
    if (!formData.min_booking_hours || Number(formData.min_booking_hours) < 1) {
      toast.error('Минимальное количество часов должно быть не меньше 1');
      return;
    }

    setIsSaving(true);
    setUploadProgress(0);

    const tariffsPayload = {
      groups: normalizeGroupsForSave(tariffGroups),
      date_prices: normalizedDatePrices,
    };
    
    try {
      let resultBathId = bathId;

      if (isEditing) {
        if (!bathId) {
          toast.error('Не удалось определить баню для сохранения');
          return;
        }
        // Обновляем существующую баню
        await updateBath({
          bath_id: bathId,
          slug: bathFromApi?.slug || bath?.slug || slug,
          name: formData.name,
          title: formData.title,
          cost_weekday: costWeekday,
          cost_weekend: costWeekend,
          time_tariffs: tariffsPayload,
          min_booking_hours: Number(formData.min_booking_hours),
          description: formData.description || null,
          base_guests: Number(formData.base_guests),
          extra_guest_price: Number(formData.extra_guest_price),
          promotion_ids: selectedPromotionIds,
        }).unwrap();
        formHydratedForRef.current = null;
        await refetchBath();
      } else {
        // Создаем новую баню
        const result = await createBath({
          name: formData.name,
          title: formData.title,
          cost_weekday: costWeekday,
          cost_weekend: costWeekend,
          time_tariffs: tariffsPayload,
          min_booking_hours: Number(formData.min_booking_hours),
          description: formData.description || null,
          base_guests: Number(formData.base_guests),
          extra_guest_price: Number(formData.extra_guest_price),
          photo_urls: [],
          promotion_ids: selectedPromotionIds,
        }).unwrap();
        resultBathId = result.bath_id;
      }

      // Загружаем фото если есть
      if (selectedFiles.length > 0 && resultBathId) {
        setUploadProgress(10);
        const filesToUpload = selectedFiles.map(item => item.file);
        
        try {
          await uploadPhotos({ bath_id: resultBathId, files: filesToUpload }).unwrap();
          setUploadProgress(100);
          toast.success('Фотографии успешно загружены');
        } catch (uploadErr) {
          console.error('Ошибка загрузки фото:', uploadErr);
          setUploadProgress(null);
          
          if (uploadErr.status === 413) {
            toast.error('Файлы слишком большие (макс. 10 МБ)');
          } else {
            toast.error('Ошибка при загрузке фото');
          }
          return;
        }
      }

      toast.success(isEditing ? 'Баня обновлена' : 'Баня создана');
      navigate('/admin/baths');
    } catch (err) {
      console.error('Ошибка сохранения:', err);
      toast.error(formatApiError(err.data?.detail));
    } finally {
      setIsSaving(false);
      setUploadProgress(null);
    }
  };

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files);

    try {
      const processedFiles = await Promise.all(
        files.map(async (file) => {
          if (isVideoFile(file)) {
            return {
              file,
              preview: URL.createObjectURL(file),
              isVideo: true,
            };
          }

          const preparedFile = await prepareImageForUpload(file);
          return {
            file: preparedFile,
            preview: URL.createObjectURL(preparedFile),
            isVideo: false,
          };
        })
      );

      setSelectedFiles((prev) => [...prev, ...processedFiles]);
    } catch (err) {
      console.error('Ошибка обработки файлов:', err);
      toast.error(err.message || 'Не удалось подготовить файлы');
    } finally {
      e.target.value = '';
    }
  };

  const removePreview = (index) => {
    setSelectedFiles(prev => {
      const updated = [...prev];
      URL.revokeObjectURL(updated[index].preview);
      updated.splice(index, 1);
      return updated;
    });
  };

  const handleDeletePhoto = async (photoId) => {
    if (!window.confirm('Вы уверены, что хотите удалить это фото?')) {
      return;
    }

    try {
      await deletePhoto({ bath_id: bathId, photo_id: photoId }).unwrap();
      toast.success('Фото удалено');
      await refetchBath();
    } catch (err) {
      console.error('Ошибка удаления фото:', err);
      toast.error('Не удалось удалить фото');
    }
  };

  if (isLoadingBath || isLoadingList) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex items-center justify-center">
        <div className="text-gray-600 text-lg">Загрузка...</div>
      </div>
    );
  }

  if (isEditing && !isLoadingBath && !isLoadingList && (isBathError || !bath)) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 text-lg mb-4">Баня не найдена</p>
          <button
            type="button"
            onClick={() => navigate('/admin/baths')}
            className="text-green-600 hover:text-green-700 font-medium"
          >
            ← Назад к списку
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-lg p-8">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold text-gray-800">
            {isEditing ? 'Редактировать баню' : 'Добавить новую баню'}
          </h1>
          <button
            onClick={() => navigate('/admin/baths')}
            className="text-green-600 hover:text-green-700 font-medium transition"
          >
            ← Назад к списку
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Название бани *
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="например: Кедровая"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Заголовок *
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="например: Кедровая парилка"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Базовое кол-во гостей *
              </label>
              <input
                type="number"
                value={formData.base_guests}
                onChange={(e) => setFormData({ ...formData, base_guests: Number(e.target.value) })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="4"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Цена за доп. гостя за час (₽) *
              </label>
              <input
                type="number"
                value={formData.extra_guest_price}
                onChange={(e) => setFormData({ ...formData, extra_guest_price: Number(e.target.value) })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="500"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Минимум часов для брони *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={formData.min_booking_hours}
                onChange={(e) => setFormData({ ...formData, min_booking_hours: Number(e.target.value) })}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
                placeholder="1"
                required
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-800">Тарифы по дням недели</h3>
              <button
                type="button"
                onClick={() =>
                  setTariffGroups((prev) => [
                    ...prev,
                    {
                      days: [],
                      slots: [
                        { from: '08:00', to: '17:00', price: 0 },
                        { from: '17:00', to: '08:00', price: 0 },
                      ],
                    },
                  ])
                }
                className="text-sm text-green-600 hover:text-green-700 font-medium"
              >
                + группа дней
              </button>
            </div>
            {tariffGroups.map((group, index) => (
              <TariffGroupEditor
                key={index}
                index={index}
                group={group}
                allGroups={tariffGroups}
                onChange={(next) =>
                  setTariffGroups((prev) => prev.map((g, gi) => (gi === index ? next : g)))
                }
                onRemove={() =>
                  setTariffGroups((prev) => prev.filter((_, gi) => gi !== index))
                }
              />
            ))}

            <div className="border border-gray-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-800">Цены на отдельные периоды</h3>
                <button
                  type="button"
                  onClick={() =>
                    setDatePrices((prev) => [...prev, { start: '', end: '', price: '' }])
                  }
                  className="text-sm text-green-600 hover:text-green-700 font-medium"
                >
                  + период
                </button>
              </div>
              <p className="text-xs text-gray-500">
                Плоская цена ₽/час на весь период (включительно). Например: 25.12–10.01 по 4500 ₽.
                В эти даты тарифы по дням недели не действуют.
              </p>
              {datePrices.map((entry, index) => (
                <div key={index} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-gray-500 mb-1">Название периода</label>
                    <input
                      type="text"
                      value={entry.name}
                      onChange={(e) =>
                        setDatePrices((prev) =>
                          prev.map((it, i) => (i === index ? { ...it, name: e.target.value } : it))
                        )
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                      placeholder="Например: Новогодняя"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">С</label>
                    <input
                      type="date"
                      value={entry.start}
                      onChange={(e) =>
                        setDatePrices((prev) =>
                          prev.map((it, i) => (i === index ? { ...it, start: e.target.value } : it))
                        )
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">По</label>
                    <input
                      type="date"
                      value={entry.end}
                      onChange={(e) =>
                        setDatePrices((prev) =>
                          prev.map((it, i) => (i === index ? { ...it, end: e.target.value } : it))
                        )
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">₽/час</label>
                    <input
                      type="number"
                      min="1"
                      value={entry.price}
                      onChange={(e) =>
                        setDatePrices((prev) =>
                          prev.map((it, i) => (i === index ? { ...it, price: e.target.value } : it))
                        )
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500"
                    />
                  </div>
                  <div className="sm:col-span-5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDatePrices((prev) => prev.filter((_, i) => i !== index))}
                      className="px-3 py-2 text-sm text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-gray-500">
              Каждый день недели должен входить ровно в одну группу. Дневные цены для карточек
              на сайте синхронизируются с интервалом 08:00–17:00 групп, содержащих пн и сб.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Описание
            </label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500"
              rows="4"
              placeholder="Описание бани..."
            ></textarea>
          </div>

          {/* Выбор акций */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Связанные акции
            </label>
            <div className="space-y-2 max-h-60 overflow-y-auto border border-gray-300 rounded-xl p-4">
              {promotions.filter(p => p.is_active).map(promo => (
                <label key={promo.id} className="flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedPromotionIds.some((id) => Number(id) === Number(promo.id))}
                    onChange={(e) => {
                      const promoId = Number(promo.id);
                      if (e.target.checked) {
                        setSelectedPromotionIds((prev) =>
                          prev.some((id) => Number(id) === promoId)
                            ? prev
                            : [...prev, promoId]
                        );
                      } else {
                        setSelectedPromotionIds((prev) =>
                          prev.filter((id) => Number(id) !== promoId)
                        );
                      }
                    }}
                    className="w-4 h-4 text-green-600 rounded focus:ring-green-500"
                  />
                  <div className="flex-1">
                    <div className="font-medium text-gray-800">{promo.name}</div>
                    {promo.description && (
                      <div className="text-xs text-gray-500">{promo.description}</div>
                    )}
                  </div>
                </label>
              ))}
              {promotions.filter(p => p.is_active).length === 0 && (
                <div className="text-gray-500 text-sm text-center py-4">Нет активных акций</div>
              )}
            </div>
          </div>

          {/* Загрузка фото и видео */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Загрузить фото и видео
            </label>
            <input
              type="file"
              multiple
              accept="image/*,video/*"
              onChange={handleFileChange}
              disabled={isSaving}
              className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-50"
            />
            
            {/* Превью загруженных фото */}
            {selectedFiles.length > 0 && (
              <div className="mt-3">
                <div className="flex justify-between items-center mb-2">
                  <p className="text-sm text-gray-600">Выбранные файлы:</p>
                  {!isSaving && (
                    <button
                      type="button"
                      onClick={() => {
                        selectedFiles.forEach(item => URL.revokeObjectURL(item.preview));
                        setSelectedFiles([]);
                      }}
                      className="text-sm text-red-600 hover:text-red-700 font-medium transition"
                    >
                      Удалить все
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                  {selectedFiles.map((item, idx) => (
                    <div key={idx} className="relative group">
                      {item.isVideo ? (
                        <video
                          src={item.preview}
                          className="w-full h-32 object-cover rounded-lg border border-gray-200 bg-black"
                          muted
                          playsInline
                        />
                      ) : (
                        <img
                          src={item.preview}
                          alt={`Превью ${idx + 1}`}
                          className="w-full h-32 object-cover rounded-lg border border-gray-200"
                        />
                      )}
                      {!isSaving && (
                        <button
                          type="button"
                          onClick={() => removePreview(idx)}
                          className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-sm shadow-md hover:bg-red-600 transition opacity-0 group-hover:opacity-100"
                          title="Убрать из загрузки"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Upload progress bar */}
            {uploadProgress !== null && (
              <div className="mt-3">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-sm text-gray-600">Загрузка фото...</span>
                  <span className="text-sm font-medium text-gray-700">{uploadProgress}%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2.5">
                  <div
                    className="bg-green-600 h-2.5 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  ></div>
                </div>
              </div>
            )}
          </div>

          {/* Текущие фото (только при редактировании) */}
          {isEditing && bath?.photos && bath.photos.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Текущие фото и видео:
              </label>
              <div className="flex flex-wrap gap-4">
                {bath.photos.map((photo, idx) => {
                  const mediaUrl = `${SERVER_BASE_URL}${photo.image_url}`;
                  const isVideo = isVideoUrl(photo.image_url);
                  return (
                  <div key={photo.photo_id} className="relative group">
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="block cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-green-500 rounded-lg"
                      title="Открыть крупно"
                    >
                      {isVideo ? (
                        <video
                          src={mediaUrl}
                          className="w-24 h-24 object-cover rounded-lg border border-gray-200 bg-black"
                          muted
                          playsInline
                        />
                      ) : (
                        <img
                          src={mediaUrl}
                          alt={`Медиа ${idx + 1}`}
                          className="w-24 h-24 object-cover rounded-lg border border-gray-200"
                        />
                      )}
                      <div className="absolute inset-0 rounded-lg bg-black/0 group-hover:bg-black/30 transition pointer-events-none" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(photo.photo_id)}
                      className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center text-sm shadow-md hover:bg-red-600 transition z-10"
                      title="Удалить фото"
                    >
                      ×
                    </button>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex space-x-4 pt-4 border-t border-gray-200">
            <button
              type="submit"
              disabled={isSaving}
              className="bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-xl font-medium shadow transition disabled:opacity-50"
            >
              {isSaving ? (
                uploadProgress !== null
                  ? `Загрузка фото... ${uploadProgress}%`
                  : 'Сохранение...'
              ) : (
                isEditing ? 'Сохранить изменения' : 'Добавить баню'
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/baths')}
              className="bg-gray-300 hover:bg-gray-400 text-gray-800 px-6 py-3 rounded-xl font-medium shadow transition"
            >
              Отмена
            </button>
          </div>
        </form>
      </div>

      <MediaLightbox
        items={lightboxItems}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onIndexChange={setLightboxIndex}
      />
    </div>
  );
}

export default BathForm;
