# Revloguum: Functional Use Cases

This document describes, from a user perspective, what Revloguum is intended to do. It outlines workflows, variants, prerequisites, input validations, and outcomes, but does not describe technical implementation or guarantee that every flow behaves exactly this way on every device or build.

## Disclaimer

**This software is provided "as is", without warranty of any kind. Use it at your own risk.**

Revloguum makes no warranty regarding the accuracy, completeness, or timeliness of reminders, calculations, reports, saved entries, or documentation. Markdown files in this repository may be incomplete, outdated, or incorrect. They describe intended or observed behavior but are not a binding guarantee that the software will behave exactly as documented. The app and its documentation do not replace professional technical, legal, insurance, tax, or financial advice. To the maximum extent permitted by applicable law, authors and contributors are not liable for damages, data loss, missed maintenance, missed payments, or other consequences arising from use of the software or its documentation. Full warranty and liability terms are available in the [MIT License](LICENSE).

## 1. Fundamentals

### 1.1 Target audience

Revloguum targets people who manage one or more vehicles and want to document services, refuelings, payments, and ongoing costs in a traceable way.

### 1.2 Assumptions

- The app can be used without an account.
- Personal vehicle data remains local to the device.
- Many actions require a vehicle to be created first.
- German and English are available as UI languages.
- Monetary amounts are displayed in Swiss francs (CHF).
- Odometer readings are tracked per vehicle.

### 1.3 Core areas

- The Dashboard shows the current state of the selected vehicle.
- The Garage contains all created vehicles.
- Settings contain exports, backups, reminders, and management functions.
- Vehicle-specific subpages contain service history, fuel history, payment history, and analytics.

## 2. Launching the app and loading the initial state

### UC-001: Open app

**Goal:** Use the most recently available vehicle data and settings.

**Flow:**

1. The user opens Revloguum.
2. The app loads local data and personal display settings.
3. Existing reminders are reconciled with current vehicle data.
4. After successful loading the main navigation appears.

**Variants and outcomes:**

- If no vehicles exist yet, the Dashboard shows an empty state with an option to create the first vehicle.
- If local data cannot be opened, an error screen is shown instead of the normal app.
- When returning from background, scheduled reminders are rechecked.

## 3. Dashboard

### UC-010: Overview vehicle status

**Prerequisite:** At least one vehicle exists.

**Flow:**

1. The user opens the Dashboard.
2. They see the currently selected vehicle with name and odometer. Tapping the odometer card opens the manual odometer update (UC-014).
3. They see the last refueling or a hint if none exists; when enough fill-ups exist, the average consumption of the latest fill-up and a trend arrow compared to the previous one are added.
4. They see whether services are overdue. When both a km and a day interval are configured, both values are shown; overdue values are highlighted.
5. They see the next upcoming service with both remaining values.
6. They see whether payments are overdue.
7. They see the next upcoming recurring payment.
8. They see a short vehicle note relevant to the odometer. If the latest odometer-bearing entry (or the vehicle creation date when none exists) is older than 30 days, the odometer card shows that date instead.
9. A compact cost line shows the total booked costs of the current month across fuel, services and other costs, and opens the analytics screen.
10. They can open any tile to go to the matching history.

**Edge cases:**

- If no service intervals are configured, no artificial due date is displayed.
- If there are no recurring payments, an appropriate empty hint is shown.
- Overdue items are clearly distinguished from non-critical states.
- If nothing is due, a calm "All good" hint is intended to replace the due tiles.
- Missing values are shown as "–"; the screen is intended not to show broken figures such as a price per litre without litres.

### UC-011: Switch active vehicle

**Prerequisite:** Multiple vehicles exist.

**Flow:**

1. The user opens the vehicle selector on the Dashboard.
2. They choose another vehicle.
3. The Dashboard loads fuel status, services, payments and due items for the selected vehicle.
4. Subsequent quick actions apply to that vehicle.

### UC-012: Create first vehicle from Dashboard

**Prerequisite:** No vehicle exists yet.

**Flow:**

1. The Dashboard shows the empty state.
2. The user chooses "Add vehicle".
3. The vehicle creation form opens.

### UC-013: Quick refuel entry

**Prerequisite:** An active vehicle is selected.

**Flow:**

1. The user taps or holds the quick-refuel button. By default, tapping opens fuel-receipt capture (UC-017) and holding opens the form; the two actions can be swapped in Fuel settings.
2. The single-page refuel form contains date, odometer, litres, price and notes. The date defaults to today and can be changed. Optional photos can be captured above the same form without creating a separate modal type.
3. After saving, the Dashboard, odometer, and refuel analytics are updated. Regular fuel entries do not retain receipt photos.
4. If a new form containing photos is closed without saving, those photos become an open fuel receipt (UC-017). Closing a form without photos behaves as before.

### UC-014: Update the odometer manually

**Prerequisite:** An active vehicle is selected.

**Flow:**

1. The user taps the odometer card on the Dashboard.
2. A bottom sheet opens with the odometer prefilled with the current reading, the date defaulted to today, and an optional note. Dragging the handle down or tapping outside cancels without saving.
3. The user enters the reading and saves.
4. If the value is below the current reading, a confirmation dialog warns about a possible typo or odometer swap. The entry can be saved after confirmation.
5. A value below the vehicle's base (purchase) reading is intended to be blocked with an error directly on the field.
6. After saving, the Dashboard and the cost-per-km metrics of the analytics are intended to reflect the updated reading.

**Edge cases:**

- The current reading is derived from all authoritative readings: the base odometer and the readings of fuel entries, service entries, and manual odometer updates. An entry below the current reading is therefore not intended to lower the displayed reading.
- Deleting the highest reading resets the reading to the highest remaining one after recalculation.
- Vehicle costs do not carry an odometer reading and therefore do not influence the current reading.
- The sheet offers "Manage all readings" to open the list of manual readings (UC-015).

### UC-015: Manage manual odometer readings

**Prerequisite:** At least one manual odometer reading exists.

**Flow:**

1. The user opens the reading list from the odometer sheet on the Dashboard.
2. All manual readings of the vehicle are shown newest first: date descending, then odometer descending, then creation time descending.
3. The user long-presses an entry to edit or delete it; editing opens the same sheet as UC-014.
4. Deleting requires confirmation and recalculates the current reading and dependent metrics.

### UC-016: Browse the vehicle timeline

**Prerequisite:** At least one vehicle exists.

**Flow:**

1. The user opens the timeline from the garage vehicle card or the vehicle detail page.
2. All fuel entries, service entries, booked costs and manual odometer readings of the vehicle are merged into one chronological list, newest first; equal dates are ordered by odometer descending. Services recorded in one workshop visit are intended to be shown as a single entry with their total cost.
3. Each entry shows the date, the km reading (or "km –"), a type icon and a short info. Entries without a km reading use a hollow marker, implausible km jumps are marked in red.
4. Month separators structure the list.
5. The user searches by title, notes, amounts, date or odometer reading, or opens the filter sheet to choose types, hide entries without km, or limit the date range. Active filters are shown as chips.
6. Scrolling loads further entries. Tapping an entry opens it for editing: services in the detail screen, fuel, costs and odometer readings in their edit sheet directly above the timeline. For entries marked as implausible, tapping first opens an explanation dialog showing the conflicting newer odometer value/date with an edit action. Long-pressing offers edit and delete.
7. After editing or deleting, the timeline refreshes; closing a sheet returns to the timeline.

**Edge cases:**

- With no entries, an empty state and a filter reset are offered.
- The search and filter bar hides while scrolling down and reappears when scrolling up.
- Deleting a grouped service removes the whole group, matching the service detail screen.

### UC-017: Capture and complete open fuel receipts

**Prerequisite:** At least one vehicle exists. Camera access is required only for photo capture.

**Capture flow:**

1. The default tap action opens the camera immediately. The last active vehicle is preselected and can be changed before saving.
2. After each photo, a preview offers Retake, Another photo, and Done. A receipt contains one to five photos; Another photo disappears on the fifth photo.
3. Done creates an open receipt without requiring a fuel form and confirms it with a short toast. Cancelling with photos asks for discard confirmation; cancelling without a photo creates nothing.
4. If camera permission is denied after a Dashboard action, the normal quick-fuel form is intended to open with a short explanation. The optional cold-start camera instead returns silently to the Dashboard.
5. Fuel settings can enable the camera only for a cold app start, configure tap/hold actions, and choose a retention period of 1, 7, 30, or 90 days, or no automatic deletion. Defaults are tap for camera, hold for form, cold-start camera off, and 90-day retention. Open-receipt reminders are configured under Settings → Notifications (default on after three hours).

**Completion flow:**

1. The Dashboard shows a count only for open receipts belonging to the selected vehicle and notes an approaching expiry. One receipt opens the completion dialog directly on the Dashboard; several open the oldest-first overview without opening one automatically. The same overview is linked from vehicle management.
2. Receipt rows show a thumbnail, capture date/time, vehicle, and expiry. Swiping offers confirmed discard.
3. Opening a receipt shows its photos above the normal quick-fuel form. Photos can be enlarged. Capture date is prefilled, the vehicle can be changed, and the normal odometer timeline validation applies.
4. Saving is intended to create a regular fuel entry and then remove the open receipt, its photos, and its scheduled reminder. Discarding requires confirmation and removes the same data. Merely closing leaves the receipt unchanged.
5. Receipts and photos are intended to be removed when their retention period expires at app launch or when another receipt is created. Startup cleanup is also intended to remove orphaned files and receipts with missing files.

**Reminders and exports:**

- Open receipts are intended to be grouped by trigger time into one combined local notification per trigger time, not one notification per receipt. Receipts with different trigger times can produce separate notifications. The first reminder follows the configured delay or daily time, including times at night; a follow-up reminder is scheduled one day later. If the first reminder is ignored, the follow-up remains scheduled; tapping it marks the receipt as opened and removes its remaining reminders.
- Receipt reminders are intended not to request notification permission themselves and to be skipped if it is missing. Tapping a notification opens one receipt directly or the combined overview.
- Open receipts are intentionally short-lived and are not intended to be included in backups or PDF exports. Complete them as regular fuel entries before exporting if their details should be retained. Regular fuel entries do not support attached photos.

## 4. Garage and vehicles

### UC-020: View all vehicles

**Flow:**

1. The user opens the Garage.
2. Each created vehicle is shown with its essential data.
3. For multiple vehicles the user can switch between vehicle cards.
4. An additional card allows creating another vehicle.
5. The pencil icon on a vehicle card opens editing of core data.
6. The four tiles open service history, the vehicle timeline, payment history or analytics.
7. Tapping the free area of the vehicle card opens vehicle management.

### UC-021: Create vehicle

**Flow:**

1. The user starts "Add vehicle".
2. They select vehicle type: motorcycle, car, or other.
3. They can pick a vehicle image from the gallery.
4. They enter make and model.
5. They may add manufacture year and a nickname.
6. They enter the odometer reading at purchase; this is the baseline for cost-per-kilometre statistics.
7. They may enter a purchase price and a residual value for full-cost calculations.
8. They may enter the tank capacity, which is used as the full-tank reference.
9. They may set a default price per litre.
10. They save the vehicle.

**Required fields and validations:**

- Make must not be empty.
- Model must not be empty.
- Purchase odometer must be a valid non-negative number.
- If provided, purchase price and residual value must be valid non-negative numbers.
- If provided, tank capacity must be a valid number greater than zero.
- Invalid values prevent saving and are indicated in the form.

**Outcome:** The vehicle appears in the Garage and can be used as the active vehicle. Its current odometer is subsequently recalculated from the purchase baseline and recorded fuel, service, and manual odometer readings.

### UC-022: Select or replace vehicle image

**Flow:**

1. The user taps the image area in the vehicle form.
2. They choose an image from the device gallery.
3. A preview replaces the placeholder or previous image.
4. On save the new image is assigned to the vehicle.

**Variant:** If editing completes without a new image, the existing image remains.

### UC-023: Use vehicle card and quick actions

**Flow:**

1. The user opens the Garage and switches to the desired vehicle card.
2. They see image, label and current odometer.
3. Via the four tiles they open service history, the vehicle timeline, payment history or analytics.
4. The pencil opens vehicle core data editing.
5. Tapping the rest of the card opens vehicle management with five targets: fuel history, service intervals, payment intervals, vehicle documents and open fuel receipts.

### UC-024: Edit vehicle

**Flow:**

1. The user opens editing via the pencil on the vehicle card.
2. Existing core data is prefilled.
3. They change any values.
4. They save changes.

**Outcome:** Overviews and future entries use the updated values. The current odometer is derived as the maximum of the purchase baseline and the recorded fuel, service, and manual odometer readings, so editing the purchase baseline does not discard a higher recorded reading.

Service intervals, payment intervals and vehicle documents are edited separately in vehicle management.

### UC-025: Configure service interval for a vehicle

**Goal:** Monitor a service type by time, mileage, or both.

**Flow:**

1. The user opens vehicle management from the free area of the vehicle card.
2. They choose "Service intervals" and open that subpage.
3. They add a service type.
4. They set a mileage interval, a time interval, or both values.
5. They can add additional service types.
6. They can edit or remove an existing interval row.
7. When there are valid unsaved changes the Save button appears.
8. They save the intervals; the Save button then disappears.

**Outcome:** The Dashboard and reminders can determine upcoming or overdue services based on the most recent matching execution.

### UC-026: Configure recurring payment for a vehicle

**Flow:**

1. The user opens vehicle management and selects "Payment intervals".
2. On its subpage they add a payment interval.
3. They select a payment type.
4. They enter the expected amount.
5. They choose monthly, yearly, or a custom day interval.
6. They set the start date.
7. They can add, edit or remove intervals.
8. When there are valid unsaved changes the Save button appears.
9. They save the intervals; the Save button then disappears.

**Outcome:** The start date is the first due date. Next due date, monthly estimate and optional payment reminders can be calculated. When a payment is linked to an interval, it settles the oldest unpaid overdue occurrence first; otherwise the nearest upcoming occurrence is used.

### UC-027: Delete vehicle

**Flow:**

1. The user initiates deletion in vehicle editing.
2. A confirmation dialog highlights that the action is final.
3. The user confirms or cancels.

**Outcome on confirmation:** The vehicle is removed from the Garage. Related histories are no longer available for selection.

## 5. Service entries

### UC-030: Record a single service

**Prerequisite:** At least one vehicle exists.

**Flow:**

1. The user starts a new entry via the plus button in a service history.
2. The affected vehicle is preselected.
3. They choose a service type.
4. They may add costs and notes.
5. They enter the odometer reading.
6. They pick the date.
7. They may add images from the gallery or camera.
8. They save the entry.

**Validations:**

- At least one service type must be chosen.
- Odometer must be a valid non-negative number.
- The odometer must not decrease across dated service and fuel entries. Same-day entries and equal readings are allowed.
- When the odometer conflicts with another dated entry, the message identifies that entry's type (service or fuel), date, and odometer reading.
- Optional costs must be entered as a valid amount.

**Outcome:** The entry appears in service history and can affect due dates and the vehicle odometer.

### UC-031: Record multiple services as a single workshop visit

**Flow:**

1. The user begins a new service entry.
2. They add additional service blocks using "Add service".
3. For each block they pick type, optional cost and optional notes.
4. Date, odometer and images apply to the entire visit.
5. They save all services together.

**Outcome:** Services appear grouped in history but remain individually auditable in details.

### UC-032: Add photos to a service

**Gallery flow:**

1. The user selects "Gallery".
2. They choose one or several images.
3. Preview thumbnails appear in the form.

**Camera flow:**

1. The user selects "Camera".
2. If required the app requests camera access.
3. With permission the user takes a photo.
4. The image appears in preview.

**Variants:**

- A preview image can be removed before saving.
- If camera permission is denied the app informs the user and continues saving the service without a new camera image.

### UC-033: Choose service date

**Flow:**

1. The user opens the date field.
2. Day, month and year can be changed stepwise or entered directly.
3. They confirm the date.
4. The chosen date is shown in the service form.

### UC-034: View service history

**Flow:**

1. The user opens a vehicle's service history.
2. Entries are shown chronologically and grouped for combined visits.
3. Additional entries are loaded when scrolling if needed.
4. Tapping a group opens the detail view.
5. The floating plus button creates a new entry.

**Empty state:** If no entries exist the view indicates that no services have been recorded.

### UC-035: Filter and search service history

**Flow:**

1. The user can select one or more service types.
2. They may choose the last 30 days, 90 days, 365 days or the entire period.
3. They can enter a search text.
4. The list shows matching entries only.
5. "Clear filters" returns to the full history.

### UC-036: View service details

**Flow:**

1. The user opens an entry or a service group.
2. They see vehicle, date, odometer and creation timestamp.
3. For a group they see every included service type separately.
4. Costs and notes are shown if present.
5. Associated images are displayed as a gallery.
6. The user can edit or delete the entry.

### UC-037: View service image fullscreen

**Flow:**

1. The user taps an image in service details.
2. The image is shown large.
3. With multiple images they can switch between them.
4. The fullscreen view can be closed.

### UC-038: Edit service or service group

**Flow:**

1. The user selects "Edit" via long press in history or uses edit in details.
2. The service form opens with previous values.
3. They change types, costs, notes, odometer, date or images.
4. They save changes.

**Outcome:** The previous single or grouped representation is replaced by the edited version.

### UC-039: Delete service or service group

**Flow:**

1. The user starts deletion via long press or the detail view.
2. The app warns that the action is irreversible.
3. They confirm or cancel.

**Outcome on confirmation:** For a grouped workshop visit the entire group is deleted.

After deletion the vehicle odometer is recalculated from the purchase baseline and the remaining fuel, service, and manual odometer readings.

## 6. Fuel entries

### UC-040: Single-page refuel entry

**Prerequisite:** A vehicle is selected.

1. The date defaults to today for a new entry; the user can select another date. Editing an entry starts with its saved date.
2. The user enters the odometer value in kilometres.
3. The last refuel odometer is shown as orientation if available.
4. Historical odometer values are allowed when they fit between the nearest dated service and fuel readings. Same-day entries and equal readings are allowed. If a value conflicts with another dated entry, the message names that entry's type, date, and odometer reading.
5. The user enters the refuelled litres to two decimal places. The vehicle's tank capacity is separate from the amount entered and is used as the full-tank reference.
6. Price per litre and total amount are shown as editable fields. Changing either value updates the other; changing litres recalculates the value that was not edited most recently.
7. The user may add an optional note, e.g. station, fuel type or trip context.
8. They can cancel or save directly from the form.

**Outcome:** The entry appears in fuel history. A higher odometer is intended to update the vehicle's current reading.

### UC-041: Correct or cancel refuel before saving

- All entry fields remain visible and editable on the same page.
- They can cancel the input via the cancel button or tapping outside the dialog.
- Unsaved inputs are reset on re-opening.
- The form can scroll when its content does not fit the available screen height; save and cancel remain available.

### UC-042: View fuel history

**Flow:**

1. The user opens a vehicle's fuel history.
2. The overview shows total litres, total cost, average consumption and average price per litre for the current filter.
3. Each entry shows litres, odometer, price per litre, total amount and date.
4. Notes are shown if present.
5. The floating plus button opens a new refuel entry.

### UC-043: Filter and search fuel history

**Flow:**

1. The user searches notes or costs using the search field.
2. They may limit to 30 days, 90 days, one year or the entire period.
3. A visible indicator shows when a filter is active.
4. Active filters can be cleared together.

### UC-044: Edit a fuel entry

**Flow:**

1. The user long-presses a fuel entry.
2. They choose "Edit".
3. The single-page input opens with date, odometer, litres, amount and note.
4. They change values and save.
5. The same chronological odometer validation applies; the entry being edited is excluded from the comparison.

### UC-045: Delete a fuel entry

**Flow:**

1. The user long-presses a fuel entry.
2. They choose "Delete".
3. They confirm the final deletion.
4. History and fuel statistics are updated.
5. The vehicle odometer falls back to the highest remaining fuel, service, or manual odometer reading, but at least to the purchase baseline.

## 7. Payments and other vehicle costs

### UC-050: Record a payment or expense

**Flow:**

1. The user opens the payment history.
2. They tap the floating plus button.
3. They select a payment type.
4. They enter amount and date.
5. They may add a note.
6. They may associate the entry with a configured recurring payment.
7. They may attach photos from the gallery or camera.
8. They save the entry.

**Outcome:** The expense appears in the history and is included in cost overviews. If associated with an interval, the matching due item is considered paid.

### UC-051: View payment history

**Flow:**

1. The user sees the total paid amount.
2. They see the monthly cost estimate calculated from intervals.
3. Payments are shown chronologically.
4. The floating plus button is available at the same position as in service and fuel histories.

### UC-052: Filter and search payment history

**Flow:**

1. The user searches by note, amount or payment type label.
2. They select one or more payment types.
3. They limit the period to 30 days, 90 days, one year or all entries.
4. They can clear all filters together.

### UC-053: Edit a payment

**Flow:**

1. The user opens an existing payment entry for editing.
2. Type, amount, date, note, interval association and photos are prefilled.
3. They adjust the values or add/remove photos and save.
4. Totals and due items are recalculated.

### UC-054: Delete a payment

**Flow:**

1. The user triggers the delete action on the entry.
2. A confirmation dialog warns about final deletion.
3. After confirmation the entry is removed and totals are updated.

## 8. Analytics

### UC-060: View total costs and key metrics

**Flow:**

1. The user opens a vehicle's analytics.
2. They see total recorded costs and their distribution across all recorded data.
3. They see average fuel per refuel entry, average consumption, average price per litre and total litres.
4. They see operating cost per kilometre and, when a residual value is set, full cost per kilometre using the vehicle's purchase price and residual value. Both values are intended to be unavailable until there is positive distance since the purchase baseline.
5. They see the monthly estimate of recurring payments.
6. They see the number of recorded services.
7. Below the summary they can choose the period for the charts: 30 days, 90 days, one year, all time, or a custom date range.

### UC-061: Compare cost distributions

- Total cost distribution compares service, fuel, insurance, maintenance and other payments.
- Service-type distribution shows which service categories caused the highest recorded costs (the chart appears when at least two service types have costs).
- Payment-type distribution shows how other expenses map to configured payment types.
- Categories without costs are not shown as artificial segments.

### UC-062: View temporal developments

- Fuel costs are compared across the last six calendar months.
- Payment costs are compared across the last six calendar months.
- Payment costs are also compared across the last five calendar years.
- Total costs from fuel, services and payments are compared for the last six months.
- Price per litre is shown as a time series along refuel data.
- Calculated consumption is shown as a time series between consecutive refuels.
- Monthly mileage is derived from recorded odometer readings of refuel entries and manual odometer updates. Service entries are currently not included in this chart.
- Month and date labels follow the chosen app language.

### UC-063: Enlarge a chart

1. The user taps the enlarge icon on a time or bar chart.
2. The chart opens in a large view with title and unit.
3. The period selector is available in the enlarged view as well; changing it updates the chart and its value list.
4. The underlying values are listed below the chart for closer inspection.
5. They close the view with the close icon.

### UC-064: Analyse tyre history

**Prerequisite:** Service entries of type "tyres" have been recorded.

**Flow:**

1. The user sees the number of documented tyre changes.
2. From the second change onward the kilometre difference to the previous change is shown.
3. Positive intervals are used to compute an average tyre life.
4. Date, odometer and optional notes for each tyre change remain visible.

### UC-065: Interpret analytics accuracy

- Consumption between two refuels is only meaningful if the refuel fill levels are comparable, typically full refuels. There is currently no dedicated “full tank” flag.
- Monthly kilometres are derived from recorded odometer readings of refuel entries and manual odometer updates. Service entries are currently not included. If no reading exists in a month, the next visible difference may span multiple months. An odometer swap to a lower reading is skipped instead of showing a negative distance.
- The current odometer is derived as the maximum of the purchase baseline and all recorded fuel, service, and manual odometer readings. Readings below the current one therefore do not reduce it.
- Vehicle costs have no odometer field, so they do not contribute to odometer-derived metrics.
- Purchase price and residual value are maintained on the vehicle profile; purchase price is not a payment category or operating cost.
- Operating cost per kilometre includes service, fuel and recorded vehicle costs, divided by kilometres driven since the vehicle's base odometer.
- Full cost per kilometre adds the vehicle's purchase price, subtracts its residual value and adds operating costs, divided by kilometres driven since the base odometer. It is unavailable until a residual value is set.
- Existing purchase-category costs are migrated into the vehicle's purchase price. Their notes, photos and attached document pages are moved into vehicle documents before the old cost entries are removed.
- The summary metrics and cost-per-kilometre values use all recorded data; the period selector filters the charts and tyre section.
- Analytics only show data that was actually recorded. Missing fuel, service or payment entries are not estimated.
- Recurring payments are included as an estimate in monthly metrics; only recorded payment entries count as actually paid costs.

## 9. Custom service and payment types

### UC-070: View and manage service types

1. The user opens service types in Settings.
2. System types and custom types are shown together.
3. System types keep their predefined labels and icons.
4. Custom types can be added, edited and deleted.

### UC-071: Add a custom service type

1. The user starts "Add".
2. They enter a name.
3. They select an icon.
4. They save the type.

**Validation:** A blank name cannot be saved.

### UC-072: Edit or delete a custom service type

- While editing the name and icon can be changed.
- A confirmation is required before deletion.
- Non-deletable system types are protected against accidental changes.
- A custom service type used by existing service entries or service intervals cannot be deleted; the app shows a clear message instead of failing.
- If save or delete fails, the existing type remains unchanged.

### UC-073: View and manage payment types

1. The user opens payment types in Settings.
2. Built-in and custom types are displayed.
3. Custom types can be added with a name and icon.
4. Custom types can be edited or deleted after confirmation.
5. The type is then available in payments, intervals, filters and analytics.

**Variant:** A payment type still used by payments or intervals cannot be deleted.

## 10. Reminders

### UC-080: Configure payment reminders

1. The user opens notification settings.
2. They enable payment reminders.
3. They set how many days before due date to remind.
4. They choose repetition: daily, every three days, weekly or a custom day interval.
5. They save the settings.

### UC-081: Configure reminders for upcoming services

1. The user enables reminders for upcoming services.
2. They set a lead time in days.
3. They set a lead in kilometres.
4. They determine the repetition interval.
5. They save the settings.

### UC-082: Configure reminders for overdue services

1. The user enables reminders for overdue services.
2. They set after how many days or kilometres past due they want to be reminded.
3. They determine the repetition interval.
4. They save the settings.

### UC-083: Grant or deny notification permission

- Once at least one reminder type is active, the OS may request notification permission.
- On grant, appropriate local reminders are scheduled.
- On denial, app data and settings remain intact but no system notifications are shown.
- The app remains usable even if scheduling fails.

### UC-084: Receive reminders in the chosen language

1. When scheduling, the app composes title, vehicle name, service name and message in the currently chosen language.
2. If the user switches German or English, existing scheduled reminders are recreated.
3. The OS shows the already translated texts; it does not translate them itself.

## 11. PDF report

### UC-090: Assemble vehicle report

1. The user opens "Export PDF".
2. They select the vehicle for the report.
3. They decide separately whether to include service history, fuel history, payment history and documents.
4. Under details they may include or exclude entry photos and scans, the vehicle photo on the cover, cost amounts, vehicle values and notes.
5. The vehicle-values option is intended to be enabled only while cost amounts are enabled.
6. They start generation.

The entry-photo option is intended to include service and cost photos plus document-page images for selected sections. Document page images are only included when documents are selected and the entry-photo option is enabled; the vehicle photo on the cover is controlled separately. Exported image copies are intended to be resized to at most 1800 pixels on the longest edge and JPEG-compressed; stored originals remain unchanged.

When payment history and cost amounts are included and the vehicle-values option is enabled, the report is intended to show the vehicle's purchase price and residual value when available.

Grouped service entries are intended to appear under a shared heading and date/odometer. The group total is shown at the right when costs are enabled; individual services retain their own costs and notes, and shared photos appear separately at the end of the group.

Each payment-history entry is intended to be shown as a separate block, with its photos below its amount and notes.

Sections with no matching entries are intended to be omitted from the report.

**Validation:** At least one content area must be selected.

### UC-091: Generate and share PDF

1. During generation the app shows a processing state.
2. After successful generation the device's share or save picker opens.
3. The user can save or share the report in an available target app.
4. On error a clear error message is shown.

## 12. Backup and restore

### UC-100: Create encrypted backup

1. The user opens "Backup & data transfer" in Settings and selects "Export data".
2. They choose a backup password and repeat it. The confirmation is intended to require at least eight characters and matching entries.
3. Export cannot start without a matching password.
4. The app is intended to prepare vehicle profile values, services, fuel entries, manual odometer readings, payments, intervals, custom types, documents and their referenced images as an encrypted backup file. Open fuel receipts and notification settings are intended to be excluded.
5. After completion the app confirms the backup is ready.
6. The user can share/save the file through the system dialog or save it to a chosen folder (Android SAF).

**Important note:** The password is required for later import. The app does not provide recovery for a forgotten backup password.

If a referenced vehicle, service, cost or document image cannot be read, backup export is intended to fail instead of silently omitting it. Open fuel receipts and their photos are deliberately excluded because they are short-lived; see UC-017.

### UC-101: Import backup from a file

1. The user opens "Backup & data transfer" and selects "Import data".
2. They enter the backup password once.
3. They choose a Revloguum backup file on the device.
4. The app is intended to recognize both the current streaming backup format and the older JSON backup format and to validate file and password.
5. Valid contents are imported.
6. Records with the same identifier are replaced by the backup state; other existing data remains.
7. Backups from older app versions without manual odometer readings remain importable.
8. After import each vehicle's current odometer is recalculated from all restored readings.
9. Vehicle lists and views are updated after successful import.
10. Document pages are re-protected on the device during import.
11. A completion summary is intended to report restored counts by type and any skipped images, invalid optional notes, or unknown tables, with up to ten affected locations and a count of remaining warnings.

**Error cases:**

- No password: Import will not start.
- Selection cancelled: No data is changed.
- Wrong password or corrupted file: No unconfirmed content is shown; the app reports the error.
- File not in expected backup format: Import code attempts to reject it.
- Backup from a newer app version: The app asks the user to update the app.
- Missing or unreadable image: That attachment is intended to be skipped while other valid records are restored and reported in the summary.
- Invalid optional note value: Only that note is intended to be skipped and reported; invalid core records are intended to abort the import without applying it.

### UC-102: Import from a backup folder

1. The user opens "Backup & data transfer" and selects "Import from backup folder".
2. They choose a folder created by auto-backup through the system folder picker.
3. If the folder contains multiple database backups, they are listed newest first and the user selects one.
4. The user enters the backup password.
5. The app is intended to decrypt the selected database backup and restore referenced images from the `images/` subfolder.
6. Missing or unreadable images and unknown tables are intended to be skipped and reported in the completion summary, using the same merge-by-identifier behavior as UC-101.

### UC-103: Automatic backup to a folder

1. The user opens "Backup & data transfer" and selects a target folder for auto-backup.
2. They set a backup password with the same confirmation rules as UC-100. Changing an existing password is intended to replace it for future backups; existing backups still require the old password.
3. They enable auto-backup and choose daily or weekly (default weekly). Enabling requires both a target folder and a password.
4. A status card shows the last successful backup date and size, or that none exists yet, and warns when the last backup is older than two intervals.
5. "Back up now" is intended to run an immediate backup when a folder and password are set.
6. When due, auto-backup is intended to run on app start, when returning to the foreground, and shortly after data changes while the app is running. It is not a background OS task.
7. Each run is intended to write an encrypted database backup, encrypted images only for newly referenced or changed images, and an encrypted manifest. Images are intended to be stored per backup key generation so changing the password does not make retained older backups unrestorable. Rotation is intended to keep daily database backups for the last 30 days, at least the newest three backup days, and to remove images of key generations no longer referenced by any retained database backup. Rotation is intended to run only after the new backup has been verified.
8. After a failure, one retry is intended on the next trigger; the previous backup is intended to remain until a new one is complete. Cancelling a run is intended not to count as a failure.
9. Revloguum itself is not intended to upload data to a cloud service. If the selected folder is provided or synced by a cloud provider (for example Google Drive), upload and mobile-data usage are controlled by that provider's sync settings, not by Revloguum.

## 13. Presentation and interaction

### UC-110: Change language

1. The user opens language settings.
2. They choose German or English.
3. Visible texts update immediately.
4. Chart labels and newly scheduled reminders also use the new language.

### UC-111: Use Clear View mode

1. The user enables Clear View in Settings.
2. Colors, text styles and shared controls across the app use the more readable palette, larger type and calmer contrast.
3. The setting persists across app restarts.
4. Turning it off again returns to the normal presentation.

### UC-112: Toggle haptic feedback

1. The user toggles haptic feedback in Settings.
2. When enabled the app acknowledges selected inputs, successes and errors with short device vibrations.
3. When disabled all actions remain usable without haptic cues.

### UC-113: View privacy status

In Settings the user can see that local data and images are stored protected, that no network access is intended for core data and that no usage analytics for personal vehicle data is active.

### UC-114: View app information

1. The user opens "About Revloguum".
2. A dialog shows app information and version.
3. The dialog can be closed without changing data.

## 14. Delete all data

### UC-120: Prepare full local data deletion

1. The user selects "Delete all data".
2. The app shows a randomly generated confirmation code.
3. The user must enter the code exactly into the input field.
4. Until the code matches the final delete action remains disabled.

### UC-121: Permanently delete all local data

1. The user enters the correct confirmation code.
2. They confirm deletion.
3. Vehicles, histories, manual odometer readings, custom types, intervals, documents and associated image files are removed. Auto-backup settings, the stored auto-backup password, notification settings, fuel settings and the Clear View preference are intended to be reset or cleared as well.
4. Temporary backup/PDF cache artifacts and interrupted backup status are intended to be removed. Backups in a user-selected backup folder are not deleted.
5. The vehicle selection is cleared.
6. The app then shows the empty state without vehicles.

**Abort:** Closing the dialog or entering an incorrect code leaves all data unchanged.

## 15. Common behaviour rules

### UC-130: Consistent creation of new history entries

- Service, fuel and payment histories each use a floating plus button at bottom right.
- The button always applies to the vehicle of the open history.
- After successful save the user returns to the appropriate context.

### UC-131: Understand lists without data

- Empty vehicle, service, fuel, payment and manual odometer reading lists show a dedicated hint instead of a blank area.
- An empty filtered state does not mean there is no data at all.
- Resetting filters restores the full list.

### UC-132: Safeguard final actions

- Deleting individual entries requires confirmation.
- Deleting a vehicle requires confirmation.
- Deleting all app data additionally requires entering an exact confirmation code.
- Cancel closes the dialog without changing data.

### UC-133: Recognise longer operations

- When loading large histories additional entries may be loaded incrementally.
- During saving, import, export and PDF generation the app shows a busy or processing state.
- Errors are displayed in a way that allows the user to continue working or retry the action.

## 16. Vehicle documents and entry photos

### UC-140: Add a vehicle document

1. The user opens vehicle management from the free area of the vehicle card.
2. They choose "Vehicle documents" and open the dedicated subpage.
3. They enter a document title.
4. They may add category, date and a note.
5. They select one or more pages from the gallery or photograph pages directly.
6. They can remove pages and change the order.
7. They save the document.

**Examples:** Insurance policy, vehicle registration, torque table, owner manual or warranty document.

### UC-141: Add photos to a service

1. The user creates or edits a service entry.
2. They add one or more photos from the gallery or camera.
3. A preview is shown and selected photos can be removed before saving.
4. Photos remain attached to the service entry after editing.

### UC-142: Add photos to a payment or expense

1. The user creates or edits a payment or expense.
2. They add one or more photos from the gallery or camera.
3. A preview is shown and selected photos can be removed before saving.
4. Photos are attached to that payment or expense and need no separate title.

### UC-143: View and edit a document

- Tapping opens the document pages in fullscreen.
- With multiple pages the user can switch between pages.
- Long-pressing or using the edit action opens the editor, where title, category, date, note and pages can be changed.
- Pages can be added, removed and reordered.
- Document pages are intended to be stored protected like other app images.

### UC-144: Delete a document

1. The user initiates the delete action on the document.
2. The app requests confirmation.
3. After confirmation the document and image pages are removed.
4. If the related service, payment or vehicle is deleted instead, related documents are intended to be removed as well.

### UC-145: Backup and include documents in reports

- The encrypted backup is intended to contain document metadata and all pages.
- On import the pages are intended to be re-protected for the target device.
- In the PDF export document metadata and page images are controlled by the Documents and entry-photo options.
- Vehicle documents are labeled with their association in the report. Service and payment photos use the report's photo option.
