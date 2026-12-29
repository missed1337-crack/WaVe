#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
version=$(cat VERSION)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
dir=/srv/nuvo/releases
# BEGIN CLEAN
releases=$dir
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
# END CLEAN
# room for the new files; the version people download now goes only after they are in place
drop_old_releases "$(sed -nE 's/.*"version" *: *"([0-9.]+)".*/\1/p' "$dir/latest.json" 2>/dev/null || true)"
install -d -m 755 "$dir"
sha256sum -c SHA256SUMS

# The sync server goes first: the new apps ask it for things the old one does not know.
# The old program and a copy of the accounts stay aside, and come back if the new one does not start.
app=${NUVO_APP:-/opt/nuvo-sync}/nuvo-sync-server
env_file=${NUVO_ENV:-/etc/nuvo-sync.env}
case $(uname -m) in
  x86_64 | amd64) new=nuvo-sync-server-x86_64 ;;
  *) new=nuvo-sync-server-aarch64 ;;
esac
if [[ -f $app && -f $env_file ]] && ! cmp -s "$new" "$app"; then
  port=$(sed -n 's/^NUVO_SYNC_PORT=//p' "$env_file")
  data=$(sed -n 's/^NUVO_SYNC_DATA=//p' "$env_file")
  answers() { curl -fsS --retry 10 --retry-delay 1 --retry-connrefused -o /dev/null "http://127.0.0.1:$port/v1/hello"; }
  cp -p "$app" "$app.old"
  systemctl stop nuvo-sync
  for file in "$data" "$data-wal" "$data-shm"; do
    rm -f "$file.before-update"
    if [[ -f $file ]]; then cp -p "$file" "$file.before-update"; fi
  done
  install -m 755 "$new" "$app.new"
  mv -f "$app.new" "$app"
  if systemctl start nuvo-sync && answers; then
    echo "Sync server updated"
  else
    echo "The new sync server did not start, putting the old one back" >&2
    systemctl stop nuvo-sync || true
    mv -f "$app.old" "$app"
    systemctl start nuvo-sync
    exit 1
  fi
fi

for suffix in -Android-universal.apk .exe; do
  file="WaVe-$version$suffix"
  install -m 644 "$file" "$dir/$file.tmp"
  mv -f "$dir/$file.tmp" "$dir/$file"
done
# the names the apps already installed ask for
ln -sf "WaVe-$version-Android-universal.apk" "$dir/Nuvo-$version-Android-universal.apk"
for name in WaVe Nuvo; do
  ln -sf "WaVe-$version.exe" "$dir/$name-$version-DotMatrix-Setup.exe"
done
printf '{"version":"%s"}\n' "$version" > "$dir/latest.json.tmp"
chmod 644 "$dir/latest.json.tmp"
mv -f "$dir/latest.json.tmp" "$dir/latest.json"

# only the version people download now stays on the server
drop_old_releases "$version"
df -Pm "$dir" | awk 'NR==2 {print "Свободно на диске сервера: " $4 " МБ"}'
