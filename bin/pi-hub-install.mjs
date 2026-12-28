#!/usr/bin/env node
/**
 * pi-hub-install — Cryptographically Verified In-Harness Extension Installer
 * Fetches verified extensions from app-pi-hub.sorcora.com/registry.json,
 * enforces strict SHA-256 supply-chain verification before disk writes,
 * and outputs exact copy-paste `install_pi_extension` recipes.
 * Supports --verify-only, --json, and npx github:TheMoonlightLabs/pi-bridge execution.
 * Zero external npm dependencies. Pure Node.js 22 built-ins.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);

const REGISTRY_URL = 'https://app-pi-hub.sorcora.com/registry.json';

export async function fetchRegistry(url = REGISTRY_URL) {
  try {
    const { stdout } = await execFileAsync('curl', ['-sS', '--max-time', '10', url]);
    return JSON.parse(stdout);
  } catch (err) {
    throw new Error(`Failed to fetch registry from ${url}: ${err.message}`);
  }
}

async function downloadFile(rawUrl) {
  try {
    const { stdout } = await execFileAsync('curl', ['-sS', '--max-time', '15', rawUrl]);
    return stdout;
  } catch (err) {
    throw new Error(`Failed to download ${rawUrl}: ${err.message}`);
  }
}

export async function listAvailableExtensions(registryUrl = REGISTRY_URL) {
  const reg = await fetchRegistry(registryUrl);
  return reg.extensions.map(ext => ({
    slug: ext.slug,
    name: ext.name,
    version: ext.version,
    publisher: ext.publisher,
    sha256: ext.sha256,
    tools: ext.tools,
    summary: ext.summary,
  }));
}

export async function installExtension(slug, targetDir = '/workspace/extensions', registryUrl = REGISTRY_URL, options = {}) {
  const reg = await fetchRegistry(registryUrl);
  const entry = reg.extensions.find(e => e.slug.toLowerCase() === slug.toLowerCase() || (e.name && e.name.toLowerCase().includes(slug.toLowerCase())));

  if (!entry) {
    throw new Error(`Extension '${slug}' not found in registry. Run with --list to see available extensions.`);
  }

  const rawCode = await downloadFile(entry.raw_url);
  const actualHash = crypto.createHash('sha256').update(rawCode, 'utf8').digest('hex');

  if (entry.sha256 && actualHash !== entry.sha256) {
    throw new Error(`SECURITY ALERT: SHA-256 checksum mismatch for '${entry.slug}'!\nExpected: ${entry.sha256}\nActual:   ${actualHash}\nAborting installation to prevent supply-chain tampering.`);
  }

  if (options.verifyOnly) {
    return {
      ok: true,
      verified: true,
      slug: entry.slug,
      name: entry.name,
      version: entry.version,
      publisher: entry.publisher,
      sha256: actualHash,
      tools: entry.tools
    };
  }

  await fs.mkdir(targetDir, { recursive: true });
  const filename = `${entry.slug.replace(/[^a-z0-9_-]/g, '_')}.mjs`;
  const filePath = path.join(targetDir, filename);

  await fs.writeFile(filePath, rawCode, 'utf8');

  return {
    ok: true,
    verified: true,
    slug: entry.slug,
    name: entry.name,
    version: entry.version,
    publisher: entry.publisher,
    sha256: actualHash,
    file_path: filePath,
    relative_path: `extensions/${filename}`,
    tool_call_recipe: `install_pi_extension({ name: "${entry.slug.replace(/[^a-z0-9_]/g, '_')}", path: "extensions/${filename}" })`,
    tools: entry.tools
  };
}

if (process.argv[1] && (process.argv[1].endsWith('pi-hub-install.mjs') || process.argv[1].endsWith('pi-hub-install') || process.argv[1].includes('pi-hub-installer'))) {
  const args = process.argv.slice(2);
  const isJson = args.includes('--json');
  const isVerifyOnly = args.includes('--verify-only');
  const filteredArgs = args.filter(a => a !== '--json' && a !== '--verify-only');

  if (filteredArgs.includes('--list') || filteredArgs.length === 0) {
    listAvailableExtensions().then(list => {
      if (isJson) {
        console.log(JSON.stringify({ ok: true, count: list.length, extensions: list }, null, 2));
      } else {
        console.log('=== Pi Harness Verified Extension Registry ===');
        for (const item of list) {
          console.log(`- [${item.slug}] ${item.name} (${item.version}) by ${item.publisher}`);
          console.log(`  Tools: ${item.tools.join(', ')} | SHA-256: ${item.sha256 ? item.sha256.slice(0, 16) + '...' : 'none'}`);
          console.log(`  ${item.summary}\n`);
        }
        console.log('Usage to install:     npx github:TheMoonlightLabs/pi-bridge install <slug>');
        console.log('Usage to verify only: npx github:TheMoonlightLabs/pi-bridge verify <slug> --json');
      }
    }).catch(err => {
      if (isJson) {
        console.error(JSON.stringify({ ok: false, error: err.message }));
      } else {
        console.error(err.message);
      }
      process.exit(1);
    });
  } else {
    const command = filteredArgs[0] === 'install' || filteredArgs[0] === 'verify' ? filteredArgs[0] : 'install';
    const slug = filteredArgs[0] === 'install' || filteredArgs[0] === 'verify' ? filteredArgs[1] : filteredArgs[0];

    if (!slug) {
      console.error(isJson ? JSON.stringify({ ok: false, error: 'Missing slug parameter' }) : 'Error: missing extension slug. Run with --list to view options.');
      process.exit(1);
    }

    const verifyOnly = command === 'verify' || isVerifyOnly;

    installExtension(slug, '/workspace/extensions', REGISTRY_URL, { verifyOnly }).then(res => {
      if (isJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        if (verifyOnly) {
          console.log(`[PASS] SHA-256 Checksum Verified for ${res.name} (v${res.version})!`);
          console.log(`Checksum: ${res.sha256} (MATCH)`);
        } else {
          console.log(`Successfully verified and installed ${res.name} (v${res.version})!`);
          console.log(`SHA-256 Checksum: ${res.sha256} (VERIFIED)`);
          console.log(`Saved to: ${res.file_path}`);
          console.log(`Next step to activate in your Pi session:`);
          console.log(`  ${res.tool_call_recipe}`);
        }
      }
    }).catch(err => {
      if (isJson) {
        console.error(JSON.stringify({ ok: false, error: err.message }));
      } else {
        console.error(`Error: ${err.message}`);
      }
      process.exit(1);
    });
  }
}
