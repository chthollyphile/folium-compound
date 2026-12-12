#!/usr/bin/env node
// tools/ci/check-issue.mjs
// Format check for a submission, update or Awesome-Folia issue (workflow: submission-check.yml).
//
//   node tools/ci/check-issue.mjs --issue <number>
//
// Runs from a checkout of main. A second submission for a mod its author
// already has an open submission for is closed and sent back to the first one
// (updates may be opened any number of times). Otherwise fetches the named
// commit of the author's repository as data, checks it, and posts (or updates)
// the result comment and pass/fail labels on the issue. Exits 1 when the check
// fails.

import { parseArgs } from 'node:util';
import { REPO_ROOT } from '../lib/repo.mjs';
import { githubRepositoryOf, readAwesome } from '../lib/awesome.mjs';
import { resolveRelease } from '../lib/awesomeReleases.mjs';
import { createGitHub, setCheckLabels } from './lib/github.mjs';
import { evaluateIssue, knownModIds } from './lib/evaluate.mjs';
import { COMMENT_MARKERS, KIND_LABELS, LABELS, checkIssueTitle, findEarlierSubmission, inferIssueKind, issueKind, renderCheckComment, renderDuplicateComment, renderLabelAddedComment, takenBySubmissionError } from './lib/submission.mjs';
import { parseAwesomeIssue, renderAwesomeCheckComment } from './lib/awesomeForm.mjs';

const { values } = parseArgs({ options: { issue: { type: 'string' } } });
const issueNumber = Number(values.issue);
if (!issueNumber) {
    console.error('usage: check-issue.mjs --issue <number>');
    process.exit(2);
}

const github = createGitHub();
const issue = await github.getIssue(issueNumber);
if (issue.state !== 'open') {
    console.log(`issue #${issueNumber} is closed; nothing to check`);
    process.exit(0);
}

// An issue opened through the API by someone without triage rights carries no template label. Recognise the form
// from its headings or title and add the label here: a label added with the workflow token starts no new run, so this
// run goes on to check it.
if (!issueKind(issue)) {
    const kind = inferIssueKind(issue);
    if (!kind) {
        console.log(`issue #${issueNumber} is not a submission, update or Awesome-Folia entry; nothing to check`);
        process.exit(0);
    }
    await github.addLabels(issueNumber, [KIND_LABELS[kind]]);
    issue.labels = [...(issue.labels ?? []), { name: KIND_LABELS[kind] }];
    await github.upsertComment(issueNumber, COMMENT_MARKERS.labelAdded, renderLabelAddedComment(kind));
    console.log(`#${issueNumber} had no template label: added ${KIND_LABELS[kind]}`);
}

/*
 * What an entry's latest GitHub Release offers for in-app install, as a note for the author (`{ ok, text }`),
 * or null when it could not be read. Only the release's metadata is read, never its files.
 */
const probeRelease = async (entry) => {
    const repository = githubRepositoryOf(entry.url);
    if (!repository) return null;
    try {
        const response = await fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${repository}/releases/latest`, {
            headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'x-github-api-version': '2022-11-28' },
            signal: AbortSignal.timeout(20_000),
        });
        if (response.status !== 404 && !response.ok) return null;
        const resolved = resolveRelease({ id: entry.id, repository, latest: response.status === 404 ? null : await response.json() });
        return resolved.problem
            ? { ok: false, text: `${resolved.problem}。登记不受影响，发好 Release 后会自动出现在应用里。` }
            : { ok: true, text: `${resolved.record.tag} 的 \`${resolved.record.asset.name}\`（${resolved.record.asset.size} 字节）` };
    } catch {
        return null;
    }
};

// Awesome-Folia: only the form is checked; the linked repository is never fetched (only, for an entry asking
// for in-app install, its latest release's metadata, as a note).
if (issueKind(issue) === 'awesome') {
    const parsed = parseAwesomeIssue(issue.body, { author: issue.user.login, existing: readAwesome(REPO_ROOT), modIds: knownModIds(REPO_ROOT) });
    const titleError = checkIssueTitle(issue.title, 'awesome');
    if (titleError) parsed.errors.unshift(titleError);
    const passed = parsed.errors.length === 0;
    const releaseCheck = passed && parsed.entry.release === true ? await probeRelease(parsed.entry) : null;
    await github.upsertComment(issueNumber, COMMENT_MARKERS.check, renderAwesomeCheckComment({ ...parsed, releaseCheck, checkedAt: new Date().toISOString() }));
    await setCheckLabels(github, issueNumber, passed, LABELS);
    console.log(passed ? `#${issueNumber} passed: awesome entry ${parsed.entry.id}` : `#${issueNumber} failed:\n- ${parsed.errors.join('\n- ')}`);
    process.exit(passed ? 0 : 1);
}

const earlier = issueKind(issue) === 'submission'
    ? findEarlierSubmission(issue, await github.listOpenIssues(LABELS.submission))
    : null;
if (earlier?.sameAuthor) {
    await github.upsertComment(issueNumber, COMMENT_MARKERS.duplicate, renderDuplicateComment(earlier));
    await github.removeLabel(issueNumber, LABELS.awaitingReview);
    await github.removeLabel(issueNumber, LABELS.needsChanges);
    await github.addLabels(issueNumber, [LABELS.duplicate]);
    await github.closeIssue(issueNumber, 'duplicate');
    console.log(`#${issueNumber} closed: duplicate of #${earlier.original.number} (${earlier.modId})`);
    process.exit(0);
}

const evaluation = await evaluateIssue(github, { issue, baseDir: REPO_ROOT });
if (earlier) evaluation.errors.push(takenBySubmissionError(earlier));
try {
    const passed = evaluation.errors.length === 0;
    await github.upsertComment(issueNumber, COMMENT_MARKERS.check, renderCheckComment({ errors: evaluation.errors, warnings: evaluation.warnings, evaluation, checkedAt: new Date().toISOString() }));
    await setCheckLabels(github, issueNumber, passed, LABELS);
    console.log(passed
        ? `#${issueNumber} passed: ${evaluation.source.repository}@${evaluation.source.commit}`
        : `#${issueNumber} failed:\n- ${evaluation.errors.join('\n- ')}`);
    process.exitCode = passed ? 0 : 1;
} finally {
    evaluation.cleanup();
}
