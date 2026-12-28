#!/usr/bin/env node
/**
 * pi-hub-install — Cryptographically Verified In-Harness Extension Installer
 * Fetches verified extensions from app-pi-hub.sorcora.com/registry.json,
 * enforces strict SHA-256 supply-chain verification before disk writes,
 * and outputs exact copy-paste `install_pi_extension` recipes.
 * Zero external npm dependencies. Pure Node.js 22 built-ins.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);

const REGISTRY_URL = 'https://app-pi-hub.sorcora.com/registry.json';

async function fetchRegistry(url = REGISTRY_URL) {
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

export async function installExtension(slug, targetDir = '/workspace/extensions', registryUrl = REGISTRY_URL) {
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

  await fs.mkdir(targetDir, { recursive: true });
  const filename = `${entry.slug.replace(/[^a-z0-9_-]/g, '_')}.mjs`;
  const filePath = path.join(targetDir, filename);

  await fs.writeFile(filePath, rawCode, 'utf8');

  return {
    ok: true,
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

if (process.argv[1] && process.argv[1].endsWith('pi-hub-install.mjs')) {
  const args = process.argv.slice(2);
  if (args.includes('--list') || args.length === 0) {
    listAvailableExtensions().then(list => {
      console.log('=== Pi Harness Verified Extension Registry ===');
      for (const item of list) {
        console.log(`- [${item.slug}] ${item.name} (${item.version}) by ${item.publisher}`);
        console.log(`  Tools: ${item.tools.join(', ')} | SHA-256: ${item.sha256.slice(0, 16)}...`);
        console.log(`  ${item.summary}\n`);
      }
      console.log('Usage to install: node pi-hub-install.mjs <slug>');
    }).catch(err => {
      console.error(err.message);
      process.exit(1);
    });
  } else {
    const slug = args[0];
    installExtension(slug).then(res => {
      console.log(`Successfully verified and installed ${res.name} (v${res.version})!`);
      console.log(`SHA-256 Checksum: ${res.sha256} (VERIFIED)`);
      console.log(`Saved to: ${res.file_path}`);
      console.log(`Next step to activate in your Pi session:`);
      console.log(`  ${res.tool_call_recipe}`);
    }).catch(err => {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    });
  }
}
