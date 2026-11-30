import { Link } from 'react-router-dom';
import { SEO, SITELINKS } from '../../config/seo';
import { METRIKA_GOALS, reachMetrikaGoal } from '../../utils/yandexMetrika';
import { useGetOrganizationQuery } from '../../redux/slices/apiSlice';
import { resolveSitePhone, resolveMobilePhone } from '../../utils/sitePhone';

function Footer() {
  const { data: org } = useGetOrganizationQuery();
  const phone = resolveSitePhone(org?.phone);
  const mobile = resolveMobilePhone();

  return (
    <footer className="bg-gray-950 text-gray-400 py-10 px-6">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <p className="text-white font-medium">{SEO.siteName}</p>
          <p className="text-sm mt-1">
            Бани в Екатеринбурге (ЕКБ), {SEO.address.streetAddress}
          </p>
          <a
            href={phone.telHref}
            onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'footer' })}
            className="text-sm text-green-400 hover:text-green-300 mt-1 inline-block"
          >
            {phone.display}
          </a>
          <a
            href={mobile.telHref}
            onClick={() => reachMetrikaGoal(METRIKA_GOALS.CLICK_PHONE, { source: 'footer_mobile' })}
            className="text-sm text-green-400 hover:text-green-300 mt-1 inline-block"
          >
            {mobile.display}
          </a>
          <div className="flex gap-4 mt-2 text-sm">
            <a
              href={mobile.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#25D366] hover:text-[#1eb856] transition-colors"
            >
              <img src="/icons/whatsapp.svg" alt="WhatsApp" className="w-4 h-4" />
              WhatsApp
            </a>
            <a
              href={mobile.maxHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#6E1AFF] hover:text-[#9500FF] transition-colors"
            >
              <img src="/icons/max.svg" alt="MAX" className="w-4 h-4" />
              MAX
            </a>
          </div>
        </div>
        <nav aria-label="Быстрые ссылки">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li>
              <Link to="/" className="hover:text-white transition-colors">Главная</Link>
            </li>
            {SITELINKS.map((link) => (
              <li key={link.path}>
                <Link to={link.path} className="hover:text-white transition-colors">
                  {link.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export default Footer;
