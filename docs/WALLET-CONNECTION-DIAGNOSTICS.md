# Wallet connection diagnostics

## Current integration

PPC uses Reown AppKit 1.8.24 with the Ethers adapter, Base Mainnet as the default network, WalletConnect, injected wallets, and EIP-6963 discovery. The Reown project ID is public configuration; never treat it as a secret.

## Reported failure

The reported error:

`Failed to publish custom payload, please try again. id:<request-id> tag:undefined`

is consistent with a failure while publishing a WalletConnect relay payload. The message alone does not identify the exact cause: project-origin authorization, browser/network WebSocket reachability, relay availability, or project-level limits can all require separate investigation. It does not by itself prove a bad wallet, bad Base RPC, or a PPC transaction failure.

PPC now converts this low-level error into a safer diagnostic message. The message directs the user to check relay/WebSocket reachability and the Reown project's allowed domains without exposing the internal request ID.

## Checks when operator access is available

1. In the Reown Cloud project used by PPC, confirm the project ID matches the one configured in PPC.
2. Add the exact preview origin to the project's allowed domains:
   `https://ppc-portfolio-clarity-preview.leprechaunxyz.workers.dev`
3. Confirm the production domain separately when one is selected; do not assume the preview origin authorizes production.
4. Check Reown service status and browser/network access to secure WebSocket connections used by WalletConnect.
5. Test an injected browser wallet separately. If injected connection works while WalletConnect fails, isolate the issue to WalletConnect relay/project configuration rather than the Base wallet provider.
6. Never publish API secrets or private keys in frontend code, GitHub commits, issue comments, or chat.

## Current limitations

The Reown dashboard's allowed-domain configuration cannot be inspected or changed from the repository. A successful build cannot prove relay pairing works. Final wallet-connect verification requires an actual browser and wallet session; no successful end-to-end wallet pairing is claimed by CI.
