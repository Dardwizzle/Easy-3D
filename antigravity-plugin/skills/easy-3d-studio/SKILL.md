---
name: easy-3d-studio
description: Build, inspect, edit, combine, hollow, emboss, and prepare 3D-printable models in Easy 3D Studio via its local MCP server. Use when the user asks to create or modify 3D models, scenes, or parts in Easy 3D Studio. Do not use for commercial MCAD suites (SolidWorks, Creo, NX, Fusion, CATIA, Onshape) or OpenSCAD/Build123d scripts.
---

# Easy 3D Studio

Use this skill to drive a running local **Easy 3D Studio** instance (`easy-3d-modeling-studio` MCP server) for interactive 3D-printable modeling in millimeters.

## Modeling Session Lifecycle

- For any model requiring multiple edits, call `begin_modeling_session` before editing to lock manual Studio controls.
- Always call `finish_modeling_session` when finished—**including when an error occurs**—to unlock manual Studio controls.
- Sessions automatically expire after **90 seconds** without edits.

## Coordinate System & Units

- **Units:** All dimensions and coordinates are in **millimeters (`mm`)**.
- **Axes:** Right-handed **Y-up** coordinate system:
  - `X` = width (left/right, Red)
  - `Y` = height (up/down, Green)
  - `Z` = depth (front/back, Blue)
- **Build Plate:** `Y = 0` is the print bed surface, centered at `(0, 0, 0)`.
- **`dropToGround` behavior:** Defaults to `true` when `y` is omitted in `add_primitive`, placing the part's bottom face flush on `Y = 0`. Set `dropToGround: false` whenever placing a part at an elevated `y` center (such as upper components or boolean cutters).

## MCP Resources

- `easy3d://scene/state` — Live JSON summary of all 3D parts, build plate dimensions, and coordinates in millimeters.
- `easy3d://guide/modeling` — Coordinate conventions and best practices for generating watertight 3D-printable models.

## Tool Reference

### Scene & Session
- `begin_modeling_session` — Lock manual Studio controls before multi-step edits.
- `finish_modeling_session` — Unlock manual Studio controls after completing or abandoning edits.
- `get_scene_info` — Returns project name, units, build plate size, live viewport status, and every part's ID, name, mm dimensions, position, and bounding box.
- `clear_scene` — Removes all parts from the build plate (`projectName` optional, 1–80 chars). Confirm with the user before clearing a non-empty scene.
- `set_camera_view` — Moves or frames the viewport camera (`preset`: `iso`, `fit`, `top`, `front`, `back`, `left`, `right`, `bottom`).

### Creation & Transforms
- `add_primitive` — Creates a 3D primitive (`kind`: `cube`, `sphere`, `cylinder`, `cone`, `torus`, `prism`, `pyramid`, `wedge`, `tube`, `capsule`, `gear`).
  - Dimensions: `widthMm`, `heightMm`, `depthMm` (`> 0` and `<= 1000`).
  - Position: `x`, `y`, `z` (`-1000` to `1000`), `dropToGround` (boolean).
  - Appearance: `name` (1–80 chars), `color` (hex `#RRGGBB`), `materialPreset` (`pla-matte`, `pla-silk`, `resin-gloss`, `petg-clear`, `metal-brushed`).
- `transform_part` — Updates an existing part by `partId` (ID or exact name): `x`, `y`, `z`, `rotXDeg`, `rotYDeg`, `rotZDeg` (`-360` to `360`), `widthMm`, `heightMm`, `depthMm`, `color`, `name`, `visible` (boolean).
- `duplicate_part` — Copies `partId` with `offsetX` (default `15`), `offsetY` (default `0`), `offsetZ` (default `0`), and optional `name`.
- `mirror_part` — Flips `partId` across `axis` (`x`, `y`, `z`).
- `lay_on_ground` — Drops `partId` flush onto `Y = 0`; set `settleFlat: true` to rotate the largest flat face downward for print adhesion.
- `delete_part` — Removes `partId` from the scene.

### CSG Booleans & Splitting
- `subtract_parts` — Carves `cutterPartId` out of `basePartId` (`keepCutter` default `false`). Both parts must overlap in 3D space.
- `combine_parts` — Fuses 2–20 overlapping parts (`partIds`) into a single watertight solid mesh.
- `intersect_parts` — Keeps only the shared overlapping 3D volume of `basePartId` and `otherPartId`.
- `split_part` — Slices `partId` along `axis` (`x`, `y`, `z`) at `offsetMm` (`-500` to `500`, default `0`), keeping `keep` (`both`, `positive`, `negative`, default `both`) with `separationMm` (0–50, default `4`).

### 3D Printing & Detailing
- `hollow_part` — Shells `partId` for resin/filament savings: `wallThicknessMm` (0.8–15, default `2.4`), `addDrainHoles` (default `true`), `drainHoleDiameterMm` (1.5–20, default `4.5`), `drainHoleCount` (`1` or `2`, default `2`).
- `apply_detail` — Refines `partId` with `operation` (`fillet`, `chamfer`, `smooth`, `simplify`) and `strength` (0.1–12: radius in mm for fillet/chamfer, passes for smooth, or 0.1–0.8 ratio for simplify).
- `add_emboss_or_text` — Creates 3D text or vector stamps (`mode`: `emboss`, `deboss`, `standalone`; `kind`: `text` or `stamp`).
  - `text` (1–24 chars) or `stampShape` (`star`, `heart`, `hexagon`, `arrow`, `bolt`, `shield`, `gear`).
  - For `emboss`/`deboss`: `targetPartId` (required), `face` (`top`, `front`, `back`, `left`, `right`, `bottom`, default `top`).
  - Sizing: `sizeMm` (3–80, default `10`), `depthMm` (0.4–20, default `2.2`), `bevelMm` (0–2, default `0.3`).

## Recommended Modeling Workflows

### Cutting Holes, Pockets, and Channels
1. Add the base shape (e.g., `cube` `40 × 20 × 40 mm` with `dropToGround: true`, spanning `Y = 0` to `20`).
2. Add the cutter shape (e.g., `cylinder` `10 × 15 × 10 mm`) with `dropToGround: false` positioned so it overlaps the base:
   - Blind pocket from the top: `y: 15` (spans `Y = 7.5` to `22.5`, sinking `12.5 mm` into the top face).
   - Through-hole: `y: 10` with height exceeding `20 mm` (e.g., `24 mm` spans `Y = -2` to `22`).
3. Call `subtract_parts` with `basePartId` and `cutterPartId`.

### Watertight Multi-Part Assemblies
- Overlap mating components by at least **`0.5 mm`** before calling `combine_parts` so slicers see a single watertight solid.

### Print-Readiness Checklist
1. Call `lay_on_ground` (with `settleFlat: true` when appropriate) on printable parts.
2. Call `get_scene_info` to verify all part bounding boxes fit within the build plate dimensions.
3. Call `set_camera_view` with `iso` or `fit` so the user gets a clear view of the finished model.

## Troubleshooting

- If MCP tool calls fail or time out, verify that **Easy 3D Studio** is running locally and listening on `http://127.0.0.1:31860/mcp`.
- If authentication fails (`401` / `403`), open **Edit → Settings → MCP Agent Bridge** in Easy 3D Studio, click **Copy** next to **Bearer Auth Token**, and paste the raw token into `EASY3D_TOKEN` in Antigravity's plugin settings.
