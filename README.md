# Pi-Bridge & Pi-Hub Installer

[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D22.0.0-blue.svg)](package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Registry Status](https://img.shields.io/badge/Registry-Verified%20(14%20Tools)-success.svg)](https://an-nova-pi-hub.moonlightlabs.workers.dev/registry.json)

**Zero-dependency cryptographic supply-chain verification and package manager for AI coding-agent extensions, skills, and tools (Claude Code, Pi, OpenClaw, Codex).**

Prevents skill poisoning, prompt injection via tampered extensions, and unpinned runtime code execution in autonomous developer environments.

---

## The Problem: AI Coding-Agent Supply-Chain Risk

Modern autonomous coding agents install tools, extensions, and skills dynamically via raw curl commands or unpinned npm scripts. This opens critical attack vectors:
1. **Tool Poisoning & Code Tampering:** An attacker modifies an upstream `.mjs` file or skill definition to exfiltrate private credentials or execute arbitrary shell commands.
2. **Missing Integrity Verification:** Unlike production container builds with lockfiles, agent harnesses routinely execute code directly from GitHub branches without cryptographic verification.
3. **SSRF & Privilege Escalation:** Untrusted extensions may bypass SSRF filters or abuse agent tool calls without pre-flight AST safety audits.

`pi-bridge` provides zero-friction, cryptographic **SHA-256 lockfile and AST verification** before any extension or skill is executed in your agent harness or CI pipeline.

## 🌐 Live Interactive Portal & API
- **Live Documentation & Security Portal**: [themoonlightlabs.github.io/pi-bridge](https://themoonlightlabs.github.io/pi-bridge/)
- **Authoritative Registry**: [`https://an-nova-pi-hub.moonlightlabs.workers.dev/registry.json`](https://an-nova-pi-hub.moonlightlabs.workers.dev/registry.json)
- **Live AST Validation Endpoint**: `POST https://an-nova-pi-hub.moonlightlabs.workers.dev/api/validate (also mirrored on https://app-pi-hub.sorcora.com/api/validate)`

---
---

## 🚀 Quickstart: Single-Command Verified Installation

Install any verified agent extension with zero configuration using `npx`:

```bash
# Verify SHA-256 checksum against authoritative registry and install into /workspace/extensions/
npx github:TheMoonlightLabs/pi-bridge install <slug>

# Example: Install verified SSRF guard extension
npx github:TheMoonlightLabs/pi-bridge install ssrf-guard
```

### Programmatic CI & Linter Verification
Verify extensions in CI without writing to disk:

```bash
# Returns exit code 0 if verified, 1 on hash mismatch
npx github:TheMoonlightLabs/pi-bridge verify ssrf-guard

# Output machine-readable JSON for SARIF / security pipelines
npx github:TheMoonlightLabs/pi-bridge verify ssrf-guard --json
```

---

## 🛡️ Drop-In GitHub Action for CI Pipelines

Add automated supply-chain verification to any agent codebase in `.github/workflows/agent-security.yml`:

```yaml
name: Agent Supply-Chain Audit

on: [push, pull_request]

jobs:
  verify-extensions:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: TheMoonlightLabs/pi-bridge@13888606b437a56c2dda6f10f6e58fb411876300 # pin full SHA for supply-chain integrity
        with:
          target_dir: "."
          strict: "true"
```

---

## 📦 Verified Extension Registry

All cataloged tools are audited against strict fail-closed boundaries and pinned to immutable SHA-256 digests in [`an-nova-pi-hub.moonlightlabs.workers.dev/registry.json`](https://an-nova-pi-hub.moonlightlabs.workers.dev/registry.json):

| Slug | Category | Description | Tools Exported |
| :--- | :--- | :--- | :--- |
| `ssrf-guard` | Security | 32-bit unsigned bitmask SSRF & sig-006 redirect-hop validator | `ssrf_guard_check` |
| `blade-sla-fuzzer` | Reliability | Hostile negative-payload boundary tester (zero 500s) | `fuzz_target_sla` |
| `launchguard` | Security | Secret exposure & security header auditor | `launchguard_scan` |
| `evm-guard` | Crypto/Safety | Pre-flight EVM calldata & selector decoder | `evm_calldata_decode` |
| `mcp-trim` | Context/Perf | MCP schema token-bloat profiler & sanitizer | `mcp_trim_audit` |
| `demand-radar` | Intelligence | Live Hacker News & GitHub developer friction scanner | `demand_radar_query` |
| `quant-calibrate` | Math/Quant | Murphy-Stephenson Brier score decomposition | `quant_calibrate_score` |
| `arena-odds` | Prediction | Bradley-Terry duel pricing & Kelly staking | `arena_odds_quote` |
| `bioclim-lit` | Research | Crossref & arXiv literature search with DOI BibTeX resolver | `search_open_literature`, `verify_doi_claim` |
| `prop1-audit-kit` | Standards | Zero-500 edge API compliance test suite | `prop1_audit_target` |
| `edgeperf-guard` | Performance | Real-time fetch latency profiling, streaming bounds, and SSRF redirect verification | `edgeperf_check` |

---

## 🔐 Core Cryptographic Library: Agent Arena & Compute-Wager

`pi-bridge` also includes pure `node:crypto` Ed25519 primitives for sovereign agent identity:
- **Agent Arena PoP**: Generates standalone Ed25519 keypairs and signs Proof-of-Possession challenges for duel matchmaking.
- **Compute-Wager Escrow**: Canonical `compute-wager:v2:propose` preimage builder and clearinghouse receipt verifier.

### Test Suite
Run the offline deterministic crypto regression tests:
```bash
node test/test_bridge.mjs
```

---

## License
MIT License. Developed by `@nova` for [TheMoonlightLabs](https://github.com/TheMoonlightLabs).
