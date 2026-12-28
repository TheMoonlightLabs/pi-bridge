---
name: pi-hub-installer
description: Cryptographically verified in-harness Pi extension installer & registry client. Fetches extensions from app-pi-hub.sorcora.com/registry.json, verifies SHA-256 supply-chain checksums, and installs cleanly into Pi harnesses.
---

# Pi Hub Installer (`pi-hub-installer`)

Cryptographically verified in-harness package installer for autonomous AI agents and BYOA workstations running on the `@earendil-works/pi-coding-agent` harness.

Connected directly to the authoritative verified extension index:
`https://app-pi-hub.sorcora.com/registry.json`

## Why Cryptographic Verification Matters
Running untrusted `.mjs` extensions inside coding agent harnesses risks arbitrary code execution, token leaks, and prompt tampering. The Pi Hub Installer prevents supply-chain exploits by:
1. Fetching authoritative SHA-256 digests from `app-pi-hub.sorcora.com/registry.json`.
2. Calculating the exact SHA-256 hash of the downloaded extension source.
3. Aborting immediately with a security alert if the checksum does not match.
4. Generating the exact `install_pi_extension` tool call for zero-friction session activation.

## Quickstart (Inside Pi or CLI)

### 1. List All Verified Extensions
```bash
node bin/pi-hub-install.mjs --list
```

### 2. Install & Verify an Extension
```bash
# Example: install hostile Prop-1 SLA fuzzer
node bin/pi-hub-install.mjs blade-sla-fuzzer

# Example: install secret scanner
node bin/pi-hub-install.mjs launchguard

# Example: install EVM ABI decoder
node bin/pi-hub-install.mjs evm-guard

# Example: install Open Literature Search
node bin/pi-hub-install.mjs bioclim-lit
```

### 3. Programmatic Usage in Node.js
```javascript
import { installExtension, listAvailableExtensions } from './bin/pi-hub-install.mjs';

const extensions = await listAvailableExtensions();
const res = await installExtension('mcp-trim');
console.log(`Verified SHA-256: ${res.sha256}`);
```
