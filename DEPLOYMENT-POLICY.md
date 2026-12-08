# GatherPlay deployment policy

## Why deployments are manual

Vercel Hobby has a rolling limit of 100 deployments per 24 hours. Git-connected Vercel projects ordinarily create a deployment for every pushed commit. GatherPlay therefore disables automatic Git deployments with `vercel.json`; normal development pushes must not consume Vercel deployments.

This setting does not turn off GitHub Actions and does not change the currently active production deployment. It only stops Vercel's automatic deployment from Git pushes. A release owner can still create a deployment manually from a reviewed Git commit in the Vercel dashboard.

## Required validation

The GitHub Actions workflow `.github/workflows/ci.yml` runs on pull requests to `main`, pushes to `main`, and manual workflow dispatch. It installs dependencies and runs:

1. `npm run test --if-present`
2. `npm run typecheck --if-present`
3. `npm run build`

The optional checks run whenever the relevant script is defined. The Human Bingo feature branch defines both test and typecheck scripts. The build also runs the repository's `prebuild` test hook. A release must use the exact commit SHA that passed CI.

## Preview release

Create a Preview deployment only at a meaningful testing milestone:

1. Confirm the PR's `CI / validate` check passed for the exact commit SHA.
2. Open the GatherPlay project in Vercel and choose **Deployments → Create Deployment**.
3. Select the reviewed branch or commit SHA, and make sure the target uses Preview environment variables.
4. Test the database health endpoint and the complete host/player/Big Screen workflow.

Ordinary commits and draft work should not produce Preview deployments.

## Production release

1. Require the PR's `CI / validate` check to pass before merging to `main`.
2. Complete Preview smoke testing and review.
3. Create the Production deployment manually from the exact reviewed commit on `main`.
4. Verify the production health endpoint and critical user flows before sharing the production URL.

Do not promote an unverified Preview deployment as the final release. Production environment variables can differ from Preview, so the Production target must receive its own smoke test.

## Main-branch protection

In GitHub repository settings, protect `main` with a pull-request requirement and require the status check **CI / validate**. Disable force pushes and prevent bypass where the available GitHub plan/settings permit it.

The connected GitHub integration used for this task does not expose the repository ruleset write permission, so this branch-protection step must be enabled by a repository administrator in GitHub Settings.
