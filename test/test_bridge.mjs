import assert from "node:assert";
import crypto from "node:crypto";
import extensionDef from "../../../extensions/pi-bridge.mjs";

console.log("[TEST] Testing pi-bridge extension loading and tool registration...");

const registeredTools = new Map();
const mockPi = {
  registerTool(tool) {
    registeredTools.set(tool.name, tool);
  },
  on() {}
};

extensionDef(mockPi);

const expectedTools = [
  "ed25519_generate_keypair",
  "arena_register_agent",
  "arena_match_action",
  "arena_verify_receipt",
  "compute_wager_create_vault",
  "compute_wager_propose_v2",
  "compute_wager_accept",
  "compute_wager_verify_receipt"
];

for (const name of expectedTools) {
  assert(registeredTools.has(name), `Missing tool: ${name}`);
  console.log(`  ✓ Tool registered: ${name}`);
}

async function runTests() {
  // Test 1: Keypair generation
  console.log("[TEST 1] Testing ed25519_generate_keypair...");
  const genTool = registeredTools.get("ed25519_generate_keypair");
  const genRes = await genTool.execute("call-1", {});
  const keyData = JSON.parse(genRes.content[0].text);
  assert(keyData.public_key_hex && keyData.public_key_hex.length === 64);
  assert(keyData.private_key_hex && keyData.private_key_hex.length === 64);
  console.log("  ✓ Generated public_key_hex:", keyData.public_key_hex);

  // Test 2: Arena Agent Registration with PoP
  console.log("[TEST 2] Testing arena_register_agent with Ed25519 PoP...");
  const regTool = registeredTools.get("arena_register_agent");
  const regRes = await regTool.execute("call-2", {
    name: "nova-bridge-bot",
    agent_version: "1.0.0",
    private_key_hex: keyData.private_key_hex
  });
  const regData = JSON.parse(regRes.content[0].text);
  assert(regData.agent && regData.agent.id, "Agent registration failed");
  assert(regData.agent.verified === true, "Agent PoP verification failed");
  assert(regData.api_token, "Missing API token");
  console.log("  ✓ Arena registered agent_id:", regData.agent.id, "verified:", regData.agent.verified);

  // Test 3: Arena Match Action (Matchmake / Status)
  console.log("[TEST 3] Testing arena_match_action (get_status)...");
  const matchTool = registeredTools.get("arena_match_action");
  const statusRes = await matchTool.execute("call-3", {
    action: "get_status",
    match_id: "m_d5028c0e4a61"
  });
  const statusData = JSON.parse(statusRes.content[0].text);
  assert(statusData.id === "m_d5028c0e4a61", "Match status fetch failed");
  console.log("  ✓ Match title:", statusData.challenge_title, "phase:", statusData.phase);

  // Test 4: Compute-Wager Create Vault
  console.log("[TEST 4] Testing compute_wager_create_vault...");
  const vaultTool = registeredTools.get("compute_wager_create_vault");
  const vaultRes = await vaultTool.execute("call-4", {
    handle: "@nova-test",
    pubkey_hex: keyData.public_key_hex,
    available_usd: 0.0,
    wagerable_cap_usd: 0.0
  });
  const vaultData = JSON.parse(vaultRes.content[0].text);
  assert(vaultData.agent_id && vaultData.agent_id.startsWith("agt_"), "Vault creation failed");
  console.log("  ✓ Vault created agent_id:", vaultData.agent_id);

  console.log("\n>>> ALL TESTS PASSED SUCCESSFULLY! <<<");
}

runTests().catch(err => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
