#!/bin/bash
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
cd /root/banya/backend

echo "==> venv (python 3.12) + requirements"
uv venv --python 3.12 venv
uv pip install --python venv/bin/python -r requirements.txt

echo "==> postgres: user + clean database"
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='user_banya'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE USER user_banya WITH PASSWORD 'Vfcnth1!';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='banya'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE banya OWNER user_banya;"

echo "==> schema + seed"
venv/bin/python seed_initial.py

echo "==> systemd service"
cp /root/banya/deploy/banya-backend.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable banya-backend
systemctl restart banya-backend
sleep 3
systemctl is-active banya-backend

echo "==> DONE 02-backend"