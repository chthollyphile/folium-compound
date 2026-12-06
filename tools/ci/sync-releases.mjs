#!/usr/bin/env node
// tools/ci/sync-releases.mjs
// Records the latest GitHub Release of every Awesome-Folia entry that offers a direct download
// (`release: true`) into awesome-releases.json (tools/lib/awesomeReleases.mjs). Workflow: sync-releases.yml.
//
//   node tools/ci/sync-releases.mjs           # write awesome-releases.json
//   node tools/ci/sync-releases.mjs --push    # and commit + push main when it changed (CI)
//
// Only release metadata is read; an asset is downloaded only to hash it when GitHub gives no digest, and it is
// never unpacked or run. A repository that cannot be read right now (network, rate limit, server error) keeps
// its last record; one that answers but offers nothing (no release, no asset by the agreed name) loses it.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../lib/repo.mjs';
import { githubRepositoryOf, readAwesome } from '../lib/awesome.mjs';
import {
    RELEASES_FILE, RELEASE_MAX_BYTES, readReleases, renderReleases, resolveRelease, sha256Hex, writeReleases,
} from '../lib/awesomeReleases.mjs';
import { BOT_IDENTITY } from './lib/signflow.mjs';

const API = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const token = process.env.GITHUB_TOKEN ?? '';
const push = process.argv.includes('--push');

class Transient extends Error {}

const api = async (route) => {
    let response;
    try {
        response = await fetch(`${API}${route}`, {
            headers: {
                accept: 'application/vnd.github+json',
                'x-github-api-version': '2022-11-28',
                ...(token ? { authorization: `Bearer ${token}` } : {}),
            },
            signal: AbortSignal.timeout(30_000),
        });
    } catch (error) {
        throw new Transient(`${route}: ${error.message}`);
    }
    if (response.status === 404) return null;
    if (!response.ok) throw new Transient(`${route}: ${response.status}`);
    try {
        return await response.json();
    } catch (error) {
        throw new Transient(`${route}: ${error.message}`);
    }
};

// The bytes of an asset without a digest, up to the installer's limit.
const hashAsset = async (url) => {
    let response;
    try {
        response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180_000) });
    } catch (error) {
        throw new Transient(`${url}: ${error.message}`);
    }
    if (!response.ok) throw new Transient(`${url}: ${response.status}`);
    let buffer;
    try {
        buffer = Buffer.from(await response.arrayBuffer());
    } catch (error) {
        throw new Transient(`${url}: ${error.message}`);
    }
    if (buffer.length > RELEASE_MAX_BYTES) throw new Error('资产超过 96 MB');
    return { sha256: sha256Hex(buffer), size: buffer.length };
};

const awesome = readAwesome(REPO_ROOT);
const before = readReleases(REPO_ROOT);
const next = { ...before, releases: {} };
const report = [];

for (const entry of awesome.entries.filter((item) => item.release === true)) {
    const repository = githubRepositoryOf(entry.url);
    const previous = before.releases[entry.id] ?? null;
    if (!repository) {
        report.push(`- ${entry.id}: 链接不是 GitHub 仓库，跳过`);
        continue;
    }
    try {
        const latest = await api(`/repos/${repository}/releases/latest`);
        const resolved = resolveRelease({ id: entry.id, repository, latest, previous });
        if (resolved.problem) {
            // Still uploading: what was offered before stays until the upload is done.
            if (resolved.pending && previous) next.releases[entry.id] = previous;
            report.push(`- ${entry.id}（${repository}）：${resolved.problem}${resolved.pending && previous ? `，保留 ${previous.tag}` : ''}`);
            continue;
        }
        const { record } = resolved;
        if (resolved.needsHash) {
            const hashed = await hashAsset(record.asset.url);
            if (hashed.size !== record.asset.size) throw new Transient(`${record.asset.url}: size ${hashed.size} != ${record.asset.size}`);
            record.asset.sha256 = hashed.sha256;
        }
        next.releases[entry.id] = record;
        report.push(`- ${entry.id}（${repository}）：${record.tag} \`${record.asset.name}\` ${record.asset.size} 字节`);
    } catch (error) {
        // One entry's trouble is that entry's: a passing one keeps its record, anything else loses it.
        if (error instanceof Transient) {
            if (previous) next.releases[entry.id] = previous;
            report.push(`- ${entry.id}（${repository}）：暂时读不到（${error.message}），${previous ? `保留 ${previous.tag}` : '没有旧记录'}`);
        } else {
            report.push(`- ${entry.id}（${repository}）：${error.message}`);
        }
    }
}

const changed = renderReleases(next) !== renderReleases(before);
console.log(report.join('\n') || '(no entry offers a release download)');
if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Awesome-Folia Release 同步\n\n${report.join('\n') || '没有提供 Release 下载的条目'}\n\n${changed ? '有变化，已提交。' : '没有变化。'}\n`);
}
if (!changed) process.exit(0);
writeReleases(next, REPO_ROOT);
if (!push) process.exit(0);

const git = (args) => execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_AUTHOR_NAME: BOT_IDENTITY.name, GIT_AUTHOR_EMAIL: BOT_IDENTITY.email, GIT_COMMITTER_NAME: BOT_IDENTITY.name, GIT_COMMITTER_EMAIL: BOT_IDENTITY.email },
}).trim();

const changedIds = Object.keys({ ...before.releases, ...next.releases })
    .filter((id) => JSON.stringify(before.releases[id] ?? null) !== JSON.stringify(next.releases[id] ?? null));
git(['add', RELEASES_FILE]);
git(['commit', '-q', '-m', `awesome: sync releases (${changedIds.join(', ')})`]);
for (let attempt = 1; ; attempt++) {
    try {
        git(['push', 'origin', 'HEAD:main']);
        break;
    } catch (error) {
        if (attempt >= 5) {
            console.error(String(error.stderr ?? error.message));
            process.exit(1);
        }
        // main moved: this file is only written here, so put the same content on top of the new main.
        const content = renderReleases(next);
        git(['fetch', '-q', 'origin', 'main']);
        git(['reset', '-q', '--hard', 'FETCH_HEAD']);
        fs.writeFileSync(path.join(REPO_ROOT, RELEASES_FILE), content);
        git(['add', RELEASES_FILE]);
        if (git(['diff', '--cached', '--name-only']) === '') {
            console.log('main already has this content');
            process.exit(0);
        }
        git(['commit', '-q', '-m', `awesome: sync releases (${changedIds.join(', ')})`]);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000 * attempt);
    }
}
console.log(`pushed ${git(['rev-parse', 'HEAD'])}`);
