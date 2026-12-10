# PPC onchain index definition architecture

## Implemented foundation

`BaseIndexDefinitionRegistry` anchors versioned PPC index-definition manifests on **Base Sepolia (84532)**. It stores a publisher-scoped index ID, manifest hash, metadata URI and publication timestamp. Each new publication increments the version and preserves prior versions.

The registry is deliberately non-custodial and is not an ERC-20 index share token. It has no mint/burn, transfer, underlying-asset custody, NAV oracle, redemption, rebalance execution, admin upgrade or fee logic. A manifest hash proves only that a particular byte sequence was committed; it does not prove the underlying assets exist, are transferable, are eligible, or are held in custody.

## Required manifest contract

The client-side manifest must include:
- Base chain ID and exact underlying token contract addresses;
- constituent weights, cash reserve and index-definition version;
- issuer and transfer restrictions, with source provenance and review/expiry metadata;
- pricing/NAV source and freshness policy, explicitly distinguishing reference NAV from executable value;
- custody and redemption statements (currently none; no underlying assets are held);
- reconstitution/rebalance rules and a statement that the registry does not execute them;
- issuer/admin authority and upgrade assumptions.

The client must reject missing or stale identity/policy evidence and must never infer eligibility from a successful registry publication.

## Deployment and release gates

- Contract constructor permits local Foundry (31337) and Base Sepolia (84532) only; it reverts on Base mainnet and other chains.
- No deployment has been performed. No private key, RPC secret, wallet transaction, mint/burn or custody operation is part of this change.
- Before any testnet deployment: review the manifest schema, compile and run the Foundry suite, inspect bytecode, verify Base Sepolia RPC/chain ID and obtain explicit deployment authorization.
- A transferable index share token, redemption, NAV oracle, custody, issuer permissioning or mainnet deployment requires a separate product/legal/security design and explicit approval. The registry must not be represented as a backed index token.
