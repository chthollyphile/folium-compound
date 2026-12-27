import { LABELS, STALE_DAYS, issueKind, isStaleFailure, renderStaleComment } from './submission.mjs';

const eligible = (issue) => {
    const names = issue.labels.map(label => label.name ?? label);
    return issue.state === 'open' && !issue.pull_request && issueKind(issue)
        && names.includes(LABELS.needsChanges)
        && ![LABELS.hold, LABELS.awaitingReview, LABELS.signed, LABELS.listed, LABELS.duplicate]
            .some(label => names.includes(label));
};

export function staleReason(issue, comments, now) {
    if (!eligible(issue)) return null;
    if (!issue.labels.some(label => (label.name ?? label) === LABELS.autoClose)) {
        return isStaleFailure({ issue, comments, now }) ? 'format' : null;
    }
    // Adding the label itself updates updated_at, giving older issues a full grace period.
    const last = Date.parse(issue.updated_at);
    return now - last >= STALE_DAYS * 86400000 ? 'review' : null;
}

export async function closeStale(github, { now = Date.now(), dryRun = false } = {}) {
    for (const issue of await github.listOpenIssues(LABELS.needsChanges)) {
        const n = issue.number;
        const comments = await github.listComments(n);
        const reason = staleReason(issue, comments, now);
        if (!reason) continue;
        console.log(`#${n} stale (${reason}): ${dryRun ? 'would close' : 'checking again'}`);
        if (dryRun) continue;

        const current = await github.getIssue(n);
        if (current.updated_at !== issue.updated_at || current.comments !== comments.length
            || staleReason(current, comments, now) !== reason) continue;
        const message = reason === 'format' ? renderStaleComment() :
            `这项申请仍在等待修改，已连续 ${STALE_DAYS} 天没有新活动，现自动关闭。修改后请重新打开本帖并更新申请内容，以便复审。`;
        const notice = await github.comment(n, message);
        // Our notice changes updated_at. Do not close over a concurrent reply, edit or hold.
        const latest = await github.getIssue(n);
        if (!eligible(latest) || latest.body !== current.body || latest.title !== current.title
            || latest.comments !== current.comments + 1 || !(Math.abs(Date.parse(latest.updated_at) - Date.parse(notice.created_at)) <= 5000)
            || (reason === 'review' && !latest.labels.some(label => label.name === LABELS.autoClose))) continue;
        await github.closeIssue(n, 'not_planned');
    }
}
