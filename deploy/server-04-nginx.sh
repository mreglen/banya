#!/bin/bash
set -euo pipefail

echo "==> self-signed SSL cert (10 years)"
if [ ! -f /etc/ssl/certs/nikolaevskie.crt ]; then
  openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
    -keyout /etc/ssl/private/nikolaevskie.key \
    -out /etc/ssl/certs/nikolaevskie.crt \
    -subj "/C=RU/ST=Sverdlovsk/L=Ekaterinburg/O=Nikolaevskie Bani/CN=nikolaevskie.ru" \
    -addext "subjectAltName=DNS:nikolaevskie.ru,DNS:www.nikolaevskie.ru"
  chmod 600 /etc/ssl/private/nikolaevskie.key
fi

echo "==> nginx config"
mkdir -p /etc/nginx/snippets
cp /root/banya/deploy/nginx-gone-410.inc /etc/nginx/snippets/banya-gone-410.inc
cp /root/nginx-nikolaevskie.conf /etc/nginx/sites-available/banya
ln -sf /etc/nginx/sites-available/banya /etc/nginx/sites-enabled/banya
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl reload nginx
systemctl is-active nginx

echo "==> DONE 04-nginx"