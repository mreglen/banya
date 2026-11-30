import React, { useState } from 'react';
import { useGetPromotionsQuery } from '../../redux/slices/promotionsApiSlice';
import PromotionCard from '../../components/PromotionCard/PromotionCard';
import PromotionDetailModal from '../../components/PromotionDetailModal/PromotionDetailModal';

function PromotionsPage() {
  const { data: promotions = [], isLoading } = useGetPromotionsQuery();
  const [selectedPromotion, setSelectedPromotion] = useState(null);

  const activePromotions = promotions.filter((p) => p.is_active);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 p-8 flex items-center justify-center">
        <p className="text-gray-600 text-lg">Загрузка акций...</p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 py-16 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-light text-gray-800 mb-4">Специальные предложения</h1>
          <p className="text-lg text-gray-600 font-extralight">
            Выгодные акции и подарки для вас
          </p>
        </div>

        {activePromotions.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500 text-lg">Акций пока нет</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {activePromotions.map((promo) => (
              <PromotionCard
                key={promo.id}
                promotion={promo}
                onClick={() => setSelectedPromotion(promo)}
              />
            ))}
          </div>
        )}
      </div>

      <PromotionDetailModal
        promotion={selectedPromotion}
        isOpen={!!selectedPromotion}
        onClose={() => setSelectedPromotion(null)}
      />
    </main>
  );
}

export default PromotionsPage;
