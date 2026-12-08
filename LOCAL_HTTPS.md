# Local HTTPS setup

The browser audio proof is served from the Ubuntu host. HTTPS is required for the later Web MIDI milestone and is enabled during M0 so the deployment path is tested early.

## Certificate generation

The current certificate covers `atlantis`, `atlantis.local`, the client-facing address `172.16.0.236`, the secondary address `10.0.2.134`, and `127.0.0.1`.

If the Ubuntu host's client-facing address changes, regenerate the leaf certificate with:

```sh
npm run cert:create -- NEW_CLIENT_IP atlantis OPTIONAL_SECOND_IP
```

The script preserves the existing local certificate authority, so the Windows trust setup does not need to be repeated.

## One-time Windows 11 trust setup

Copy `.cert/tomoe-local-ca.crt` to the Windows client. Do **not** copy either `.key` file.

1. Double-click `tomoe-local-ca.crt` and choose **Install Certificate**.
2. Choose **Local Machine** if permitted, otherwise **Current User**.
3. Select **Place all certificates in the following store**.
4. Choose **Trusted Root Certification Authorities** and finish the import.
5. Restart Chrome.

The development URL is `https://172.16.0.236:5173/`. The production-preview URL is `https://172.16.0.236:4173/`.

Remove the Tomoe Local Development CA from the Windows certificate store if this development environment is retired or the CA private key is ever exposed.
