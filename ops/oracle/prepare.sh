#!/usr/bin/env bash
# Run as root only on the project's dedicated Ubuntu 24.04 VM.
set -euo pipefail
. /etc/os-release
[[ $EUID == 0 && $ID == ubuntu && $VERSION_ID == 24.04 ]]
[[ $(hostname -s) == app ]]
cd /root
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
mem=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
if ((mem < 2000000)) && ! swapon --show=NAME --noheadings | grep -q .; then
  # Reserve swap in the existing boot volume for occasional model load spikes.
  if [[ ! -e /wc2030.swap ]]; then
    (umask 077 && fallocate -l 2G /wc2030.swap)
    mkswap /wc2030.swap
  fi
  swapon /wc2030.swap
  grep -q '^/wc2030.swap ' /etc/fstab || echo '/wc2030.swap none swap sw 0 0' >> /etc/fstab
fi
apt-get -o Acquire::Retries=3 update -qq
apt-get -o DPkg::Lock::Timeout=150 -o Acquire::Retries=3 install -y --no-install-recommends \
  openjdk-21-jre-headless postgresql-16 caddy python3-venv poppler-utils curl perl \
  libgomp1 libgl1 libglib2.0-0t64 ca-certificates iptables-persistent openssl
if ! apt-cache show postgresql-16-pgvector >/dev/null 2>&1; then
  # Use a scoped PostgreSQL signing key only for the extension package.
  install -d /usr/share/postgresql-common/pgdg
  curl -fsS https://www.postgresql.org/media/keys/ACCC4CF8.asc -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
  echo 'deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main' > /etc/apt/sources.list.d/wc2030-pgdg.list
  printf 'Package: *\nPin: origin apt.postgresql.org\nPin-Priority: 100\n' >/etc/apt/preferences.d/wc2030-pgdg
  apt-get update -qq
fi
apt-get -o DPkg::Lock::Timeout=150 install -y --no-install-recommends postgresql-16-pgvector
id wc2030 >/dev/null 2>&1 || useradd --system --user-group --create-home --home-dir /var/lib/wc2030 --shell /usr/sbin/nologin wc2030
install -d -m 0750 -o root -g wc2030 /etc/wc2030 /opt/wc2030 /opt/wc2030/atlas
install -d -m 0700 -o wc2030 -g wc2030 /var/lib/wc2030/.data
install -d -m 0750 -o wc2030 -g wc2030 /opt/wc2030/.data
cfg=/etc/postgresql/16/main/conf.d/wc2030.conf
if [[ ! -e $cfg ]]; then
  echo "listen_addresses = '127.0.0.1'" > "$cfg"
  if ((mem < 2000000)); then
    cat >> "$cfg" <<'PG'
shared_buffers = 32MB
max_connections = 24
work_mem = 2MB
maintenance_work_mem = 24MB
jit = off
PG
  fi
  systemctl restart postgresql@16-main
fi
systemctl enable --now postgresql
wc_sql() { runuser -u postgres -- psql -qX -v ON_ERROR_STOP=1 "$@"; }
if [[ ! -s /etc/wc2030/db.env ]]; then
  [[ -z $(wc_sql -Atc "select 1 from pg_roles where rolname='wc2030'") ]]
  umask 077
  dbpass=$(openssl rand -hex 32)
  printf 'DB_USER=wc2030\nDB_PASSWORD=%s\nJDBC_URL=jdbc:postgresql://127.0.0.1:5432/wc2030\n' "$dbpass" >/etc/wc2030/db.env
fi
if [[ -z $(wc_sql -Atc "select 1 from pg_roles where rolname='wc2030'") ]]; then
  . /etc/wc2030/db.env
  printf "CREATE ROLE wc2030 LOGIN PASSWORD '%s';\n" "$DB_PASSWORD" | wc_sql
fi
if [[ -z $(wc_sql -Atc "select 1 from pg_database where datname='wc2030'") ]]; then
  runuser -u postgres -- createdb --owner=wc2030 wc2030
fi
wc_sql -d wc2030 -c 'CREATE EXTENSION IF NOT EXISTS vector'
echo 'Local database ready.'
