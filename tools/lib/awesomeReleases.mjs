// tools/lib/awesomeReleases.mjs
// Direct downloads for Awesome-Folia source mods. An entry with `release: true` (awesome.json) asks for it;
// its author attaches the mod zip to each GitHub Release of the entry's repository, named
// `<entry id>-<version>.zip`, in a release tagged `v<version>` or `<version>` (x.y.z). The latest release
// (GitHub's "latest": not a draft, not a pre-release) is the one offered.
//
// awesome-releases.json records, per entry, the release last found: version, the asset's address, size and
// SHA-256. tools/ci/sync-releases.mjs (workflow sync-releases.yml, on a schedule) writes it and pushes main, so
// what the market offers is in the history; the site build copies it into catalog.json, and Folia checks the
// downloaded bytes against that SHA-256. Nothing here is signed by Folium: the record only pins which bytes the
// author published, the same way the entry's link points at the author's repository.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './repo.mjs';
import { githubRepositoryOf } from './awesome.mjs';

export const RELEASES_FILE = 'awesome-releases.json';
export const RELEASES_FORMAT = 'folium-awesome-releases';

// Folia's zip installer refuses archives above this (electron/modSystem/zipInstall.cjs INSTALL_LIMITS).
export const RELEASE_MAX_BYTES = 96 * 1024 * 1024;

const TAG_PATTERN = /^v?([0-9]+\.[0-9]+\.[0-9]+)$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** The asset name an entry's release must carry for `version`. */
export const releaseAssetName = (id, version) => `${id}-${version}.zip`;

/** The asset address GitHub gives for a release asset of `repository` (owner/repo), case-insensitively. */
const isReleaseDownloadOf = (url, repository) => typeof url === 'string'
    && url.toLowerCase().startsWith(`https://github.com/${repository.toLowerCase()}/releases/download/`);

export const readReleases = (root = REPO_ROOT) => {
    const file = path.join(root, RELEASES_FILE);
    if (!fs.existsSync(file)) return { format: RELEASES_FORMAT, version: 1, releases: {} };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { format: RELEASES_FORMAT, version: 1, releases: parsed?.releases && typeof parsed.releases === 'object' ? parsed.releases : {} };
};

/** awesome-releases.json as written: entries by id, so an unchanged sync writes the same bytes. */
export const renderReleases = (data) => {
    const releases = {};
    for (const id of Object.keys(data.releases).sort((left, right) => left.localeCompare(right, 'en'))) releases[id] = data.releases[id];
    return `${JSON.stringify({ format: RELEASES_FORMAT, version: 1, releases }, null, 2)}\n`;
};

export const writeReleases = (data, root = REPO_ROOT) => {
    fs.writeFileSync(path.join(root, RELEASES_FILE), renderReleases(data));
};

/** The problems of one record (empty when it is fine). */
export const checkReleaseRecord = (id, record) => {
    const errors = [];
    if (!ID_PATTERN.test(id)) errors.push('id 不合规');
    if (!record || typeof record !== 'object') return [...errors, '不是一个对象'];
    if (typeof record.repository !== 'string' || !githubRepositoryOf(`https://github.com/${record.repository}`)) errors.push('repository 不是 owner/repo');
    const version = TAG_PATTERN.exec(String(record.tag ?? ''))?.[1];
    if (!version || record.version !== version) errors.push('tag 与 version 对不上');
    const asset = record.asset ?? {};
    if (asset.name !== releaseAssetName(id, record.version)) errors.push(`资产名应为 ${releaseAssetName(id, record.version)}`);
    if (typeof record.repository === 'string' && !isReleaseDownloadOf(asset.url, record.repository)) errors.push('资产地址不在这个仓库的 Releases 下');
    if (!Number.isInteger(asset.size) || asset.size <= 0 || asset.size > RELEASE_MAX_BYTES) errors.push('资产大小不对');
    if (typeof asset.sha256 !== 'string' || !SHA256_PATTERN.test(asset.sha256)) errors.push('sha256 不对');
    return errors;
};

/** Every problem of awesome-releases.json. */
export const checkReleases = (data) => Object.entries(data.releases)
    .flatMap(([id, record]) => checkReleaseRecord(id, record).map((problem) => `${RELEASES_FILE} ${id}: ${problem}`));

// A tag as quoted in a bot comment: third-party text, so no backticks, mentions or line breaks, and short.
const quotedTag = (tag) => String(tag ?? '').replace(/[^A-Za-z0-9._+-]/g, '?').slice(0, 40);

/*
 * What GitHub's latest release of an entry offers. `latest` is the API's answer (null when the repository has
 * no release); `previous` the record kept so far, whose SHA-256 is reused for the very same asset. Returns
 * `{ record }`, `{ record, needsHash: true }` (an asset GitHub gives no digest for: the caller hashes the
 * bytes and fills `asset.sha256`), `{ problem }` (nothing to offer) or `{ problem, pending: true }` (an asset
 * still uploading: the caller keeps what it had).
 */
export const resolveRelease = ({ id, repository, latest, previous = null }) => {
    if (!latest) return { problem: '没有正式发布的 Release' };
    const version = TAG_PATTERN.exec(String(latest.tag_name ?? ''))?.[1];
    if (!version) return { problem: `最新 Release 的 tag \`${quotedTag(latest.tag_name)}\` 不是 v<版本> 或 <版本>（x.y.z）` };
    const name = releaseAssetName(id, version);
    const asset = (Array.isArray(latest.assets) ? latest.assets : []).find((item) => item?.name === name);
    if (!asset) return { problem: `最新 Release ${quotedTag(latest.tag_name)} 里没有 \`${name}\`` };
    if (asset.state !== undefined && asset.state !== 'uploaded') return { problem: `\`${name}\` 还没有上传完`, pending: true };
    if (!isReleaseDownloadOf(asset.browser_download_url, repository)) return { problem: `\`${name}\` 的下载地址不在 ${repository} 的 Releases 下` };
    if (!Number.isInteger(asset.size) || asset.size <= 0 || asset.size > RELEASE_MAX_BYTES) return { problem: `\`${name}\` 的大小 ${asset.size} 不在 1 字节到 96 MB 之间` };
    const digest = /^sha256:([0-9a-f]{64})$/.exec(String(asset.digest ?? ''))?.[1] ?? null;
    const record = {
        repository,
        tag: latest.tag_name,
        version,
        publishedAt: typeof latest.published_at === 'string' ? latest.published_at : null,
        asset: { name, url: asset.browser_download_url, size: asset.size, sha256: digest, id: Number.isInteger(asset.id) ? asset.id : null },
    };
    if (digest) return { record };
    // No digest (assets uploaded before GitHub kept them): the bytes of the same upload hash the same.
    const same = previous?.asset && previous.asset.id === record.asset.id && previous.asset.url === record.asset.url
        && previous.asset.size === record.asset.size && SHA256_PATTERN.test(String(previous.asset.sha256 ?? ''));
    if (same) return { record: { ...record, asset: { ...record.asset, sha256: previous.asset.sha256 } } };
    return { record, needsHash: true };
};

export const sha256Hex = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

/*
 * The catalog's `download` of an awesome entry, or null: only for `release: true` entries whose record is for
 * the repository the entry links to now (a record left from an older link is not offered).
 */
export const releaseDownloadOf = (entry, releases) => {
    if (entry?.release !== true) return null;
    const record = releases.releases[entry.id];
    const repository = githubRepositoryOf(entry.url);
    if (!record || !repository || record.repository.toLowerCase() !== repository.toLowerCase()) return null;
    if (checkReleaseRecord(entry.id, record).length > 0) return null;
    return {
        url: record.asset.url,
        fileName: record.asset.name,
        size: record.asset.size,
        sha256: record.asset.sha256,
        version: record.version,
        tag: record.tag,
        publishedAt: record.publishedAt,
    };
};
