# Easy 3D Studio Rules

- Always call `begin_modeling_session` before multi-step edits in Easy 3D Studio, and always call `finish_modeling_session` when finished—including if an error occurs—so manual Studio controls are unlocked (sessions auto-expire after 90 seconds without edits).
- Call `get_scene_info` (or read `easy3d://scene/state`) before modifying an existing scene; never guess part IDs, dimensions, or build plate bounds. Ask the user for confirmation before calling `clear_scene` if parts are already on the build plate.
- All dimensions and coordinates are in millimeters (`mm`) using a right-handed **Y-up** coordinate system (`X` = width left/right, `Y` = height up/down, `Z` = depth front/back), with the build plate at `Y = 0` centered at `(0, 0, 0)`.
- When placing elevated parts or boolean cutters with `add_primitive`, set `dropToGround: false`.
- Ensure full 3D overlap before `subtract_parts` or `intersect_parts`, and overlap components by at least `0.5 mm` before `combine_parts` so exported meshes remain watertight for 3D printing.
