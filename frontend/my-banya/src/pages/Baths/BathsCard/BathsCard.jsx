import { useParams, useSearchParams } from 'react-router-dom';
import CustomButton from '../../../components/UI/CustomButton/CustomButton';
import { useGetBathByIdQuery } from '../../../redux/slices/apiSlice';
import { useState, useEffect } from 'react';
import SeoHead from '../../../components/Seo/SeoHead';
import { absoluteUrl, breadcrumbJsonLd, organizationId } from '../../../config/seo';
import { METRIKA_GOALS } from '../../../utils/yandexMetrika';
import { isVideoUrl } from '../../../utils/mediaHelpers';
import { getBathTariffGroups, getDatePrices, groupDaysLabel, priceRangeFromSlots, formatDatePriceLabel } from '../../../utils/bathPricing';

function BathMedia({ url, alt, className, controls = false, muted = false }) {
  if (isVideoUrl(url)) {
    return (
      <video
        src={url}
        className={className}
        controls={controls}
        muted={muted}
        playsInline
      />
    );
  }

  return <img src={url} alt={alt} className={className} />;
}

function BathsCard() {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [images, setImages] = useState([]);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  const { data: bath, isLoading, error } = useGetBathByIdQuery(slug);

  const mainIndex = parseInt(searchParams.get('main')) || 0;


  useEffect(() => {
    if (bath?.photos) {
      // Для фото используем базовый URL сервера (без /api)
      const baseUrl = process.env.REACT_APP_API_URL ? process.env.REACT_APP_API_URL.replace('/api', '') : (window.location.origin || 'http://127.0.0.1:8000');
      const fullUrls = bath.photos.map(p => {
        const url = p.image_url;
        return url.startsWith('/')
          ? `${baseUrl}${url}`
          : `${baseUrl}/${url}`;
      });

      setImages(fullUrls);
      setCurrentImageIndex(mainIndex < fullUrls.length ? mainIndex : 0);
    }
  }, [bath, mainIndex]);

  const handleThumbnailClick = (thumbIndex) => {
    setCurrentImageIndex(thumbIndex);
    setSearchParams({ main: thumbIndex });
  };

  const handlePreviousImage = () => {
    const newIndex = currentImageIndex === 0 ? images.length - 1 : currentImageIndex - 1;
    setCurrentImageIndex(newIndex);
    setSearchParams({ main: newIndex });
  };

  const handleNextImage = () => {
    const newIndex = currentImageIndex === images.length - 1 ? 0 : currentImageIndex + 1;
    setCurrentImageIndex(newIndex);
    setSearchParams({ main: newIndex });
  };

  if (isLoading) {
    return (
      <div className="py-20 text-center mt-16">
        <h2 className="text-3xl font-light text-gray-800">Загрузка бани...</h2>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-20 text-center mt-16">
        <h2 className="text-3xl font-light text-gray-800">Ошибка загрузки</h2>
        <p className="text-gray-600 mt-2">Не удалось загрузить баню. Попробуйте позже.</p>
        <div className="mt-6">
          <CustomButton to="/baths" text="Все бани" variant="green" />
        </div>
      </div>
    );
  }

  if (!bath) {
    return (
      <div className="py-20 text-center mt-16">
        <h2 className="text-3xl font-light text-gray-800">Баня не найдена</h2>
        <p className="text-gray-600 mt-2">Проверьте адрес или вернитесь на главную.</p>
        <div className="mt-6">
          <CustomButton to="/baths" text="Все бани" variant="green" />
        </div>
      </div>
    );
  };
  
  const ogImage = images.find((url) => !isVideoUrl(url)) || images[0];

  const bathPath = `/baths/${bath.slug || slug}`;
  const offerPrice = Number(bath.cost_weekday) || undefined;

  return (
    <main className="py-12 px-6 bg-white min-h-screen mt-28">
      <SeoHead
        title={`${bath.name} — баня в Екатеринбурге | Николаевские бани`}
        description={bath.description || `${bath.name} — русская баня на дровах в Екатеринбурге (ЕКБ). Николаевские бани, ул. Кизеловская, 18.`}
        keywords={`${bath.name}, баня Екатеринбург, бани екб, русская баня на дровах, Николаевские бани`}
        canonical={bathPath}
        ogImage={ogImage || undefined}
        jsonLd={[
          breadcrumbJsonLd([
            { name: 'Главная', path: '/' },
            { name: 'Бани', path: '/baths' },
            { name: bath.name, path: bathPath },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'Service',
            name: bath.name,
            description: bath.description || bath.subtitle,
            url: absoluteUrl(bathPath),
            image: ogImage || undefined,
            areaServed: 'Екатеринбург',
            provider: { '@id': organizationId() },
            offers: {
              '@type': 'Offer',
              priceCurrency: 'RUB',
              price: offerPrice,
              availability: 'https://schema.org/InStock',
            },
          },
        ]}
      />
      <article className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-4xl sm:text-5xl font-light text-gray-800">{bath.name}</h1>
          <p className="text-xl text-green-600 font-medium mt-2">{bath.subtitle}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">
          <div className="lg:col-span-2 space-y-4">
            <div className="relative rounded-2xl overflow-hidden shadow-lg bg-black">
              <BathMedia
                url={images[currentImageIndex]}
                alt={bath.name}
                className="w-full h-64 sm:h-80 object-cover"
                controls={isVideoUrl(images[currentImageIndex])}
              />
              
              {/* Навигационные стрелки поверх фото */}
              {images.length > 1 && (
                <>
                  {/* Стрелка влево */}
                  <button
                    onClick={handlePreviousImage}
                    className="absolute left-4 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white p-3 rounded-full transition-all duration-300 backdrop-blur-sm z-10"
                    aria-label="Предыдущее фото"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>

                  {/* Стрелка вправо */}
                  <button
                    onClick={handleNextImage}
                    className="absolute right-4 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white p-3 rounded-full transition-all duration-300 backdrop-blur-sm z-10"
                    aria-label="Следующее фото"
                  >
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {images.map((img, index) => (
                <div
                  key={index}
                  className={`rounded-lg overflow-hidden shadow-md cursor-pointer ${
                    index === currentImageIndex ? 'ring-2 ring-green-500' : ''
                  }`}
                  onClick={() => handleThumbnailClick(index)}
                >
                  <BathMedia
                    url={img}
                    alt={`${bath.name} — деталь ${index + 1}`}
                    className="w-full h-24 object-cover hover:scale-105 transition-transform duration-300"
                    muted
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 bg-gray-50 p-8 rounded-2xl shadow-md">
            <div className="space-y-6">
              <p className="text-gray-700 leading-relaxed text-lg font-extralight whitespace-pre-line">
                {bath.description}
              </p>

              <div className="pt-4">
                <div className="space-y-3 text-gray-700">
                  {getBathTariffGroups(bath).map((group, idx) => (
                    <div key={idx} className="flex justify-between py-2 border-b border-gray-200">
                      <span className="text-gray-600">
                        Цена ({groupDaysLabel(group.days)}):
                      </span>
                      <span className="font-medium inline-flex items-baseline gap-1">
                        <span>{priceRangeFromSlots(group.slots)} </span>
                        <span>₽/час</span>
                      </span>
                    </div>
                  ))}
                  {getDatePrices(bath.time_tariffs).map((entry, idx) => (
                    <div key={`dp-${idx}`} className="flex justify-between py-2 border-b border-gray-200">
                      <span className="text-gray-600">
                        Цена ({formatDatePriceLabel(entry)}):
                      </span>
                      <span className="font-medium inline-flex items-baseline gap-1">
                        <span>{entry.price} </span>
                        <span>₽/час</span>
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-600">Базовое кол-во гостей:</span>
                    <span className="font-medium">{bath.base_guests}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-gray-200">
                    <span className="text-gray-600">Доп. гость за час:</span>
                    <span className="font-medium inline-flex items-baseline gap-1">
                      <span>{bath.extra_guest_price}</span>
                      <span>₽/час</span>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 mt-8">
                <CustomButton
                  to="/booking"
                  text="Забронировать"
                  variant="green"
                  metrikaGoal={METRIKA_GOALS.BOOKING_BATH_PAGE}
                  metrikaParams={{ bath_slug: bath.slug, bath_name: bath.name }}
                  className="py-3 text-base flex-1 w-full sm:w-auto"
                />
                <CustomButton
                  to="/baths"
                  text="Все бани"
                  variant="outline"
                  className="py-3 text-base flex-1 w-full sm:w-auto"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Акции для этой бани */}
        {bath.promotions && bath.promotions.length > 0 && (
          <div className="mt-20 pt-12 border-t border-gray-200">
            <h2 className="text-3xl font-light text-gray-800 mb-10 text-center">Специальные предложения</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl mx-auto">
              {bath.promotions.map((promo) => (
                <div
                  key={promo.id}
                  className="bg-white border border-gray-200 rounded-xl p-6 hover:border-green-300 transition-colors duration-300"
                >
                  <h3 className="text-xl font-light text-gray-800 mb-3">{promo.name}</h3>
                  
                  {promo.description && (
                    <p className="text-gray-600 mb-4 text-sm leading-relaxed font-extralight whitespace-pre-line">{promo.description}</p>
                  )}
                  
                  <div className="space-y-2 text-sm">
                    {promo.min_hours && (
                      <div className="flex items-start gap-2 text-gray-700">
                        <span className="text-gray-400 mt-0.5">•</span>
                        <span>При заказе от <strong className="font-medium">{promo.min_hours} ч</strong></span>
                      </div>
                    )}
                    {promo.min_guests && (
                      <div className="flex items-start gap-2 text-gray-700">
                        <span className="text-gray-400 mt-0.5">•</span>
                        <span>При заказе от <strong className="font-medium">{promo.min_guests} чел</strong></span>
                      </div>
                    )}
                    {promo.bonus_minutes && (
                      <div className="flex items-start gap-2 text-gray-700">
                        <span className="text-gray-400 mt-0.5">•</span>
                        <span><strong className="font-medium text-green-600">+{promo.bonus_minutes} мин</strong> дополнительно</span>
                      </div>
                    )}
                    {promo.gift_products && promo.gift_products.length > 0 && (
                      <div className="pt-3 mt-3 border-t border-gray-100">
                        <div className="text-gray-600 text-sm mb-2">Подарки:</div>
                        <ul className="space-y-1">
                          {promo.gift_products.map((gp, idx) => (
                            <li key={idx} className="text-sm text-gray-700 flex items-start gap-2">
                              <span className="text-gray-400 mt-0.5">•</span>
                              <span>{gp.product_name} <span className="text-gray-500">× {gp.quantity}</span></span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  
                  {(promo.valid_from || promo.valid_until) && (
                    <div className="mt-4 pt-3 border-t border-gray-100 text-xs text-gray-500 font-extralight">
                      {promo.valid_from && promo.valid_until ? (
                        <span>Период: {new Date(promo.valid_from).toLocaleDateString('ru-RU')} — {new Date(promo.valid_until).toLocaleDateString('ru-RU')}</span>
                      ) : promo.valid_from ? (
                        <span>Действует с {new Date(promo.valid_from).toLocaleDateString('ru-RU')}</span>
                      ) : (
                        <span>Действует до {new Date(promo.valid_until).toLocaleDateString('ru-RU')}</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </article>
    </main>
  );
}

export default BathsCard;