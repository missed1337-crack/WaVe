#!/usr/bin/env bash
# Puts the WaVe player on the site: the page, and one small core per visitor (wave-player.service).
# Accounts (/v1/*) and downloads (/releases/*) are not touched. Any failure brings the previous site back.
set -Eeuo pipefail
cd "$(dirname "$0")"
site=/etc/caddy/nuvo.caddy
conf=/etc/caddy/Caddyfile
unit=/etc/systemd/system/wave-player.service
base=/srv/wave-web
data=/srv/wave-player
user=wave-player
origin=$(tr -d '\r\n' < origin.txt)
host=${origin#https://}
extra=/etc/caddy/wave-domain.caddy
domain=$(tr -d '\r\n ' < domain.txt 2>/dev/null || true)
test "$(id -u)" = 0 && test -f "$site" || { echo "Expected Nuvo Caddy site missing"; exit 1; }
grep -q 'handle /releases/' "$site" || { echo "Unexpected Caddy config"; exit 1; }
[[ "$origin" =~ ^https://[a-z0-9.-]+$ ]] || { echo "Unexpected site address"; exit 1; }
if [ -f "$unit" ] && ! grep -q 'WaVe player' "$unit"; then echo "Service name occupied"; exit 1; fi
case "$(uname -m)" in
  x86_64) binary=wave-web-x86_64 ;;
  aarch64) binary=wave-web-aarch64 ;;
  *) echo "Unsupported processor $(uname -m)"; exit 1 ;;
esac

# BEGIN DOMAIN
# The site's own domain works beside the first address, which the installed apps keep using.
own=$origin
if [ -n "$domain" ]; then
  [[ "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$ ]] || { echo "Странный домен: $domain"; exit 1; }
  here=$(getent ahostsv4 "$host" | awk 'NR==1 {print $1}' || true)
  if [ -n "$here" ] && getent ahostsv4 "$domain" | awk '{print $1}' | grep -qxF "$here"; then
    own="$origin,https://$domain"
  else
    echo "Домен $domain ещё не направлен на этот сервер ($here). Сайт пока открывается по старому адресу."
    domain=
  fi
fi
# The same handlers under another name.
domain_site(){ sed "s/^${host//./\\.} {\$/$domain {/" "$site"; }
# END DOMAIN

# BEGIN SPACE
releases=/srv/nuvo/releases
free_mb(){ df -Pm "$1" | awk 'NR==2 {print $4}'; }
# what earlier runs of this script left behind
clean_own(){
  local dir live
  live=$(readlink -f "$base/live" 2>/dev/null || true)
  for dir in "$base"/site.????????; do
    if [ -d "$dir" ] && [ ! -L "$dir" ] && [ "$(readlink -f "$dir")" != "$live" ]; then rm -rf -- "$dir"; fi
  done
  for dir in /tmp/tmp.??????????; do
    if [ "$dir" = "$PWD" ]; then continue; fi
    if [ -f "$dir/site.tar.gz" ] && [ -f "$dir/install.sh" ]; then rm -rf -- "$dir"; fi
    if [ -f "$dir/release.tar.gz" ] && [ -f "$dir/nuvo-sync-ubuntu/publish.sh" ]; then rm -rf -- "$dir"; fi
  done
  for dir in /var/backups/wave-web.????????; do
    if [ -d "$dir" ] && [ "$dir" != "${backup:-}" ]; then rm -rf -- "$dir"; fi
  done
}
# installers of every version but the given one; only names our own builds have
old_releases(){
  local keep=$1 path name
  [ -d "$releases" ] && [ -n "$keep" ] || return 0
  for path in "$releases"/*; do
    name=${path##*/}
    [[ $name =~ ^(WaVe|Nuvo)-([0-9]+\.[0-9]+\.[0-9]+)(-[A-Za-z0-9_.-]+)?\.(apk|exe)(\.tmp)?$ ]] || continue
    if [ "${BASH_REMATCH[2]}" != "$keep" ] || [ -n "${BASH_REMATCH[5]}" ]; then printf '%s\n' "$path"; fi
  done
}
drop_old_releases(){
  old_releases "$1" | while IFS= read -r file; do echo "Удаляю ${file##*/}"; rm -f -- "$file"; done
}
# the version people download right now
live_release(){ sed -nE 's/.*"version" *: *"([0-9]+\.[0-9]+\.[0-9]+)".*/\1/p' "$releases/latest.json" 2>/dev/null | head -n 1; }
# END SPACE
clean_own
drop_old_releases "$(live_release || true)"
free=$(free_mb /srv)
echo "Свободно на диске сервера: $free МБ"
if [ "$free" -lt 900 ]; then
  echo 'Мало места: сайту нужно хотя бы 900 МБ. Сайт не менялся.'
  echo 'Самые большие папки, МБ:'
  du -xm --max-depth=2 / 2>/dev/null | sort -rn | head -n 14 || true
  exit 1
fi

# MP3 saves, clips and songs recognized from a video need ffmpeg; everything else works without it
if ! command -v ffmpeg >/dev/null; then
  echo 'Installing ffmpeg'
  { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ffmpeg; } >/tmp/wave-ffmpeg.log 2>&1 \
    || echo 'ffmpeg was not installed: MP3 saves and clips will not work yet'
  apt-get clean || true
  rm -f /tmp/wave-ffmpeg.log
fi

id "$user" >/dev/null 2>&1 || useradd --system --home-dir "$data" --no-create-home --shell /usr/sbin/nologin "$user"
install -d -m 755 "$base"
install -d -m 700 -o "$user" -g "$user" "$data"
version=$(mktemp -d "$base/site.XXXXXXXX")
chmod 755 "$version"
cp -r web "$version/public"
find "$version/public" -type d -exec chmod 755 {} +
find "$version/public" -type f -exec chmod 644 {} +
install -m 755 "$binary" "$version/wave-web"

backup=$(mktemp -d /var/backups/wave-web.XXXXXXXX)
echo "Config backup: $backup"
cp -p "$site" "$backup/nuvo.caddy"
cp -p "$conf" "$backup/Caddyfile"
if [ -f "$extra" ]; then cp -p "$extra" "$backup/domain.caddy"; fi
if [ -f "$unit" ]; then cp -p "$unit" "$backup/service"; fi
old=$(readlink "$base/live" || true)
if [ -e "$base/live" ] && [ -z "$old" ]; then echo "Unexpected $base/live"; exit 1; fi
rollback(){
  set +e
  trap - ERR
  echo 'Restoring previous site'
  journalctl -u wave-player -n 15 --no-pager -o cat
  cp -p "$backup/nuvo.caddy" "$site"
  cp -p "$backup/Caddyfile" "$conf"
  if [ -f "$backup/domain.caddy" ]; then cp -p "$backup/domain.caddy" "$extra"; else rm -f "$extra"; fi
  if [ -n "$old" ]; then ln -sfn "$old" "$base/live"; else rm -f "$base/live"; fi
  if [ -f "$backup/service" ]; then
    cp -p "$backup/service" "$unit"; systemctl daemon-reload; systemctl restart wave-player
  else
    systemctl disable --now wave-player; rm -f "$unit"; systemctl daemon-reload
  fi
  # the site before this one had its own search service
  if systemctl is-enabled --quiet wave-catalog 2>/dev/null; then systemctl restart wave-catalog; fi
  systemctl reload caddy
  # the build that did not start is of no use
  if [ "$(readlink -f "$base/live" 2>/dev/null)" != "$version" ]; then rm -rf -- "$version"; fi
  exit 1
}
trap rollback ERR
ln -s "$version" "$version/next"
mv -Tf "$version/next" "$base/live"
cat > "$unit" <<END
[Unit]
Description=WaVe player
After=network-online.target
Wants=network-online.target
[Service]
User=$user
Group=$user
ExecStart=$base/live/wave-web
Environment=WAVE_LISTEN=127.0.0.1:4769
Environment=WAVE_DATA=$data
Environment=WAVE_SOCKETS=/run/wave-player
Environment=WAVE_SITE=$base/live/public
Environment=WAVE_ORIGIN=$own
Environment=WAVE_SYNC=$origin
Environment=HOME=$data
RuntimeDirectory=wave-player
RuntimeDirectoryMode=0700
UMask=0077
Restart=always
RestartSec=3
TimeoutStopSec=20
# one visitor's core may go; the site and the accounts beside it stay
OOMPolicy=continue
OOMScoreAdjust=500
MemoryHigh=60%
MemoryMax=75%
TasksMax=2048
LimitNOFILE=65536
CapabilityBoundingSet=
NoNewPrivileges=yes
ProtectSystem=strict
ReadWritePaths=$data
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK
IPAddressDeny=169.254.0.0/16
LockPersonality=yes
[Install]
WantedBy=multi-user.target
END
systemctl daemon-reload
systemctl restart wave-player
systemctl enable wave-player >/dev/null 2>&1
curl -fsS --retry 8 --retry-connrefused --retry-delay 1 -o /dev/null http://127.0.0.1:4769/
# a visitor's core really starts on this machine
opened=$(curl -sS --max-time 40 -o /dev/null -w '%{http_code}' -X POST -H "Origin: $origin" -H 'Sec-Fetch-Site: same-origin' -H 'X-Wave-Client: install' http://127.0.0.1:4769/core/open)
if [ "$opened" = 507 ]; then echo 'На диске сервера закончилось место'; fi
[ "$opened" = 204 ] || { echo "The player did not start: $opened"; false; }
python3 - "$site" <<'PY'
from pathlib import Path
import re, sys
file=Path(sys.argv[1])
text=file.read_text()
text=re.sub(r'(?ms)^[ \t]*# START WAVE WEB\n.*?^[ \t]*# END WAVE WEB\n[ \t]*','',text)
pos=text.index('handle /releases/')
snippet="""# START WAVE WEB
    @wavePage path / /index.html /assets/* /worker.html /manifest.webmanifest /icon-*.png /shots/*
    handle @wavePage {
        encode zstd gzip
        reverse_proxy 127.0.0.1:4769
    }
    handle /core/* {
        reverse_proxy 127.0.0.1:4769 {
            header_up X-Wave-Client {http.request.remote.host}
            flush_interval -1
        }
    }
    # END WAVE WEB
    """
file.write_text(text[:pos]+snippet+text[pos:])
PY
if [ -n "$domain" ]; then
  domain_site > "$extra"
  grep -qxF "$domain {" "$extra"
  chmod 644 "$extra"
  grep -qxF "import $extra" "$conf" || printf '\nimport %s\n' "$extra" >> "$conf"
else
  sed -i "\\|^import $extra\$|d" "$conf"
  rm -f "$extra"
fi
caddy validate --config "$conf" --adapter caddyfile > "$backup/validate.log" 2>&1 || { tail -n 3 "$backup/validate.log"; false; }
systemctl reload caddy
trap - ERR
# the search service of the previous site has nothing left to do
if [ -f /etc/systemd/system/wave-catalog.service ]; then systemctl disable --now wave-catalog >/dev/null 2>&1 || true; fi
# the previous site and its settings are not needed once this one answers
clean_own
echo "Свободно после установки: $(free_mb /srv) МБ"
if [ -n "$domain" ]; then
  ready=
  for _ in $(seq 1 25); do
    if curl -fsS -m 5 --resolve "$domain:443:127.0.0.1" -o /dev/null "https://$domain/" 2>/dev/null; then ready=1; break; fi
    sleep 3
  done
  if [ -n "$ready" ]; then echo "WAVE_ADDRESS https://$domain/"; else echo "Сертификат для $domain ещё не готов. Сервер получит его сам, проверьте через 10 минут."; fi
fi
echo 'WAVE_INSTALLED'
