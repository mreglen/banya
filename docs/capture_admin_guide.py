"""Снимки экранов для инструкции администратора-менеджера.
Запуск из корня проекта:
  set GUIDE_ADMIN_USER=... && set GUIDE_ADMIN_PASSWORD=... && python docs/capture_admin_guide.py
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

BASE = os.environ.get('GUIDE_BASE_URL', 'http://localhost:3000')
USER = os.environ.get('GUIDE_ADMIN_USER')
PASSWORD = os.environ.get('GUIDE_ADMIN_PASSWORD')
OUT = Path('docs/admin-guide-screenshots')
OUT.mkdir(parents=True, exist_ok=True)

if not USER or not PASSWORD:
    raise SystemExit('Задайте GUIDE_ADMIN_USER и GUIDE_ADMIN_PASSWORD')


def hide_toasts(page):
    try:
        page.add_style_tag(content='''
          [data-hot-toast], [role="status"] { display: none !important; }
        ''')
        page.evaluate('''() => {
          document.querySelectorAll('body > div').forEach((el) => {
            const s = window.getComputedStyle(el);
            if (s.position === 'fixed' && Number(s.zIndex) >= 9999) {
              el.style.display = 'none';
            }
          });
        }''')
    except Exception:
        pass


def shot(page, name, full=False, wait=1000):
    page.wait_for_timeout(wait)
    hide_toasts(page)
    page.screenshot(path=str(OUT / name), full_page=full)
    print('saved', name)


def goto(page, path, wait=2200):
    page.goto(BASE + path, wait_until='domcontentloaded', timeout=30000)
    page.wait_for_timeout(wait)
    hide_toasts(page)


def click_button_contains(page, text, timeout=5000):
    loc = page.locator('button').filter(has_text=text).first
    loc.click(timeout=timeout)
    return loc


def try_click_button_contains(page, text, timeout=2500):
    try:
        click_button_contains(page, text, timeout)
        return True
    except Exception as e:
        print('click failed:', text, type(e).__name__)
        return False


with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True)
    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1)
    page = context.new_page()

    # Публичная часть: откуда приходят заявки
    goto(page, '/')
    shot(page, '00-public-home.png')
    goto(page, '/booking')
    shot(page, '00-public-booking-form.png')

    # Вход
    goto(page, '/admin/login')
    shot(page, '01-login.png')
    page.fill('input[name="emailOrPhone"]', USER)
    page.fill('input[name="password"]', PASSWORD)
    page.click('button[type="submit"]')
    page.wait_for_url('**/admin**', timeout=20000)
    page.wait_for_timeout(4600)  # даём уйти приветственным уведомлениям
    hide_toasts(page)

    # Основные разделы
    goto(page, '/admin')
    shot(page, '02-dashboard.png')

    goto(page, '/admin/reservations')
    shot(page, '03-reservations-week.png')

    try_click_button_contains(page, 'День')
    page.wait_for_timeout(1200)
    shot(page, '04-reservations-day.png')

    try_click_button_contains(page, 'Заявки')
    page.wait_for_timeout(1200)
    shot(page, '05-site-requests-tab.png')

    # Форма создания брони
    try_click_button_contains(page, 'День')
    page.wait_for_timeout(700)
    if try_click_button_contains(page, 'Добавить бронь'):
        try:
            page.wait_for_selector('text=Добавить бронь', timeout=5000)
        except Exception:
            pass
        page.wait_for_timeout(900)
        shot(page, '06-booking-create-modal.png')
        try:
            page.get_by_label('Закрыть модалку').click(timeout=2000)
            page.wait_for_timeout(500)
        except Exception:
            pass

    # Карточка существующей брони и оплата
    clicked = False
    for client in ['Дмитрий Волков', 'Елена Новикова', 'Павел Соколов']:
        try:
            page.get_by_text(client, exact=True).first.click(timeout=1800)
            clicked = True
            break
        except Exception:
            continue
    if not clicked:
        try:
            page.locator('.group').first.click(timeout=2500)
            clicked = True
        except Exception:
            print('Не удалось открыть бронь для редактирования')
    if clicked:
        page.wait_for_timeout(1200)
        shot(page, '07-booking-edit-modal.png')
        if try_click_button_contains(page, 'Оплата'):
            page.wait_for_timeout(800)
            shot(page, '08-payment-choice-modal.png')

    # Печатная форма/подтверждение оплаты (без нажатия подтверждения)
    goto(page, '/admin/reservations/print/6?payment=cash')
    shot(page, '09-payment-print-document.png')

    simple_pages = [
        ('/admin/bookings', '10-bookings-page.png'),
        ('/admin/documents/realization', '11-sales.png'),
        ('/admin/finance', '12-finance.png'),
        ('/admin/storage/nomenclature', '13-storage.png'),
        ('/admin/storage/nomenclature/add/product', '14-storage-product-add.png'),
        ('/admin/documents/entrance', '15-entrance-list.png'),
        ('/admin/documents/entrance/receive', '16-entrance-receive-form.png'),
        ('/admin/documents/writeoff', '17-writeoffs.png'),
        ('/admin/documents/writeoff/new', '18-writeoff-create.png'),
        ('/admin/documents/product-requests', '19-product-requests.png'),
        ('/admin/documents/product-requests/add', '20-product-request-add.png'),
        ('/admin/documents/product-requests/1', '21-product-request-review.png'),
        ('/admin/promotions', '22-promotions.png'),
        ('/admin/baths', '24-baths.png'),
        ('/admin/baths/edit/1', '25-bath-edit-form.png'),
        ('/admin/company/user', '26-users.png'),
        ('/admin/company/user/add', '27-user-add-form.png'),
        ('/admin/administrator/roles', '28-roles.png'),
        ('/admin/administrator/audit', '29-audit.png'),
        ('/admin/company/organization', '30-organization.png'),
        ('/admin/settings', '31-settings.png'),
    ]

    # Финансовые модальные окна делаем до ухода с раздела
    goto(page, '/admin/finance')
    if try_click_button_contains(page, '+ Операция'):
        page.wait_for_timeout(800)
        shot(page, '12b-finance-manual-operation.png')
    goto(page, '/admin/finance')
    if try_click_button_contains(page, 'Кассы'):
        page.wait_for_timeout(800)
        shot(page, '12c-finance-accounts.png')

    for path, filename in simple_pages:
        goto(page, path)
        shot(page, filename)

    # Модальное окно создания акции
    goto(page, '/admin/promotions')
    if try_click_button_contains(page, 'Добавить акцию'):
        page.wait_for_timeout(1000)
        shot(page, '23-promotion-add-modal.png')

    # Мобильная версия — отдельный контекст с теми же токенами
    state = context.storage_state()
    mobile_context = browser.new_context(
        viewport={'width': 390, 'height': 844},
        device_scale_factor=2,
        is_mobile=True,
        storage_state=state,
    )
    mp = mobile_context.new_page()
    mp.goto(BASE + '/admin/reservations', wait_until='domcontentloaded', timeout=30000)
    mp.wait_for_timeout(2600)
    hide_toasts(mp)
    mp.screenshot(path=str(OUT / '32-mobile-reservations.png'))
    print('saved 32-mobile-reservations.png')
    try:
        mp.get_by_label('Ещё').click(timeout=2500)
        mp.wait_for_timeout(900)
        hide_toasts(mp)
        mp.screenshot(path=str(OUT / '33-mobile-more-menu.png'))
        print('saved 33-mobile-more-menu.png')
    except Exception as e:
        print('mobile more failed', type(e).__name__)

    mobile_context.close()
    context.close()
    browser.close()

print('Готово. Снимки:', OUT)
