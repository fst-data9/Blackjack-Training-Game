import { appendFile } from 'node:fs/promises';
import { assertProtections } from './security-automerge.mjs';

// This entry point only makes GET requests. Do not import or invoke merge/sync.
const repository = process.env.GITHUB_REPOSITORY;
async function get(path) {
    const response = await fetch(`https://api.github.com${path}`, {
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GH_TOKEN}`, 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        const message = typeof detail.message === 'string' ? detail.message.slice(0, 250) : 'No error detail';
        throw new Error(`Setup check GET ${path.split('?')[0]} returned ${response.status}: ${message}`);
    }
    return response.json();
}
async function rules(branch) {
    const result = [];
    for (let page = 1; page <= 30; page++) {
        const batch = await get(`/repos/${repository}/rules/branches/${branch}?per_page=100&page=${page}`);
        if (!Array.isArray(batch)) throw new Error(`Unexpected ${branch} rules response`);
        result.push(...batch);
        if (batch.length < 100) return result;
    }
    throw new Error('Rule pagination limit exceeded');
}
async function report(message) {
    console.log(message);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
}
try {
    if (repository !== 'fst-data9/Blackjack-Training-Game') throw new Error('Unexpected repository');
    if (!process.env.GH_TOKEN) throw new Error('App token is missing');
    if (!['false', 'true'].includes(process.env.SECURITY_AUTOMERGE_ENABLED)) throw new Error('SECURITY_AUTOMERGE_ENABLED must be exactly false or true');
    const installation = await get('/installation/repositories?per_page=100');
    if (installation.total_count !== 1 || installation.repositories?.[0]?.full_name !== repository) throw new Error('App token must be scoped to this repository only');
    await report('PASS: App authentication and repository-scoped token. The token action also verified the requested contents/write, pull-requests/write, checks/read and alerts/read permissions.');
    for (const branch of ['main', 'dev']) {
        assertProtections(await rules(branch), branch);
        await report(`PASS: ${branch} requires pull requests and all nine strict GitHub Actions checks.`);
    }
    const root = `/repos/${repository}`;
    const repo = await get(root);
    if (repo.default_branch !== 'main' || !repo.allow_squash_merge) throw new Error('main must be the default branch and squash merging must be enabled');
    const alerts = await get(`${root}/dependabot/alerts?state=open&per_page=1`);
    if (!Array.isArray(alerts)) throw new Error('Unexpected Dependabot alerts response');
    await report('PASS: Dependabot alert access. Alert details and credentials are not printed.');
    const [pulls, checks] = await Promise.all([
        get(`${root}/pulls?state=open&per_page=1`),
        get(`${root}/commits/main/check-runs?per_page=1`),
    ]);
    if (!Array.isArray(pulls) || !Array.isArray(checks.check_runs)) throw new Error('Unexpected PR/check response');
    await report('PASS: Pull-request and check-run API access; main/default-branch and squash configuration.');
    await report(`Security automation setting: ${process.env.SECURITY_AUTOMERGE_ENABLED === 'true' ? 'ENABLED' : 'DISABLED'}. This preflight never merges, opens a PR, changes settings or deploys. A real eligible Dependabot fix is still needed to observe the full release.`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
