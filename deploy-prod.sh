#!/usr/bin/env bash
# Production deploy одной командой из корня репозитория:
#   bash deploy-prod.sh
#
# Что делает:
#   1. проверяет, что tracked-файлы закоммичены;
#   2. пушит main в GitHub;
#   3. подключается к production-серверу nikolaevskie (194.67.125.47);
#   4. на сервере делает git pull и запускает безопасный ./update.
#
# Если код уже запушен и нужно только передеплоить:
#   bash deploy-prod.sh --no-push

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

REMOTE_ALIAS="${BANYA_SSH_ALIAS:-nikolaevskie}"
REMOTE_DIR="${BANYA_REMOTE_DIR:-/root/banya}"
PUSH=1

case "${1:-}" in
  "") ;;
  --no-push) PUSH=0 ;;
  -h|--help)
    sed -n '2,14p' "$0"
    exit 0
    ;;
  *)
    echo "Неизвестный аргумент: $1" >&2
    echo "Использование: bash deploy-prod.sh [--no-push]" >&2
    exit 1
    ;;
esac

green() { printf '\033[0;32m%s\033[0m\n' "$*"; }
yellow() { printf '\033[0;33m%s\033[0m\n' "$*"; }
red() { printf '\033[0;31m%s\033[0m\n' "$*"; }

BRANCH="$(git branch --show-current)"
if [[ "$BRANCH" != "main" ]]; then
  red "Сейчас ветка '$BRANCH'. Production деплоится только из main."
  exit 1
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
  red "Есть незакоммиченные изменения tracked-файлов."
  red "Сначала закоммитьте их, затем повторите: bash deploy-prod.sh"
  git status --short --untracked-files=no
  exit 1
fi

UNTRACKED_COUNT="$(git status --short --untracked-files=normal | grep -c '^??' || true)"
if [[ "$UNTRACKED_COUNT" != "0" ]]; then
  yellow "Внимание: есть untracked-файлы ($UNTRACKED_COUNT). Они не попадут в деплой."
fi

if [[ "$PUSH" -eq 1 ]]; then
  yellow "==> push main в origin"
  git push origin main
else
  yellow "==> push пропущен (--no-push)"
fi

# На этой машине пароль SSH может быть сохранён в askpass-nik.sh.
# Если файла нет, OpenSSH просто спросит пароль интерактивно.
if [[ -f "$HOME/.ssh/askpass-nik.sh" ]]; then
  export SSH_ASKPASS="$HOME/.ssh/askpass-nik.sh"
  export SSH_ASKPASS_REQUIRE=force
  export DISPLAY="${DISPLAY:-:0}"
fi

yellow "==> deploy на $REMOTE_ALIAS:$REMOTE_DIR"
if ssh \
  -o ControlPath=none \
  -o ConnectTimeout=15 \
  -o NumberOfPasswordPrompts=1 \
  -o ServerAliveInterval=15 \
  "$REMOTE_ALIAS" \
  "set -e; cd '$REMOTE_DIR' && git pull --ff-only && bash ./update --no-pull"; then
  green "Production deploy завершён успешно: https://nikolaevskie.ru/"
else
  red "Deploy завершился ошибкой. Код на сервере не считается успешно обновлённым."
  exit 1
fi
