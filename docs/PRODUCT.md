# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The client presents Zamil Digitalization to signed-in employees. The repository does not define a more specific primary-user profile for the whole application.

## Product Purpose

Zamil Digitalization is an enterprise application for business forms and reports. The repository describes an incremental modernization of an existing PHP CodeIgniter 3 application into a React client, Node/Express server, and Oracle-backed architecture. The project context records more than 300 business forms and reports in the application area; it does not claim that all have migrated to this client.

## Operating Context

The client is a signed-in, browser-based application. It calls the backend's `/api/v1` API, uses backend-authoritative sessions and permissions, and includes internal pages plus configured external application destinations. Project standards specify KSA business time and UTC event storage where applicable.

## Capabilities and Constraints

- The current client is a React 19 single-page application built with Vite 8 and React Router's data router.
- The current product identity in client and server configuration is **Zamil Digitalization**, version **2.1.0**.
- Existing client surfaces include a dashboard, account and authentication screens, a pending worklist, HR features, workflow management, and Security Administration. Routes and navigation are registered centrally; access is determined by the backend.
- The repository's migration is incremental. Existing CI3 behavior, APIs, and data compatibility are constraints; this record does not imply that any unlisted legacy workflow has migrated.
- No differentiated market position or product success measure was found in the reviewed project sources. Do not infer either from the technical stack.

## Brand Commitments

The official product name is **Zamil Digitalization**. The version is shown as a low-emphasis release label where approved; repository, package, cookie, database, and API identifiers are technical names rather than product branding.

## Evidence on Hand

The repository contains the client implementation, its route and module registry, feature documentation, and approved architecture and UX guides. No verified testimonials, customer claims, market benchmarks, pricing, or external product-positioning evidence was found in the reviewed sources; do not fabricate these.

## Product Principles

- Modernize the existing application incrementally.
- Preserve established business workflows and compatibility constraints.
- Keep backend authorization and business rules authoritative.
- Reuse the registered client routes, shared infrastructure, and existing feature patterns.

## Accessibility & Inclusion

The form and UX quality standard requires accessible labels, inline errors, keyboard navigation, focus management, and announced loading, error, and result states. The frontend guides describe corresponding shared conventions; no additional product-specific accessibility profile was found.
