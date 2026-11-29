import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS_APP_ID, REQUIRED_CHECKS, candidateReason, assertProtections, checksState, run } from '../scripts/security-automerge.mjs';

const repository = 'fst-data9/Blackjack-Training-Game';
const head = 'a'.repeat(40);
function fixture() {
    return {
        pr: { number: 100, state: 'open', draft: false, user: { login: 'dependabot[bot]', type: 'Bot' },
            base: { ref: 'main', repo: { full_name: repository } }, head: { sha: head, repo: { full_name: repository } },
            changed_files: 2, mergeable: true, mergeable_state: 'clean', merge_commit_sha: 'b'.repeat(40) },
        files: ['backend/package.json', 'backend/package-lock.json'].map(filename => ({ filename, status: 'modified' })),
        metadata: { ecosystem: 'npm_and_yarn', updateType: 'version-update:semver-patch', maintainerChanges: 'false', alertState: 'OPEN', ghsa: 'GHSA-abcd-1234-efgh', cvss: '9.8', names: 'example', group: '' },
        rules: [{ type: 'pull_request' }, { type: 'required_status_checks', parameters: { strict_required_status_checks_policy: true, required_status_checks: REQUIRED_CHECKS.map(context => ({ context, integration_id: ACTIONS_APP_ID })) } }],
        checks: REQUIRED_CHECKS.map((name, id) => ({ id, name, app: { id: ACTIONS_APP_ID }, status: 'completed', conclusion: 'success' })),
    };
}
test('an individual high/critical patch or minor npm fix is eligible', () => {
    for (const cvss of ['7', '10']) for (const updateType of ['version-update:semver-patch', 'version-update:semver-minor']) {
        const f = fixture(); Object.assign(f.metadata, { cvss, updateType });
        assert.equal(candidateReason(f.pr, f.files, f.metadata, repository, head), null);
    }
});
for (const [name, mutate] of [
    ['routine version update', f => { f.metadata.alertState = ''; f.metadata.ghsa = ''; }],
    ['major release', f => { f.metadata.updateType = 'version-update:semver-major'; }],
    ['lower severity', f => { f.metadata.cvss = '6.9'; }],
    ['unknown severity', f => { f.metadata.cvss = 'unknown'; }],
    ['dismissed advisory', f => { f.metadata.alertState = 'DISMISSED'; }],
    ['missing advisory', f => { f.metadata.ghsa = ''; }],
    ['new maintainer', f => { f.metadata.maintainerChanges = 'true'; }],
    ['grouped dependencies', f => { f.metadata.names = 'one, two'; }],
    ['named group', f => { f.metadata.group = 'security'; }],
    ['non-npm update', f => { f.metadata.ecosystem = 'docker'; }],
    ['human author', f => { f.pr.user.login = 'maintainer'; }],
    ['draft', f => { f.pr.draft = true; }],
    ['closed PR', f => { f.pr.state = 'closed'; }],
    ['dev target', f => { f.pr.base.ref = 'dev'; }],
    ['fork', f => { f.pr.head.repo.full_name = 'other/repo'; }],
    ['changed head', f => { f.pr.head.sha = 'c'.repeat(40); }],
    ['workflow edit', f => { f.files[0].filename = '.github/workflows/ci.yml'; }],
    ['renamed file', f => { f.files[0].previous_filename = 'another.json'; }],
    ['deleted lockfile', f => { f.files[1].status = 'removed'; }],
    ['incomplete file listing', f => { f.pr.changed_files++; }],
]) test(`${name} requires manual review`, () => {
    const f = fixture(); mutate(f);
    assert.ok(candidateReason(f.pr, f.files, f.metadata, repository, head));
});
test('strict branch rules must bind every required check to GitHub Actions', () => {
    assert.doesNotThrow(() => assertProtections(fixture().rules));
    for (const mutate of [
        f => f.rules.shift(),
        f => { f.rules[1].parameters.strict_required_status_checks_policy = false; },
        f => f.rules[1].parameters.required_status_checks.pop(),
        f => { f.rules[1].parameters.required_status_checks[0].integration_id = null; },
    ]) { const f = fixture(); mutate(f); assert.throws(() => assertProtections(f.rules)); }
});
test('missing, skipped, failed, spoofed and rerunning checks never pass', () => {
    const f = fixture();
    assert.equal(checksState(f.checks), 'ready');
    assert.equal(checksState(f.checks.slice(1)), 'waiting');
    for (const conclusion of ['skipped', 'neutral', 'failure', 'cancelled']) {
        assert.equal(checksState([{ ...f.checks[0], conclusion }, ...f.checks.slice(1)]), 'failed');
    }
    assert.equal(checksState([{ ...f.checks[0], app: { id: 123 } }, ...f.checks.slice(1)]), 'waiting');
    assert.equal(checksState([...f.checks, { ...f.checks[0], id: 99, status: 'in_progress', conclusion: null }]), 'waiting');
});

function harness(f = fixture()) {
    const mutations = [], reports = [];
    let reads = 0;
    const options = { repository, event: { pull_request: structuredClone(f.pr) }, metadata: f.metadata, report: message => reports.push(message), attempts: 1,
        request: async (method, path, body) => {
            if (method !== 'GET') { mutations.push({ method, path, body }); return { merged: true }; }
            if (path.endsWith('/pulls/100')) { reads++; return structuredClone(f.pr); }
            if (path.includes('/files?')) return f.files;
            if (path.includes('/rules/branches/')) return f.rules;
            if (path.includes('/check-runs?')) { assert.ok(path.includes(head)); return { check_runs: f.checks }; }
            throw new Error(`Unexpected request ${path}`);
        } };
    return { options, mutations, reports, get reads() { return reads; } };
}
test('merge waits for checks and sends an exact-head lease without bypass', async () => {
    const h = harness();
    await run(h.options);
    assert.equal(h.mutations.length, 1);
    assert.deepEqual(h.mutations[0], { method: 'PUT', path: `/repos/${repository}/pulls/100/merge`, body: { sha: head, merge_method: 'squash' } });
    assert.ok(h.reports[0].startsWith('Merged security PR'));
});
test('unsafe rules, failed checks and stale metadata cannot cause a merge', async () => {
    for (const mutate of [f => { f.rules = []; }, f => { f.checks[0].conclusion = 'failure'; }, f => { f.pr.head.sha = 'c'.repeat(40); }, f => { f.pr.mergeable_state = 'behind'; }]) {
        const f = fixture(), h = harness(f); mutate(f);
        await run(h.options).catch(() => {});
        assert.deepEqual(h.mutations, []);
    }
});
test('rules are rechecked immediately before merging', async () => {
    const h = harness(); const original = h.options.request; let ruleReads = 0;
    h.options.request = async (...args) => {
        if (args[1].includes('/rules/branches/') && ++ruleReads > 1) return [];
        return original(...args);
    };
    await assert.rejects(run(h.options), /must require pull requests/);
    assert.deepEqual(h.mutations, []);
});
test('a new head appearing while checks run stops the old automation', async () => {
    const f = fixture(), h = harness(f); f.checks = []; h.options.attempts = 2;
    h.options.sleep = async () => { f.pr.head.sha = 'c'.repeat(40); };
    await run(h.options);
    assert.deepEqual(h.mutations, []);
    assert.match(h.reports[0], /PR changed/);
});
test('pending checks time out without merging', async () => {
    const f = fixture(), h = harness(f); f.checks = [];
    await assert.rejects(run(h.options), /12 minutes/);
    assert.deepEqual(h.mutations, []);
});
test('dev sync freezes the security merge and never merges dev automatically', async () => {
    const f = fixture(), changes = [], sha = 'd'.repeat(40);
    const options = { mode: 'sync', repository, appSlug: 'security-bot', event: { pull_request: { ...f.pr, merge_commit_sha: sha } }, report: () => {}, request: async (method, path, body) => {
        if (method !== 'GET') { changes.push({ path, body }); return { number: 101 }; }
        if (path.endsWith('/pulls/100')) return { ...f.pr, merged: true, merged_by: { login: 'security-bot[bot]' }, merge_commit_sha: sha };
        if (path.includes('/compare/')) return { status: 'diverged' };
        return [];
    } };
    await run(options);
    assert.equal(changes.length, 2);
    assert.equal(changes[0].body.sha, sha);
    assert.equal(changes[1].body.base, 'dev');
    assert.ok(changes.every(change => !change.path.endsWith('/merge')));
    changes.length = 0; options.appSlug = 'different-app';
    await run(options);
    assert.deepEqual(changes, []);
});
