# Releasing Before & After

Use the same version in `package.json` and `plugins/before-after/plugin.toml`. Run `bun install && bun run check`, check `npm publish --dry-run`, then commit and push an annotated tag such as `v0.1.0`. Attach the Rune ZIP to the GitHub release:

```sh
tag="v$(node -p 'require("./package.json").version')"
asset_dir="$(mktemp -d)"
git archive --format=zip --output="$asset_dir/before-after-rune.zip" "${tag}:plugins" before-after
gh release create "$tag" "$asset_dir/before-after-rune.zip" --verify-tag --generate-notes
```

## First npm publication

The package has to exist in npm before a Trusted Publisher can be assigned. From the released checkout, sign in, stage the package, and approve it when ready. `npm stage publish` runs the package's prepublish checks; approval requires npm two-factor authentication.

```sh
git switch --detach v0.1.0
bun install --frozen-lockfile
bun run check
npm login
npm stage publish --access public
npm stage list opencode-before-after
npm stage approve <stage-id>
```

## Connect npm to GitHub Actions

Open [the package settings](https://www.npmjs.com/package/opencode-before-after/access) and add a **Trusted Publisher** for **GitHub Actions**:

| Setting | Value |
| --- | --- |
| Organization or user | `dbpolito` |
| Repository | `opencode-before-after` |
| Workflow filename | `publish.yml` |
| Environment | Leave blank |
| Allowed actions | Enable direct publishing with `npm publish` |

Then enable the workflow in [GitHub Actions variables](https://github.com/dbpolito/opencode-before-after/settings/variables/actions) by creating `NPM_TRUSTED_PUBLISHING` with the value `true`, or run:

```sh
gh variable set NPM_TRUSTED_PUBLISHING --body true --repo dbpolito/opencode-before-after
```

npm asks for a first successful Trusted Publishing run within two days of configuration. Set up the connection when the next unpublished stable version is ready. Stable GitHub releases then publish through OIDC, with no npm token. An already-published version must not be published again. For an existing GitHub release whose npm version is still unpublished, open **Actions → Publish to npm → Run workflow** and enter the stable tag.
