# Release

Merge to `main` and the `build` workflow tests the app, builds all five installers and
publishes the next version with checksums and a source zip.

- The version is the newest tag with its patch number plus one. To release a new minor or
  major version, raise `version` in `src-tauri/tauri.conf.json` (for example to `0.2.0`).
- Changes that only touch `site/`, `docs/` or Markdown files do not build or release.
- Put `[skip release]` in the commit subject to build without publishing.
- To get installers from a branch, open Actions › build › Run workflow and pick the branch.
- The website links to `releases/latest/download/<file>`, so it always serves the newest one.

Pull requests only run the tests and check that the Mac and 32-bit Windows code compiles.

If GitHub has no free Mac, a Mac job is cancelled after 15 minutes. Open the run and press
**Re-run failed jobs**; nothing is published until every job passes.

## Stop computers from blocking the app

Macs and Windows PCs block apps when they cannot verify who made them. Code cannot fix that:
Apple and Microsoft each have to know the publisher. Both setups below are one time, and the
workflow picks them up on the next release.

### Mac: Apple Developer Program (paid, yearly)

1. Join at <https://developer.apple.com/programs/>.
2. Create a **Developer ID Application** certificate and export it from Keychain Access as a
   `.p12` file with a password.
3. Create an app-specific password at <https://account.apple.com>.
4. In GitHub, open Settings › Secrets and variables › Actions and add these **secrets**:

| Secret | Value |
| --- | --- |
| `APPLE_CERTIFICATE` | The `.p12` file as text: `base64 -i cert.p12 \| pbcopy` |
| `APPLE_CERTIFICATE_PASSWORD` | The password you gave the `.p12` |
| `APPLE_SIGNING_IDENTITY` | `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID` | Your Apple account email |
| `APPLE_PASSWORD` | The app-specific password |
| `APPLE_TEAM_ID` | The 10 characters in brackets above |

The next release is signed and notarized, and Macs open it without a warning. Notarization
adds a few minutes of waiting for Apple. macOS treats the signed app as new, so people who
already use Sayvane allow the microphone and Accessibility once more.

### Windows: Microsoft Store

Microsoft signs Store apps itself, so they also install on PCs with Smart App Control.

1. Register at <https://storedeveloper.microsoft.com> with an **individual** account. Start on
   that page: it is the one for free individual registration. Microsoft asks for an ID check.
   Then open Partner Center, choose Apps and games › New product › MSIX or PWA app, and
   reserve the name Sayvane.
2. Open Product management › Product identity and copy the values into GitHub, this time as
   **variables**:

| Variable | Value in Partner Center |
| --- | --- |
| `MSSTORE_IDENTITY_NAME` | Package/Identity/Name |
| `MSSTORE_PUBLISHER` | Package/Identity/Publisher (starts with `CN=`) |
| `MSSTORE_PUBLISHER_NAME` | Package/Properties/PublisherDisplayName |

3. Run the workflow. Download the `store-x64`, `store-arm64` and `store-x86` artifacts and
   upload the three `.msix` files to one Store submission.
4. The Store asks why the app needs `runFullTrust`. It types into other apps and listens for a
   global shortcut.

Known gaps in the Store version: "Launch at login" has no effect yet, because Store apps need
a different startup setting, and the package has not been tried on a real PC.

The `.exe` installers stay unsigned. To sign those too, get a certificate from a provider that
signs from the command line and set `bundle.windows.signCommand`. Tauri then signs the app,
the speech worker, the uninstaller and the installer.

## Before the first signed release

- Freeze `applicationId` and `storageNamespace` in `branding/brand.json`. They key the data
  folder, saved keys and the Mac bundle ID.
- Install each file on a clean machine, install a model, disconnect the network and dictate.
  Record results in `docs/compatibility.md`.
- Add full license texts to `THIRD_PARTY_NOTICES.md` (`cargo about generate`,
  `pnpm licenses list --prod`).

Never mark signing or clean-machine checks as done unless they happened.
