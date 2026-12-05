---
name: Zamil Digitalization
description: Existing visual system of the signed-in Zamil Digitalization client.
colors:
  canvas: "#f1ede5"
  surface: "#fffdfa"
  surface-secondary: "#f3eee5"
  text: "#292b27"
  muted: "#63685f"
  primary-gold: "#e2a214"
  primary-green: "#248759"
  primary-green-dark: "#58c78e"
  cyan: "#5aaea6"
  cyan-dark: "#4ed6c4"
  mint: "#63ad7b"
  mint-dark: "#66d69a"
  amber: "#df9c27"
  amber-dark: "#f4a84c"
  danger: "#d87367"
  danger-dark: "#f17872"
  dark-canvas: "#0b1117"
  dark-surface: "#141d26"
  dark-text: "#f5f7f9"
  dark-primary: "#f2bd4f"
typography:
  body:
    fontFamily: "Manrope, Segoe UI Variable, Segoe UI, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    lineHeight: 1.5
rounded:
  md: "6px"
  lg: "8px"
  xl: "16px"
  2xl: "20px"
  3xl: "28px"
spacing:
  base: "4px"
---

# Design System: Zamil Digitalization

## Overview

This document records the visual system present in `client/` source and stylesheets. It describes the incumbent Orvexa-based client and feature-level extensions; it does not establish a new visual direction. The implementation uses a Manrope-led sans-serif stack, layered neutral surfaces, a gold base accent, dark mode, and a green accent-theme override. Feature styles add denser and more expressive treatments on top of those shared values.

No named creative north star or approved visual anti-reference is documented in the reviewed sources. The most stable guidance is to preserve the existing theme, use its semantic tokens, and follow the established shared patterns. The exact active accent depends on the `data-accent-theme` state and stylesheet overrides.

**Key Characteristics:**

- Theme variables provide light and dark surfaces, text, borders, semantic accents, and shadows.
- The shared shell and feature pages use several generations of Orvexa CSS and feature-local styles.
- Responsive behavior is implemented in the shared shell and in feature styles, with horizontal table scrolling on narrow screens.
- Motion includes short transitions and animations, with reduced-motion rules in shared and feature stylesheets.

## Colors

The source defines a warm gold base palette, a green accent override, semantic cyan/mint/amber/danger colors, and a dark theme. The YAML values describe the base tokens and the explicit green override; feature-local literal colors and additional root overrides are recorded below as findings.

### Primary

- **Base primary:** `primary-gold` is the default light-theme accent; the dark base theme uses `dark-primary`.
- **Green theme primary:** `primary-green` replaces the base accent when the green accent theme is active; dark green mode supplies a lighter green variant in `theme-green.css`.

### Secondary

- **Cyan:** `cyan` / its dark-theme variant is used as a semantic accent in the shared palette.
- **Mint:** `mint` / its dark-theme variant is used as a semantic accent and by some feature surfaces.
- **Amber:** `amber` / its dark-theme variant is the warning-oriented semantic color.
- **Danger:** `danger` / its dark-theme variant is used for destructive or error states.

### Neutral

- **Canvas and surfaces:** `canvas`, `surface`, and `surface-secondary` define the base light page and layered panel surfaces; `dark-canvas` and `dark-surface` are their dark-theme counterparts.
- **Text:** `text` and `muted` define primary and secondary light-theme text; `dark-text` is the dark-theme primary text.
- **Borders:** `--line` and `--line-strong` are translucent theme variables defined alongside the colors in `src/styles/orvexa/app.css`.

## Typography

**Body Font:** Manrope, with Segoe UI Variable, Segoe UI, system UI, and sans-serif fallbacks.

**Character:** The shared base uses a 16px body size and 1.5 line-height. Feature styles set their own heading and compact-label sizes; a single complete heading scale is not defined across the client.

**Special Use:** Authentication fields use a system monospace stack for code-like values. Other observed type variations are local to their feature styles.

## Layout

The application has a persistent signed-in shell with sidebar, header, command palette, and a page-content region. Routes are centralized; page components are lazy-loaded. Feature page layouts vary and commonly use panels, grouped forms, data tables, drawers, and dialogs.

The generated Tailwind spacing base is 4px (`0.25rem`). The application does not define one complete spacing scale for every feature; local styles use additional explicit values. The shell and feature styles contain breakpoints around 640px, 900–960px, 1024px, and 1279–1280px, with other feature-specific thresholds. The global document has a 320px minimum width. Tables use horizontally scrollable wrappers when their columns cannot fit; some feature-specific table minimum widths are deliberate.

**Motion:** The generated utility stylesheet defaults to 150ms transitions; shared and feature rules commonly use 180ms, 200ms, 220ms, 300ms, and 350ms transitions. Reduced-motion media rules shorten or disable transitions and animations. Loading indicators and dashboard/feature animations are local patterns, not a single motion-token system.

## Elevation & Depth

The shared theme's light shadow is `0 18px 48px rgba(78, 68, 50, 0.08)` and its dark-theme shadow is `0 24px 64px rgba(0, 0, 0, 0.3)`. Panels and dialogs use combinations of surface contrast, translucent borders, blur, and shadow. Feature styles add their own shadow values, including stronger report and dashboard treatments; there is no single elevation scale shared by every feature.

## Shapes

The Orvexa theme exposes medium through extra-large radius tokens (6px, 8px, 16px, 20px, and 28px). Shared and feature components also use pill and circular shapes. Form-control and card radii vary in feature CSS, so use the existing component or feature pattern rather than assuming one radius for every component.

## Components

### Shared component inventory

| Area | Existing components and responsibility |
| --- | --- |
| `components/ui` | `HorizontalTableScroll` and its stylesheet provide a reusable horizontally scrollable table wrapper. This folder does not currently contain a broad button, input, or card component library. |
| `components/layout` | `Sidebar`, `SidebarFlyout`, `Header`, `CommandPalette`, `LayoutCustomizer`, and `TopbarControls.css` implement the signed-in shell, navigation controls, search, and layout settings. |
| `components/navigation` | `ExternalNavigationLink` handles configured external links; `useNavigationReveal` and `NavigationRevealContext` coordinate navigation reveal behavior. |
| `components/feedback` | `Toaster` and `toastStore`, `StartupLoading`, `RouteLoading`, `PageState`, `GlobalErrorScreen`, and `ContentSkeleton` cover transient and route-level feedback. `PageState` uses status/alert semantics and can expose a retry action. |
| `components/profile` | `ProfileAvatar` uses a session-provided image when available and falls back to a placeholder or readable initials. |
| `components/icons` | `OrvexaIcon` provides the existing icon wrapper. |

### Feature surface map

| Feature folder | Surface represented in source |
| --- | --- |
| `features/access` | Permission store, provider, service, and hook used by route and control visibility. |
| `features/auth` | Session restoration, sign-in and password flows, MFA fields and enrollment, and activity-session behavior. |
| `features/dashboard` | Dashboard page, dashboard views, widgets, spotlight, and dashboard motion helpers. |
| `features/worklist` | Pending worklist page. |
| `features/hr-recruitment` | Recruitment and onboarding forms, interview and offer flows, reports, comparisons, suggestions, and shared HR form/report components. |
| `features/hr-employee-services` | Employee service forms and reports, including record changes, transfers, appraisal, clearance, visas, letters, surveys, and related previews. |
| `features/hr-talent-management` | Talent dashboard and widgets, with configured TrainingHub destinations represented in navigation. |
| `features/security-administration` | User account, role, permission catalogue, assignment, and override administration pages and dialogs. |
| `features/workflow-manager` | Existing workflow/form registry and data-source management pages. |
| `features/workflow-manager-v2` | Workflow setup, forms, templates, requests, monitoring, notifications, delegation, mapping, and approval-record surfaces. |

### Existing conventions

- The module registry feeds `appNavigation.js`, the sidebar, command palette, and route-access checks; a page should follow its registered feature pattern.
- The shared theme is defined in `src/styles/orvexa/app.css` and the precompiled Orvexa asset CSS. Feature styles are kept in `src/styles/` with feature-specific prefixes and use theme variables where documented.
- Shared `ux-*` and `btn-*` classes cover common controls and tables. Security Administration's documented `AdminUi` building blocks are reused from their existing feature location when their dependencies and contracts fit; they are not a second global component system.
- Forms use linked labels, hints, and errors; validation is shown on submit; feedback uses status or alert semantics. Tables use captions and scoped column headings.
- Keyboard focus is visibly outlined in the base stylesheet. Shared and feature CSS include reduced-motion handling.
- Follow the form quality guide for loading, error, empty, denied, timeout, partial-success, and unknown-outcome states. The backend remains authoritative for permissions and business rules.

## Do's and Don'ts

### Do

- Do use the active theme variables for surfaces, text, borders, and semantic colors.
- Do reuse the shell, existing `ux-*`/`btn-*` patterns, and feature-local components where their documented contracts fit.
- Do preserve dark mode, visible keyboard focus, reduced-motion behavior, and responsive table scrolling.
- Do treat the values in this document as an inventory of existing conventions, not as permission to redesign shared components.

### Don't

- Don't add a competing color palette, typography system, spacing scale, component framework, or route/navigation mechanism.
- Don't assume the gold base theme is always active; the green theme is an explicit override and dark mode changes token values.
- Don't use literal colors or one-off shared styles where the existing theme tokens or feature conventions apply.
- Don't promote a feature component into `components/` or change shared behavior without the architecture approval required by the project.

### Findings from the current implementation

These are observations for future work, not changes made in this documentation pass:

- Theme variables are repeated or overridden across the app stylesheet, precompiled Orvexa CSS, and green-theme stylesheet. `--primary` and related surfaces therefore depend on stylesheet order and the active theme attribute.
- The repo has a 4px spacing base, but not a single complete app-wide spacing scale; local styles use many explicit spacing values.
- Breakpoints are distributed across shared and feature stylesheets rather than owned by one canonical breakpoint list.
- Radius, shadow, and transition values are consistent in broad character but not fully centralized; feature-local CSS adds separate values.
- Shared generic UI coverage is narrow in `components/ui`; several reusable data-page building blocks remain under `features/security-administration` and HR components remain under `features/hr-recruitment`.
