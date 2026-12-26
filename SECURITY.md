# Revloguum Security Policy

## Supported Versions

Security fixes are developed for the latest version on the default branch. Older builds may not receive fixes.

## Reporting a Vulnerability

Use GitHub private vulnerability reporting for this repository when it is available. Include the affected version, platform, reproduction steps, impact, and any suggested remediation.

Do not publish exploit details, private vehicle data, decrypted files, passwords, keys, or backup contents in a public issue. If private reporting is unavailable, open a minimal public issue asking the maintainer for a private contact channel without including sensitive details.

## Security Scope and Goals

Revloguum is intended to be a local-first mobile application. Its security goals are to:

- protect persisted vehicle data from casual offline access;
- keep encryption keys out of application files and source code;
- protect exported backups with a user-supplied password;
- detect modification of authenticated encrypted media and backups;
- avoid server-side exposure of personal vehicle data by design.

Sensitive data includes vehicle details, odometer history, service records, fuel entries, open fuel receipts, payments, notes, vehicle, service, cost, and fuel-receipt photos, document metadata, document pages, and exported reports or backups.

## Current Implementation

The following describes how the current source code is intended to work. It is not a guarantee that the implementation is complete, defect-free, correctly integrated into every build, or resistant to a determined attacker. Independent review and device-level verification are still required.

### Database

- [app.json](app.json) configures Expo SQLite to use SQLCipher.
- The source code attempts to generate a random 32-byte database key on first use.
- The implementation requests the key from platform keychain/keystore storage rather than intentionally writing it to the database or source tree.
- The database initialization code requests foreign keys, secure deletion, cipher memory security, and full synchronous writes.

Relevant code: [database.ts](src/data/db/database.ts), [keyGenerator.ts](src/security/keyGenerator.ts), and [keyManager.ts](src/security/keyManager.ts).

### Persistent Images and Document Pages

- The source code attempts to encrypt new vehicle, service, cost, and open-fuel-receipt photos, plus document pages, individually before storing managed copies in the app's persistent directory.
- The media helper is implemented using AES-256-GCM and requests a fresh random 12-byte IV and authentication tag for each file.
- Document pages are routed through the same helper as other managed images.
- Import code is intended to encrypt imported media again with the destination device's database key.
- The purchase-price migration code is intended to transfer legacy cost notes and encrypted image/page references into a vehicle-owned document before deleting the old cost rows. It is not intended to decrypt or rewrite the referenced media.

Relevant code: [imageEncryption.ts](src/security/imageEncryption.ts) and [SQLiteDocumentRepo.ts](src/data/repositories/SQLiteDocumentRepo.ts).

### Backups

- Backup code is intended to include database records and referenced media and document pages.
- Backup export code is intended to fail when a referenced vehicle, service, cost, or document image cannot be read instead of silently omitting it.
- The current implementation requests a 32-byte random salt and uses PBKDF2-HMAC-SHA256 with 650,000 iterations to derive a 256-bit key from the user's password. Header decoding is intended to reject iteration counts below 600,000 and above 5,000,000.
- The legacy JSON envelope uses AES-256-GCM with a requested fresh 12-byte IV. The streaming container is intended to use a random 8-byte nonce prefix from the header plus the block index as the 12-byte nonce, and to authenticate the header bytes, block index, and final-block flag as additional data.
- Backup image files are intended to be namespaced by the backup key generation. Files and manifests of older key generations are intended to be kept while retained database backups still reference them.
- Import code attempts to reject an invalid envelope, wrong password, authentication failure, or malformed core data before committing records. It also attempts to skip missing or unreadable optional images and invalid optional notes and to report them in the completion summary.
- Import is implemented with merge/replace-by-identifier semantics rather than a destructive full-database replacement.
- The source code is intended to recognize both the legacy JSON envelope and the streaming backup container, and to reject backups from a newer database schema version.
- Backup and PDF export code is intended to exclude open fuel receipts and their photos. Import code is intended to avoid cascading deletion of those local receipts when a vehicle is updated.
- Auto-backup code is intended to write encrypted database snapshots and re-encrypted images into a user-selected folder and to store its backup password in platform secure storage without biometric protection so a run can read it. This is a convenience boundary, not a guarantee of folder integrity or availability.
- The code includes a compatibility path for backups created using the historical authenticated app identifier.

Backup compatibility is security-sensitive. Authenticated metadata, envelope versions, KDF parameters, and cipher parameters must not be changed without an explicit compatibility path for existing `.rvlg` files.

Relevant code: [useExport.ts](src/hooks/useExport.ts).

These descriptions have not been independently audited and must not be treated as a promise that data is encrypted in every state or build.

### Local Notifications

Reminder content is intended to be generated locally from vehicle, service, payment, and open-fuel-receipt data. Notifications are scheduled through the operating system. The source code is intended to combine open-receipt reminders at identical trigger times and not request notification permission on their behalf. Notification previews may expose their text on a lock screen according to the user's system settings.

## Plaintext Boundaries

Encryption at rest does not mean data is encrypted at every moment:

- Data is decrypted in application memory while it is displayed or processed.
- Image and document previews are written to the app cache after decryption.
- Generated PDF reports are plaintext files in the app cache and remain plaintext when shared or saved.
- The operating system may copy selected imports and generated exports into temporary cache locations.
- A backup password protects the `.rvlg` backup but does not protect a generated PDF.

Users should treat unlocked devices, notification previews, screenshots, PDFs, and external share destinations as sensitive.

## Privacy and Data Handling

This section describes the current open-source application. Distributors who modify the app, add services, or publish a build under another identity must review and update it.

### Locally Stored Data

Depending on use, the app may store vehicle details and odometer values; service, fuel, cost, and payment records; notes and dates; photos and document pages; reminder settings; and interface preferences. The implementation is designed to keep core records in the local app database and managed media in app storage.

### Data Collection

The current source code contains no Revloguum account system, advertising SDK, analytics integration, or application backend intended to receive personal vehicle records. This does not control data processing by operating systems, app stores, build providers, devices, forks, or destinations selected through the system sharing interface.

### Permissions

- Camera access is intended to be requested when the user chooses to capture a vehicle, service, cost, or fuel-receipt photo, or a document page, including when the optional cold-start fuel camera is enabled.
- Photo-library access is intended to be used when the user selects a vehicle, service, or cost photo, or a document page through the platform picker.
- The app is not intended to request microphone or audio-recording permission.
- Notification permission may be requested for enabled service/payment reminders. Open-fuel-receipt reminders are intended not to request it themselves and to be skipped without it. The operating system controls lock-screen visibility.
- The system document picker and sharing interface are intended to be used for user-directed backup and report operations.

### Exports and Sharing

The backup implementation is intended to password-protect `.rvlg` files, but this property is not guaranteed without independent verification. Generated PDF reports are plaintext and may contain sensitive records and media. Once a file leaves the app, its retention and protection depend on the selected destination and the user.

The PDF export code is intended to resize exported copies of images, including document pages, to a maximum 1800-pixel longest edge and to JPEG-compress them at 75% quality to limit Android rendering memory. The encrypted source files are not intentionally modified. The generated PDF remains plaintext in the app cache and after sharing.

### Retention and Deletion

Data normally remains until it is edited or deleted, the in-app delete-all flow is used, app storage is cleared, or the app is uninstalled according to operating-system behavior. The in-app delete-all flow is intended to remove database records, managed media, auto-backup/notification/fuel settings and the Clear View preference, plus local backup/PDF cache artifacts and interrupted backup status. Backups saved in a user-selected external backup folder are not deleted by Revloguum. Open fuel receipts are intended to follow the selected 1/7/30/90-day retention period, or to remain until completed/discarded when set to never. Startup cleanup code is intended to remove orphaned encrypted images and receipts with missing files while preserving media referenced by vehicles, services, costs, documents, and valid receipts. Deletion code attempts to remove associated managed media, but immediate or forensic deletion from flash storage, caches, system backups, exports, or other apps is not guaranteed. Decrypted receipt previews are temporary cache artifacts like other image previews.

## Threat Model

### Considered

- An attacker obtains copied application files without access to the unlocked runtime or OS key storage.
- An attacker obtains an exported encrypted backup.
- Stored encrypted media or backup ciphertext is modified.
- A locked device is accessed opportunistically without its unlock credentials.

### Out of Scope

- A rooted or jailbroken device with malware able to inspect process memory or bypass OS access controls.
- Keyloggers, screen capture, accessibility abuse, or malicious keyboards on an unlocked device.
- Compromise of an external app, cloud drive, messenger, or recipient selected by the user for sharing.
- Weak, reused, disclosed, or socially engineered backup passwords.
- Guaranteed forensic erasure from flash storage, operating-system caches, backups, or external destinations.

## Release Verification

Security-sensitive releases should manually verify:

1. A fresh install creates a keyed SQLCipher database and an unkeyed open cannot read it.
2. Vehicle, service, cost, and document images are not stored as plain JPEG or PNG files in persistent app storage.
3. A backup imports with the correct password and fails with a wrong password.
4. Modifying encrypted backup bytes causes authentication failure.
5. Vehicle profile values, service, fuel, cost entries and their photos, intervals, custom types, documents, and document page order survive backup and restore.
6. Imported images and document pages are encrypted under the destination device key.
7. Deleting a document or its vehicle/service/payment owner removes its managed encrypted pages; deleting a cost removes its managed photos.
8. PDF options include or omit selected sections and details; verify entry photos/scans and the separate vehicle cover photo follow the selected options, document page images follow the selected Documents/Images combination, vehicle values appear only when payment history, cost amounts, and vehicle values are enabled, and grouped services retain per-entry costs and notes with shared photos at the end; on Android verify document pages remain visible and stored originals are unchanged.
9. Upgrade a database containing purchase-category costs with notes, cost photos, and attached documents; verify the purchase total is on the vehicle profile, migrated material appears in vehicle documents, old cost entries/category are gone, and media remains readable.
10. Restore an older backup containing purchase-category costs and verify the same migration, then export and restore the resulting backup.
11. Restore a valid backup with one missing or unreadable image and one invalid optional note; verify other records import, skipped items are reported with locations, and malformed core records still leave the database unchanged.
12. Interrupt capture before and after the receipt insert, remove one photo from a multi-photo receipt, and restart; verify orphan/missing-file cleanup preserves every referenced vehicle, service, cost, and document image. Repeat retention checks for 1/7/30/90 days and never.
13. Verify open receipts are absent from backups/PDFs and survive importing a backup with the same vehicle ID. Test combined reminders at identical trigger times, separate notifications at different trigger times, one follow-up, denied permissions, warm/cold notification taps, and cancellation after completion/discard.
14. Run a manual export and an automatic folder backup, verify the stored image files and manifest can restore on the same and a fresh device, test a wrong password, interrupt and rerun, and confirm rotation keeps the old backup until the new one is verified.

The repository currently has limited automated tests for backup primitives, but no automated security test suite covering the checks above. TypeScript compilation and unit tests do not replace these device checks or an independent security review.

## Dependency Advisory Status

As of 2026-12-26, `npm audit --omit=dev` reports 8 transitive advisories: 5 moderate and 3 high.

- High-severity findings affect `domutils` and `image-size` through Expo/React Native tooling.
- Moderate findings affect `css-what`, `css-select` and `minimatch` through `react-native-svg`, `@expo/fingerprint` / Expo tooling.
- `npm audit fix --force` proposes breaking downgrades (for example `react-native-svg` 10 or `expo` 52) and must not be applied blindly.

These are upstream transitive dependencies rather than application-owned cryptographic code, but they still require review before a production binary release. Update only to versions supported by the active Expo SDK, run native regression tests after upgrading, and rerun the audit. Do not process untrusted project assets with affected build tooling.

## Hardening Opportunities

- Expand automated backup compatibility and corruption tests.
- Add automated lifecycle tests for encrypted files and cascading deletion.
- Resolve or formally assess the currently reported transitive dependency advisories.
- Add optional biometric or inactivity locking for sensitive views and exports.
- Minimize and explicitly clean decrypted cache artifacts after use.
- Obtain an independent cryptographic and mobile-platform security review before making high-assurance claims.
