/** The workflow a user commits to their repo so Driftwatch checks it in their own GitHub Actions. */
export function workflowYaml(): string {
  return `name: Driftwatch
on:
  schedule:
    - cron: "17 6 * * *" # daily, so a new Stripe release is caught within a day
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  check:
    runs-on: ubuntu-latest
    # For pull requests that fix what breaks, uncomment these four lines and the three under "with".
    # permissions:
    #   contents: write
    #   pull-requests: write
    #   # Also allow Actions to create pull requests: Settings → Actions → General.
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      # Driftwatch reads your installed packages' types. Use your own package manager here.
      - run: npm ci --ignore-scripts
      - uses: codemaddy17/driftwatch@main
        with:
          token: \${{ secrets.DRIFTWATCH_TOKEN }}
          # fix: true
          # anthropic-api-key: \${{ secrets.ANTHROPIC_API_KEY }}
          # test-command: npm test
`;
}
