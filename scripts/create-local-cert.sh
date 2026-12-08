#!/usr/bin/env bash
set -euo pipefail

server_ip="${1:-172.16.0.236}"
server_name="${2:-atlantis}"
alternate_ip="${3:-10.0.2.134}"
cert_dir=".cert"

mkdir -p "$cert_dir"

if [[ -f "$cert_dir/tomoe-local-ca.key" || -f "$cert_dir/tomoe-local-ca.crt" ]]; then
  echo "Certificate authority already exists in $cert_dir; leaving it unchanged."
else
  openssl req -x509 -newkey rsa:3072 -sha256 -nodes \
    -days 1825 \
    -subj "/CN=Tomoe Local Development CA" \
    -addext "basicConstraints=critical,CA:TRUE" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -keyout "$cert_dir/tomoe-local-ca.key" \
    -out "$cert_dir/tomoe-local-ca.crt"
fi

openssl req -newkey rsa:2048 -sha256 -nodes \
  -subj "/CN=$server_name" \
  -addext "subjectAltName=DNS:$server_name,DNS:$server_name.local,IP:$server_ip,IP:$alternate_ip,IP:127.0.0.1" \
  -keyout "$cert_dir/tomoe-server.key" \
  -out "$cert_dir/tomoe-server.csr"

printf '%s\n' \
  "basicConstraints=critical,CA:FALSE" \
  "keyUsage=critical,digitalSignature,keyEncipherment" \
  "extendedKeyUsage=serverAuth" \
  "subjectAltName=DNS:$server_name,DNS:$server_name.local,IP:$server_ip,IP:$alternate_ip,IP:127.0.0.1" \
  > "$cert_dir/tomoe-server.ext"

openssl x509 -req -sha256 \
  -days 825 \
  -in "$cert_dir/tomoe-server.csr" \
  -CA "$cert_dir/tomoe-local-ca.crt" \
  -CAkey "$cert_dir/tomoe-local-ca.key" \
  -CAcreateserial \
  -extfile "$cert_dir/tomoe-server.ext" \
  -out "$cert_dir/tomoe-server.crt"

chmod 600 "$cert_dir/tomoe-local-ca.key" "$cert_dir/tomoe-server.key"

echo
echo "Created a server certificate for:"
echo "  DNS: $server_name"
echo "  DNS: $server_name.local"
echo "  IP:  $server_ip"
echo "  IP:  $alternate_ip"
echo
echo "Install $cert_dir/tomoe-local-ca.crt in the Windows Trusted Root Certification Authorities store."
