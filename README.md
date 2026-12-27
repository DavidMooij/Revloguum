# Revloguum

Revloguum is a local-first vehicle journal for tracking maintenance, fuel, recurring payments, documents, and ownership costs without requiring an account or application backend.

## Where did I put the service invoice?

Your vehicle's history lives everywhere. A spreadsheet you stopped updating. Invoices in a drawer. Photos in your gallery. A tire change you can't remember. When someone asks what the motorcycle or car really costs you, you have no idea.

So you try a tracking app. That should fix it, right?

I did exactly that, and built my own. Then I noticed something uncomfortable: I wasn't using it either.

Not because it lacked features. Because logging takes too long at the moment you least want to do it: at the pump. So I did what I always did. Snap a photo of the pump, snap a photo of the odometer, promise to enter it at home. And often forgot.

That's the problem Revloguum is built around.

## Tap, photo, done

No form at the pump. Your photos wait in a receipt inbox. A reminder and a dashboard hint make sure they don't get forgotten. At home you only review, put in some data and confirm. The date comes from the photo, not from when you got around to it.

## Everything else gives you the overview you were missing

- **One place for everything.** Fuel, service, costs, recurring payments, documents, tires.
- **Your data stays yours.** Encrypted local database, encrypted export, no account, no cloud account or backend.
- **What it really costs.** Cost per km, including depreciation.
- **A timeline of your vehicle.**
- **Reminders** for service and payments, by km and by time.

**Log a fill-up in 5 seconds.**

## Download

The latest stable Android release is [Revloguum v2.0.0](https://github.com/DavidMooij/RevLog/releases/tag/v2.0.0). Download [Revloguum-v2.0.0.apk](https://github.com/DavidMooij/RevLog/releases/download/v2.0.0/Revloguum-v2.0.0.apk) from GitHub Releases. Android 7.0 or later is required.

The APK is distributed directly through GitHub and is not available from Google Play. Android may ask for permission to install apps from the download source.

## Screenshots

<table>
	<tr>
		<td align="center" width="33%">
			<img src="assets/screenshots/dashboard.jpg" width="240" alt="Dashboard with vehicle status, last fuel entry, and upcoming tasks"><br>
			<strong>Dashboard</strong><br>
			<sub>Last fuel entry, open receipt hint, odometer, overdue services, upcoming payments, and quick fuel access.</sub>
		</td>
		<td align="center" width="33%">
			<img src="assets/screenshots/garage.jpg" width="240" alt="Garage with vehicle photo, odometer, and navigation tiles"><br>
			<strong>Garage</strong><br>
			<sub>Swipe between vehicles and jump into services, timeline, payments, or analytics.</sub>
		</td>
		<td align="center" width="33%">
			<img src="assets/screenshots/timeline.jpg" width="240" alt="Vehicle timeline with mixed fuel, service, cost, and odometer entries"><br>
			<strong>Timeline</strong><br>
			<sub>Chronological history across fuel, services, costs, and manual odometer readings.</sub>
		</td>
	</tr>
	<tr>
		<td align="center" width="33%">
			<img src="assets/screenshots/service-history.jpg" width="240" alt="Filterable service history with an add button"><br>
			<strong>Service history</strong><br>
			<sub>Search and filter maintenance records, grouped workshop visits, notes, costs, and service types.</sub>
		</td>
		<td align="center" width="33%">
			<img src="assets/screenshots/vehicle-management.jpg" width="240" alt="Vehicle management with fuel history, intervals, documents, and open receipts"><br>
			<strong>Vehicle management</strong><br>
			<sub>Fuel history, service intervals, payment intervals, documents, and open fuel receipts in one place.</sub>
		</td>
		<td align="center" width="33%">
			<img src="assets/screenshots/statistics.jpg" width="240" alt="Vehicle statistics with metrics and cost charts"><br>
			<strong>Statistics</strong><br>
			<sub>Compare fuel, mileage, service, payment, and cost trends, including cost per km.</sub>
		</td>
	</tr>
</table>

Screenshots show the English interface. Revloguum also includes a complete German interface. Vehicle photos and values shown here are demonstration data.

See [SCREENSHOTS.md](SCREENSHOTS.md) for the full gallery with descriptions.

## Features

- Manage multiple motorcycles, cars, and other vehicles
- Record individual services or grouped workshop visits with notes and photos
- Track fuel entries, consumption, prices, and mileage
- Capture fuel-receipt photos now and complete the fuel entry later with local reminders
- Record vehicle purchase and residual values for full-cost analysis
- Track one-time costs with photos and recurring payment intervals
- Configure service and payment reminders as local notifications
- Store multi-page vehicle documents and attach service or cost photos from camera or gallery
- Review cost, fuel, mileage, service, and tyre statistics
- Generate configurable vehicle reports as PDF
- Export and restore password-protected backups, including automatic backups to a chosen folder on Android
- Switch between English and German
- Use the optional Clear View readability mode

The complete functional behavior and known calculation limits are documented in [USECASES.md](USECASES.md).

## Roadmap

The roadmap reflects current priorities and may change as implementation and testing progress.

### v3.0 exploration

- **One camera route, many doors:** Open fuel-receipt capture from an app icon shortcut, a Quick Settings tile, or a home screen widget through the same deep link.
- **Cloud sync between devices:** Research whether Revloguum should expand beyond its local-only model to support optional cross-device sync, and evaluate whether a useful approach can meet appropriate privacy and security standards.
- **Connected vehicles:** Explore how Revloguum could connect to vehicles through CAN bus, OBD-II, manufacturer interfaces, or other suitable protocols, and discover which useful integrations are technically feasible, safe, and legally viable.
- **OCR at the pump:** Explore on-device recognition that reads the odometer from a photo first and later the pump display (litres, price) to prefill the fuel form. Recognized values stay editable and are confirmed by the user.
- **Detailed tyre analysis:** Explore a dedicated tyre model with tyre sets, position, season, tread depth, age and cost instead of deriving everything from "tyre change" service entries.
- **Private trip journal:** Explore a private, local-only journal for rides and moments with photos, notes and optional locations.
- **Custom dashboard charts:** Explore letting users add, configure, reorder and save their own charts (metric, chart type and period).
- **Units and currencies:** Explore kilometres/miles and currency preferences without silently relabelling stored values; define whether values are converted or only displayed differently.
- **Performance improvements (optional):** Consider faster image loading and reducing delays when opening the app or individual records.

## Privacy and Security

Core vehicle data is stored on the device. Revloguum has no account system and the application code is not intended to send personal vehicle data to a Revloguum backend or analytics service.

- The project is configured to use SQLCipher for SQLite.
- The source code attempts to encrypt managed persistent photos and document pages.
- The backup implementation is intended to use password-based authenticated encryption.
- PDF reports are not encrypted and may contain sensitive information.
- Sharing a PDF or backup sends it to a destination chosen through the operating system.

See [SECURITY.md](SECURITY.md) for data handling, permissions, the threat model, implementation details, limitations, and vulnerability reporting. These mechanisms have not been independently audited and are not security guarantees.

## Technology

- React Native 0.86 and React 19
- Expo SDK 57
- TypeScript
- Expo SQLite with SQLCipher
- React Navigation
- Zustand
- i18next

The code is organized as `domain -> data -> hooks -> screens`. Persistence belongs in SQLite repositories, shared application state belongs in Zustand, and navigation belongs in React Navigation.

## Development

### Platform status

Revloguum is developed primarily for Android and the current application flows have been tested there. iOS support is configured in the project, but the app has not yet been tested on an Apple device or iOS simulator. iOS behavior, layout, permissions, notifications, encryption integration, backup/restore, and PDF sharing may therefore differ or require additional work.

### Prerequisites

- Node.js 22 or newer (required by the automated tests) and npm supported by the installed Expo SDK
- Android Studio and an Android SDK for Android development
- macOS with Xcode for iOS development
- A simulator/emulator or physical development device

Revloguum uses native modules including SQLCipher and platform key storage. Use a native development build; Expo Go is not a supported runtime for the complete app.

### Install and run

```bash
npm ci
npx expo run:android
```

On macOS, `npx expo run:ios` starts the currently unverified iOS development build. `npm start` starts the Expo development server for an already installed compatible development build.

Fork maintainers should replace the Expo owner/project ID, Android package name, and iOS bundle identifier in [app.json](app.json) before publishing builds under their own identity. Build profiles are defined in [eas.json](eas.json).

### Validation

```bash
npm test
./node_modules/.bin/tsc --noEmit --pretty false
git diff --check
```

The automated tests currently cover backup streaming, backup record/table handling, auto-backup helpers, and legacy purchase-cost import migration. Other security-sensitive and user-facing changes still require focused manual testing on the affected mobile platforms; the checklist is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

- [USECASES.md](USECASES.md): detailed functional use cases and limitations
- [SCREENSHOTS.md](SCREENSHOTS.md): full screenshot gallery with descriptions
- [SECURITY.md](SECURITY.md): privacy, data handling, security model, limitations, and reporting process
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, architecture, coding rules, and validation
- [.github/copilot-instructions.md](.github/copilot-instructions.md): project-wide coding-agent guidance

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before making changes. Report security vulnerabilities privately according to [SECURITY.md](SECURITY.md), not in a public issue.

## Acknowledgements

Development was assisted by AI tools including GitHub Copilot, ChatGPT, OpenCode and Claude.

## Disclaimer

**This software is provided "as is", without warranty of any kind. Use it at your own risk.**

Revloguum's reminders, calculations, reports, stored records, and documentation may be incomplete, outdated, or incorrect and do not replace professional mechanical, legal, insurance, tax, or financial advice. Markdown files in this repository describe intended or observed behavior but are not a binding guarantee that the software behaves exactly as documented. To the maximum extent permitted by applicable law, the authors and contributors are not liable for damages, data loss, missed maintenance, missed payments, or other consequences arising from use of the software or its documentation. See the [MIT License](LICENSE) for the full warranty and liability terms.

## License

Revloguum is licensed under the [MIT License](LICENSE).
