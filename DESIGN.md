---
name: ECO Ansible dashboard
description: A Red Hat team workspace for repository health and issue triage.
colors:
  brand-red: "#ee0000"
  selected-dark: "#ff542e"
  interactive-light: "#0066cc"
  interactive-dark: "#92c5f9"
  interactive-hover-light: "#004080"
  interactive-hover-dark: "#b9dafb"
  neutral-white: "#ffffff"
  neutral-canvas-light: "#f2f2f2"
  neutral-charcoal: "#151515"
  neutral-panel-dark: "#1f1f1f"
  neutral-raised-dark: "#292929"
  neutral-secondary-light: "#4d4d4d"
  neutral-border-light: "#c7c7c7"
  neutral-border-dark: "#707070"
  neutral-field-dark: "#a3a3a3"
  neutral-hover-light: "#fafafa"
  neutral-hover-dark: "#262626"
  masthead-hover: "#383838"
  success-light: "#3d7317"
  success-dark: "#87bb62"
  warning-light: "#795600"
  warning-dark: "#ffcc17"
  failure-light: "#b1380b"
  failure-dark: "#f8a080"
  info-light: "#5e40be"
  info-dark: "#b6a6e9"
typography:
  headline:
    fontFamily: "Red Hat Display, sans-serif"
    fontSize: "36px"
    fontWeight: 500
    lineHeight: 1.2
  headline-mobile:
    fontFamily: "Red Hat Display, sans-serif"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: 1.2
  brand:
    fontFamily: "Red Hat Display, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.15
  brand-parent:
    fontFamily: "Red Hat Display, sans-serif"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.15
  metric:
    fontFamily: "Red Hat Display, sans-serif"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.3
  detail-title:
    fontFamily: "Red Hat Display, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.4
  body:
    fontFamily: "Red Hat Text, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Red Hat Text, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.5
  small:
    fontFamily: "Red Hat Text, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sharp: "0px"
  default: "3px"
spacing:
  step-8: "8px"
  step-12: "12px"
  step-16: "16px"
  step-20: "20px"
  step-24: "24px"
  step-32: "32px"
  step-48: "48px"
components:
  button-neutral:
    backgroundColor: "{colors.neutral-white}"
    textColor: "{colors.neutral-charcoal}"
    rounded: "{rounded.default}"
    padding: "9px 14px"
  button-masthead:
    backgroundColor: "transparent"
    textColor: "{colors.neutral-white}"
    rounded: "{rounded.default}"
    padding: "9px 14px"
  filter-field:
    backgroundColor: "{colors.neutral-white}"
    textColor: "{colors.neutral-charcoal}"
    rounded: "{rounded.sharp}"
    padding: "8px 12px"
    height: "48px"
  view-navigation:
    backgroundColor: "transparent"
    textColor: "{colors.neutral-secondary-light}"
    rounded: "{rounded.sharp}"
    padding: "16px 24px"
  workspace-row:
    backgroundColor: "{colors.neutral-white}"
    textColor: "{colors.neutral-charcoal}"
    rounded: "{rounded.sharp}"
  issue-label:
    backgroundColor: "{colors.neutral-canvas-light}"
    textColor: "{colors.neutral-charcoal}"
    rounded: "{rounded.default}"
    padding: "4px 10px"
  status-label:
    textColor: "{colors.success-light}"
    typography: "{typography.label}"
  repository-details:
    textColor: "{colors.interactive-light}"
    typography: "{typography.small}"
---
# Design System: ECO Ansible dashboard

## Overview

**Creative North Star: "Red Hat team workspace"**

A precise, approachable team workspace grounded in the user-selected Red Hat design language. The black masthead, neutral content surfaces, Red Hat typefaces, red selected-view accent, and blue interactions give dense repository information a consistent visual hierarchy.

This is a local implementation in native HTML, CSS, and JavaScript, rather than an installation of the RHDS component runtime. The shipped stylesheet is the authority for implementation details; official RHDS references explain the selected language. Light and dark themes use the same structure and adapt their neutral, interaction, and status colors.

**Key Characteristics:**

- Black masthead with neutral light and dark work surfaces.
- Red Hat Display for prominent headings and metrics; Red Hat Text for body copy and controls.
- Red selected-view underline, blue interactions, and explicit icon-and-label statuses.
- Flat, square information panels with subtly rounded action controls.

The direction is established by [PRODUCT.md](PRODUCT.md) and the user's pinned [Red Hat design system](https://ux.redhat.com/). This record describes the completed build in [site/styles.css](site/styles.css), [site/index.html](site/index.html), and [site/app.js](site/app.js); the dashboard composition remains in [.impeccable/dashboard-brief.md](.impeccable/dashboard-brief.md).

## Colors

The palette uses neutral surfaces, a concentrated red selection cue, blue interactions, and semantic status colors. Frontmatter records the exact shipped values; theme pairs are explicit tokens rather than inferred ramps.

### Primary

- **Brand red / selected dark:** underline the active view. The light and dark values follow [RHDS tabs style](https://ux.redhat.com/elements/tabs/style/).

### Secondary

- **Interactive light / dark:** links, caret, and keyboard focus. Hover colors deepen blue on light surfaces and lighten it on dark surfaces. The [RHDS button style](https://ux.redhat.com/elements/button/style/) establishes blue interactions; the local stylesheet defines these native control variants.

### Neutral

- **Neutral white / canvas light:** content surface and surrounding page, with the canvas also used for inset details and domain headings.
- **Neutral charcoal / panel dark / raised dark:** persistent masthead, shared Darker canvas and panel base, and inset surface hierarchy. Dark mode uses the RHDS [Darker palette](https://ux.redhat.com/theming/color-palettes/) for the page canvas and workspace; the raised neutral separates domain headings and expanded details.
- **Neutral secondary / border / field:** secondary copy, one-pixel separators, and stronger input outlines. The [RHDS border tokens](https://ux.redhat.com/tokens/border/) inform the border and focus language.
- **Neutral hover / masthead hover:** row and masthead-action hover feedback.

### Semantic status

- **Success:** passing integration runs and compliant checks.
- **Failure:** failing checks and failed integration runs.
- **Warning:** triage signals, unverified results, stale or never-run integration tests, collection notices, and data errors.
- **Secondary neutral:** not-applicable and recommended results, and unknown values.

**The Selection and Action Rule.** Reserve UI red for the selected view; the official Red Hat logo retains its brand red. Use blue for links and focus indicators.

**The Status Has Words Rule.** Keep the status icon and readable label together; color is an additional signal.

## Typography

Prominent headings, the brand, overview metrics, and detail titles use Red Hat Display. Body copy, controls, repository links, metadata, and domain headings use Red Hat Text. This pairing follows the [RHDS font-family guidance](https://ux.redhat.com/foundations/typography/font-family/); the local hierarchy is recorded above without claiming every heading matches an RHDS runtime default.

The six unmodified WOFF2 files cover regular, medium, and bold weights in both families. They are self-hosted with `font-display: swap`; [site/fonts/README.md](site/fonts/README.md) records the upstream commit, and `site/fonts/OFL.txt` plus `site/fonts/LICENSE` retain the included SIL Open Font License and notices.

- **Headline:** medium Display for the page title; the mobile role applies at the small breakpoint.
- **Brand:** regular Display for “Red Hat” above bold Display for the dashboard name, separated from the hat by a white vertical rule; both lines reduce to (18px) on small screens.
- **Metric:** medium Display with tabular numbers; reduces to (23px) on small screens.
- **Detail title:** medium Display for expanded repository sections.
- **Body:** regular Text with a (1.5) line height. The page description is capped at (70ch), and reading guidance at (75ch).
- **Label / small:** medium or regular Text for field labels, statuses, secondary copy, and metadata. Column labels use bold Text at (14px).

Controls inherit the body font before local size and weight adjustments. Issue titles use medium Text at (18px), keeping them within the reading hierarchy. The code does not load Red Hat Mono; inline code retains the browser's monospace family.

## Layout

The main container has a maximum width of (1440px) with (32px) padding. The masthead uses (32px) minimum horizontal padding and aligns to the content at larger widths. Reused spacing follows the frontmatter's measured steps; the implementation also uses small contextual gaps for icon-label pairs and metadata.

The filter toolbar starts with a flexible search column and four filter columns, including Contributor. At (1150px), search spans the toolbar above four equal filters. At (1000px), repository column headers disappear, repository rows become a two-column arrangement, minimum Core and integration fields span the width, visible mobile labels provide context, and detail sections stack; health rows stack to a single column. At (600px), page heading and issue rows stack, the summary becomes a two-column grid, toolbar filters use two columns, and main padding becomes (26px 16px). Long repository names, contributor names, issue titles, and source values wrap.

## Elevation & Depth

The dashboard has no box shadows. Depth comes from the black masthead, page-versus-panel contrast, raised neutral domain headers and expanded details, one-pixel separators, and subtle row hover surfaces. A visible focus outline uses (3px) width and (3px) offset; the masthead uses its light blue focus color in both themes.

**The Flat Workspace Rule.** Separate information with neutral surface changes and one-pixel dividers; do not add ornamental shadows.

## Shapes

Action buttons and issue labels use the subtly softened default radius. Workspace panels, view controls, and filter inputs/selects are square. The view's selected underline is (4px); structural borders and dividers are (1px). Preserve this distinction between controls and information containers.

## Components

### Masthead logo

Match the supplied Red Hat design-system lockup: official fedora, white vertical divider, then “Red Hat” on the first line and the bold dashboard name on the second. The image occupies (64px) square on desktop and (40px) square below the small breakpoint, with clear space from the two-line title. Keep its original aspect ratio and colors in both themes; the masthead remains dark. The header wraps its actions when needed on narrow screens. The accessible home link includes Red Hat and ECO Ansible. Asset source and trademark attribution are in `site/assets/README.md`.

### Buttons

Native neutral action buttons use a surface fill, a field-strength outline, medium Text, and the default corner radius. Their minimum height is (44px); hover uses the raised surface. Disabled reload controls use reduced opacity and a waiting cursor. The masthead theme action is transparent with a light outline and fills with the masthead hover color on hover. There is no shipped filled primary action button.

### Inputs / Fields

Search and native selects have visible labels, square corners, a strong one-pixel outline, and a (48px) height. Their label gap is the smallest frontmatter spacing step. Hover changes the bottom border to the interactive color; focus uses the global outline. Native select behavior remains intact.

### Navigation

The view switcher is a navigation region containing native pressed-state buttons. It uses a one-pixel baseline, unselected secondary text, and a bold active label with the red selected underline. Hover adds a raised surface and a neutral underline, while a selected control retains its red accent. The desktop padding is (16px 24px); small screens use (12px 16px). This is a view switcher styled in the RHDS tabs language, not an ARIA tab widget. Its border transition is (160ms ease-out) only when reduced motion is not requested.

### Cards / Containers

The workspace is one square bordered content surface. Domain headers and expanded details use the raised neutral surface. Repository and issue rows separate with one-pixel rules and use the subtle row-hover token. The desktop toolbar and detail body use the shared (24px) inset; small screens reduce local padding. The optional Tiles layout uses RHDS-style repository cards with a 3px radius, a neutral one-pixel border, and a responsive grid under each domain heading. List remains the default layout. Compliance shares the same saved List/Tiles setting and responsive domain grid. Its tiles use neutral one-pixel borders, the existing green/red/unknown badges, standards met and missing/unverified labels, and a bottom-aligned View report action. Health, Needs triage, and Owners remain lists.

### Chips / Labels

Issue labels are non-interactive tags with raised neutral fill, a subtle outline, regular Text, and the default radius, at a (30px) minimum height. Each repository heading in Needs triage uses the raised neutral surface and shows the repository link, full name, domain, leader/backup, a warning-colored flagged count and a GitHub link to unassigned issues. The Needs triage summary reports total open issues, total open pull requests, issues needing triage (warning color) and repositories with issues to triage.

### Status labels

Status labels are compact inline icon-and-word pairs. The inline SVG is (16px), outlined with rounded joins and caps; its stroke follows the semantic text color. Passing uses a check in a circle; Failing a cross in a circle; Unknown/Not verified a warning triangle; Not applicable a horizontal mark in a circle; Recommended an information mark. Status labels have no filled pill container.

### Health view

The default view lists only repositories that need attention. Each row pairs the repository identity (name, full name, domain, contributors) with reason chips: issues needing triage, non-compliance, integration tests that failed, never ran, or last ran more than 90 days ago, and collection errors. Chips reuse the issue-label treatment with semantic text colors; triage and compliance chips are links that jump to the matching view filtered to that repository, integration chips link to the run on GitHub. Rows sort worst-first (most reasons first, then by name). Summary cards count repositories needing attention, issues to triage, non-compliant repositories, and integration tests needing attention. Healthy repositories are summarized by the all-clear empty state rather than listed. Azure-run integration tests never produce a chip because their run history is not visible to the collector.

### Repository details and data context

Native disclosure summaries use blue text and an underline on hover; expansion reveals a raised grid of source-linked sections. Preserve the distinction between declared Core support (`meta/runtime.yml`), configured compliance checks, and recorded integration-test execution history. Error/stale notices and unknown counts remain explicit; presentation must not imply that incomplete data is success. Source links and the reading guide are part of the information hierarchy. The detail tabs are Core & tests and Activity; per-commit GitHub Actions status is no longer collected or shown.

Main Contributors appears within the Activity section of repository details. Two compact definition-list rows identify Leader and Backup, with blue profile-name links, secondary GitHub logins, and explicit Not assigned values. The contributor selector uses the existing native select treatment and filters by either role across all dashboard views. Avoid avatars or extra badges; the names and roles carry the information.

The Owners view presents the same consolidated roster at the top level: a “By owner” card rollup followed by domain-grouped rows with leader, backup, and coverage. Owner cards use the neutral surface, a one-pixel subtle border, and the default radius; the interactive accent outline marks the selected contributor, and a click applies or clears the Contributor filter. Rows use the compliance list's grid and one-pixel rules, with secondary mobile labels below the wide breakpoint and the success color reserved for the “Leader and backup assigned” coverage note.

My Repos / All Repos is a compact header toggle beside the layout and theme controls in Repositories, Compliance and Owners. The label shows the current personal-filter state, with aria-pressed exposing it. It uses the masthead neutral button style; the active state uses the masthead light blue text/border and raised dark surface in both themes. A saved name appears in the tooltip, with a secondary Change name action. The inline chooser uses a labeled native select and explicit Remember & filter / Cancel actions, wraps on phones and closes with Escape. Do not introduce an authentication modal or a separate visual identity for this browser preference.

## Do's and Don'ts

### Do:

- Do inherit Red Hat Text on buttons, inputs, and selects.
- Do use the theme variables for surfaces, text, borders, links, and statuses.
- Do keep selected-view styling and the pressed state synchronized.
- Do retain visible labels, keyboard focus, source links, and the distinction between declared Core support, compliance configuration, and recorded integration-test execution.

### Don't:

- Don't replace the black masthead or Red Hat typefaces with a new visual identity.
- Don't turn workspace panels or filter fields into rounded cards or pill controls.
- Don't communicate status through color alone, or present a configured test as a successful run, or treat invisible Azure execution history as a failure.
- Don't claim that the local native controls are the RHDS component runtime.

### Optional repository tile layout

A native layout toggle sits next to the theme button. Its icon and visible List/Tiles label name the next layout, and its accessible name makes that action explicit. The chosen layout persists in `eco-layout`; a new visitor starts in List. The toggle applies to repository browsing and is hidden in the Needs triage and Owners views.

Tiles use all available window width, with category groups kept in the original reading order. Each category has an auto-fill grid with a 340px target minimum that can shrink to the available width. Empty grid tracks prevent a single result from stretching across an ultrawide monitor. Cards retain needs-triage/total issues/PRs metrics, minimum Core, integration-test history, releases and release dates, and source disclosures. Card-level selectors override the list's viewport rules so field labels remain visible at every card width. The details display selector offers a 3:4 floating dialog and a 3:4 in-tile replacement, with section tabs and internal scrolling. Only explicit links and disclosures are interactive; the whole card is not clickable.

Card surfaces, border tokens, 3px radius, 24px insets and responsive grids follow [RHDS Card](https://ux.redhat.com/elements/card/style/) and its [grid example](https://ux.redhat.com/elements/card/demos/#grid), using the existing native implementation and Darker palette.

### Bounded repository details comparison

The user reviewed and approved two alternatives to the long tile disclosure. Floating window uses a native modal dialog with a 3:4 viewport-bounded frame, backdrop, fixed header/tabs/footer, an internally scrollable body, keyboard focus containment, Escape dismissal, and return focus. In-tile panel replaces the overview within its original grid track; a 3:4 panel bounds its height and scrolls internally. Short screens cap its width to preserve the ratio within the viewport. Both share Core & tests / Activity sections and preserve all source links. The footer switches between alternatives for the same repository. The display control and `?details=floating` / `?details=inline` URLs let users choose either presentation. Existing List disclosures remain unchanged.

Tiered compliance uses plain secondary text for the ownership tier and a small outlined tag for each check's team standard (S1–S5). Preserve the existing semantic overall badges. Unmet recommendations use a neutral muted Recommended badge rather than failure red and never alter a compliant verdict. Card standards counts include only applicable required checks; recommended counts remain separate. Reports keep all results visible; copied fixes list failed checks first, then recommended improvements.
