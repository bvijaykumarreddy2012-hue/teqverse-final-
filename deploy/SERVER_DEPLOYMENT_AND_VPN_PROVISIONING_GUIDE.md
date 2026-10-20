# TEQVERSE School Management ERP
## Production Cloud Server Deployment, WireGuard VPN & No-Domain Provisioning Guide

---

### 1. Architectural Overview

```
                      +-------------------------------------------------+
                      |                 Cloud Linux VPS                 |
                      |          (Static Public IP: e.g. 203.0.113.10)  |
                      |                                                 |
                      |   +-----------------------------------------+   |
                      |   |    WireGuard Kernel Interface (wg0)     |   |
                      |   |     Listens on UDP 51820 (Public)       |   |
                      |   |          Private Subnet: 10.8.0.0/24    |   |
                      |   +-------------------+---------------------+   |
                      |                       |                         |
                      |   +-------------------v---------------------+   |
                      |   |  Nginx Reverse Proxy (10.8.0.1:443 SSL) |   |
                      |   |  IP SAN Cert: 10.8.0.1 (No-Domain)      |   |
                      |   +-------------------+---------------------+   |
                      |                       |                         |
                      |   +-------------------v---------------------+   |
                      |   |  Authoritative Node.js / Express API    |   |
                      |   |  Listens on 127.0.0.1:3000 (Internal)   |   |
                      |   +-------------------+---------------------+   |
                      |                       |                         |
                      |   +-------------------v---------------------+   |
                      |   |  Authoritative PostgreSQL Database      |   |
                      |   |  Listens on 127.0.0.1:5432 (Internal)   |   |
                      |   +-----------------------------------------+   |
                      +-------------------------------------------------+
                                      ^                      ^
                                      |                      |
                    (WireGuard Tunnel UDP 51820)             | (HTTPS / VPN)
                                      |                      |
                 +--------------------+----+    +------------+-------------+
                 |    Android APK Client   |    |    Windows Desktop EXE   |
                 |  - Integrated WireGuard |    |  - Durable Offline Store |
                 |  - Private IP: 10.8.0.x |    |  - Auto-Sync Engine      |
                 |  - Real-Time SSE Sync   |    |  - Thermal Print / Hall  |
                 |  - Secure Device Key    |    +--------------------------+
                 +-------------------------+
```

---

### 2. No-Domain Deployment Strategy

#### Why this works without purchasing a domain:
1. **Public Endpoint**: WireGuard establishes an encrypted tunnel directly via `VPS_PUBLIC_IP:51820` (UDP).
2. **Private Network (10.8.0.0/24)**: Once connected, the Android APK and Windows clients speak directly to `10.8.0.1` inside the encrypted enclave.
3. **Strict HTTPS Certificate Validation**:
   - The server creates a Private Certificate Authority (`teqverse-root-ca.crt`).
   - The server certificate specifies **Subject Alternative Name (SAN)**: `IP:10.8.0.1` and `DNS:erp.internal`.
   - The Android APK embeds `teqverse-root-ca.crt` inside its network security configuration (`res/raw/teqverse_root_ca.crt`), ensuring that Android's TLS engine strictly validates the certificate without disabling security or using cleartext HTTP!

---

### 3. Step-by-Step Server Setup (Ubuntu / Debian VPS)

#### Step 1: Run Automated WireGuard Provisioning
On your Ubuntu 22.04 / 24.04 VPS:
```bash
sudo bash deploy/wireguard-server-setup.sh
```
This script:
- Installs WireGuard and enables kernel packet forwarding (`net.ipv4.ip_forward=1`).
- Generates the server X25519 keypair in `/etc/wireguard/`.
- Configures `wg0` on `10.8.0.1/24` with NAT masquerading on your primary interface.
- Configures UFW firewall so **ONLY** UDP 51820 and SSH (22) are open publicly.

#### Step 2: Generate Private Root CA and IP SAN TLS Certificates
```bash
sudo bash deploy/generate-private-ca-certs.sh
```
This creates:
- `/etc/teqverse/certs/teqverse-root-ca.crt` (Root CA)
- `/etc/teqverse/certs/erp-server.crt` (Server Certificate for IP 10.8.0.1)
- `/etc/teqverse/certs/erp-server.key` (Server Private Key)

#### Step 3: Install & Start Nginx Reverse Proxy
```bash
sudo cp deploy/nginx-vpn-internal.conf /etc/nginx/sites-available/teqverse-vpn.conf
sudo ln -s /etc/nginx/sites-available/teqverse-vpn.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### Step 4: Configure Node.js Backend `.env`
Update `.env` on your VPS:
```env
PORT=3000
NODE_ENV=production
DATABASE_URL=postgres://teqverse_user:YOUR_STRONG_PASSWORD@127.0.0.1:5432/teqverse_school_erp
JWT_SECRET=YOUR_SECURE_RANDOM_JWT_SECRET_STRING_2026
WIREGUARD_ENDPOINT=203.0.113.10:51820
WIREGUARD_SERVER_PUBKEY=YOUR_SERVER_PUBLIC_KEY_BASE64=
WIREGUARD_DNS=10.8.0.1
PRIVATE_API_URL=https://10.8.0.1:3000
```

Start the server using PM2 or systemd:
```bash
npm run build
pm2 start server.ts --name "teqverse-erp" --interpreter tsx
```

---

### 4. Device Enrollment & Security

1. **Hardware-Bound Curve25519 Keypair**:
   - The Android APK generates a unique Curve25519 keypair stored in protected Android Keystore / SharedPreferences.
   - No shared private keys are hardcoded in the APK.

2. **Automated Enclave Enrollment**:
   - When a user signs in, the APK calls `POST /api/v1/vpn/enroll`.
   - The server validates the user's role and assigns an unused IP (e.g. `10.8.0.5`).
   - The server registers the peer in its registry and returns the connection parameters.

3. **Android System Consent (VpnService.prepare)**:
   - When connecting, Android displays the standard system VPN prompt (`"TEQVERSE School ERP wants to set up a VPN connection"`).
   - Once approved, the foreground service establishes `wg0` with a persistent notification.

4. **Revocation**:
   - Super Admins can view all enrolled devices via `GET /api/v1/vpn/devices` and revoke any lost or decommissioned device via `POST /api/v1/vpn/revoke`.
   - Revoked devices are barred from future API requests and VPN handshakes.

---

### 5. Multi-Client Synchronization & RBAC

| Access Method | Persistence / Offline Mode | VPN Requirement | Primary Use Cases |
|---|---|---|---|
| **Android APK** | Online-First (with durable retry) | Integrated WireGuard Tunnel | Teachers, attendance roll-calls, bus drivers, mobile cashiers |
| **Windows Desktop EXE** | Full offline local database & outbox queue | Direct IP / VPN if remote | Main office, student admission, batch ID cards, fee billing |
| **Web Browser ERP** | Online via HTTPS | Direct IP / VPN | Administration on Mac, Linux, Chromebooks |

#### Role-Based Access Control (RBAC):
- **Super Admin**: Universal control, tenant management, VPN device administration.
- **School Admin / Principal**: School operations, academic approvals, attendance reports.
- **Cashier**: Fee collections, receipt issuance (financial ledger is append-only and immutable).
- **Teacher**: Class attendance roll calls, marks entry, timetable inspection.
- **Staff**: Department tasks, biometric punch records.
- **Student & Parent**: Strictly filtered read-only access to their own academic & fee records.
