import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { useGetPromotionsQuery, useDeletePromotionMutation } from '../../../redux/slices/promotionsApiSlice';
import PromotionModal from './PromotionModal';
import { PageHeader, Card, Badge, Button, EmptyState, Spinner } from '../../../components/ui-admin';

function Promotions() {
  const { data: promotions = [], isLoading } = useGetPromotionsQuery();
  const [deletePromotion] = useDeletePromotionMutation();

  const [showModal, setShowModal] = useState(false);
  const [editingPromotion, setEditingPromotion] = useState(null);

  const handleAdd = () => {
    setEditingPromotion(null);
    setShowModal(true);
  };

  const handleEdit = (promotion) => {
    setEditingPromotion(promotion);
    setShowModal(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Удалить эту акцию?')) return;
    try {
      await deletePromotion(id).unwrap();
      toast.success('Акция удалена');
    } catch (error) {
      toast.error('Не удалось удалить акцию');
    }
  };

  const formatConditions = (promotion) => {
    const conditions = [];
    if (promotion.promotion_type === 'birthday') {
      conditions.push(`день рождения ±${promotion.birthday_window_days ?? 7} дн.`);
    }
    if (promotion.min_hours) conditions.push(`от ${promotion.min_hours} ч`);
    if (promotion.min_guests) conditions.push(`от ${promotion.min_guests} чел`);
    if (promotion.min_amount) conditions.push(`от ${promotion.min_amount} ₽`);
    if (promotion.valid_from || promotion.valid_until) {
      const from = promotion.valid_from ? new Date(promotion.valid_from).toLocaleDateString('ru-RU') : '';
      const until = promotion.valid_until ? new Date(promotion.valid_until).toLocaleDateString('ru-RU') : '';
      if (from && until) conditions.push(`${from} — ${until}`);
      else if (from) conditions.push(`с ${from}`);
      else if (until) conditions.push(`до ${until}`);
    }
    return conditions.join(', ') || 'Без условий';
  };

  const formatGifts = (promotion) => {
    const gifts = [];
    if (promotion.discount_percent) gifts.push(`−${promotion.discount_percent}%`);
    if (promotion.discount_amount) gifts.push(`−${Number(promotion.discount_amount).toLocaleString('ru-RU')} ₽`);
    if (promotion.bonus_minutes) gifts.push(`+${promotion.bonus_minutes} мин`);
    promotion.gift_products?.forEach((gp) => {
      gifts.push(`${gp.product_name} ×${gp.quantity}`);
    });
    return gifts.join(', ') || 'Нет наград';
  };

  const formatIncompatibilities = (promotion, allItems) => {
    const ids = (promotion.incompatible_promotion_ids || []).map(Number);
    if (!ids.length) return 'со всеми';
    const names = ids
      .map((id) => allItems.find((item) => Number(item.id) === id)?.name)
      .filter(Boolean);
    return names.length ? names.join(', ') : `${ids.length} акций`;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title="Акции"
        actions={<Button onClick={handleAdd}>+ Добавить акцию</Button>}
      />

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : promotions.length === 0 ? (
        <Card>
          <EmptyState
            title="Пока нет акций"
            hint="Создайте первую акцию для привлечения гостей"
            action={<Button onClick={handleAdd}>Создать акцию</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {promotions.map((promotion) => (
            <Card key={promotion.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-gray-900 break-words">{promotion.name}</h3>
                    {promotion.promotion_type === 'birthday' && (
                      <Badge color="purple">День рождения</Badge>
                    )}
                    <Badge color={promotion.is_active ? 'green' : 'gray'}>
                      {promotion.is_active ? 'Активна' : 'Неактивна'}
                    </Badge>
                  </div>
                  <div className="space-y-1 text-sm">
                    <p>
                      <span className="font-medium text-gray-700">Условия: </span>
                      <span className="text-gray-600">{formatConditions(promotion)}</span>
                    </p>
                    <p>
                      <span className="font-medium text-gray-700">Награды: </span>
                      <span className="text-gray-600">{formatGifts(promotion)}</span>
                    </p>
                    <p>
                      <span className="font-medium text-gray-700">Не суммируется с: </span>
                      <span className="text-gray-600">{formatIncompatibilities(promotion, promotions)}</span>
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button variant="secondary" size="sm" onClick={() => handleEdit(promotion)}>
                    Изменить
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => handleDelete(promotion.id)}>
                    Удалить
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <PromotionModal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingPromotion(null);
        }}
        promotion={editingPromotion}
      />
    </div>
  );
}

export default Promotions;
