#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

echo "==> apt update + install"
apt update -y
apt install -y nginx postgresql postgresql-contrib git curl rsync ufw \
  build-essential libpq-dev libffi-dev libjpeg-dev zlib1g-dev libpng-dev \
  python3-venv python3-dev nodejs npm openssl

echo "==> swap 2G"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> timezone"
timedatectl set-timezone Europe/Moscow

echo "==> services"
systemctl enable postgresql nginx
systemctl start postgresql nginx

echo "==> firewall"
ufw allow OpenSSH
ufw allow 80
ufw allow 443
ufw --force enable

echo "==> uv + python 3.12"
curl -LsSf https://astral.sh/uv/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
uv python install 3.12

echo "==> clone repo"
if [ ! -d /root/banya/.git ]; then
  git clone https://github.com/mreglen/banya.git /root/banya
fi

echo "==> DONE 01-system"