#!/usr/bin/env bash
# ==============================================================================
# TEQVERSE School Management ERP — Automated WireGuard VPS Server Setup Script
# Architecture: Single Cloud VPS, No-Domain Private Enclave (10.8.0.0/24)
# ==============================================================================
set -euo pipefail

echo "================================================================="
echo "  TEQVERSE ERP — WireGuard Server Enclave Provisioning"
echo "  Target: Ubuntu 22.04 / 24.04 LTS or Debian 11 / 12"
echo "================================================================="

# Check Root
if [[ $EUID -ne 0 ]]; then
   echo "[ERROR] This script must be run as root (sudo)." 
   exit 1
fi

# Detect Public IP and Primary Network Interface
PRIMARY_IFACE=$(ip route get 8.8.8.8 | awk -- '{printf $5}')
SERVER_PUBLIC_IP=$(curl -s -4 ifconfig.me || curl -s -4 icanhazip.com || echo "YOUR_VPS_PUBLIC_IP")

echo "[+] Primary Network Interface : ${PRIMARY_IFACE}"
echo "[+] Detected VPS Public IP    : ${SERVER_PUBLIC_IP}"

# 1. Update Packages & Install WireGuard
echo "[+] Installing WireGuard and Security Utilities..."
apt-get update -y
apt-get install -y wireguard wireguard-tools iptables ufw curl openssl

# 2. Enable Kernel IPv4 Packet Forwarding
echo "[+] Enabling IPv4 Packet Forwarding in sysctl..."
sed -i 's/#net.ipv4.ip_forward=1/net.ipv4.ip_forward=1/' /etc/sysctl.conf
if ! grep -q "net.ipv4.ip_forward=1" /etc/sysctl.conf; then
    echo "net.ipv4.ip_forward=1" >> /etc/sysctl.conf
fi
sysctl -p /etc/sysctl.conf

# 3. Generate WireGuard Server Cryptographic Keys
echo "[+] Generating WireGuard X25519 Server Keypair..."
mkdir -p /etc/wireguard
chmod 700 /etc/wireguard
cd /etc/wireguard

if [[ ! -f "server_private.key" ]]; then
    wg genkey | tee server_private.key | wg pubkey > server_public.key
    chmod 600 server_private.key
fi

SERVER_PRIVKEY=$(cat server_private.key)
SERVER_PUBKEY=$(cat server_public.key)

# 4. Create WireGuard Server Configuration (/etc/wireguard/wg0.conf)
echo "[+] Writing WireGuard Configuration to /etc/wireguard/wg0.conf..."
cat > /etc/wireguard/wg0.conf <<EOF
[Interface]
Address = 10.8.0.1/24
ListenPort = 51820
PrivateKey = ${SERVER_PRIVKEY}

# Firewall NAT rules: Route traffic between VPN subnet and VPS interface
PostUp = iptables -A FORWARD -i wg0 -j ACCEPT; iptables -A FORWARD -o wg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o ${PRIMARY_IFACE} -j MASQUERADE
PostDown = iptables -D FORWARD -i wg0 -j ACCEPT; iptables -D FORWARD -o wg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o ${PRIMARY_IFACE} -j MASQUERADE

# ==============================================================================
# Dynamic Peers: Enrolled via TEQVERSE ERP API (POST /api/v1/vpn/enroll)
# Devices are assigned static IP addresses from 10.8.0.2 to 10.8.0.254
# ==============================================================================
EOF

chmod 600 /etc/wireguard/wg0.conf

# 5. Start and Enable WireGuard Service
echo "[+] Starting wg-quick@wg0 systemd service..."
systemctl enable wg-quick@wg0
systemctl restart wg-quick@wg0

# 6. Configure UFW Firewall (Zero Public Database or API Ports)
echo "[+] Hardening Firewall Rules..."
ufw default deny incoming
ufw default allow outgoing

# Allow SSH (Ensure admin does not get locked out)
ufw allow 22/tcp

# Allow WireGuard VPN Handshakes ONLY on UDP 51820
ufw allow 51820/udp

# Allow ERP API access ONLY through the private VPN interface (wg0)
ufw allow in on wg0 to any port 3000 proto tcp
ufw allow in on wg0 to any port 443 proto tcp

# PostgreSQL port 5432 remains completely closed to public
ufw --force enable

echo "================================================================="
echo "  WIREGUARD SERVER PROVISIONING COMPLETE!"
echo "================================================================="
echo "  VPN Server Endpoint   : ${SERVER_PUBLIC_IP}:51820"
echo "  VPN Server Public Key : ${SERVER_PUBKEY}"
echo "  Private Enclave IP    : 10.8.0.1"
echo "  Private Subnet Range  : 10.8.0.0/24"
echo "================================================================="
echo "Update your .env file with:"
echo "WIREGUARD_ENDPOINT=${SERVER_PUBLIC_IP}:51820"
echo "WIREGUARD_SERVER_PUBKEY=${SERVER_PUBKEY}"
echo "PRIVATE_API_URL=https://10.8.0.1:3000"
echo "================================================================="
