# Easy 3D Studio| Local review

## Verified
- The desktop launcher opened the starter scene. The local MCP adapter read the live viewport, added an orange 40 × 4 × 24 mm plate and a 6 mm cylinder, cut the bore and read back the resulting solid alongside the three original shapes. A separate geometry test checked the center ray passed through and the adjacent material remained solid.
- The connector exposes 16 tools. Only the scene read, creation and subtraction workflows were tested live. The current session used an MCP client with the registered adapter. Discovery in a fresh Codex chat still needs verification.
- Corrected import size guessing. A 0.25 mm test object previously became 250 mm. OBJ, STL and 3MF tests now preserve size. Multi-part samples retain relative height. For unitless files, consider a units selector with preview.
- Removed inconsistent minimums in the dimension inspector and connector. Test decimal entry manually with aspect lock off, then save and reopen. Numeric rounding and mesh precision still apply.
- Dark charcoal panels, neutral lighting and plate, orange title detail, selection stripe and focus rings. Existing custom colors remain. Visual check pending. Save any wanted work before refreshing.
- Removed conflicting direct esbuild dependency. Local npm install used scripts disabled. Bun lockfile has not been regenerated. Type check and production build pass. Main JavaScript bundle remains large.

## Highest-value next work
1. Retain editable construction steps. The saved subtraction is a finished mesh. Keep plate parameters, cutter diameter, center constraint and through-cut operation as editable inputs. Rebuild after edits, undo, reopen and MCP changes. Acceptance test: widen the plate to 60 mm and keep a round centered 6 mm hole. Keep direct editing available for imported meshes.
2. Test rotated dimension edits. The current resize path applies world bounding-box ratios to local scale axes. Rotate a rectangular block 90 degrees, change width alone and verify all three dimensions before trusting precise fits.
3. Require a live target for AI edits or request confirmation before replay. Test disconnects and two open tabs. The launcher currently skips automatic plate import when starter objects are present.
4. Put named dimensions and simple relationships in a collapsible panel. Add sketch constraints and patterns later. Keep the existing beginner buttons visible.

## Repeat locally
Run npm run lint and npm run build from this checkout. The isolated connector test uses node --import tsx scripts/review-test.ts and rewrites Review-Plate.e3d. Then run node --import tsx scripts/roundtrip.ts. Keep the private environment file local.
The new header passed 26 isolated Edge layout checks with two title lengths at 13 container widths from 640 to 1920 pixels. Confirm in the full app at your usual zoom.
