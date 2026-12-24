#!/usr/bin/env node
import { appendFileSync, readFileSync } from 'node:fs';

function setOutput(name, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (!outFile) return;
  const safe = String(value ?? '').replace(/\r?\n/g, ' ');
  appendFileSync(outFile, `${name}=${safe}\n`, 'utf8');
}

function loadSpecClauses() {
  const raw = process.env.INPUT_SPEC_FILE
    ? readFileSync(process.env.INPUT_SPEC_FILE, 'utf8')
    : process.env.INPUT_SPEC_CLAUSES || '';
  return raw
    .split(/\r?\n/)
    .map((s) => s.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean);
}

function loadDeliverableText() {
  if (process.env.INPUT_DELIVERABLE_FILE) {
    return readFileSync(process.env.INPUT_DELIVERABLE_FILE, 'utf8');
  }
  return process.env.INPUT_DELIVERABLE_TEXT || '';
}

async function postPrComment(body) {
  const token = process.env.GITHUB_TOKEN;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !eventPath || !repo) return;
  try {
    const ev = JSON.parse(readFileSync(eventPath, 'utf8'));
    const prNumber = ev.pull_request?.number || ev.issue?.number;
    if (!prNumber) return;
    await fetch(`https://api.github.com/repos/${repo}/issues/${prNumber}/comments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'NanoEmpire-Deliverable-Verify-Action/1.0',
      },
      body: JSON.stringify({ body }),
    });
  } catch (err) {
    console.warn('PR comment skipped:', err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  const specClauses = loadSpecClauses();
  const deliverableText = loadDeliverableText();
  if (specClauses.length === 0) {
    console.error('ERROR: Provide non-empty spec_clauses or spec_file.');
    process.exit(1);
  }
  if (!deliverableText.trim()) {
    console.error('ERROR: Provide non-empty deliverable_file or deliverable_text.');
    process.exit(1);
  }

  const policyChecks = {
    block_pii: process.env.INPUT_BLOCK_PII !== 'false',
    block_secrets: process.env.INPUT_BLOCK_SECRETS !== 'false',
  };
  if (process.env.INPUT_MAX_BUDGET_USD) policyChecks.max_budget_usd = Number(process.env.INPUT_MAX_BUDGET_USD);
  if (process.env.INPUT_QUOTED_AMOUNT_USD) policyChecks.quoted_amount_usd = Number(process.env.INPUT_QUOTED_AMOUNT_USD);

  const payload = {
    spec_clauses: specClauses,
    deliverable_text: deliverableText,
    policy_checks: policyChecks,
    ...(process.env.INPUT_ESCROW_ID ? { escrow_id: process.env.INPUT_ESCROW_ID } : {}),
  };

  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'NanoEmpire-Deliverable-Verify-Action/1.0',
  };
  if (process.env.INPUT_API_KEY) {
    headers['X-API-Key'] = process.env.INPUT_API_KEY.trim();
  }

  const endpoint = process.env.INPUT_ENDPOINT || 'https://www.nanoempireai.com/api/verify-deliverable';
  const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(payload) });
  const data = await res.json();

  if (!res.ok) {
    console.error(`Deliverable Gate returned HTTP ${res.status}:`, JSON.stringify(data));
    process.exit(1);
  }

  const proofJws = res.headers.get('x-agent-proof') || data.proof_jws || '';
  const tier = res.headers.get('x-metered-tier') || data.metered?.tier || 'sandbox';
  const remaining = res.headers.get('x-ratelimit-remaining') ?? '';
  const verdictSha = data.content_pins?.verdict_sha256 || '';

  setOutput('pass', String(Boolean(data.pass)));
  setOutput('verdict', data.verdict || '');
  setOutput('coverage_score', String(data.coverage_score ?? 0));
  setOutput('verdict_sha256', verdictSha);
  setOutput('proof_jws', proofJws);
  setOutput('spoken_summary', data.spoken_summary || '');

  console.log(`Verdict: ${data.verdict} (pass=${data.pass}, coverage=${data.coverage_score}%, tier=${tier}, remaining=${remaining})`);
  console.log(`Summary: ${data.spoken_summary}`);
  console.log(`Verdict SHA-256: ${verdictSha}`);

  if (process.env.INPUT_COMMENT_ON_PR !== 'false') {
    const badge = data.pass ? 'PASS' : 'FAIL';
    const reasonsMd =
      Array.isArray(data.reasons) && data.reasons.length > 0
        ? `\n**Findings:**\n${data.reasons.map((r) => `- ${r}`).join('\n')}\n`
        : '';
    const upgradeLine =
      tier === 'sandbox'
        ? `\n*Running on free metered sandbox (${remaining} calls remaining today). Need 5,000+ verifications/day? [Get a metered \`ne_live_\` API/MCP key ($299/mo)](https://www.nanoempireai.com/verify?ref=github-action).*`
        : `\n*Metered Tier: \`${tier}\` · Verified offline via [\`/.well-known/jwks.json\`](https://www.nanoempireai.com/.well-known/jwks.json).*`;

    const md = [
      `### Nano Empire Deliverable Verification Gate — \`${badge}\` (${data.coverage_score}% clause coverage)`,
      '',
      `> ${data.spoken_summary}`,
      reasonsMd,
      `- **Verdict SHA-256:** \`${verdictSha}\``,
      `- **Ed25519 Key ID:** \`${data.attestation?.kid || 'pinned'}\` ([JWKS](https://www.nanoempireai.com/.well-known/jwks.json))`,
      `- **Proof (\`X-Agent-Proof\`):** \`${proofJws.slice(0, 48)}...\``,
      upgradeLine,
    ].join('\n');
    await postPrComment(md);
  }

  if (process.env.INPUT_FAIL_ON_REJECT !== 'false' && !data.pass) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
