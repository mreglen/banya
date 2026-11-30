import CustomButton from "../../components/UI/CustomButton/CustomButton";
import SeoHead from '../../components/Seo/SeoHead';
import { PAGES, breadcrumbJsonLd, localBusinessJsonLd } from '../../config/seo';
import { METRIKA_GOALS, reachMetrikaGoal } from '../../utils/yandexMetrika';
import { useGetOrganizationQuery } from '../../redux/slices/apiSlice';
import { resolveSitePhone, resolveMobilePhone } from '../../utils/sitePhone';

function Contacts() {
  const { data: org } = useGetOrganizationQuery();
  const phone = resolveSitePhone(org?.phone);
  const mobile = resolveMobilePhone();
  return (
    <main className="bg-gradient-to-b from-white via-green-50 to-amber-50 min-h-screen mt-28">
      <SeoHead
        title={PAGES.contacts.title}
        description={PAGES.contacts.description}
        keywords={PAGES.contacts.keywords}
        canonical="/contacts"
        jsonLd={[
          localBusinessJsonLd({
            telephone: phone.telHref.replace('tel:', ''),
          }),
          breadcrumbJsonLd([
            { name: 'Главная', path: '/' },
            { name: 'Контакты', path: '/contacts' },
          ]),
        ]}
      />

      <div className="py-16 px-6 text-center max-w-4xl mx-auto">
        <h1 className="text-4xl sm:text-5xl font-light text-gray-800 mb-4">Контакты бань в Екатеринбурге</h1>
        <p className="text-lg text-gray-600 font-extralight">
          Бани в Екатеринбурге (ЕКБ): ул. Кизеловская, 18. Звоните или бронируйте онлайн.
        </p>
      </div>


      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 px-6 pb-20">

        <div className="bg-white rounded-3xl shadow-xl border border-gray-100 flex flex-col">
          <div className="p-8 flex-1 flex flex-col">
            <h2 className="text-2xl font-medium text-gray-800 mb-6">Информация</h2>

            <div className="space-y-6 text-gray-700">

              <div className="flex items-start gap-4">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-600 mt-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <div>
                  <p className="font-medium">Адрес</p>
                  <p className="text-gray-500">г. Екатеринбург<br />ул. Кизеловская, 18</p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-600 mt-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.029 21 3 14.971 3 7V5z" />
                </svg>
                <div>
                  <p className="font-medium">Телефон</p>
                  <a
                    href={phone.telHref}
                    onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_page' })}
                    className="text-gray-500 hover:text-green-600 transition-colors block"
                  >
                    {phone.display}
                  </a>
                  <a
                    href={mobile.telHref}
                    onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_mobile' })}
                    className="text-gray-500 hover:text-green-600 transition-colors block"
                  >
                    {mobile.display}
                  </a>
                  <div className="flex gap-3 mt-3">
                    <a
                      href={mobile.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_whatsapp' })}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#25D366] hover:bg-[#1eb856] text-white text-sm font-medium rounded-full transition-colors"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                      WhatsApp
                    </a>
                    <a
                      href={mobile.maxHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_max' })}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#471AFF] hover:bg-[#5a2bff] text-white text-sm font-medium rounded-full transition-colors"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24"><defs><linearGradient id="maxGradContacts" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#00BFFF"/><stop offset="100%" stopColor="#6E1AFF"/></linearGradient></defs><rect width="24" height="24" rx="6" fill="url(#maxGradContacts)"/><path fill="#fff" d="M12 5.5c-3.9 0-7 2.4-7 5.4 0 1.7.9 3.2 2.4 4.2L6.5 18l3.5-1.5c.6.1 1.2.2 1.9.2 3.9 0 7-2.4 7-5.4s-3.1-5.8-7-5.8z"/></svg>
                      MAX
                    </a>
                  </div>
                </div>
              </div>


              <div className="flex items-start gap-4">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-600 mt-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <div>
                  <p className="font-medium">Email</p>
                  <a
                    href="mailto:nikolaevskiebani@yandex.ru"
                    onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_EMAIL, { source: 'contacts_page' })}
                    className="text-gray-500 hover:text-green-600 transition-colors"
                  >
                    nikolaevskiebani@yandex.ru
                  </a>
                </div>
              </div>
            </div>


            <div className="mt-auto pt-8">
              <CustomButton
                to="/booking"
                text="Забронировать баню"
                variant="green"
                metrikaGoal={METRIKA_GOALS.BOOKING_CONTACTS_PAGE}
                className="w-full py-3 text-lg hover:shadow-lg transition-all"
              />
            </div>
          </div>
        </div>


        <div className="rounded-3xl overflow-hidden shadow-xl border border-gray-200 flex">
          <div style={{ position: 'relative', overflow: 'hidden' }}>
            <a
              href="https://yandex.ru/maps/54/yekaterinburg/?utm_medium=mapframe&utm_source=maps"
              style={{
                color: '#eee',
                fontSize: '12px',
                position: 'absolute',
                top: '0px',
                left: 0,
                zIndex: 2,
              }}
            >
              Екатеринбург
            </a>
            <a
              href="https://yandex.ru/maps/54/yekaterinburg/house/kizelovskaya_ulitsa_18/YkkYcwRpSEYPQFtsfXRzcnVqZQ==/?ll=60.539138%2C56.823991&utm_medium=mapframe&utm_source=maps&z=16"
              style={{
                color: '#eee',
                fontSize: '12px',
                position: 'absolute',
                top: '14px',
                left: 0,
                zIndex: 2,
              }}
              onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_MAPS, { source: 'contacts_page' })}
            >
              Кизеловская улица, 18 — Яндекс Карты
            </a>
            <iframe
              src="https://yandex.ru/map-widget/v1/?ll=60.539138%2C56.823991&mode=search&ol=geo&ouri=ymapsbm1%3A%2F%2Fgeo%3Fdata%3DCgg1NjA3OTYyMjY0NBJ20KDQvtGB0YHQuNGPLCDQodCy0LXRgNC00LvQvtCy0YHQutCw0Y8g0L7QsdC70LDRgdGC0YwsINCV0LrQsNGC0LXRgNC40L3QsdGD0YDQsywg0JrQuNC30LXQu9C-0LLRgdC60LDRjyDRg9C70LjRhtCwLCAxOCIKDRQockIVxEtjQg%2C%2C&z=16"
              width="560"
              height="400"
              frameBorder="1"
              allowFullScreen={true}
              style={{ position: 'relative', width: '100%', height: '400px', border: 0, zIndex: 1 }}
              title="Местоположение по адресу: Кизеловская улица, 18 (Екатеринбург)"
              loading="lazy"
            />
          </div>
        </div>
      </div>
    </main>
  );
}

export default Contacts;