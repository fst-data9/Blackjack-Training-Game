import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const ACTIONS_APP_ID = 15368;
export const REQUIRED_CHECKS = [
    'Checks and simulation',
    'Desktop and mobile browser behaviour',
    'Production dependency audit',
    'API and PostgreSQL integration',
    'Encrypted database backup and restore',
    'Security scan dependency audit',
    'Container scan (api)',
    'Container scan (postgres)',
    'Container scan (caddy)',
];
const MANIFESTS = new Set(['package.json', 'package-lock.json', 'backend/package.json', 'backend/package-lock.json']);

// Metadata is supplied only by the pinned fetch-metadata action, with signature
// verification enabled. Labels, PR descriptions and titles never grant eligibility.
export function candidateReason(pr, files, metadata, repository, expectedHead) {
    if (pr.state !== 'open' || pr.draft) return 'PR is not open and ready';
    if (pr.user?.login !== 'dependabot[bot]' || pr.user?.type !== 'Bot') return 'PR author is not Dependabot';
    if (pr.base?.ref !== 'main' || pr.base?.repo?.full_name !== repository || pr.head?.repo?.full_name !== repository) return 'PR is not a same-repository main security update';
    if (pr.head.sha !== expectedHead) return 'PR changed since metadata verification';
    if (!['npm', 'npm_and_yarn'].includes(metadata.ecosystem)) return 'Only npm security updates are supported';
    if (!['version-update:semver-patch', 'version-update:semver-minor'].includes(metadata.updateType)) return 'Update is not a patch or minor release';
    if (metadata.maintainerChanges !== 'false') return 'Maintainer changes require review';
    if (metadata.alertState !== 'OPEN' || !/^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i.test(metadata.ghsa || '')) return 'No associated open security advisory';
    const cvss = Number(metadata.cvss);
    if (!Number.isFinite(cvss) || cvss < 7 || cvss > 10) return 'Advisory is below high severity or severity is unknown';
    // Grouped advisories need separate review; metadata alert outputs can describe
    // just one dependency. Keep the first version of automation deliberately narrow.
    if (!metadata.names || metadata.names.split(',').length !== 1 || metadata.group) return 'Grouped updates require review';
    if (!files.length || files.length !== pr.changed_files || files.some(file => !MANIFESTS.has(file.filename) || file.status !== 'modified' || file.previous_filename)) return 'PR changes files outside the dependency manifest allowlist';
    return null;
}

export function assertProtections(rules, branch = 'main') {
    if (!rules.some(rule => rule.type === 'pull_request')) throw new Error(`${branch} must require pull requests`);
    const checks = rules.filter(rule => rule.type === 'required_status_checks' && rule.parameters?.strict_required_status_checks_policy)
        .flatMap(rule => rule.parameters.required_status_checks || []);
    const missing = REQUIRED_CHECKS.filter(name => !checks.some(check => check.context === name && check.integration_id === ACTIONS_APP_ID));
    if (missing.length) throw new Error(`${branch} must require current-branch GitHub Actions checks: ${missing.join(', ')}`);
}

export function checksState(checks) {
    const latest = new Map();
    for (const check of checks) {
        if (check.app?.id !== ACTIONS_APP_ID || !REQUIRED_CHECKS.includes(check.name)) continue;
        if (!latest.has(check.name) || latest.get(check.name).id < check.id) latest.set(check.name, check);
    }
    if ([...latest.values()].some(check => check.status === 'completed' && check.conclusion !== 'success')) return 'failed';
    return REQUIRED_CHECKS.every(name => latest.get(name)?.status === 'completed' && latest.get(name)?.conclusion === 'success') ? 'ready' : 'waiting';
}

export async function run({ event, metadata, repository, token, mode = 'merge', appSlug, request, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), report = console.log, attempts = 24 }) {
    const root = `/repos/${repository}`;
    const prNumber = event.pull_request.number;
    const expectedHead = event.pull_request.head.sha;
    const api = request || (async (method, path, body) => {
        const response = await fetch(`https://api.github.com${path}`, {
            method, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' },
            ...(body ? { body: JSON.stringify(body), headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' } } : {}),
        });
        if (!response.ok) throw new Error(`GitHub API ${method} ${path.split('?')[0]} returned ${response.status}`);
        return response.status === 204 ? null : response.json();
    });
    async function pages(path, key) {
        const items = [];
        for (let page = 1; page <= 30; page++) {
            const result = await api('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
            const batch = key ? result[key] : result;
            if (!Array.isArray(batch)) throw new Error('Unexpected GitHub pagination response');
            items.push(...batch);
            if (batch.length < 100) return items;
        }
        throw new Error('GitHub pagination limit reached; manual review required');
    }
    const pr = await api('GET', `${root}/pulls/${prNumber}`);
    if (mode === 'sync') {
        if (!pr.merged || pr.user?.login !== 'dependabot[bot]' || pr.base.ref !== 'main' || pr.merged_by?.login !== `${appSlug}[bot]`) return report('No security sync is needed for this merge');
        const sha = event.pull_request.merge_commit_sha;
        if (!sha || pr.merge_commit_sha !== sha) throw new Error('Merged security commit changed');
        const comparison = await api('GET', `${root}/compare/dev...${sha}`);
        if (comparison.status === 'behind' || comparison.status === 'identical') return report('dev already contains the security commit');
        const branch = `codex/security-sync-${prNumber}`;
        const existing = await api('GET', `${root}/pulls?state=all&base=dev&head=${encodeURIComponent(`${repository.split('/')[0]}:${branch}`)}`);
        if (existing.length) return report('A security sync PR already exists; resolve or reopen it if needed');
        // Freeze the exact merged commit rather than tracking a moving main branch.
        const refs = await api('GET', `${root}/git/matching-refs/heads/${branch}`);
        const ref = refs.find(item => item.ref === `refs/heads/${branch}`);
        if (ref && ref.object.sha !== sha) throw new Error('Existing sync branch points at another commit');
        if (!ref) await api('POST', `${root}/git/refs`, { ref: `refs/heads/${branch}`, sha });
        const sync = await api('POST', `${root}/pulls`, { base: 'dev', head: branch, title: `Sync security fix #${prNumber} into dev`, body: `Bring the production security fix from #${prNumber} (${sha}) into dev. Review conflicts and merge after CI and security scans pass. This PR is not automatically merged.` });
        return report(`Opened dev security sync PR #${sync.number}`);
    }
    const files = await pages(`${root}/pulls/${prNumber}/files`);
    const reason = candidateReason(pr, files, metadata, repository, expectedHead);
    if (reason) return report(`Manual review: ${reason}`);
    await verifyRules();
    for (let attempt = 0; attempt < attempts; attempt++) {
        const current = await api('GET', `${root}/pulls/${prNumber}`);
        if (current.state !== 'open' || current.draft || current.head.sha !== expectedHead || current.base.ref !== 'main') return report('PR changed or closed; stopping without merging');
        if (current.merge_commit_sha && current.mergeable === true) {
            // Actions attaches PR check runs to the candidate head SHA. Native
            // strict branch rules also require it to be current with main.
            const checks = await pages(`${root}/commits/${expectedHead}/check-runs?filter=latest`, 'check_runs');
            const state = checksState(checks);
            if (state === 'failed') return report('A required check failed; manual review or a fresh automation run is needed');
            if (state === 'ready' && current.mergeable_state === 'clean') {
                await verifyRules();
                const result = await api('PUT', `${root}/pulls/${prNumber}/merge`, { sha: expectedHead, merge_method: 'squash' });
                if (!result.merged) throw new Error('GitHub did not merge the PR');
                return report(`Merged security PR #${prNumber}; the main push triggers the existing production CI/deployment`);
            }
        }
        if (attempt + 1 < attempts) await sleep(30000);
    }
    throw new Error('Checks did not become ready within 12 minutes. Rerun automation after resolving pending checks.');
    async function verifyRules() { assertProtections(await pages(`${root}/rules/branches/main`)); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        if (process.env.SECURITY_AUTOMERGE_ENABLED !== 'true') throw new Error('Security automation is disabled');
        const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
        const metadata = JSON.parse(process.env.DEPENDABOT_METADATA || '{}');
        const report = async message => {
            console.log(message);
            if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${message}\n`);
        };
        await run({ event, metadata, repository: process.env.GITHUB_REPOSITORY, token: process.env.GH_TOKEN, mode: process.argv[2], appSlug: process.env.SECURITY_APP_SLUG, report });
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
