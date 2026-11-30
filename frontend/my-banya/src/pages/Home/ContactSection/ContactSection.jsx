import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGetOrganizationQuery } from '../../../redux/slices/apiSlice';
import { METRIKA_GOALS, reachMetrikaGoal } from '../../../utils/yandexMetrika';
import { resolveSitePhone, resolveMobilePhone } from '../../../utils/sitePhone';

function ContactSection() {
    const navigate = useNavigate();
    const clickCountRef = useRef(0);
    const timerRef = useRef(null);
    const { data: org } = useGetOrganizationQuery();
    const phone = resolveSitePhone(org?.phone);
    const mobile = resolveMobilePhone();

    const handleIconClick = (e) => {
        // Don't prevent default or stop propagation - keep it invisible
        clickCountRef.current += 1;

        if (clickCountRef.current === 1) {
            // Start timer on first click
            timerRef.current = setTimeout(() => {
                clickCountRef.current = 0;
            }, 500); // 500ms window for triple click
        }

        if (clickCountRef.current === 3) {
            // Triple click detected - navigate to admin
            clearTimeout(timerRef.current);
            clickCountRef.current = 0;
            navigate('/admin');
        }
    };

    const handleClick = (e) => {
        e.preventDefault();
        reachMetrikaGoal(METRIKA_GOALS.BOOKING_CONTACTS_SECTION);
        const element = document.getElementById('booking');
        if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    return (
        <section id="contacts" className="bg-gray-900 py-20 md:py-28">
            <div className="max-w-7xl mx-auto px-6">
                <div className="text-center mb-16">
                    <div 
                        className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-900/30 mb-6 cursor-pointer"
                        onClick={handleIconClick}
                        style={{ WebkitTapHighlightColor: 'transparent', userSelect: 'none' }}
                    >
                        <svg className="w-8 h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                    </div>
                    <h2 className="text-3xl sm:text-4xl md:text-5xl font-light text-white mb-4">
                        Контакты
                    </h2>
                    <p className="text-lg text-gray-300 font-extralight max-w-2xl mx-auto">
                        Мы всегда рады гостям. Приезжайте к нам или свяжитесь любым удобным способом.
                    </p>
                </div>
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">

                <div className="space-y-8 h-full flex flex-col lg:col-span-4">
                    <div>
                        <h2 className="text-4xl font-light text-white">Свяжитесь с нами</h2>
                        <p className="text-lg text-gray-300 font-extralight mt-3">
                        Мы всегда рады гостям. Забронируйте место или задайте вопрос — ответим в течение 15 минут.
                        </p>
                    </div>

                    <div className="space-y-4">
                        <div className="rounded-2xl border border-gray-700 bg-gray-800/40 backdrop-blur-sm p-5">
                            <div className="flex items-start gap-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                                <div>
                                    <p className="text-base font-semibold text-white">Адрес</p>
                                    <p className="text-gray-300 leading-snug mt-1">
                                        {org?.address
                                            ? org.address.split('\n').map((line, idx) => (
                                                <span key={idx}>
                                                    {line}
                                                    <br />
                                                </span>
                                            ))
                                            : (
                                                <>
                                                    г. Екатеринбург<br />ул. Кизеловская 18
                                                </>
                                            )
                                        }
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-gray-700 bg-gray-800/40 backdrop-blur-sm p-5">
                            <div className="flex items-start gap-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.029 21 3 14.971 3 7V5z" />
                                </svg>
                                <div>
                                    <p className="text-base font-semibold text-white">Телефон</p>
                                    <a
                                      href={phone.telHref}
                                      onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_section' })}
                                      className="text-gray-300 hover:text-green-400 transition mt-1 inline-block"
                                    >
                                        {phone.display}
                                    </a>
                                    <a
                                      href={mobile.telHref}
                                      onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_section_mobile' })}
                                      className="text-gray-300 hover:text-green-400 transition mt-1 inline-block"
                                    >
                                        {mobile.display}
                                    </a>
                                    <div className="flex gap-3 mt-3">
                                        <a
                                            href={mobile.whatsappHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_section_whatsapp' })}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366] hover:bg-[#1eb856] text-white text-xs font-medium rounded-full transition-colors"
                                        >
                                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                                            WhatsApp
                                        </a>
                                        <a
                                            href={mobile.maxHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'contacts_section_max' })}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#471AFF] hover:bg-[#5a2bff] text-white text-xs font-medium rounded-full transition-colors"
                                        >
                                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24"><defs><linearGradient id="maxGradSection" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#00BFFF"/><stop offset="100%" stopColor="#6E1AFF"/></linearGradient></defs><rect width="24" height="24" rx="6" fill="url(#maxGradSection)"/><path fill="#fff" d="M12 5.5c-3.9 0-7 2.4-7 5.4 0 1.7.9 3.2 2.4 4.2L6.5 18l3.5-1.5c.6.1 1.2.2 1.9.2 3.9 0 7-2.4 7-5.4s-3.1-5.8-7-5.8z"/></svg>
                                            MAX
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-gray-700 bg-gray-800/40 backdrop-blur-sm p-5">
                            <div className="flex items-start gap-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                                </svg>
                                <div>
                                    <p className="text-base font-semibold text-white">Email</p>
                                    <a
                                      href="mailto:nikolaevskiebani@yandex.ru"
                                      onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_EMAIL, { source: 'contacts_section' })}
                                      className="text-gray-300 hover:text-green-400 transition mt-1 inline-block break-all"
                                    >
                                        nikolaevskiebani@yandex.ru
                                    </a>
                                </div>
                            </div>
                        </div>

                        {(org?.inn || org?.kpp) && (
                            <div className="rounded-2xl border border-gray-700 bg-gray-800/40 backdrop-blur-sm p-5">
                                <div className="flex items-start gap-4">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m2 8H7a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v12a2 2 0 01-2 2z" />
                                    </svg>
                                    <div>
                                        <p className="text-base font-semibold text-white">Реквизиты</p>
                                        <p className="text-gray-300 leading-snug mt-1">
                                            {org?.inn ? <>ИНН: {org.inn}</> : null}
                                            {org?.inn && org?.kpp ? <><br /></> : null}
                                            {org?.kpp ? <>КПП: {org.kpp}</> : null}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {org?.requisites && (
                            <div className="rounded-2xl border border-gray-700 bg-gray-800/40 backdrop-blur-sm p-5">
                                <div className="flex items-start gap-4">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-green-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                                    </svg>
                                    <div>
                                        <p className="text-base font-semibold text-white">Полные реквизиты</p>
                                        <p className="text-gray-300 leading-snug mt-1 whitespace-pre-line">
                                            {org.requisites}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="pt-4 mt-auto">
                        <a
                            href="#booking"
                            onClick={handleClick}
                            className="inline-flex items-center justify-center bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-xl font-medium transition-all duration-300 hover:shadow-lg w-full"
                        >
                            Забронировать место
                        </a>
                    </div>
                </div>

                <div className="rounded-2xl overflow-hidden shadow-xl border border-gray-700 h-full min-h-80 md:min-h-96 lg:min-h-[520px] lg:col-span-8 relative bg-gray-800">
                    <a
                        href="https://yandex.ru/maps/54/yekaterinburg/?utm_medium=mapframe&utm_source=maps"
                        className="sr-only"
                    >
                        Екатеринбург
                    </a>
                    <a
                        href="https://yandex.ru/maps/54/yekaterinburg/house/kizelovskaya_ulitsa_18/YkkYcwRpSEYPQFtsfXRzcnVqZQ==/?ll=60.539138%2C56.823991&utm_medium=mapframe&utm_source=maps&z=16"
                        className="sr-only"
                        onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_MAPS, { source: 'contacts_section' })}
                    >
                        Кизеловская улица, 18 — Яндекс Карты
                    </a>
                    <iframe
                        src="https://yandex.ru/map-widget/v1/?ll=60.539138%2C56.823991&z=16&pt=60.539138%2C56.823991%2Cpm2rdm"
                        className="absolute inset-0 w-full h-full border-0"
                        allowFullScreen
                        title="Карта: г. Екатеринбург, ул. Кизеловская, 18"
                        loading="lazy"
                    />
                </div>
            </div>
            </div>
        </section>
    );
}

export default ContactSection;