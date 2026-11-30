import { useGetBathsQuery, useGetOrganizationQuery } from '../../redux/slices/apiSlice';
import CustomButton from '../../components/UI/CustomButton/CustomButton';
import SeoHead from '../../components/Seo/SeoHead';
import { PAGES, absoluteUrl, breadcrumbJsonLd } from '../../config/seo';
import { getBathTariffGroups, getDatePrices, groupDaysLabel, priceRangeFromSlots, formatDatePriceLabel } from '../../utils/bathPricing';
import { METRIKA_GOALS } from '../../utils/yandexMetrika';
import { resolveSitePhone } from '../../utils/sitePhone';

function Baths() {
  const { data: baths = [], isLoading, error } = useGetBathsQuery();
  const { data: org } = useGetOrganizationQuery();
  const phone = resolveSitePhone(org?.phone);
  if (isLoading) {
    return (
      <section className="py-16 px-6 bg-gray-50 min-h-screen mt-16 flex items-center justify-center">
        <p className="text-xl text-gray-700">Загрузка бань...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="py-16 px-6 bg-gray-50 min-h-screen mt-16 text-center">
        <p className="text-red-600 text-lg">Не удалось загрузить бани. Попробуйте позже.</p>
        <p className="text-gray-500 mt-2">{error?.data?.detail || 'Ошибка сети'}</p>
      </section>
    );
  }

  return (
    <main className="py-16 px-6 bg-gray-50 min-h-screen mt-28">
      <SeoHead
        title={PAGES.baths.title}
        description={PAGES.baths.description}
        keywords={PAGES.baths.keywords}
        canonical="/baths"
        jsonLd={[
          breadcrumbJsonLd([
            { name: 'Главная', path: '/' },
            { name: 'Бани', path: '/baths' },
          ]),
          {
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: 'Бани в Екатеринбурге — Николаевские бани',
            itemListElement: baths.map((bath, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: bath.name,
              url: absoluteUrl(`/baths/${bath.slug}`),
            })),
          },
        ]}
      />
      <div className="text-center mb-14 max-w-3xl mx-auto">
        <h1 className="text-4xl sm:text-5xl font-light text-gray-800 mb-4">Бани в Екатеринбурге</h1>
        <p className="text-lg text-gray-600 font-extralight">
          Русские парные на дровах в ЕКБ. Каждая баня — своя атмосфера, температура и ритуал.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 max-w-7xl mx-auto">
        {baths.length === 0 ? (
          <p className="text-gray-500 col-span-full text-center">Пока нет доступных бань.</p>
        ) : (
          baths.map((bath) => (
            <article
              key={bath.bath_id}
              className="bg-white rounded-3xl shadow-lg overflow-hidden hover:shadow-2xl hover:-translate-y-1 transition-all duration-300 flex flex-col border border-gray-100"
            >
              <div className="h-72 md:h-80 w-full relative group">
                <img
                  src={bath.image}
                  alt={bath.name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5">
                  <div className="inline-block bg-green-600 text-white text-xs font-medium px-3 py-1 rounded-full mb-2">
                    Русская баня на дровах
                  </div>
                  <h2 className="text-2xl font-semibold text-white mb-1">{bath.name}</h2>
                  <p className="text-green-200 text-sm font-medium">{bath.title}</p>
                </div>
              </div>

              <div className="p-6 flex-1 flex flex-col space-y-4">
                <div className="bg-gray-50 rounded-xl p-4 border border-gray-100">
                  <p className="text-xs text-gray-500 uppercase tracking-wide mb-3 font-medium">Цены</p>
                  <div className="space-y-2">
                    {getBathTariffGroups(bath).map((group, idx) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-sm text-gray-600">{groupDaysLabel(group.days)}</span>
                        <span className="text-sm font-semibold text-gray-800">
                          {priceRangeFromSlots(group.slots)} ₽/час
                        </span>
                      </div>
                    ))}
                    {getDatePrices(bath.time_tariffs).map((entry, idx) => (
                      <div key={`dp-${idx}`} className="flex justify-between items-center">
                        <span className="text-sm text-gray-600">{formatDatePriceLabel(entry)}</span>
                        <span className="text-sm font-semibold text-green-600">
                          {entry.price} ₽/час
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between items-center text-sm text-gray-600 px-1">
                  <span>Доп. гость</span>
                  <span className="font-medium text-gray-800">{bath.extra_guest_price}₽/час</span>
                </div>

                <p className="text-gray-600 text-sm leading-relaxed line-clamp-3">
                  {bath.description || 'Русская баня на дровах'}
                </p>
              </div>

              <div className="p-6 pt-0">
                <CustomButton
                  to={`/baths/${bath.slug}`}
                  text="Подробнее"
                  variant="green"
                  metrikaGoal={METRIKA_GOALS.CLICK_BATH_DETAIL}
                  metrikaParams={{ bath_slug: bath.slug, bath_name: bath.name, source: 'baths_list' }}
                  className="w-full py-3 text-sm hover:shadow-md transition"
                />
              </div>
            </article>
          ))
        )}
      </div>

      <div className="text-center mt-16">
        <p className="text-gray-600 mb-6">Не можете выбрать? Позвоните — поможем подобрать!</p>
        <a
          href={phone.telHref}
          className="text-green-600 hover:text-green-700 font-medium text-lg transition"
        >
          {phone.display}
        </a>
      </div>
    </main>
  );
}

export default Baths;