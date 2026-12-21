# Easy 3D Studio Windows desktop

## Architecture

Electron owns the native window and starts the bundled local modeling service. The service binds to 127.0.0.1 on port 31860. The stable origin keeps IndexedDB autosaves and local preferences across restarts. The desktop app stops the service on exit. No external hosting or separately installed Node is required for the packaged app. A port conflict prevents startup and displays an error. External AI providers, if used, still require connectivity and credentials.

## Build

On Windows with Node and npm installed, run npm ci, then npm run desktop:dev to launch the development desktop window. Run npm run desktop:package for the x64 NSIS installer. The output is in release. The electron-builder --dir target can produce an unpacked app for testing. The package includes a native Save As prompt for downloads. The app remains unsigned until a Windows code-signing certificate is configured.

## Validation and limitations

### Ribbon layout

Resize the desktop window by dragging its edges. The project name and autosave status stay beside Undo and Redo. At narrower widths, the tool ribbon scrolls horizontally.

To check the layout at 800, 1024, 1280, 1440 and 1920 pixels, run

```powershell
npm run build
node scripts/ribbon-layout-test.mjs
```

The check uses installed Microsoft Edge or Google Chrome in headless mode. Set `CHROMIUM_PATH` to the browser executable if it is installed elsewhere.

The TypeScript check, frontend build, bundled local service HTTP test, MCP geometry test and OBJ/STL/3MF dimensional roundtrip tests passed. The Windows unpacked directory was generated. The NSIS installer build failed at the installer compiler stage in the restricted environment. Native window launch, installation, file dialogs, GPU rendering and restart persistence still require a real Windows desktop smoke test.

## Modeling priorities

- Saved Boolean results currently store mesh geometry. Add editable construction history, named dimensions and constraints so changing a plate width retains a centered hole.
- Rotated resize uses world bounds ratios on local scale axes. Verify rotated rectangular parts and implement a clearly defined local or world dimension workflow.
- Add explicit unit selection for unitless imports, and detect invalid or non-manifold meshes before export.
- MCP edits should target a live desktop viewport and avoid replay into an unexpected tab or scene.
- Consider a native file association and recovery prompts before public release. The desktop save dialog preserves explicit user-selected files.
- The desktop MCP uses an ephemeral token. A distributable authenticated stdio adapter and user-facing connection setup remain to be implemented. The review adapter is specific to the earlier browser test.

## Editable Boolean features

New Boolean operations retain their source shapes in the .e3d project. Select the result and open Editable features in the inspector. Choose the base or tool, enter dimensions in millimeters and select Rebuild feature. Cylinders keep their circular cross section when diameter changes. The result can be undone and saved normally.

This first implementation stores editable Boolean operands. Existing flattened models and imported meshes do not acquire construction history automatically. A general sketch constraint solver, formulas and a full feature timeline remain future work. Feature dimensions are measured in the result's local frame. Align angled source shapes before changing individual dimensions.
