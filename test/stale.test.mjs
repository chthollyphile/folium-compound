import test from 'node:test';
import assert from 'node:assert/strict';
import { closeStale, staleReason } from '../tools/ci/lib/stale.mjs';
import { setCheckLabels } from '../tools/ci/lib/github.mjs';
import { LABELS } from '../tools/ci/lib/submission.mjs';

const now = Date.UTC(2026, 11, 27);
const ago = days => new Date(now - days * 86400000).toISOString();
const issue = (kind = 'awesome-entry') => ({
    number: 488, state: 'open', comments: 0, updated_at: ago(14),
    labels: [kind, 'needs-changes', 'auto-close'].map(name => ({ name })),
});

test('review deadline starts with the latest GitHub activity and requires opt-in', () => {
    for (const kind of ['awesome-entry', 'mod-submission', 'mod-update']) {
        const i = issue(kind);
        assert.equal(staleReason(i, [], now), 'review');
        assert.equal(staleReason(i, [], now - 1), null);
        assert.equal(staleReason({ ...i, updated_at: ago(1) }, [], now), null);
        for (const label of ['on-hold', 'awaiting-review', 'listed', 'signed', 'duplicate']) {
            assert.equal(staleReason({ ...i, labels: [...i.labels, { name: label }] }, [], now), null);
        }
        for (const patch of [{ pull_request: {} }, { state: 'closed' }, { updated_at: null },
            { labels: i.labels.slice(0, 2) }, { labels: i.labels.slice(1) }]) {
            assert.equal(staleReason({ ...i, ...patch }, [], now), null);
        }
    }
});

test('recheck clears review timeout', async () => {
    const labels = new Set(['auto-close', 'needs-changes']);
    await setCheckLabels({
        removeLabel: (_, name) => labels.delete(name),
        addLabels: (_, names) => names.forEach(name => labels.add(name)),
    }, 488, true, LABELS);
    assert.deepEqual([...labels], ['awaiting-review']);
});

test('notice precedes closure and concurrent activity cancels it', async () => {
    for (const mode of ['normal', 'dry', 'reply', 'edit', 'hold', 'cancel']) {
        const calls = [];
        const i = issue();
        await closeStale({
            listOpenIssues: async () => [i],
            listComments: async () => [],
            getIssue: async () => {
                if (!calls.length) return i;
                const updated = { ...i, comments: 1, updated_at: ago(0) };
                if (mode === 'reply') updated.comments++;
                if (mode === 'edit') updated.body = 'new revision';
                if (mode === 'hold') updated.labels = [...i.labels, { name: 'on-hold' }];
                if (mode === 'cancel') updated.labels = i.labels.slice(0, 2);
                return updated;
            },
            comment: async (_, body) => {
                assert.match(body, /14 天.*重新打开/);
                calls.push('notice');
                return { created_at: ago(0) };
            },
            closeIssue: async (_, reason) => calls.push(reason),
        }, { now, dryRun: mode === 'dry' });
        assert.deepEqual(calls, mode === 'normal' ? ['notice', 'not_planned'] : mode === 'dry' ? [] : ['notice']);
    }
});
