#!/usr/bin/env bash
# Устанавливает сервер синхронизации Nuvo на Ubuntu/Debian: программа, автозапуск, https через Caddy.
#
#   sudo bash install.sh                    адрес вида 1-2-3-4.sslip.io по IP сервера
#   sudo bash install.sh music.example.com  свой домен
#   sudo bash install.sh 1.2.3.4            если IP определился неверно
#
# Повторный запуск обновляет программу; аккаунты и база остаются.
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
APP=/opt/nuvo-sync
DATA=/var/lib/nuvo-sync
ENV_FILE=/etc/nuvo-sync.env
UNIT=/etc/systemd/system/nuvo-sync.service
CADDYFILE=/etc/caddy/Caddyfile
SITE=/etc/caddy/nuvo.caddy
PORT=4747

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n\033[31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }

is_ip() { [[ $1 =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; }
is_private() { [[ $1 =~ ^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.) ]]; }

# Кто слушает порт, если это не Caddy.
stranger_on() { ss -Hltnp "sport = :$1" 2>/dev/null | grep -v '"caddy"' | grep -oE '"[^"]+"' | head -n1 | tr -d '"' || true; }

[[ $(id -u) == 0 ]] || die "запустите через sudo: sudo bash install.sh"
command -v systemctl >/dev/null || die "нужна система с systemd (Ubuntu, Debian)"
command -v apt-get >/dev/null || die "этот установщик рассчитан на Ubuntu и Debian"

case $(uname -m) in
  x86_64 | amd64) BIN=$HERE/nuvo-sync-server-x86_64 ;;
  aarch64 | arm64) BIN=$HERE/nuvo-sync-server-aarch64 ;;
  *) die "процессор $(uname -m) не поддерживается" ;;
esac
[[ -f $BIN ]] || die "рядом с установщиком нет файла $(basename "$BIN")"

say "1/5 Проверяю сервер"
WHERE=${1:-}
if [[ -z $WHERE && -f $SITE ]]; then
  WHERE=$(sed -n 's/^\([^ #][^ ]*\) {$/\1/p' "$SITE" | head -n1)
fi
if [[ -z $WHERE ]]; then
  WHERE=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n1) || WHERE=
  if [[ -z $WHERE ]] || is_private "$WHERE"; then
    read -rp "Введите IP, по которому вы подключаетесь к серверу: " WHERE </dev/tty
  fi
fi
WHERE=${WHERE#http://}; WHERE=${WHERE#https://}; WHERE=${WHERE%%/*}
if is_ip "$WHERE"; then
  is_private "$WHERE" && die "$WHERE это домашний или внутренний адрес. Нужен внешний IP: sudo bash install.sh ВНЕШНИЙ_IP"
  DOMAIN=${WHERE//./-}.sslip.io
else
  DOMAIN=${WHERE,,}
fi
[[ $DOMAIN =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$ ]] || die "странный адрес: $DOMAIN"
echo "Адрес: https://$DOMAIN"
getent ahostsv4 "$DOMAIN" >/dev/null || die "адрес $DOMAIN не находится. Если это ваш домен, направьте его на IP сервера и подождите несколько минут"
for p in 80 443; do
  who=$(stranger_on "$p")
  [[ -z $who ]] || die "порт $p занят программой «$who». Ничего не изменено. Пришлите это сообщение, подключим Nuvo к ней"
done
if ! systemctl is-active --quiet nuvo-sync; then
  who=$(stranger_on "$PORT")
  [[ -z $who ]] || die "порт $PORT занят программой «$who». Ничего не изменено"
fi

say "2/5 Ставлю Caddy (он получает сертификат для https)"
if ! command -v caddy >/dev/null || ! command -v curl >/dev/null; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q caddy curl ca-certificates \
    || die "не удалось установить Caddy. На Ubuntu включите universe: sudo add-apt-repository universe, и запустите снова"
fi

say "3/5 Ставлю сервер Nuvo"
id nuvo-sync >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$DATA" --shell /usr/sbin/nologin nuvo-sync
install -d -m 755 "$APP"
install -d -m 700 -o nuvo-sync -g nuvo-sync "$DATA"
install -m 755 "$BIN" "$APP/nuvo-sync-server.new"
mv -f "$APP/nuvo-sync-server.new" "$APP/nuvo-sync-server"

if [[ ! -f $ENV_FILE ]]; then
  (umask 077; printf 'NUVO_SYNC_HOST=127.0.0.1\nNUVO_SYNC_PORT=%s\nNUVO_SYNC_DATA=%s/nuvo-sync.db\nNUVO_SYNC_BEHIND_PROXY=1\n' "$PORT" "$DATA" >"$ENV_FILE")
fi
# от прежней версии: регистрация больше не просит код приглашения
sed -i '/^NUVO_SYNC_INVITE=/d' "$ENV_FILE"

cat >"$UNIT" <<EOF
[Unit]
Description=Nuvo sync server
After=network.target

[Service]
User=nuvo-sync
Group=nuvo-sync
EnvironmentFile=$ENV_FILE
ExecStart=$APP/nuvo-sync-server
Restart=always
RestartSec=3
KillSignal=SIGINT
TimeoutStopSec=10
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=$DATA

[Install]
WantedBy=multi-user.target
EOF

cat >/usr/local/bin/nuvo-sync <<EOF
#!/bin/sh
# sudo nuvo-sync --users | --reset-password ИМЯ
[ "\$(id -u)" = 0 ] || { echo "запустите через sudo" >&2; exit 1; }
[ \$# -gt 0 ] || set -- --help
cd /
exec runuser -u nuvo-sync -- $APP/nuvo-sync-server --data $DATA/nuvo-sync.db "\$@"
EOF
chmod 755 /usr/local/bin/nuvo-sync

systemctl daemon-reload
systemctl enable -q nuvo-sync
systemctl restart nuvo-sync
curl -fsS --retry 10 --retry-delay 1 --retry-connrefused -o /dev/null "http://127.0.0.1:$PORT/v1/hello" \
  || { journalctl -u nuvo-sync -n 20 --no-pager; die "сервер Nuvo не запустился, причина выше"; }
echo "Сервер работает"

say "4/5 Включаю https"
install -d -m 755 /srv/nuvo/releases
cat >"$SITE" <<EOF
# Nuvo sync server, пишет install.sh
$DOMAIN {
	handle /releases/* {
		root * /srv/nuvo
		file_server
	}
	handle {
		reverse_proxy 127.0.0.1:$PORT
	}
}
EOF
chmod 644 "$SITE"
touch "$CADDYFILE"
if ! grep -qxF "import $SITE" "$CADDYFILE"; then
  cp -p "$CADDYFILE" "$CADDYFILE.before-nuvo"
  printf '\nimport %s\n' "$SITE" >>"$CADDYFILE"
fi
caddy validate --config "$CADDYFILE" --adapter caddyfile >/tmp/nuvo-caddy.log 2>&1 \
  || { tail -n 5 /tmp/nuvo-caddy.log; die "Caddy не принял настройки, причина выше"; }
if command -v ufw >/dev/null && [[ $(LC_ALL=C ufw status) == *"Status: active"* ]]; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  echo "В брандмауэре ufw открыты порты 80 и 443"
fi
systemctl enable -q caddy
systemctl restart caddy

say "5/5 Жду сертификат (до двух минут)"
ready=
for _ in $(seq 1 40); do
  if curl -fsS -m 5 --resolve "$DOMAIN:443:127.0.0.1" -o /dev/null "https://$DOMAIN/v1/hello" 2>/dev/null; then ready=1; break; fi
  sleep 3
done
if [[ -z $ready ]]; then
  journalctl -u caddy -n 200 --no-pager 2>/dev/null | grep -iE 'error|challenge' | tail -n 4 | cut -c1-600 || true
  die "сертификат пока не получен. Чаще всего у хостинга закрыты порты 80 и 443: откройте их (TCP) в панели и запустите установщик ещё раз"
fi

cat <<EOF

────────────────────────────────────────────
 Готово. Сервер Nuvo работает:

   https://$DOMAIN

 В приложении придумайте имя и пароль.
────────────────────────────────────────────
EOF
