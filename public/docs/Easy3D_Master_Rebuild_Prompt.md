# Easy 3D Studio — Prompt Anatomy Guide & Master Rebuild Prompt

> **How to use this file:**
> - **Part 1** is your reusable playbook explaining *how* to write clean, structured prompts for complex apps (and *why* each section prevents bugs before a single line of code is written).
> - **Part 2** is the complete, self-contained **Master Rebuild Prompt** for **Easy 3D Studio**. Copy everything inside Part 2 and paste it into a fresh Gemini / AI Studio Build session to recreate the entire application cleanly—with every geometry fix, 3D-Builder-inspired UI refinement, and the opt-in MCP Agent Bridge baked in from day one.

---

# PART 1: Prompt Anatomy & Reusable Writing Guide

When you build a complex app through 20–40 chat messages, requirements naturally evolve, contradict earlier ideas, and accumulate edge-case patches. A **Master Specification Prompt** flips that around: it organizes the finished product into clear, non-overlapping layers so an AI model can architect the whole app cleanly on the very first pass.

## Why Structure Beats Raw Length

AI coding models perform dramatically better when you organize your prompt from **high-level intent → visual layout → interactive rules → hard engineering invariants → acceptance tests**, instead of describing features in random stream-of-consciousness order.

| Layer | What Goes Here | Why It Matters |
| :--- | :--- | :--- |
| **1. Mission & Persona** | Who the app is for and the emotional feel (e.g., *"modern spiritual successor to Microsoft 3D Builder for first-time 3D printer owners"*). | Anchors every ambiguous UI decision automatically—the model won't accidentally turn your app into intimidating pro-CAD software. |
| **2. Non-Negotiable Constraints** | Hard rules the model must never violate (e.g., no `window.alert`, real mm units, watertight meshes, offline/localStorage state, no fake telemetry). | Prevents the most common AI shortcuts before they happen. |
| **3. Tech Stack & Runtime** | Exact frameworks, libraries, and server setup (`React + TypeScript + Vite + Tailwind CSS + Three.js + three-bvh-csg + Express`). | Eliminates guesswork and keeps frontend/backend architecture coherent. |
| **4. Layout & Visual Language** | The exact spatial zones (Menu Bar, Labeled Tactile Icon Ribbon, Left Outliner, 3D Viewport, Right Inspector) + theming rules. | Ensures the workspace looks cohesive and readable on first render. |
| **5. Interaction Contracts** | Exact mouse, keyboard, drag, hover, and focus behaviors (e.g., *"clicking any face opens Direct Edit & Dimensions and highlights that exact Anchor Side"*). | Mouse/camera conflicts are the #1 UX killer in 3D apps—explicit contracts eliminate them. |
| **6. Engineering Invariants (The Bug-Killer Layer)** | The *exact mathematical or algorithmic strategy* required for tricky features (e.g., *"use CSG bevel cutters for per-edge Fillet/Chamfer—never naive vertex sliding"*). | **This is the secret weapon.** Every painful bug you fixed in later turns gets rewritten here as an upfront rule so the bug is never born. |
| **7. Integrations & File I/O** | Exact file formats, import/export specs, and optional integrations (like the opt-in MCP Agent Bridge). | Guarantees compatibility with real slicers (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura) and external AI agents. |
| **8. Acceptance Checklist** | Concrete pass/fail behaviors the model must verify before finishing. | Gives the model a self-test rubric so nothing is half-wired. |

## 5 Prompt-Writing Rules of Thumb for Your Next Project

1. **State the positive target, not the messy history.** Don't say *"use a spiral icon, actually change it to a wire cube with a hole."* Just say *"Use a crisp wireframe cube with a circular hole cut through the center for the Hollow icon."*
2. **Name the failure modes you want to forbid.** Phrases like *"Never warp adjacent flat faces when filleting a single edge"* or *"Never draw coplanar triangulation spiderweb lines on flat embossed surfaces"* steer the model away from naive shortcuts immediately.
3. **Define coordinate systems & units once at the top.** In 3D apps, explicitly declaring `Y-up, 1 unit = 1 mm, Y = 0 is the build plate surface, Front = +Z, Right = +X, Top = +Y` keeps Camera Views, Anchor Sides, Emboss faces, and STL exports 100% synchronized.
4. **Group controls by user workflow, not by code file.** Describe what the user sees and clicks in each zone (Menu Bar, Ribbon, Outliner, Viewport, Inspector) rather than dictating every TypeScript filename.
5. **Use bullet lists and tables for dense catalogs.** Lists of primitives, printer presets, keyboard shortcuts, and MCP tools are far easier for both humans and LLMs to scan without accidentally dropping an item.

## Blank Reusable Skeleton (Steal This for Future Apps)

```markdown
# Build Specification: [App Name]

## 1. Mission & Target User
- One-paragraph pitch: what the app does, who it's for, and what existing tool's spirit it captures.

## 2. Non-Negotiable Rules
- Hard constraints (browser safety, real persistence vs. localStorage, units, accessibility, no mock stubs).

## 3. Tech Stack & Runtime
- Frontend, backend (if needed), key libraries, dev/build scripts.

## 4. Workspace Layout & Visual Design
- Describe each screen region, icon/button style, Light/Dark theme support, and responsive behavior.

## 5. Core User Workflows & Interaction Rules
- Exact click, drag, hover, keyboard, and focus rules.

## 6. Hard Technical Invariants (Prevent Known Pitfalls)
- Explicit rules for the 3–5 hardest parts of the app so naive implementations are avoided.

## 7. Data Formats, Persistence & Optional Integrations
- Import/export formats, autosave/undo, optional APIs/bridges.

## 8. Acceptance Checklist
- 6–10 concrete scenarios that must work end-to-end.
```

---
---

# PART 2: Copy-Paste Master Rebuild Prompt — Easy 3D Studio

> **Copy everything below this line** and paste it into a new Gemini / AI Studio Build prompt to rebuild **Easy 3D Studio** from scratch.

```markdown
# Build Specification: Easy 3D Studio

## 1. Product Mission, Persona & Design Spirit

Build **Easy 3D** ("Easy 3D Studio"), a modern, approachable, production-grade 3D modeling web studio engineered specifically for **3D printing beginners and everyday makers**—a true spiritual successor to **Microsoft 3D Builder**, upgraded with real 3D-printing superpowers (printer build plates, per-edge fillet/chamfer, resin hollowing with drain holes, visual Boolean carving, mesh auto-repair, and an optional MCP Agent Bridge for AI-assisted modeling).

- **Target User:** Someone who just bought their first 3D printer (Ender-3, Bambu Lab, Prusa, or resin printer) and has little to no CAD experience. They should be able to open the app, drop shapes onto a real printer bed, drag and resize them to exact millimeters or inches, carve holes, round edges, emboss text, repair the mesh, and export a watertight STL/3MF ready for their slicer within minutes.
- **Core Philosophy:** Friendly, tactile, zero-ambiguity controls—never intimidating like Blender or Fusion 360, yet geometrically rigorous enough to produce clean, manifold, slicer-ready 3D prints.

---

## 2. Non-Negotiable Principles & Coordinate Standard

- **Coordinate System & Units:**
  - Right-handed **Y-up** world space where **`1 Three.js unit = 1 millimeter (mm)`** and **`Y = 0`** is the top surface of the build plate.
  - Strict cardinal face mapping across the entire app (ViewCube/Views, Direct Edit Anchor Sides, Emboss Target Faces, and Mirror/Align):
    - **Top:** `+Y` · **Bottom:** `-Y`
    - **Right:** `+X` · **Left:** `-X`
    - **Front:** `+Z` · **Back:** `-Z`
  - Instant global switching between **Millimeters (`mm`)** and **Inches (`in`)** (`1 in = 25.4 mm`) with tabular monospace numerals (`tabular-nums`).
- **Browser & UI Safety:**
  - **NEVER** use `window.alert`, `window.confirm`, `window.prompt`, or `window.open`. All confirmations (e.g., Close Project / Save As / Recovery) must use clean in-app modals.
  - **Clean UI:** Zero fake telemetry, zero decorative pulsing status dots, zero code-comment headers (`//`), and zero unrequested in-app AI chatbots or LLM chat sidebars.
  - **Full Working Implementation:** Every menu item, toolbar tile, slider, shortcut, import/export format, and geometry operation must be 100% functional (no dead clicks or mock placeholders).
- **Persistence:** Store workspace settings, theme, toolbar visibility, custom printer profiles, and autosave/crash-recovery snapshots in `localStorage` (no external database required).

---

## 3. Tech Stack & Full-Stack Runtime

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 (`@import "tailwindcss";` with semantic CSS custom properties synced to `<html>.dark` for seamless Light/Dark mode and custom accent palettes).
- **3D Engine & Geometry:**
  - `three` + `OrbitControls` + `TransformControls` + `RoomEnvironment`
  - `three-bvh-csg` + `three-mesh-bvh` for exact solid CSG Boolean operations (`ADDITION`, `SUBTRACTION`, `INTERSECTION`)
  - `jszip` for real `.3mf` archive import and export
  - `lucide-react` for standard UI icons alongside a dedicated custom 3D isometric SVG icon set (`BuilderIcons`) for the main modeling ribbon
- **Backend (`server.ts`):** Express server running on port `3000` mounting Vite middleware in dev (`"dev": "tsx server.ts"`), serving static assets and downloadable guides from `/public/docs`, and hosting the optional Streamable HTTP **MCP Agent Bridge** (`@modelcontextprotocol/sdk`, `ws`, `zod`).

---

## 4. Workspace Layout, Visual Design & Theming

Structure the full-viewport (`h-screen w-screen overflow-hidden`) desktop studio into five clean zones:

### A. Top Application Menu Bar (`MenuBar`)
- **Left:** App icon + **"Easy 3D"** wordmark + classic desktop dropdown menus with keyboard shortcut labels and hover-scrubbing:
  - **File:** New Project (`Ctrl+N`), Open Project (`.e3d`, `Ctrl+O`), Close (`Ctrl+W`, with Save/Don't Save/Cancel confirmation modal), Save Project (`Ctrl+S`), Save Project As (`Ctrl+Shift+S`), Import STL/OBJ/3MF (`Ctrl+I`), Export as STL Binary (`Ctrl+E`), Export as 3MF (Slicer Multi-Part), Export as OBJ.
  - **Edit:** Undo (`Ctrl+Z`), Redo (`Ctrl+Y`), Copy (`Ctrl+C`), Paste (`Ctrl+V`), Duplicate (`Ctrl+D`), Delete (`Del`), Select All (`Ctrl+A`), Group (`Ctrl+G`), Ungroup (`Ctrl+Shift+G`), Hide/Show Selected (`H`), Show All Parts, Connect AI Agent (MCP)..., Settings (`Ctrl+,`).
  - **3D Functions (2-column studio menu):** Insert Primitives (all 11 shapes), Transform & Dimensions (`Direct`, `Resize`, `Move`, `Rotate`), Text & Surface Stamps (`Emboss / Deboss & 3D Text`), Combine & Carve (`Subtract`, `Combine`, `Intersect`, `Merge Selected`), Modify & Detail (`Split`, `Hollow`, `Fillet`, `Chamfer`, `Smooth`, `Simplify`), Arrange & Inspect (`Lay on Ground`, `Settle Flat`, `Mirror & Align`, `Measure`, `Mesh Diagnostics & Auto-Repair`).
  - **View:** Camera Angles (`Iso 0`, `Fit F`, `Top 7`, `Front 1`, `Right 3`, `Orthographic`), Shading (`Solid`, `Solid + Crisp Edges`, `Wireframe`, `X-Ray`), Workspace toggles (`Print Bed`, `Print Volume Cage`, `Bed Grid`, `Outliner Panel`, `Inspector Panel`).
  - **Customize:** Theme & Color Editor, Customize Toolbars, Light/Dark Mode toggle, Units (`mm` / `in`).
  - **Help:** **Support Guides** section with direct downloads for `MCP Agent Setup Guide (.docx)` and `Master Rebuild Prompt (.md)`, plus quick links to **Keyboard Shortcuts** and **MCP Agent Bridge Setup** in Settings.
- **Center:** Inline click-to-rename Project Title + quiet autosave status text.
- **Right:** `mm / in` segmented toggle, Light/Dark toggle, Theme Editor, Customize Toolbars, Settings gear, `Import`, `Save`, and a **Split `Export STL` Button** (left half exports Binary STL in one click; attached right chevron opens a dropdown for `STL`, `3MF`, `OBJ`, and `Save Project (.e3d)`), followed by Windows-style window controls.

### B. 3D-Builder-Inspired Tactile Icon Ribbon (`QuickToolbar`)
- **Tactile 3D Keycap Tiles:** Render toolbar actions as clean, modern, subtly raised 3D button tiles (`h-[48px]`, top hairline highlight, grounded bottom bevel shadow, gentle `-1px` hover lift, and physical pressed-in `translate-y-[1px]` active state with accent fill). Flat and muted when disabled.
- **Always-Visible Labels & Custom 22px Isometric Icons:** Every tile displays a custom, instantly recognizable `22×22` 3D isometric SVG icon on top and an **always-visible** `10px` plain-English label underneath (never hiding labels on laptop screens!). Specific icon designs:
  - **Undo / Redo:** Compact stacked tactile buttons on the left.
  - **Transform & Snap:** `Direct` (isometric cube with highlighted front face & pull arrow), `Move` (4-way arrows), `Rotate` (cube with sweeping orbit arrow), `Resize` (inner cube expanding diagonally to outer frame), plus compact stacked `Snap` toggle + grid step selector (`0.5 / 1 / 2 / 5 / 10 mm` or fractional inches).
  - **Insert Shapes (click OR drag-and-drop directly onto the 3D build plate):** Shaded 3D `Cube`, `Sphere`, `Cylinder`, `Cone`, plus `More` dropdown (`Torus`, `Hex Prism`, `Pyramid`, `Wedge / Ramp`, `Hollow Tube`, `Capsule`, `Spur Gear`).
  - **Combine & Carve:** `Subtract` (solid cube with dashed cutaway bite), `Combine` (two overlapping cubes fused cleanly), `Intersect` (two dashed cubes with shaded overlap).
  - **Modify:** `Split` (cube sliced horizontally by dashed cutting plane), `Hollow` (**wireframe cube with a circular hole cut out of the center**), `Emboss` (**chunky, extruded 3D block letter `T` rising up off a 3D base slab**), `Fillet` (dashed sharp 90° corner vs. bold smooth rounded arc with radius guide).
  - **Arrange:** `Settle` (cube dropping down onto flat build plate baseline), `Mirror` (twin mirrored wedges across symmetry axis — opens Mirror & Align panel).
  - **Inspect:** `Measure` (angled tick-marked ruler), `Repair` (wireframe mesh cube with repair wrench), `Grid` (perspective build plate grid).
- Users can toggle visibility of each ribbon group (`Transform`, `Primitives`, `Booleans`, `Modify`, `Arrange`, `Inspect`) in Customize Toolbars.

### C. Resizable Left Parts Outliner (`OutlinerPanel`)
- Collapsible and drag-resizable panel showing all parts and folder groups, part color swatches, inline double-click renaming, lock/unlock, hide/show (`H`), multi-select `#1 Base` / `#2` tags, and quick footer buttons for Group, Ungroup, Duplicate, Show Hidden, and Delete.

### D. Resizable Right Context-Sensitive Inspector (`InspectorPanel`)
- Collapsible and drag-resizable panel that adapts cleanly to the active tool (`Direct Edit & Dimensions`, `Resize & Dimensions`, `Move & Position`, `Rotate Part`, `Subtract / Combine / Intersect`, `Split / Cut Plane`, `Shell & Hollow`, `Emboss & 3D Text`, `Fillet / Chamfer / Smooth / Simplify`, `Mirror & Align`, `Measure Tool`, `Mesh Diagnostics & Repair`).
- In **Direct Edit & Dimensions** and **Resize & Dimensions**:
  - Editable **Width (X)**, **Height (Y)**, **Depth (Z)** fields with `Free Sides` vs. `Uniform` aspect lock.
  - **Anchor Side** selector with **all 6 faces + Center** in a clean balanced grid:
    - Row 1 (3 cols): `Top (+Y)`, `Bottom (-Y)`, `Center`
    - Row 2 (2 cols): `Left (-X)`, `Right (+X)`
    - Row 3 (2 cols): `Front (+Z)`, `Back (-Z)`
  - When typing dimensions, the selected Anchor Side stays fixed in world space (`bottom` keeps bottom on bed, `top` pins `yMax`, `left` pins `xMin`, `right` pins `xMax`, `front` pins `zMax`, `back` pins `zMin`).
  - Part Name, Material Finish (`Matte Finish`, `Satin Sheen`, `High Gloss`, `Translucent`, `Brushed Metal`), Color Swatch Palette, and Quick Actions (`Drop to Bed`, `Settle Flat`, `Duplicate`, `Delete`).

### E. Theme & Printer Customization
- Full Light & Dark Mode + 5 Accent Presets (`Blue`, `Orange`, `Red`, `Green`, `Purple`) + Custom Color Editor (Primary Accent, Secondary Accent, UI Background, UI Surface, Viewport Background).
- Built-in Printer Build Plate presets: **Creality Ender-3** (`220×220×250 mm`, default), **Bambu Lab X1C / P1S** (`256×256×256`), **Prusa MK4S** (`250×210×220`), **Bambu Lab A1 Mini** (`180×180×180`), **Elegoo Saturn 4 Resin** (`218×123×220`), **Formlabs Form 4 Resin** (`200×125×210`), **Custom Printer** (saveable profiles), plus **Auto Plate (Free Mode)** toggle.

---

## 5. 3D Viewport, Camera Controls & Direct Manipulation Contracts

- **Starter Scene:** Opens with a clean starter model on the Ender-3 build plate (configurable to start empty in Settings).
- **Camera & Navigation:**
  - `OrbitControls`: Left-drag empty space = **Orbit**, Right-drag = **Pan**, Scroll = **Zoom** (respecting Settings zoom speed & invert-zoom).
  - Top-right interactive circular **X / Y / Z Axis Gizmo** that users can **click-and-drag to orbit** smoothly OR click any axis handle to snap camera, paired with a compact **Views** dropdown (`ISO`, `TOP`, `FIT`, `L`, `FRT`, `R`, `BCK`, `BOT`).
  - Quiet, non-obtrusive bottom-left viewport hint (hidden while dragging): `Orbit: Left-Drag Empty or Gizmo · Pan: Right-Drag · Zoom: Scroll`.
  - Bottom viewport strip: Quick Bed Size button (opens Settings → Build Plate), Shading Mode switcher (`Solid`, `Edges`, `Wire`, `X-Ray`), `Persp / Ortho` toggle, and `Bed / Grid / Volume` toggles.
- **Direct Edit Mode (Default, `Q`):**
  - **Drag Part on Build Plate:** Left-clicking and dragging directly on any unlocked part pauses `OrbitControls` immediately so dragging a part **never accidentally spins the camera**, moves smoothly on the XZ plane with optional grid snapping, and displays a live floating coordinate HUD near the cursor.
  - **6 Colored Face Push/Pull Handles:** Placed on the 6 faces of the selected part. Hovering highlights the target face; dragging stretches/shrinks that face while anchoring the opposite side, with a live floating dimension readout (`Width (X): 60.0 mm · +10.0 mm · Opposite side anchored`).
  - **8 White Corner Volume Handles:** Dragging any corner scales volume uniformly while pinning the diagonally opposite corner, displaying live `W × H × D` and approximate `cm³` volume HUD.
  - **Face-Click Auto-Focus & Anchor Sync (CRITICAL UX RULE):** Clicking any face of an object in the 3D viewport (without dragging, and when not in Measure mode or clicking a highlighted edge) MUST:
    1. Compute the clicked triangle's **world-space outward normal** (flipped if facing away from the camera ray, so mirrored/rotated parts work reliably) and map it to `'top' | 'bottom' | 'left' | 'right' | 'front' | 'back'`.
    2. Select that object, **automatically switch the right Inspector pane to `Direct Edit & Dimensions`** (expanding the right pane if collapsed) regardless of which other tool window was displayed there.
    3. Immediately highlight the matching **Anchor Side** button (`Top (+Y)`, `Bottom (-Y)`, `Left (-X)`, `Right (+X)`, `Front (+Z)`, or `Back (-Z)`) so there is zero ambiguity about which face was selected.
    - Clicking a part in the left Outliner preserves the current active tool window.
- **Individual Edge Selection (CRITICAL UX RULE):**
  - Active whenever shading mode is `Edges` (`solid-edges`) OR the `Fillet` / `Chamfer` Detail tool is open.
  - Extract individual selectable edges and edge loops per part using clean feature-edge detection.
  - Hovering near an edge highlights ONLY that specific edge in bright yellow with a floating badge showing edge length (`Edge · 36.0 mm` / `Edge Loop · ...`).
  - Clicking selects that single edge (rendered as a crisp thick 3D accent-colored rod with rounded caps); `Shift+Click` adds/removes additional edges on the same part; `Esc` clears edge selection.

---

## 6. Watertight 3D Geometry Kernel & Engineering Invariants

**CRITICAL:** Implement every modeling operation so that resulting geometries remain watertight, manifold, and cleanly shaded—explicitly avoiding the classic Three.js / CSG failure modes listed below:

1. **CSG Preparation & Post-Processing Pipeline:**
   - Before any `three-bvh-csg` boolean, sanitize inputs (`prepareGeometryForCSG`: non-indexed, strip non-position/normal/uv attributes, drop degenerate zero-area triangles, ensure valid UVs and normals).
   - After CSG operations, run a **27-cell neighbor-aware T-junction welding pass (`resolveTJunctions`)** followed by **angle-based sharp-crease vertex normal splitting (`computeCreaseNormals`, ~34° threshold)** so flat faces stay dead-flat with zero smooth-shading pillowing or warping, while curved fillets/cylinders shade smoothly.
2. **True CSG Per-Edge Fillet & Chamfer (NEVER Vertex Sliding!):**
   - **FORBIDDEN:** Do NOT implement Fillet or Chamfer by sliding/shrinking mesh vertices inward—that distorts adjacent faces, warps top faces, and corrupts meshes!
   - **REQUIRED:** Implement per-edge Fillet and Chamfer by constructing **exact 3D bevel cutter solids** aligned along each selected edge's bisector and dihedral angle (a triangular prism cutter for **Chamfer**, or a concave quarter-cylinder-subtracted prism cutter for **Fillet**), and subtracting them via exact **CSG `SUBTRACTION`** from the target part!
   - Clamp radius safely against local edge/wall dimensions, resolve T-junctions, recompute crease normals, and automatically refresh/clear stale edge selections immediately after applying so the newly beveled model remains cleanly selectable and editable.
   - Support **Smooth** (Taubin volume-preserving smoothing) and **Simplify** (vertex clustering decimation) under the Detail tool as well.
3. **Clean Feature-Edge Extraction (`createCleanFeatureEdgesGeometry`) — Zero Spiderweb Mesh Lines:**
   - **FORBIDDEN:** Do NOT pass raw CSG meshes directly into `THREE.EdgesGeometry` for viewport edge display or selectable edge extraction—`three-bvh-csg` leaves coplanar T-junction edges and 180°-inverted coplanar slivers across flat faces, which causes ugly black spiderweb triangulation lines and phantom selectable diagonal edges across embossed/engraved faces!
   - **REQUIRED:** Implement a custom `createCleanFeatureEdgesGeometry(geometry, thresholdAngleDeg = 24)` used by BOTH the viewport edge overlay AND `extractSelectableEdges`:
     - Weld vertices using 27-cell neighbor-aware spatial hashing (`~1.5e-3 mm`).
     - Emit shared edges ONLY when `Math.abs(n1.dot(n2)) < cos(threshold)` (the `Math.abs` is essential to suppress 180° inverted coplanar CSG sliver triangles!).
     - For single-face edges (unshared edges left by CSG T-junctions), test against quantized coplanar plane buckets using exact 2D Euclidean point-to-triangle distance (`<= 0.12 mm`, immune to needle triangles) to suppress internal flat-face T-junctions while preserving genuine open boundaries on open imported meshes.
4. **Emboss, Engrave (Deboss) & Standalone 3D Text / Stamps:**
   - Include a built-in closed-contour vector font (`A–Z`, `0–9`, punctuation) and 7 vector shape stamps (`star`, `heart`, `hexagon`, `arrow`, `bolt`, `shield`, `gear`).
   - Show a concise 1-line mode explanation right beneath the `Emboss | Engrave | 3D Text` buttons.
   - **Emboss** (`ADDITION`) raises beveled 3D text/stamp off the chosen face; **Engrave** (`SUBTRACTION`) disables cutter bevel (`bevelMm = 0`, hide Edge Bevel slider in UI) for crisp vertical recessed pockets. Auto-fit oversized text/stamps ONLY if they would spill past 90% of the target face bounds. Always clear `selectedEdges` after applying.
   - **Standalone 3D Text / Stamp (CRITICAL PLACEMENT RULE):** Never spawn standalone 3D Text blindly at `(0, 0)` where it gets buried inside existing models! Check bounding boxes of visible existing parts; if `(0, 0)` is occupied, place the standalone 3D text cleanly in front of existing parts (`placeZ = Math.min(95, frontMostZ + textDepth * 0.5 + 10)`) flat on `Y = 0` so it is immediately visible and selected.
5. **Guided Combine & Carve (Booleans):**
   - Dedicated inspector panel for `Subtract`, `Combine`, and `Intersect` with explicit Base & Cutter part selectors, live translucent **red cutter preview** in Subtract mode, **"Center Cutter on Base (X/Z)"** helper, live **Sink Depth** slider with Through-Cut / Pocket status, and optional "Keep Cutter Shape" toggle.
6. **Split / Cut Plane:**
   - Live interactive translucent 3D cutting plane preview in the viewport with Axis (`X/Y/Z`), Offset, Pitch, Roll, Keep (`Both` / `Top` / `Bottom`), and Separation gap.
7. **Shell / Hollow (Resin Prep):**
   - Generates an inner offset cavity subtracted via CSG with configurable Wall Thickness (`mm`), optional 1 or 2 bottom Resin Drain Holes with configurable diameter, and an in-panel **X-Ray Preview Toggle** to inspect the interior cavity.
8. **Arrange, Measure & Mesh Diagnostics / Repair:**
   - **Lay on Ground** (`Y = 0`) and **Settle Flat** (auto-orients largest flat face onto the build plate).
   - **Mirror** (`X/Y/Z` with proper winding flip) and **Align / Distribute / Center on Bed**.
   - **Measure Tool:** Distance (with live vertex & edge-midpoint snapping + 3D caliper line & projected readout), Edge Length, and Coplanar Face Area + Surface Normal.
   - **Mesh Diagnostics & Auto-Repair:** Reports watertight/manifold status, triangle count, open boundary edges, degenerate triangles, build-volume fit, and bounding box; Auto-Repair welds vertices, fixes winding, removes degenerates, caps open boundaries, and settles cleanly.

---

## 7. File I/O & Opt-In MCP Agent Bridge

### A. File Import & Export
- **Import** (button, `File → Import`, or drag-and-drop onto viewport): `.stl` (binary & ASCII), `.obj`, `.3mf` (multi-mesh via `jszip`), and native `.e3d` project snapshots.
- **Export:** Binary `.stl` (`Ctrl+E`), `.3mf` (preserving units & multi-part colors via `jszip`), `.obj`, and native `.e3d` project files.
- **Autosave & Crash Recovery:** Debounced `localStorage` autosave with recovery banner on reload + configurable undo history stack (default 40 steps).

### B. Opt-In MCP Agent Bridge (Default OFF + Per-Session Isolation)
- **Opt-In by Default:** In `Edit → Settings → MCP Agent Bridge`, include a prominent **"Enable MCP Agent Bridge"** toggle that defaults to **OFF** so users without AI agents never open background WebSockets, listening ports, or firewall prompts.
- **Per-Session Isolation:** When enabled, each browser session obtains its own private session Bearer token and connects over `/ws/mcp-bridge?session=<id>`, routing Streamable HTTP MCP requests (`POST /mcp` with `Authorization: Bearer <token>`) strictly to that user's live browser tab (safe for both private local desktop use and shared multi-user web hosting).
- **MCP Tool Catalog (16 Tools):** `get_scene_info`, `clear_scene`, `add_primitive`, `transform_part`, `subtract_parts`, `combine_parts`, `intersect_parts`, `split_part`, `hollow_part`, `add_emboss_or_text`, `apply_detail`, `lay_on_ground`, `mirror_part`, `duplicate_part`, `delete_part`, and `set_camera_view`.
- **Setup UX:** Inside `Settings → MCP Agent Bridge`, display live connection status, endpoint URL, masked/copyable Bearer token with Regenerate button, ready-to-paste JSON snippets for **Gemini / Antigravity**, **Claude Desktop / Claude Code**, **ChatGPT / Codex**, and **Cursor**, plus a button to download the formatted setup guide.

---

## 8. Verification & Acceptance Checklist

Before finishing the build, verify every item below passes cleanly with zero TypeScript (`tsc --noEmit`) or Vite production build errors:

1. **Direct Manipulation:** Dragging a primitive on the bed moves it smoothly without orbiting the camera; colored face handles push/pull with live mm HUD; white corner handles scale volume with opposite corner pinned.
2. **Face-Click Anchor Sync:** Opening any other tool window (e.g., Split, Emboss, Move) and clicking any face of a cube automatically switches the right pane to **Direct Edit & Dimensions** and highlights the exact clicked **Anchor Side** (`Top`, `Bottom`, `Left`, `Right`, `Front`, or `Back`).
3. **Clean Per-Edge Fillet & Chamfer:** Selecting a single top edge of a cube in `Edges` view and applying Fillet or Chamfer produces a crisp rounded/beveled edge with ZERO warping of adjacent flat faces and remains cleanly selectable afterward.
4. **Clean Emboss, Engrave & 3D Text:** Embossing and Engraving `"EASY 3D"` onto the front face of a cube leaves **zero** spiderweb triangulation lines on the flat face and **zero** stray diagonal selected edges; creating standalone **3D Text** places it visibly in front of existing models on `Y = 0`.
5. **Booleans, Split & Hollow:** Subtracting a cylinder from a cube carves a clean watertight hole; Split slices cleanly into selectable halves; Hollow creates an interior cavity visible in X-Ray mode.
6. **File I/O & Help Guides:** Exporting STL, 3MF, OBJ, and `.e3d` all download valid files; `Help → Support Guides` downloads guides without disrupting the scene; MCP Bridge stays dormant when OFF and executes live scene edits when toggled ON.
```
