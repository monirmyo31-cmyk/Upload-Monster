#!/usr/bin/env bash
# Creates the Always Free server in Oracle Cloud. Run in Oracle Cloud Shell
# (it is already signed in):
#   curl -fsSL https://raw.githubusercontent.com/monirmyo31-cmyk/Upload-Monster/<branch>/voicemail-assistant/deploy/oracle-create.sh | BRANCH=<branch> bash
# Uses only Always Free resources: one network, one VM (Ampere A1 1 OCPU / 6 GB,
# or the AMD micro if A1 has no capacity), a 50 GB boot disk.
set -euo pipefail
BRANCH="${BRANCH:-main}"
C="${OCI_TENANCY:?run this in Oracle Cloud Shell}"
NAME=voicemail-assistant
q() { "$@" --raw-output 2>/dev/null || true; }

echo "== network"
VCN="$(q oci network vcn list -c "$C" --display-name va-vcn --query 'data[0].id')"
if [ -z "$VCN" ]; then
  VCN="$(oci network vcn create -c "$C" --cidr-blocks '["10.0.0.0/16"]' --display-name va-vcn --dns-label vavcn --wait-for-state AVAILABLE --query data.id --raw-output)"
fi
IGW="$(q oci network internet-gateway list -c "$C" --vcn-id "$VCN" --query 'data[0].id')"
if [ -z "$IGW" ]; then
  IGW="$(oci network internet-gateway create -c "$C" --vcn-id "$VCN" --is-enabled true --display-name va-igw --wait-for-state AVAILABLE --query data.id --raw-output)"
fi
RT="$(oci network vcn get --vcn-id "$VCN" --query 'data."default-route-table-id"' --raw-output)"
SL="$(oci network vcn get --vcn-id "$VCN" --query 'data."default-security-list-id"' --raw-output)"
oci network route-table update --rt-id "$RT" --force \
  --route-rules "[{\"destination\":\"0.0.0.0/0\",\"destinationType\":\"CIDR_BLOCK\",\"networkEntityId\":\"$IGW\"}]" >/dev/null
port() { echo "{\"source\":\"0.0.0.0/0\",\"protocol\":\"6\",\"tcpOptions\":{\"destinationPortRange\":{\"min\":$1,\"max\":$1}}}"; }
oci network security-list update --security-list-id "$SL" --force \
  --ingress-security-rules "[$(port 22),$(port 80),$(port 443),{\"source\":\"0.0.0.0/0\",\"protocol\":\"1\",\"icmpOptions\":{\"type\":3,\"code\":4}}]" \
  --egress-security-rules '[{"destination":"0.0.0.0/0","protocol":"all"}]' >/dev/null
SUB="$(q oci network subnet list -c "$C" --vcn-id "$VCN" --display-name va-subnet --query 'data[0].id')"
if [ -z "$SUB" ]; then
  SUB="$(oci network subnet create -c "$C" --vcn-id "$VCN" --cidr-block 10.0.0.0/24 --display-name va-subnet --dns-label vasub --wait-for-state AVAILABLE --query data.id --raw-output)"
fi

echo "== ssh key (stays in Cloud Shell)"
[ -f ~/.ssh/id_rsa ] || ssh-keygen -t rsa -b 3072 -N "" -f ~/.ssh/id_rsa -q   # Cloud Shell is in FIPS mode: no ed25519

cat > /tmp/va-cloud-init.sh <<CI
#!/bin/bash
curl -fsSL https://raw.githubusercontent.com/monirmyo31-cmyk/Upload-Monster/$BRANCH/voicemail-assistant/deploy/setup.sh | BRANCH=$BRANCH bash > /var/log/voicemail-setup.log 2>&1
CI

echo "== server"
INST="$(q oci compute instance list -c "$C" --display-name "$NAME" --lifecycle-state RUNNING --query 'data[0].id')"
if [ -z "$INST" ]; then
  for AD in $(oci iam availability-domain list -c "$C" --query 'data[].name' --raw-output | tr -d '[]",'); do
    for SHAPE in VM.Standard.A1.Flex VM.Standard.E2.1.Micro; do
      IMG="$(q oci compute image list -c "$C" --operating-system "Canonical Ubuntu" --operating-system-version "24.04" --shape "$SHAPE" --sort-by TIMECREATED --sort-order DESC --query 'data[0].id')"
      [ -n "$IMG" ] || continue
      EXTRA=(); [ "$SHAPE" = VM.Standard.A1.Flex ] && EXTRA=(--shape-config '{"ocpus":1,"memoryInGBs":6}')
      echo "trying $SHAPE in $AD"
      if INST="$(oci --no-retry compute instance launch -c "$C" --availability-domain "$AD" --shape "$SHAPE" "${EXTRA[@]}" \
          --image-id "$IMG" --subnet-id "$SUB" --assign-public-ip true --display-name "$NAME" \
          --boot-volume-size-in-gbs 50 --ssh-authorized-keys-file ~/.ssh/id_rsa.pub \
          --user-data-file /tmp/va-cloud-init.sh --wait-for-state RUNNING --query data.id --raw-output 2>/tmp/va-launch.err)"; then
        break 2
      fi
      INST=""; grep -o '"message": "[^"]*"' /tmp/va-launch.err | head -1 || true
      sleep 20   # avoid "too many requests"
    done
  done
fi
[ -n "$INST" ] || { echo "No free capacity right now. Try again later."; exit 1; }
IP="$(oci compute instance list-vnics --instance-id "$INST" --query 'data[0]."public-ip"' --raw-output)"
echo
echo "Server is running: $IP"
echo "Setup takes ~5 minutes. Watch it: ssh ubuntu@$IP tail -f /var/log/voicemail-setup.log"
echo "App: https://$(echo "$IP" | tr . -).sslip.io/app/"
