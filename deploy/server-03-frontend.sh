#!/bin/bash
set -euo pipefail
cd /root/banya/frontend/my-banya

echo "==> npm ci"
export NODE_OPTIONS=--max-old-space-size=1536
npm ci --no-audit --no-fund 2>&1 || npm install --no-audit --no-fund

echo "==> build + prerender"
npm run build

echo "==> publish to /var/www/banya"
mkdir -p /var/www/banya
rsync -a --delete build/ /var/www/banya/

echo "==> sync img to backend public"
mkdir -p /root/banya/backend/public/img /root/banya/backend/uploads
rsync -a public/img/ /root/banya/backend/public/img/

echo "==> DONE 03-frontend"