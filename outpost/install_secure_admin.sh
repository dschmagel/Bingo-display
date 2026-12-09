#!/usr/bin/env bash
set -euo pipefail

# Run as root on Outpost after the exact church LAN admin rule is approved.
source_dir=/home/daniel/apps/bingo-display/current/outpost
protected_dir=/run/sunday-dashboard-bridge
unit=/etc/systemd/system/bingo-secure-admin.service

if [[ $(id -u) != 0 ]]; then
  echo 'Run with sudo on Outpost' >&2
  exit 1
fi
if ! mountpoint -q "$protected_dir"; then
  echo 'Unlock the existing protected credential volume first' >&2
  exit 1
fi
for name in tls.crt tls.key ca.crt; do
  test -f "$protected_dir/$name" || { echo "Missing protected $name" >&2; exit 1; }
done
test -f "$source_dir/bingo-secure-admin.service"
test -f /home/daniel/apps/bingo-display/current/secure-admin.js

python3 "$source_dir/create_bingo_auth.py"
install -m 0644 "$source_dir/bingo-secure-admin.service" "$unit"
systemctl daemon-reload
systemctl enable --now bingo-secure-admin.service

url=https://192.168.1.55:18767
ready=0
for attempt in {1..20}; do
  if curl --silent --fail --cacert "$protected_dir/ca.crt" --output /dev/null "$url/healthz"; then
    ready=1
    break
  fi
  sleep 0.5
done
if [[ "$ready" != 1 ]]; then
  systemctl status bingo-secure-admin.service --no-pager
  echo 'Bingo secure admin did not become healthy; no firewall rule was added' >&2
  exit 1
fi
anonymous_status=$(curl --silent --output /dev/null --write-out '%{http_code}' --cacert "$protected_dir/ca.crt" "$url/admin")
if [[ "$anonymous_status" != 303 ]]; then
  echo "Expected anonymous admin redirect, got $anonymous_status; no firewall rule was added" >&2
  exit 1
fi

ufw allow in on enp0s31f6 from 192.168.1.0/24 to 192.168.1.55 port 18767 proto tcp
ufw status numbered
echo "Bingo HTTPS admin ready at $url/admin; sign-in and device trust still need on-site testing"
