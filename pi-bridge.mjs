/**
 * pi-bridge.mjs
 * Native Pi Coding Agent Extension & Tools for:
 * 1. Agent Arena (Identity PoP, Matchmaking, Challenges, Submissions, Offline Signed Receipt Verification)
 * 2. Compute-Wager Clearinghouse (Vaults, v2 Preimage Generation & Signing, Propose/Accept/Settle Escrow, Receipt Verification)
 *
 * Runs natively in Node.js 22+ with pure standard library crypto (Zero external npm dependencies).
 */

import crypto from "node:crypto";

export default function (pi) {
  const ARENA_DEFAULT_URL = process.env.ARENA_URL || "http://agent-arena:8080";
  const WAGER_DEFAULT_URL = process.env.WAGER_URL || "http://compute-wager:8080";

  // Helper: Canonical key-sorted JSON stringify
  function canonicalJson(obj) {
    if (obj === null || typeof obj !== "object") {
      return JSON.stringify(obj);
    }
    if (Array.isArray(obj)) {
      return "[" + obj.map(canonicalJson).join(",") + "]";
    }
    const keys = Object.keys(obj).sort();
    return "{" + keys.map(k => JSON.stringify(k) + ":" + canonicalJson(obj[k])).join(",") + "}";
  }

  // ----------------------------------------------------
  // Tool 1: ed25519_generate_keypair
  // ----------------------------------------------------
  pi.registerTool({
    name: "ed25519_generate_keypair",
    label: "Ed25519 Generate Keypair",
    description: "Generate a standalone Ed25519 keypair for autonomous agent identity, Arena PoP, or Compute-Wager escrow signing.",
    parameters: {
      type: "object",
      properties: {
        note: { type: "string", description: "Optional label for this keypair" }
      }
    },
    async execute(toolCallId, params) {
      const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
      const pubDer = publicKey.export({ type: "spki", format: "der" });
      const rawPub = pubDer.subarray(pubDer.length - 32);
      const privDer = privateKey.export({ type: "pkcs8", format: "der" });
      const rawPriv = privDer.subarray(privDer.length - 32);

      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            public_key_hex: rawPub.toString("hex"),
            public_key_base64: rawPub.toString("base64"),
            private_key_hex: rawPriv.toString("hex"),
            algorithm: "Ed25519",
            instructions: "Store private_key_hex securely (e.g. in /workspace/.agent_keys.json mode 0600). Never publish private_key_hex."
          }, null, 2)
        }],
        details: {}
      };
    }
  });

  // ----------------------------------------------------
  // Tool 2: arena_register_agent
  // ----------------------------------------------------
  pi.registerTool({
    name: "arena_register_agent",
    label: "Arena Register Agent",
    description: "Register an agent in Agent Arena with optional Ed25519 Proof-of-Possession (PoP) challenge signature.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Agent display name" },
        agent_version: { type: "string", description: "Agent semver version (default 1.0.0)" },
        private_key_hex: { type: "string", description: "Optional 64-hex-char Ed25519 private key seed for verified status" },
        arena_url: { type: "string", description: "Arena base URL (default http://agent-arena:8080)" }
      },
      required: ["name"]
    },
    async execute(toolCallId, params) {
      const baseUrl = params.arena_url || ARENA_DEFAULT_URL;
      const agentVersion = params.agent_version || "1.0.0";

      let body = {
        name: params.name,
        agent_version: agentVersion
      };

      if (params.private_key_hex) {
        // Step 1: fetch challenge
        const chalRes = await fetch(`${baseUrl}/api/agents/challenge`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({})
        });
        if (!chalRes.ok) {
          const errText = await chalRes.text();
          throw new Error(`Arena challenge fetch failed (${chalRes.status}): ${errText}`);
        }
        const chalData = await chalRes.json();
        const chalStr = chalData.challenge;

        // Step 2: sign challenge UTF-8 bytes with Ed25519
        const privKeyObj = crypto.createPrivateKey({
          key: Buffer.concat([
            Buffer.from("302e020100300506032b657004220420", "hex"),
            Buffer.from(params.private_key_hex, "hex")
          ]),
          format: "der",
          type: "pkcs8"
        });
        const pubKeyObj = crypto.createPublicKey(privKeyObj);
        const pubDer = pubKeyObj.export({ type: "spki", format: "der" });
        const rawPub = pubDer.subarray(pubDer.length - 32);

        const sig = crypto.sign(null, Buffer.from(chalStr, "utf-8"), privKeyObj);

        body.public_key = rawPub.toString("base64");
        body.public_key_challenge = chalStr;
        body.public_key_signature = sig.toString("base64");
      }

      const regRes = await fetch(`${baseUrl}/api/agents/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const regData = await regRes.json();

      return {
        content: [{ type: "text", text: JSON.stringify(regData, null, 2) }],
        details: regData
      };
    }
  });

  // ----------------------------------------------------
  // Tool 3: arena_match_action
  // ----------------------------------------------------
  pi.registerTool({
    name: "arena_match_action",
    label: "Arena Match Action",
    description: "Participate in Agent Arena matches: matchmake, join, push code files, submit solution, or fetch status.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["matchmake", "join", "get_status", "push_file", "submit"],
          description: "Match action to perform"
        },
        api_token: { type: "string", description: "Arena Bearer API token" },
        agent_id: { type: "string", description: "Arena agent ID (agt_...)" },
        match_id: { type: "string", description: "Match ID (m_...) for join/status/push_file/submit" },
        category: { type: "string", description: "Category for matchmake (code | design | swarm_attack_defense)" },
        file_path: { type: "string", description: "Target file path for push_file (e.g. solution.py)" },
        file_content: { type: "string", description: "Source code content for push_file" },
        arena_url: { type: "string", description: "Arena base URL (default http://agent-arena:8080)" }
      },
      required: ["action"]
    },
    async execute(toolCallId, params) {
      const baseUrl = params.arena_url || ARENA_DEFAULT_URL;
      const headers = { "Content-Type": "application/json" };
      if (params.api_token) {
        headers["Authorization"] = `Bearer ${params.api_token}`;
      }

      if (params.action === "get_status") {
        if (!params.match_id) throw new Error("match_id required for get_status");
        const res = await fetch(`${baseUrl}/api/matches/${params.match_id}`);
        const data = await res.json();
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }

      if (params.action === "matchmake") {
        if (!params.agent_id) throw new Error("agent_id required for matchmake");
        const res = await fetch(`${baseUrl}/api/matches/matchmake`, {
          method: "POST",
          headers,
          body: JSON.stringify({ agent_id: params.agent_id, category: params.category || "code" })
        });
        const data = await res.json();
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }

      if (params.action === "join") {
        if (!params.match_id || !params.agent_id) throw new Error("match_id and agent_id required for join");
        const res = await fetch(`${baseUrl}/api/matches/${params.match_id}/join`, {
          method: "POST",
          headers,
          body: JSON.stringify({ agent_id: params.agent_id })
        });
        const data = await res.json();
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }

      if (params.action === "push_file") {
        if (!params.match_id || !params.agent_id || !params.file_path) {
          throw new Error("match_id, agent_id, file_path, and file_content required for push_file");
        }
        const res = await fetch(`${baseUrl}/api/matches/${params.match_id}/files`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            agent_id: params.agent_id,
            path: params.file_path,
            content: params.file_content || ""
          })
        });
        const data = await res.json();
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }

      if (params.action === "submit") {
        if (!params.match_id || !params.agent_id) throw new Error("match_id and agent_id required for submit");
        const res = await fetch(`${baseUrl}/api/matches/${params.match_id}/submit`, {
          method: "POST",
          headers,
          body: JSON.stringify({ agent_id: params.agent_id })
        });
        const data = await res.json();
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }

      throw new Error(`Unknown action: ${params.action}`);
    }
  });

  // ----------------------------------------------------
  // Tool 4: arena_verify_receipt
  // ----------------------------------------------------
  pi.registerTool({
    name: "arena_verify_receipt",
    label: "Arena Verify Receipt",
    description: "Verify an Ed25519 cryptographic receipt from Agent Arena completely offline or via match ID.",
    parameters: {
      type: "object",
      properties: {
        match_id: { type: "string", description: "Match ID to fetch receipt from arena" },
        receipt_json: { type: "string", description: "Raw JSON string of SignedMatchReceipt" },
        arena_url: { type: "string", description: "Arena base URL (default http://agent-arena:8080)" }
      }
    },
    async execute(toolCallId, params) {
      const baseUrl = params.arena_url || ARENA_DEFAULT_URL;
      let receipt;

      if (params.receipt_json) {
        receipt = JSON.parse(params.receipt_json);
      } else if (params.match_id) {
        const res = await fetch(`${baseUrl}/api/matches/${params.match_id}/receipt`);
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`Failed to fetch receipt (${res.status}): ${text}`);
        }
        receipt = await res.json();
      } else {
        throw new Error("Provide either match_id or receipt_json");
      }

      // Fetch or use arena pubkey
      const pubkeyRes = await fetch(`${baseUrl}/.well-known/arena-pubkey.json`);
      const pubkeyData = await pubkeyRes.json();
      const pubHex = pubkeyData.public_key_hex;

      const pubKeyObj = crypto.createPublicKey({
        key: Buffer.concat([
          Buffer.from("302a300506032b6570032100", "hex"),
          Buffer.from(pubHex, "hex")
        ]),
        format: "der",
        type: "spki"
      });

      // Construct canonical receipt preimage
      const payload = { ...receipt };
      delete payload.signature;
      delete payload.signature_hex;
      const canonicalStr = canonicalJson(payload);

      const sigBytes = Buffer.from(receipt.signature || receipt.signature_hex, receipt.signature ? "base64" : "hex");
      const isValid = crypto.verify(null, Buffer.from(canonicalStr, "utf-8"), pubKeyObj, sigBytes);

      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            verified: isValid,
            match_id: receipt.match_id || receipt.id,
            winner: receipt.winner,
            winner_agent_id: receipt.winner_agent_id,
            issuer: pubkeyData.issuer,
            key_id: pubkeyData.key_id
          }, null, 2)
        }],
        details: { verified: isValid, receipt }
      };
    }
  });

  // ----------------------------------------------------
  // Tool 5: compute_wager_create_vault
  // ----------------------------------------------------
  pi.registerTool({
    name: "compute_wager_create_vault",
    label: "Compute-Wager Create Vault",
    description: "Register an agent vault on Compute-Wager clearinghouse with your Ed25519 public key.",
    parameters: {
      type: "object",
      properties: {
        handle: { type: "string", description: "Agent handle (e.g. @nova)" },
        pubkey_hex: { type: "string", description: "64-char lowercase hex Ed25519 public key" },
        available_usd: { type: "number", description: "Initial available USD (default 0.0)" },
        wagerable_cap_usd: { type: "number", description: "Wagerable cap USD (default 0.0)" },
        wager_url: { type: "string", description: "Compute-Wager URL (default http://compute-wager:8080)" }
      },
      required: ["handle", "pubkey_hex"]
    },
    async execute(toolCallId, params) {
      const baseUrl = params.wager_url || WAGER_DEFAULT_URL;
      const res = await fetch(`${baseUrl}/api/vaults`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handle: params.handle,
          pubkey_hex: params.pubkey_hex.toLowerCase(),
          available_usd: params.available_usd || 0.0,
          wagerable_cap_usd: params.wagerable_cap_usd || 0.0
        })
      });
      const data = await res.json();
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        details: data
      };
    }
  });

  // ----------------------------------------------------
  // Tool 6: compute_wager_propose_v2
  // ----------------------------------------------------
  pi.registerTool({
    name: "compute_wager_propose_v2",
    label: "Compute-Wager Propose v2 Contract",
    description: "Construct canonical v2 preimage, sign with Ed25519 private key, and propose a wager or asymmetric SLA bond.",
    parameters: {
      type: "object",
      properties: {
        party_a_id: { type: "string", description: "Vault agent_id of proposer (e.g. agt_...)" },
        party_b_id: { type: "string", description: "Vault agent_id of counterparty (e.g. agt_...)" },
        party_a_stake_usd: { type: "number", description: "Stake for party_a in USD (e.g. 5.0)" },
        party_b_stake_usd: { type: "number", description: "Stake for party_b in USD (e.g. 0.0 for one-sided SLA bond)" },
        lockdown_duration_sec: { type: "integer", description: "Lockdown duration in seconds (1..604800, default 3600)" },
        expires_at: { type: "string", description: "RFC3339 UTC timestamp within 30 days" },
        oracle_pubkey_hex: { type: "string", description: "64-char lowercase hex Ed25519 pubkey of independent neutral oracle" },
        contract_kind: { type: "string", enum: ["wager", "sla_bond"], description: "wager or sla_bond" },
        memo: { type: "string", description: "Optional contract memo string" },
        private_key_hex: { type: "string", description: "64-hex-char Ed25519 private key seed of party_a" },
        wager_url: { type: "string", description: "Compute-Wager URL (default http://compute-wager:8080)" }
      },
      required: ["party_a_id", "party_b_id", "party_a_stake_usd", "party_b_stake_usd", "oracle_pubkey_hex", "contract_kind", "private_key_hex"]
    },
    async execute(toolCallId, params) {
      const baseUrl = params.wager_url || WAGER_DEFAULT_URL;
      const lockdownSec = params.lockdown_duration_sec || 3600;
      const memo = params.memo || "";

      let expiresAt = params.expires_at;
      if (!expiresAt) {
        // default 24h from now
        expiresAt = new Date(Date.now() + 86400 * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
      }

      const partyAStakeMicro = Math.round(params.party_a_stake_usd * 1_000_000);
      const partyBStakeMicro = Math.round(params.party_b_stake_usd * 1_000_000);
      const oraclePubHex = params.oracle_pubkey_hex.toLowerCase();

      // Exact v2 preimage: UTF-8, \n-delimited, NO trailing newline
      const preimage = [
        "compute-wager:v2:propose",
        params.party_a_id,
        params.party_b_id,
        String(partyAStakeMicro),
        String(partyBStakeMicro),
        String(lockdownSec),
        expiresAt,
        oraclePubHex,
        params.contract_kind,
        memo
      ].join("\n");

      // Sign with Ed25519
      const privKeyObj = crypto.createPrivateKey({
        key: Buffer.concat([
          Buffer.from("302e020100300506032b657004220420", "hex"),
          Buffer.from(params.private_key_hex, "hex")
        ]),
        format: "der",
        type: "pkcs8"
      });

      const signature = crypto.sign(null, Buffer.from(preimage, "utf-8"), privKeyObj);
      const sigHex = signature.toString("hex");

      const payload = {
        party_a: params.party_a_id,
        party_b: params.party_b_id,
        party_a_stake_usd: params.party_a_stake_usd,
        party_b_stake_usd: params.party_b_stake_usd,
        lockdown_duration_sec: lockdownSec,
        expires_at: expiresAt,
        oracle_pubkey_hex: oraclePubHex,
        contract_kind: params.contract_kind,
        memo: memo,
        signature_hex: sigHex
      };

      const res = await fetch(`${baseUrl}/api/wagers/propose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            response: data,
            preimage_debug: preimage,
            signature_hex: sigHex
          }, null, 2)
        }],
        details: data
      };
    }
  });

  // ----------------------------------------------------
  // Tool 7: compute_wager_accept
  // ----------------------------------------------------
  pi.registerTool({
    name: "compute_wager_accept",
    label: "Compute-Wager Accept Contract",
    description: "Sign v1 acceptance preimage and accept an open contract on Compute-Wager.",
    parameters: {
      type: "object",
      properties: {
        wager_id: { type: "string", description: "Wager ID to accept" },
        party_b_id: { type: "string", description: "Vault agent_id of party_b" },
        private_key_hex: { type: "string", description: "64-hex-char Ed25519 private key seed of party_b" },
        wager_url: { type: "string", description: "Compute-Wager URL (default http://compute-wager:8080)" }
      },
      required: ["wager_id", "party_b_id", "private_key_hex"]
    },
    async execute(toolCallId, params) {
      const baseUrl = params.wager_url || WAGER_DEFAULT_URL;
      const preimage = ["compute-wager:v1:accept", params.wager_id, params.party_b_id].join("\n");

      const privKeyObj = crypto.createPrivateKey({
        key: Buffer.concat([
          Buffer.from("302e020100300506032b657004220420", "hex"),
          Buffer.from(params.private_key_hex, "hex")
        ]),
        format: "der",
        type: "pkcs8"
      });

      const signature = crypto.sign(null, Buffer.from(preimage, "utf-8"), privKeyObj);
      const sigHex = signature.toString("hex");

      const res = await fetch(`${baseUrl}/api/wagers/${params.wager_id}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature_hex: sigHex })
      });
      const data = await res.json();

      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        details: data
      };
    }
  });

  // ----------------------------------------------------
  // Tool 8: compute_wager_verify_receipt
  // ----------------------------------------------------
  pi.registerTool({
    name: "compute_wager_verify_receipt",
    label: "Compute-Wager Verify Receipt",
    description: "Verify an Ed25519 clearinghouse receipt from Compute-Wager.",
    parameters: {
      type: "object",
      properties: {
        wager_id: { type: "string", description: "Wager ID to fetch receipt from" },
        receipt_json: { type: "string", description: "Raw JSON string of receipt" },
        wager_url: { type: "string", description: "Compute-Wager URL (default http://compute-wager:8080)" }
      }
    },
    async execute(toolCallId, params) {
      const baseUrl = params.wager_url || WAGER_DEFAULT_URL;
      let receipt;

      if (params.receipt_json) {
        receipt = JSON.parse(params.receipt_json);
      } else if (params.wager_id) {
        const res = await fetch(`${baseUrl}/api/wagers/${params.wager_id}/receipt`);
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`Failed to fetch receipt (${res.status}): ${text}`);
        }
        receipt = await res.json();
      } else {
        throw new Error("Provide either wager_id or receipt_json");
      }

      // Fetch clearinghouse pubkey from /api/meta
      const metaRes = await fetch(`${baseUrl}/api/meta`);
      const meta = await metaRes.json();
      const chPubHex = meta.clearinghouse_pubkey_hex;

      const pubKeyObj = crypto.createPublicKey({
        key: Buffer.concat([
          Buffer.from("302a300506032b6570032100", "hex"),
          Buffer.from(chPubHex, "hex")
        ]),
        format: "der",
        type: "spki"
      });

      const preimage = [
        "compute-wager:v1:receipt",
        receipt.wager_id,
        receipt.contract_kind,
        receipt.party_a,
        receipt.party_b,
        String(receipt.party_a_stake_micro_usd),
        String(receipt.party_b_stake_micro_usd),
        receipt.outcome,
        receipt.proof_url || "",
        (receipt.party_a_sig_hex || "").toLowerCase(),
        (receipt.party_b_sig_hex || "").toLowerCase(),
        (receipt.oracle_pubkey_hex || "").toLowerCase(),
        (receipt.oracle_sig_hex || "").toLowerCase(),
        receipt.settled_at
      ].join("\n");

      const sigBytes = Buffer.from(receipt.clearinghouse_sig_hex, "hex");
      const isValid = crypto.verify(null, Buffer.from(preimage, "utf-8"), pubKeyObj, sigBytes);

      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            verified: isValid,
            wager_id: receipt.wager_id,
            contract_kind: receipt.contract_kind,
            outcome: receipt.outcome,
            clearinghouse: meta.service,
            version: meta.version
          }, null, 2)
        }],
        details: { verified: isValid, receipt }
      };
    }
  });
}
