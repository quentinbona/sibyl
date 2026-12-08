# SIBYL design system

SIBYL is **In Progress** and uses the framework-independent QB design system as its visual foundation. Its portfolio-inspired presentation favors editorial hierarchy, restrained paper-and-ink surfaces, clear data attribution, and generous but practical spacing. This visual update does not imply new product functionality.

## Shared foundation and tokens

The shared stylesheet is copied to `frontend/src/qb-design-system.css` and imported before `frontend/src/style.css`. Keep that import order. Shared `--qb-*` tokens define the palette, typography, spacing, focus states, and common CSS patterns. SIBYL-specific legacy component variables are mapped to those tokens in `style.css`; prefer shared tokens for new styles and avoid creating parallel design primitives.

The palette uses warm paper surfaces, ink text, subtle borders, and a muted wine accent. Newsreader and Space Grotesk are specified by the shared stylesheet, with serif and sans-serif system fallbacks. The CSS remains framework-independent.

## Application and geospatial views

- Reuse `StatCard`, `Panel`, `StatusIndicator`, `SourceBadge`, `DataTable`, `LoadingState`, and `EmptyState`.
- Use semantic accents sparingly and keep borders and focus states visible.
- Preserve the high-contrast dark map/globe canvases. Atlas 2D/3D controls, MapLibre navigation controls, map labels, and graph details must remain readable and operable over their canvases.
- Keep Cesium imported only by Atlas and use its local assets.
- Keep source provenance, timestamps, uncertainty, limitations, and planned-state labels visible as appropriate.
- Do not use decorative imagery or present fixtures as live data. Mark unimplemented modules as planned; this includes History, full country dossiers, alliances, humanitarian context, and broader cross-source analysis.
