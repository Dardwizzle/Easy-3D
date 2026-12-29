<div align="center">

# Easy 3D Studio

**Friendly 3D modeling for makers and 3D printing**

Create shapes, carve and combine solids, inspect dimensions, and export models for your slicer.

[![Version](https://img.shields.io/badge/version-0.1.3-f97316)](https://github.com/Dardwizzle/Easy-3D/releases)
[![Platform](https://img.shields.io/badge/platform-Windows-555555?logo=windows)](https://github.com/Dardwizzle/Easy-3D/releases)
[![Desktop](https://img.shields.io/badge/desktop-Electron-47848f?logo=electron)](WINDOWS-DESKTOP.md)
[![Formats](https://img.shields.io/badge/export-STL%20%7C%20OBJ%20%7C%203MF-555555)](#file-formats)

[![Download Windows installer](https://img.shields.io/badge/Download-Windows%20installer-f97316?logo=windows&style=for-the-badge)](https://github.com/Dardwizzle/Easy-3D/releases/latest/download/Easy-3D-Studio-Setup-0.1.3.exe)

[**Windows releases**](https://github.com/Dardwizzle/Easy-3D/releases) · [Features](#features) · [Getting started](#getting-started) · [Build from source](#build-from-source) · [Report an issue](https://github.com/Dardwizzle/Easy-3D/issues)

</div>

---

## About

Easy 3D Studio brings approachable modeling tools into a dark, desktop-style workspace. Start with primitives, position and resize them, and combine shapes into printable parts.

The Windows desktop application bundles its own local modeling service. It runs on the computer where the application is installed and needs no hosted server. Optional external AI integrations require their own configuration.

## Features

- **Modeling** — Create primitives, transform parts, and enter dimensions in millimeters or inches.
- **Boolean operations** — Union, subtract, and intersect shapes.
- **Editable features** — Rebuild new Boolean results from their source shapes. Change a plate width while keeping its cutting cylinder unchanged.
- **Print preparation** — Split, hollow, emboss, inspect, and repair meshes. Check dimensions in the build workspace.
- **Projects** — Save editable .e3d projects and reopen them later.
- **Open Recent** — Reopen up to ten locally stored project copies, or the latest autosave, from File → Open Recent. Projects with the same name share one recent entry. Use Save Project to keep a separate .e3d file.
- **Optional MCP bridge** — Allow compatible AI tools to interact with the current scene. The bridge starts off by default.
- **Workspace** — Charcoal theme, orange accents, configurable tools, and an interactive viewport.

## Getting started

1. Visit [Windows releases](https://github.com/Dardwizzle/Easy-3D/releases).
2. When a Windows installer is published, download the Easy 3D Studio setup executable from the release assets.
3. Run the installer and open Easy 3D Studio.
4. Create a shape, adjust its dimensions in the Inspector, and save your project.

For a hole, select a base and cutting shape, then use Subtract. Select the result and use **Inspector → Editable features** to change a source shape and rebuild it.

The download button targets the 0.1.3 Windows installer. Windows may warn about an unsigned installer.

## File formats

| Format | Use |
| --- | --- |
| .e3d | Save and reopen projects, including supported feature history |
| STL | Import and export mesh models for printing |
| OBJ | Import and export mesh geometry |
| 3MF | Import and export models with unit information |

STL and OBJ do not reliably encode units. Check imported dimensions before printing. Mesh exports contain the resulting geometry and do not retain editable Boolean history.

## Local operation and privacy

The Windows app starts a bundled service bound to the local loopback address and stops it when the app closes. It does not need a cloud server or a separately installed Node.js runtime.

A browser session can also use the app when the user starts the local development service. For local browser development, run `npm run dev` and open the loopback address printed in the terminal. The service binds to the local computer. A hosted copy of the frontend alone cannot start a service on a visitor's computer. No hosted demo is required.

The MCP bridge is opt-in under Settings. Only enable it when connecting a trusted client. External AI services, if configured separately, may require internet access and credentials.

## Build from source

For contributors with Node.js and npm installed, run these commands from the repository root.

~~~powershell
npm ci
npm run desktop:dev
~~~

To build the Windows x64 installer on Windows, run

~~~powershell
npm run desktop:package
~~~

Build output goes to `release/`. See [Windows desktop notes](WINDOWS-DESKTOP.md) for architecture, validation, and packaging limitations.

## Project status

Easy 3D Studio is under active development. Editable Boolean features are available for newly created operations. Existing flattened meshes cannot recover their original construction history. General sketch constraints and a full feature timeline remain future work.

## Version history

- **0.1.3** (`Easy-3D-Studio-Setup-0.1.3.exe`) — Upgraded Boolean operations (`Union`, `Subtract`, `Intersect`, `Split`, `Hollow`, `Emboss`) to the **`manifold-3d`** WASM CAD kernel for mathematically guaranteed watertight 2-manifold exports (0 open edges in PrusaSlicer/Bambu/Cura), added vertex welding for clean indexed STL/3MF exports, and added a **Help → Donate via PayPal...** option.
- **0.1.2** (`Easy-3D-Studio-Setup-0.1.2.exe`) — Fixed MCP commands timing out when Easy 3D Studio is minimized or unfocused, forced the MCP bridge to start off on every launch, and added **Help → About Easy 3D Studio...** with version info and GitHub update checking.
- **0.1.1** (`Easy-3D-Studio-Setup-0.1.1.exe`) — Start with an empty build plate, viewport protection during AI modeling, local AI client setup guidance, and Codex desktop MCP adapter.
- **0.1.0** — Initial Windows desktop Electron build with bundled local modeling service and editable Boolean features.

## Feedback

Report bugs and feature requests in [GitHub Issues](https://github.com/Dardwizzle/Easy-3D/issues). Include your app version, steps to reproduce the issue, and a sample project when possible.

## Support

If you appreciate Easy 3D Studio and want to support ongoing development, donations are welcome via [PayPal (`jdurchak@live.com`)](https://www.paypal.com/donate/?business=jdurchak%40live.com&item_name=Support+Easy+3D+Studio&currency_code=USD).
