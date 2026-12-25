# Contributing to Docker Manager

Thanks for helping out! This guide covers how work flows from an idea to `main`: branches, commits, issues, pull requests and the checks CI runs.

## Branches

| Branch | Role | Who writes to it |
| --- | --- | --- |
| `main` | Stable, released code. Always deployable. | PRs from `staging` (releases) and `hotfix/*` only |
| `staging` | Development branch. Integration of finished work. | PRs from work branches |
| `<type>/<issue>-<desc>` | Your work, branched from `staging` | You |
| `hotfix/<issue>-<desc>` | Urgent fix for `main`, branched from `main` | You |

**All new work targets `staging`, never `main`.** The `Conventions` workflow fails any PR into `main` that doesn't come from `staging` or a `hotfix/*` branch.

```text
feat/12-webhooks ──┐
fix/15-pull-status ┼──▶ staging ──(release PR)──▶ main
docs/18-readme ────┘                               ▲
                              hotfix/21-crash ─────┘ (then main is merged back into staging)
```

### Branch names

`<type>/<issue-number>-<short-kebab-description>`, using the commit types below:

```text
feat/12-container-logs
fix/15-pull-status-stuck
docs/18-api-examples
```

## Commits: Conventional Commits

Every commit follows [Conventional Commits](https://www.conventionalcommits.org/). CI lints every commit in a PR with commitlint (`.commitlintrc.json`).

```text
<type>(<scope>): <subject>

[optional body: what and why, wrapped at 100 characters]

[optional footer: Closes #12, BREAKING CHANGE: ...]
```

**Types**

| Type | Use for |
| --- | --- |
| `feat` | A new feature |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `style` | Formatting, no behaviour change |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf` | Performance improvement |
| `test` | Adding or fixing tests |
| `build` | Build system or dependencies (`pom.xml`, `package.json`) |
| `ci` | CI configuration (`.github/`) |
| `chore` | Maintenance that doesn't touch the above |
| `revert` | Reverting a previous commit |

**Scopes** (optional, but please use one): `backend`, `frontend`, `api`, `containers`, `images`, `events`, `ui`, `ci`, `deps`, `docs`, `release`.

**Rules**

- Subject in the imperative mood, starting lowercase, no trailing period: `add`, not `Added` or `adds.`
- Header at most 100 characters.
- Breaking API changes: add `!` after the type/scope **and** a `BREAKING CHANGE:` footer.
- Reference issues in the footer: `Closes #12`.

**Examples**

```text
feat(events): stream container events over server-sent events
fix(images): keep pull status FAILED when the registry returns an error item
docs: document the events endpoint
refactor(backend)!: rename /container to /containers

BREAKING CHANGE: clients must call /api/v1/containers.
```

## Issues

Use the issue forms (**Bug report** or **Feature request**); blank issues are disabled. Titles follow the same pattern as commits, so an issue title can become the PR title as is:

```text
fix(containers): remove button does nothing for paused containers
feat(events): send alerts to a slack webhook
```

- One problem or feature per issue.
- Bugs need steps to reproduce and your environment (OS, Docker, Java and Node versions, commit).
- Comment on an issue before starting on it, so work isn't duplicated.

## Pull requests

1. Branch from an up-to-date `staging`:
   ```bash
   git switch staging && git pull
   git switch -c feat/12-container-logs
   ```
2. Keep the PR focused: one issue per PR.
3. Open the PR **against `staging`**. Title: `<type>(<scope>): <subject>`. CI checks the title format too.
4. Fill in the template, link the issue (`Closes #12`), add screenshots for UI changes.
5. All required checks must pass and review conversations must be resolved. No approval is required
   while the project has a single maintainer; this will become one approval once there are more.
6. PRs into `staging` are **squash-merged**, so the PR title becomes the commit on `staging`.

### Releases (`staging` → `main`)

Open a PR from `staging` to `main` titled `chore(release): promote staging`. Merge it with a **merge commit** (not squash), so `main` and `staging` share history and every commit stays visible to the release tooling.

## Versioning

The project follows [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`). Versions are never
chosen by hand: on every push to `main`, the `Release` workflow runs
[semantic-release](https://semantic-release.gitbook.io/), which reads the commits since the last tag and:

| Commits since the last release                         | Bump  | Example           |
| ------------------------------------------------------ | ----- | ----------------- |
| `BREAKING CHANGE:` footer or `!` (`feat(api)!: …`)     | major | `1.4.2` → `2.0.0` |
| `feat`                                                 | minor | `1.4.2` → `1.5.0` |
| `fix`, `perf`, `refactor`, `revert`                    | patch | `1.4.2` → `1.4.3` |
| only `docs`, `style`, `test`, `build`, `ci`, `chore`   | none  | no release        |

It then creates the `vX.Y.Z` tag and a GitHub Release with generated notes, and comments on the issues and
PRs it includes. Configuration: `.releaserc.json`.

- **Git tags are the source of truth.** The versions in `backend/pom.xml` and `frontend/package.json` are
  not updated by releases (`main` is protected, so CI does not commit to it).
- We are in `0.x`: the API can still change. `1.0.0` is cut deliberately, with a commit carrying a
  `BREAKING CHANGE:` footer that describes the stable API.
- Since releases are computed from commit messages, the PR title (which becomes the squash commit) matters:
  pick the type that matches the user-visible effect.

### Hotfixes

Branch `hotfix/<issue>-<desc>` from `main`, open the PR against `main`, and after merging open a PR from `main` to `staging` so the fix isn't lost.

## Local setup

Requirements: **Java 21**, Maven 3.9+, **Node.js 22** (≥ 20.9), Docker Engine.

> Lombok in this project does not compile with JDK 22+. If your default JDK is newer, run Maven with
> `JAVA_HOME=/path/to/jdk-21 mvn ...`

```bash
# Backend: http://localhost:8080
cd backend
mvn spring-boot:run

# Frontend: http://localhost:3000 (proxies /api to the backend)
cd frontend
npm ci
npm run dev
```

Set `BACKEND_URL` if the API isn't on `http://localhost:8080`.

## Checks: run them before pushing

CI (`.github/workflows/ci.yml`) runs these on every push and PR to `main` and `staging`:

```bash
# Backend
cd backend && mvn -B verify

# Frontend
cd frontend && npm run lint && npm run typecheck && npm run build
```

`Conventions` (`.github/workflows/conventions.yml`) checks the branch policy, the PR title and every commit message.

Dependabot opens weekly dependency PRs against `staging`.

## Repository settings (maintainers)

Branch protection lives in GitHub, not in the repository. Current configuration:

- **`main`** and **`staging`**: changes only through a PR; required checks `Backend · build & test`,
  `Frontend · lint, typecheck & build`, `Branch policy`, `PR title` and `Commit messages`; branches must be
  up to date; conversations must be resolved; force pushes and deletion are blocked. No approval is
  required (single maintainer), and admins can bypass in an emergency.
- **Default branch**: `staging`, so new PRs target it automatically.
- **Merge buttons**: squash (work → `staging`) and merge commits (`staging` → `main`); rebase merging is off.
  Head branches are deleted automatically after merging.
