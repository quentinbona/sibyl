# SIBYL design system

SIBYL uses a compact SystemPulse-inspired console language. The interface favors clear hierarchy, dense operational readability, and muted surfaces over decoration.

## Tokens

CSS tokens are defined in `frontend/src/style.css`.

| Token group | Intent |
| --- | --- |
| `--bg`, `--surface`, `--surface-raised` | Near-black charcoal workspace and panels |
| `--border`, `--border-strong` | Thin gray structure and selected controls |
| `--text`, `--text-muted`, `--text-faint` | Compact readable hierarchy |
| `--green`, `--blue`, `--amber`, `--purple` | Connection, spatial, time, and provenance accents |
| `--space-1` through `--space-6` | Shared spacing scale |

## Components

`StatCard` presents a number derived from current application data. `Panel` groups related content. `StatusIndicator` shows connection or planned state. `SourceBadge` identifies provenance. `DataTable` renders compact tabular data. `LoadingState` and `EmptyState` distinguish unavailable loading data from planned capability areas.

## Usage rules

- Keep panels charcoal with visible thin borders.
- Use semantic accents sparingly. Accent color communicates a state or category.
- Avoid gradients, blur, translucent glass surfaces, and decorative imagery.
- Display units and timezones where data requires them.
- Mark unavailable capability areas as planned instead of using placeholder statistics.
