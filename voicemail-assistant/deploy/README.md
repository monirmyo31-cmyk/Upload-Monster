# Running it 24/7 on a free cloud server

Target: an Oracle Cloud **Always Free** VM (US Midwest / Chicago home region), Ubuntu 24.04.
It costs nothing, stays on, keeps its disk, and has a public address included.

1. Create the VM (shape `VM.Standard.E2.1.Micro` or `VM.Standard.A1.Flex`, Ubuntu 24.04),
   and in its subnet's security list allow inbound TCP 80 and 443 from anywhere.
2. On the VM, as root:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/monirmyo31-cmyk/Upload-Monster/<branch>/voicemail-assistant/deploy/setup.sh | sudo BRANCH=<branch> bash
   ```
   It prints the HTTPS address (`<ip-with-dashes>.sslip.io`, no domain needed).
3. Fill in the keys in `/etc/voicemail-assistant.env`, then `sudo systemctl restart voicemail-assistant`.
4. Copy the existing `data/` folder (customers, calls, keys) into `/var/lib/voicemail-assistant/`
   and `sudo chown -R voicemail:voicemail /var/lib/voicemail-assistant`.
5. In Twilio, set the number's "A call comes in" webhook to `POST https://<host>/voice/incoming`.

Updates: `sudo /opt/upload-monster/voicemail-assistant/deploy/update.sh`.
Logs: `journalctl -u voicemail-assistant -f`.

Oracle may reclaim Always Free VMs that stay idle for 7 days (CPU, network and memory all under 20%).
Upgrading the account to Pay As You Go is reported to stop that, and Always Free resources stay free.
