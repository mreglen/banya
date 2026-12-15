#!/bin/bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
cd /root/banya/backend

echo "==> venv (python 3.12) + requirements"
uv venv --python 3.12 venv
uv pip install --python venv/bin/python -r requirements.txt

echo "==> postgres: user + clean database"
: "${BANYA_DB_PASSWORD:?Set BANYA_DB_PASSWORD for the initial PostgreSQL user}"
: "${ADMIN_PASSWORD:?Set ADMIN_PASSWORD for the initial admin user}"
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='user_banya'" | grep -q 1 || \
  sudo -u postgres psql -v ON_ERROR_STOP=1 -v db_password="$BANYA_DB_PASSWORD" -c "CREATE USER user_banya WITH PASSWORD :'db_password';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='banya'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE banya OWNER user_banya;"

echo "==> production env outside git"
export DATABASE_URL="${DATABASE_URL:-postgresql://user_banya:${BANYA_DB_PASSWORD}@localhost:5432/banya}"
export SECRET_KEY="${SECRET_KEY:-$(openssl rand -hex 32)}"
mkdir -p /etc/banya
chmod 700 /etc/banya
if [[ ! -f /etc/banya/backend.env ]]; then
  cat > /etc/banya/backend.env << EOF
DATABASE_URL=$DATABASE_URL
SECRET_KEY=$SECRET_KEY
ALLOWED_ORIGINS=${ALLOWED_ORIGINS:-https://nikolaevskie.ru,https://www.nikolaevskie.ru}
SITE_URL=${SITE_URL:-https://nikolaevskie.ru}
EOF
  chmod 600 /etc/banya/backend.env
fi

echo "==> schema + seed"
cp /root/banya/deploy/seed_initial.py /root/banya/backend/seed_initial.py
export ADMIN_PASSWORD
venv/bin/python seed_initial.py

echo "==> systemd service"
cp /root/banya/deploy/banya-backend.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable banya-backend
systemctl restart banya-backend
sleep 3
systemctl is-active banya-backend

echo "==> DONE 02-backend"