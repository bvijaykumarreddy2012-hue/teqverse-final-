#!/usr/bin/env bash
# ==============================================================================
# TEQVERSE ERP — No-Domain Private CA & IP SAN SSL Certificate Generator
# Generates a private Root CA and an IP SAN TLS Certificate for 10.8.0.1
# ==============================================================================
set -euo pipefail

CERT_DIR="/etc/teqverse/certs"
mkdir -p "${CERT_DIR}"
cd "${CERT_DIR}"

echo "[1/4] Generating Private Root Certificate Authority (CA)..."
openssl genrsa -out teqverse-root-ca.key 4096

openssl req -x509 -new -nodes \
    -key teqverse-root-ca.key \
    -sha256 -days 3650 \
    -out teqverse-root-ca.crt \
    -subj "/C=IN/ST=Karnataka/L=Bengaluru/O=TEQVERSE Technologies/OU=Security/CN=TEQVERSE School Enclave Root CA"

echo "[2/4] Generating Server Private Key..."
openssl genrsa -out erp-server.key 2048

echo "[3/4] Creating OpenSSL IP SAN Extension Configuration..."
cat > openssl-san.cnf <<EOF
[req]
default_bits = 2048
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = req_ext

[dn]
C = IN
ST = Karnataka
L = Bengaluru
O = TEQVERSE Technologies
OU = School ERP
CN = 10.8.0.1

[req_ext]
subjectAltName = @alt_names

[alt_names]
IP.1 = 10.8.0.1
DNS.1 = erp.internal
DNS.2 = localhost
EOF

echo "[4/4] Generating Certificate Signing Request (CSR) and Signing with Root CA..."
openssl req -new -key erp-server.key -out erp-server.csr -config openssl-san.cnf

cat > san-v3.ext <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage = digitalSignature, nonRepudiation, keyEncipherment, dataEncipherment
subjectAltName = @alt_names

[alt_names]
IP.1 = 10.8.0.1
DNS.1 = erp.internal
DNS.2 = localhost
EOF

openssl x509 -req \
    -in erp-server.csr \
    -CA teqverse-root-ca.crt \
    -CAkey teqverse-root-ca.key \
    -CAcreateserial \
    -out erp-server.crt \
    -days 1825 \
    -sha256 \
    -extfile san-v3.ext

chmod 600 erp-server.key teqverse-root-ca.key
chmod 644 erp-server.crt teqverse-root-ca.crt

echo "================================================================="
echo "  CERTIFICATES GENERATED SUCCESSFULLY IN: ${CERT_DIR}"
echo "================================================================="
echo "  Root CA Certificate : ${CERT_DIR}/teqverse-root-ca.crt"
echo "  Server Certificate  : ${CERT_DIR}/erp-server.crt"
echo "  Server Private Key  : ${CERT_DIR}/erp-server.key"
echo "  SubjectAltName      : IP:10.8.0.1, DNS:erp.internal"
echo "================================================================="
echo "Notice: Copy teqverse-root-ca.crt into android/app/src/main/res/raw/teqverse_root_ca.crt"
echo "to enforce 100% strict HTTPS certificate validation inside the Android APK."
echo "================================================================="
