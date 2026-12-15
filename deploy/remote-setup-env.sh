#!/bin/bash
# Создание production env-файла вне git.
# Перед запуском передайте секреты через environment, например:
#   DATABASE_URL='postgresql://...' SECRET_KEY='...' EMAIL_HOST_USER='...' EMAIL_HOST_PASSWORD='...' bash deploy/remote-setup-env.sh
set -euo pipefail

ENV_FILE=/etc/banya/backend.env

if [[ -f "$ENV_FILE" && "${FORCE:-0}" != "1" ]]; then
  echo "$ENV_FILE уже существует; не перезаписываю. Для перезаписи: FORCE=1 bash deploy/remote-setup-env.sh"
  exit 0
fi

: "${DATABASE_URL:?Set DATABASE_URL}"
: "${SECRET_KEY:?Set SECRET_KEY}"
: "${EMAIL_HOST_USER:?Set EMAIL_HOST_USER}"
: "${EMAIL_HOST_PASSWORD:?Set EMAIL_HOST_PASSWORD}"

mkdir -p /etc/banya
chmod 700 /etc/banya

cat > "$ENV_FILE" << EOF
DATABASE_URL=$DATABASE_URL

SECRET_KEY=$SECRET_KEY

EMAIL_HOST=${EMAIL_HOST:-mail.nic.ru}
EMAIL_PORT=${EMAIL_PORT:-465}
EMAIL_HOST_USER=$EMAIL_HOST_USER
EMAIL_HOST_PASSWORD=$EMAIL_HOST_PASSWORD
EMAIL_FROM=${EMAIL_FROM:-$EMAIL_HOST_USER}

ALLOWED_ORIGINS=${ALLOWED_ORIGINS:-https://nikolaevskie.ru,https://www.nikolaevskie.ru,http://nikolaevskie.ru,http://www.nikolaevskie.ru,http://194.67.125.47}
SITE_URL=${SITE_URL:-https://nikolaevskie.ru}
EOF

chmod 600 "$ENV_FILE"
mkdir -p /root/banya/backend/uploads /root/banya/backend/public/img

echo "Создан $ENV_FILE (permissions 600). Секреты в git не записываются."
