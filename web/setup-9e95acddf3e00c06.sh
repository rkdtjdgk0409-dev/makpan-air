#!/bin/bash
# 막판항공권 검색 서버 설치. Ubuntu 22.04 이상의 새 서버에서 root로 실행해요. 다시 실행해도 괜찮아요.
set -euxo pipefail
SITE=https://makpan-air.makpanhub.workers.dev
export DEBIAN_FRONTEND=noninteractive

# 메모리가 1GB인 서버에서도 버티도록 스왑을 만들어요.
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

apt-get update
apt-get install -y curl gpg ca-certificates iptables
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y caddy

# Oracle의 Ubuntu는 SSH 말고는 막아 둬요. 다른 곳의 ufw도 같이 열어요.
iptables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
if command -v netfilter-persistent >/dev/null; then netfilter-persistent save; fi
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then ufw allow 80,443/tcp; fi

id makpan >/dev/null 2>&1 || useradd --system --create-home --home-dir /opt/makpan makpan

# 웹사이트에 올려 둔 서버 프로그램을 켤 때마다 받아 와요. 못 받으면 있던 것으로 켜요.
cat > /usr/local/bin/makpan-update <<'UPDATE'
#!/bin/sh
cd /opt/makpan || exit 1
if curl -fsSL https://makpan-air.makpanhub.workers.dev/server-9e95acddf3e00c06.tar.gz -o new.tar.gz && tar -tzf new.tar.gz >/dev/null 2>&1; then
  rm -rf server shared && tar -xzf new.tar.gz
fi
test -f server/index.ts
UPDATE
chmod +x /usr/local/bin/makpan-update

cat > /etc/systemd/system/makpan.service <<UNIT
[Unit]
Description=makpan search server
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
User=makpan
WorkingDirectory=/opt/makpan
Environment=HOST=127.0.0.1 PORT=8787
Environment=ALLOWED_ORIGINS=$SITE,https://makpan-air.apps.tossmini.com,https://makpan-air.private-apps.tossmini.com
# 어느 판매처를 빼려면 아래 줄의 # 을 지우고 남길 곳만 적어요.
# Environment=COLLECT_SOURCES=hanatour,onlinetour,ttang,ybtour,jejudotcom,jejuair,kiwi,myrealtrip
ExecStartPre=/usr/local/bin/makpan-update
ExecStart=/usr/bin/node server/index.ts
Restart=always
RestartSec=60

[Install]
WantedBy=multi-user.target
UNIT

# 서버의 공인 IP로 HTTPS 주소를 만들어요. 인증서는 Caddy가 알아서 받아요.
IP=$(curl -4 -fsS --retry 10 --retry-delay 5 https://api.ipify.org)
printf '%s {\n\treverse_proxy 127.0.0.1:8787\n}\n' "${IP//./-}.sslip.io" > /etc/caddy/Caddyfile

systemctl daemon-reload
systemctl enable makpan
systemctl restart caddy
# 서버 프로그램을 아직 못 받으면 1분마다 다시 시도해요.
systemctl restart makpan || true
