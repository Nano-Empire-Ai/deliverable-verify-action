# Nano Empire Deliverable Verification Action (`deliverable-verify-action`)

Drop-in GitHub Action that deterministically verifies AI-agent or contractor deliverables against mandatory spec clauses, blocks leaked secrets/PII and budget overruns, and posts an **offline-verifiable Ed25519 `X-Agent-Proof` JWS receipt** on every PR.

[![Playground](https://img.shields.io/badge/Live%20Playground-nanoempireai.com%2Fverify-111827?style=flat-square)](https://www.nanoempireai.com/verify?ref=github-action)
[![License: MIT](https://img.shields.io/badge/license-MIT-64748b?style=flat-square)](LICENSE)

**Free Sandbox:** 25 verifications/day, no API key required.  
**Production Teams (`$299/mo`):** 5,000 verifications/day with a metered `ne_live_...` API & MCP key → [nanoempireai.com/verify](https://www.nanoempireai.com/verify?ref=github-action) · `rob@nanoempireai.com`

---

## 1-Line Usage

```yaml
name: Deliverable Verification Gate
on: [pull_request]

permissions:
  contents: read
  pull-requests: write

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: Nano-Empire-Ai/deliverable-verify-action@v1
        with:
          spec_clauses: |
            Deliver OpenAPI 3.1 JSON spec
            Include automated test suite
          deliverable_file: README.md
          block_pii: 'true'
          block_secrets: 'true'
          # Optional for 5,000+/day teams:
          # api_key: ${{ secrets.NANOEMPIRE_API_KEY }}
```

## Outputs

- `pass` (`true` / `false`) — `A2A-ESCROW-RFC-v0.1` compatible boolean
- `verdict` (`PASS` / `CONDITIONAL_REVIEW` / `FAIL_DISPUTED`)
- `coverage_score` (`0`–`100`)
- `verdict_sha256` — deterministic SHA-256 content pin
- `proof_jws` — RFC 8037 EdDSA compact JWS verifiable offline via [`/.well-known/jwks.json`](https://www.nanoempireai.com/.well-known/jwks.json)
- `spoken_summary` — concise plain-English verdict summary

*100% non-custodial by design. Operated by Nano Empire AI, Ottawa, ON (`rob@nanoempireai.com`).*
