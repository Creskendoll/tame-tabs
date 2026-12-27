# Spec Delta

## ADDED Requirements

### Requirement: Locally bundled Comfortaa typography
Both Popup (`src/popup/index.html`) and Options (`src/options/index.html`) SHALL render all UI text using the **Comfortaa** font family loaded from locally bundled variable WOFF2 font files (`latin` and `latin-ext` subsets, weights 300–700) with zero runtime network requests.

#### Scenario: Popup and Options render with Comfortaa font family
- **WHEN** the user opens `src/popup/index.html` or `src/options/index.html`
- **THEN** the computed `font-family` on `body` starts with `"Comfortaa"` (or `Comfortaa`)
- **AND** `document.fonts` loads Comfortaa from local extension assets without making any request to `fonts.googleapis.com` or `fonts.gstatic.com`
