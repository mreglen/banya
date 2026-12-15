# Деплой production

Production-сервер: `nikolaevskie` (`194.67.125.47`), проект на сервере: `/root/banya`, сайт: <https://nikolaevskie.ru/>.

## Обычный деплой

1. Закоммитить изменения в ветку `main`.
2. Из корня проекта выполнить:

```bash
bash deploy-prod.sh
```

В Windows из `cmd`/PowerShell можно выполнить:

```bat
deploy-prod.bat
```

Скрипт сам:

- проверит, что tracked-файлы закоммичены;
- выполнит `git push origin main`;
- подключится по SSH к production-серверу;
- выполнит `git pull --ff-only` в `/root/banya`;
- создаст backup PostgreSQL в `/root/banya-backups/`;
- проверит backend-миграции на временной копии production-БД (сам production при проверке не изменяется);
- установит изменившиеся backend/frontend-зависимости;
- соберёт frontend;
- опубликует build в `/var/www/banya`;
- обновит nginx/systemd-конфиги;
- перезапустит `banya-backend` и проверит сайт.

## Повторный деплой уже запушенного кода

```bash
bash deploy-prod.sh --no-push
```

## Требования

- Деплой выполняется только из ветки `main`.
- Все нужные изменения должны быть закоммичены до запуска.
- SSH-пароль не хранится в репозитории. Если не настроен `~/.ssh/askpass-nik.sh`, OpenSSH спросит пароль интерактивно.
- Секреты backend не хранятся в git. Production читает их из `/etc/banya/backend.env` на сервере через systemd.
- Локальные настройки задаются в `backend/.env` и `frontend/my-banya/.env` (примеры — в `.env.example` рядом с ними).
- На сервере не должно быть ручных незакоммиченных изменений tracked-файлов — в этом случае деплой остановится, чтобы ничего не затереть.

## Быстрая диагностика

```bash
ssh nikolaevskie 'systemctl status banya-backend nginx postgresql --no-pager'
ssh nikolaevskie 'journalctl -u banya-backend -n 100 --no-pager'
ssh nikolaevskie 'cd /root/banya && git status --short --branch'
```
