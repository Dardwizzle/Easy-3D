export type HelpGuideId = 'user-guide' | 'mcp-guide';

export type GuideBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'steps'; items: string[] }
  | { type: 'tip'; title: string; text: string }
  | { type: 'code'; label?: string; code: string }
  | { type: 'table'; headers: string[]; rows: string[][] };

export interface GuideSection {
  id: string;
  number: string;
  title: string;
  blocks: GuideBlock[];
}

export interface HelpGuideDocument {
  id: HelpGuideId;
  shortLabel: string;
  appName: string;
  title: string;
  subtitle: string;
  revision: string;
  releaseDate: string;
  creatorName: string;
  creatorEmail: string;
  creatorNote: string;
  authorCredit: string;
  downloadFilename?: string;
  sections: GuideSection[];
}

export const GUIDE_METADATA_COMMON = {
  appName: 'Easy 3D Studio',
  revision: 'Revision 1.0',
  releaseDate: 'December 11, 2026',
  creatorName: 'John Durchak',
  creatorEmail: 'jdurchak@gmail.com',
  creatorNote: 'Feel free to email me with any comments, questions, or bug reports.',
  authorCredit: 'Morgan Vance — Technical Writer',
};

export const HELP_GUIDES: Record<HelpGuideId, HelpGuideDocument> = {
  'user-guide': {
    id: 'user-guide',
    shortLabel: 'Easy 3D Studio User Guide',
    title: 'Easy 3D Studio User Guide & Modeling Handbook',
    subtitle: 'Everything you need to design, modify, repair, and export watertight 3D models ready for your 3D printer.',
    ...GUIDE_METADATA_COMMON,
    sections: [
      {
        id: 'ug-welcome',
        number: '01',
        title: 'Welcome & Workspace Tour',
        blocks: [
          {
            type: 'paragraph',
            text: 'Easy 3D Studio is built so anyone who just unboxed their first 3D printer can go from an empty build plate to a clean, slicer-ready STL or 3MF model in minutes—without needing to learn complex engineering CAD software.',
          },
          {
            type: 'bullets',
            items: [
              'Top Menu Bar: Classic File, Edit, 3D Functions, View, Customize, and Help menus, plus your editable project name, mm/in unit switch, theme tools, and a split Export STL button (with 3MF & OBJ options).',
              'Tactile 3D Icon Ribbon: Big, descriptive 3D-Builder-style buttons with always-visible labels for Undo/Redo, Direct Edit, Move, Rotate, Resize, Snap, Insert Shapes, Subtract/Combine/Intersect, Split, Hollow, Emboss, Fillet, Settle, Mirror, Measure, Repair, and Grid.',
              'Left Parts Outliner: Lists every part and folder group on your build plate. Double-click any name to rename it, click the eye icon to hide/show, or click the lock icon to prevent accidental edits.',
              'Center 3D Build Plate Viewport: Shows your real 3D printer bed in true millimeters (or inches) with a live circular Axis Gizmo, Views menu, and shading switcher (Solid, Edges, Wire, X-Ray).',
              'Right Context Inspector: Automatically adapts to whichever tool you are using—defaulting to Direct Edit & Dimensions whenever you click any face of a model.',
            ],
          },
        ],
      },
      {
        id: 'ug-camera',
        number: '02',
        title: 'Moving Around the 3D Viewport',
        blocks: [
          {
            type: 'paragraph',
            text: 'Inspecting your model from every angle makes lining up holes, edges, and text effortless. You can move the camera with either your mouse or the interactive circular Axis Gizmo in the top-right corner of the viewport.',
          },
          {
            type: 'table',
            headers: ['Action', 'Mouse / Viewport Control', 'Shortcut'],
            rows: [
              ['Orbit (Rotate View)', 'Left-drag on empty space, OR click-and-drag the circular X/Y/Z Gizmo', '—'],
              ['Pan (Slide View)', 'Right-drag anywhere in the viewport', '—'],
              ['Zoom In / Out', 'Scroll mouse wheel (adjust speed or invert in Settings → Viewport)', '—'],
              ['Snap to Isometric Home', 'Open Views menu → ISO', '0'],
              ['Frame Selected / Fit All', 'Open Views menu → FIT', 'F'],
              ['Snap to Front / Right / Top', 'Click the X, Y, or Z handle on the Gizmo, or use Views menu', '1 / 3 / 7'],
              ['Perspective vs. Orthographic', 'Click Persp / Ortho in the bottom viewport strip', 'View Menu'],
            ],
          },
          {
            type: 'tip',
            title: 'Moving Parts Without Spinning the Camera',
            text: 'In Direct Edit mode (Q), left-clicking and dragging directly on a part slides it smoothly across the build plate while automatically pausing camera rotation so your view never spins by accident.',
          },
        ],
      },
      {
        id: 'ug-shapes',
        number: '03',
        title: 'Adding Shapes & Setting Up Your Printer Bed',
        blocks: [
          {
            type: 'paragraph',
            text: 'Every model begins with solid, watertight building blocks. Easy 3D Studio includes 11 built-in 3D primitives plus full STL, OBJ, and 3MF model import.',
          },
          {
            type: 'steps',
            items: [
              'Click Cube, Sphere, Cylinder, or Cone on the top ribbon—or drag any shape icon directly onto the exact spot you want on the build plate.',
              'Click More to insert or drag additional shapes: Torus (Ring), Hex Prism, Pyramid, Wedge / Ramp, Hollow Tube, Capsule, and Spur Gear.',
              'To import an existing 3D model, drag and drop any .STL, .OBJ, .3MF, or .E3D file straight onto the 3D viewport (or click Import in the top bar).',
              'To match your own 3D printer, click the Bed size button in the bottom-left of the viewport (or Edit → Settings → Build Plate) to choose Creality Ender-3, Bambu Lab X1C/P1S, Bambu A1 Mini, Prusa MK4S, Elegoo Saturn 4, Formlabs Form 4, or save your own Custom Printer profile.',
            ],
          },
        ],
      },
      {
        id: 'ug-direct-edit',
        number: '04',
        title: 'Direct Edit, Face Clicking & Exact Dimensions',
        blocks: [
          {
            type: 'paragraph',
            text: 'Direct Edit (Q) is the default workspace mode because it lets you move, stretch, and type exact measurements without switching back and forth between tools.',
          },
          {
            type: 'bullets',
            items: [
              'Push/Pull Any Face: Grab any of the 6 colored face pads on a selected part and drag inward or outward. A live readout next to your cursor displays the exact millimeter (or inch) dimension while anchoring the opposite face.',
              'Scale Volume from Corners: Drag any of the 8 white corner handles to resize proportionally while keeping the opposite corner pinned.',
              'Click Any Face to Focus Its Anchor Side: Clicking a face of an object automatically opens Direct Edit & Dimensions in the right pane and highlights the exact Anchor Side button you clicked (Top +Y, Bottom -Y, Left -X, Right +X, Front +Z, or Back -Z).',
              'Type Exact Measurements: Enter Width (X), Height (Y), or Depth (Z) in the right panel. Toggle Free Sides to elongate one dimension (e.g., turning a cube into a flat plate) or Uniform to keep proportions locked.',
              'Grid Snap: Toggle Snap on the ribbon and choose 0.5 mm, 1 mm, 2 mm, 5 mm, or 10 mm increments (or fractional inches) for crisp alignment.',
            ],
          },
        ],
      },
      {
        id: 'ug-booleans',
        number: '05',
        title: 'Carving Holes & Combining Shapes (Booleans)',
        blocks: [
          {
            type: 'paragraph',
            text: 'Boolean tools let you combine simple primitives into functional custom parts—like mounting brackets, screw pockets, cable clips, and enclosures.',
          },
          {
            type: 'steps',
            items: [
              'Position two overlapping parts (for example, a Cube as your bracket and a Cylinder as your screw hole).',
              'Click Subtract, Combine, or Intersect on the top ribbon to open the guided Boolean panel.',
              'In Subtract mode, your Cutter shape turns translucent red so you can see exactly what will be carved out.',
              'Use "Center Cutter on Base (X/Z)" and the live Sink Depth slider to dial in an exact blind pocket or full through-hole.',
              'Optionally check Keep Cutter Shape if you want to reuse the cutter elsewhere, then click Apply to produce a single watertight solid.',
            ],
          },
        ],
      },
      {
        id: 'ug-modify',
        number: '06',
        title: 'Split, Hollow, Emboss, 3D Text & Fillet / Chamfer',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Split / Cut Plane: Slices a model cleanly into two printable halves along X, Y, or Z. Adjust Offset, Pitch, Roll, and Separation gap, and choose to keep Both halves, Top only, or Bottom only.',
              'Shell / Hollow (Resin Prep): Hollows out a solid model to save filament or resin. Set your Wall Thickness (mm), add 1 or 2 bottom Drain Holes, and click Toggle X-Ray View to inspect the inside cavity.',
              'Emboss, Engrave & 3D Text: Choose Emboss to raise text or a shape stamp (star, heart, hexagon, arrow, bolt, shield, gear) off a face, Engrave to carve crisp recessed pockets into a face, or 3D Text to spawn a separate standalone 3D-printable text/stamp object right out in front of existing parts on the build plate.',
              'Per-Edge Fillet & Chamfer: Switch to Edges view (or open Fillet) and click any individual edge—it glows yellow on hover and turns into a bold accent rod when selected (Shift+Click to select multiple edges). Apply Fillet for smooth rounded edges or Chamfer for crisp 45° beveled edges without distorting adjacent flat faces.',
              'Settle & Mirror / Align: Click Settle to automatically lay a part’s flattest face firmly onto Y = 0 on the build plate, or open Mirror to mirror across X/Y/Z and align or distribute multiple parts.',
            ],
          },
        ],
      },
      {
        id: 'ug-inspect-export',
        number: '07',
        title: 'Measuring, Mesh Repair & Exporting to Your Slicer',
        blocks: [
          {
            type: 'steps',
            items: [
              'Measure Tool: Verify clearances and wall sizes using Distance mode (automatically snaps to vertices and edge midpoints), Edge Length mode, or Face Area mode.',
              'Mesh Diagnostics & Auto-Repair: Before exporting complex or imported meshes, click Repair to check Watertight status, open boundary edges, degenerate triangles, and build-volume fit. Click Auto-Repair Mesh to weld seams, fix winding, and make your part slicer-ready.',
              'Export for 3D Printing: Click Export STL in the top-right corner for a one-click Binary STL, or click the small dropdown arrow beside it to export 3MF (preserves colors and units), OBJ, or save an editable Easy 3D Studio project (.e3d).',
            ],
          },
          {
            type: 'tip',
            title: 'Automatic Orientation for Slicers',
            text: 'Easy 3D Studio automatically converts its Y-up modeling space to standard Z-up 3D-printing coordinates on export, so your parts land right-side-up on the bed in Bambu Studio, OrcaSlicer, PrusaSlicer, and Cura.',
          },
        ],
      },
      {
        id: 'ug-shortcuts',
        number: '08',
        title: 'Keyboard Shortcuts Quick Reference',
        blocks: [
          {
            type: 'table',
            headers: ['Shortcut', 'Action'],
            rows: [
              ['Q / W / E / R', 'Direct Edit / Move / Rotate / Resize & Dimensions'],
              ['0 / 1 / 3 / 7 / F', 'Isometric / Front / Right / Top camera views / Frame selection'],
              ['Ctrl + Z / Ctrl + Y', 'Undo / Redo'],
              ['Ctrl + C / Ctrl + V / Ctrl + D', 'Copy / Paste / Duplicate selected parts'],
              ['Ctrl + G / Ctrl + Shift + G', 'Group / Ungroup parts'],
              ['H', 'Hide or Show selected part'],
              ['Shift + Click', 'Add/remove parts or select multiple individual edges'],
              ['Ctrl + I / Ctrl + E', 'Import 3D model / Export Binary STL'],
              ['Ctrl + S / Ctrl + ,', 'Save Project (.e3d) / Open Settings'],
              ['Del / Esc', 'Delete selected parts / Clear edge selection or exit tool'],
            ],
          },
        ],
      },
    ],
  },

  'mcp-guide': {
    id: 'mcp-guide',
    shortLabel: 'MCP Agent Setup Guide',
    title: 'MCP Agent Bridge — Technical Setup Guide',
    subtitle: 'Connect external AI assistants (Gemini CLI / Antigravity, Claude Desktop / Claude Code, ChatGPT / Codex, or Cursor) directly to Easy 3D Studio to build and edit 3D models live.',
    downloadFilename: 'Easy3D_MCP_Setup_Guide.docx',
    ...GUIDE_METADATA_COMMON,
    sections: [
      {
        id: 'mcp-overview',
        number: '01',
        title: 'How the Easy 3D Studio MCP Bridge Works',
        blocks: [
          {
            type: 'paragraph',
            text: 'Easy 3D Studio exposes a standard Streamable HTTP Model Context Protocol (MCP) endpoint at /mcp protected by Bearer token authentication. When your external AI assistant calls a modeling tool, Easy 3D Studio forwards the command over a live WebSocket bridge directly into your active 3D viewport—so every primitive, hole, bevel, hollow cavity, and text emboss appears in real time and integrates cleanly with Undo/Redo.',
          },
          {
            type: 'bullets',
            items: [
              'Transport Protocol: Streamable HTTP MCP (JSON-RPC 2.0) at <APP_URL>/mcp.',
              'Authentication: Required HTTP header — Authorization: Bearer <YOUR_TOKEN>.',
              'Live Viewport Sync: Keep your Easy 3D Studio tab open while your AI agent works so commands execute immediately in front of you.',
              'Full Undo Safety: Every AI-triggered change pushes onto Easy 3D Studio’s undo stack (Ctrl+Z restores any step instantly).',
            ],
          },
        ],
      },
      {
        id: 'mcp-credentials',
        number: '02',
        title: 'Finding Your Endpoint URL & Bearer Token',
        blocks: [
          {
            type: 'steps',
            items: [
              'Open Easy 3D Studio and go to Edit → Settings (or click the Settings gear icon inside Easy 3D Studio’s top bar).',
              'Select the MCP Agent Bridge tab on the left side of the Settings window.',
              'Copy the Endpoint URL (http://127.0.0.1:31860/mcp on Easy 3D Studio Desktop, or your hosted https://<your-app-url>/mcp). External IP access requires explicit firewall/NAT rules.',
              'Click the Eye icon to reveal your Bearer Auth Token, or click Copy to copy the raw token (without the "Bearer " prefix). Use Rotate if you ever need to revoke and regenerate the token. Never commit or share this token publicly.',
              'Click Test Live Bridge to confirm Easy 3D Studio’s viewport responds cleanly before connecting your external client.',
            ],
          },
          {
            type: 'tip',
            title: 'Persisting Your Token Across Restarts',
            text: 'Easy 3D Studio Desktop stores its MCP token securely using Windows credential protection so it persists across restarts (and automatically syncs the local Antigravity plugin if you click Rotate). For a standalone Node/dev server, set MCP_AUTH_TOKEN in your private .env file.',
          },
        ],
      },
      {
        id: 'mcp-antigravity',
        number: '03',
        title: 'Connecting Google Antigravity & Gemini CLI',
        blocks: [
          {
            type: 'paragraph',
            text: 'Google Antigravity and Gemini CLI use different config files and JSON keys. Choose the method that matches your tool:',
          },
          {
            type: 'steps',
            items: [
              'Antigravity (Recommended on Desktop): Open Edit → Settings → MCP Agent Bridge, select the Antigravity tab, and click Install Antigravity Plugin. Easy 3D Studio writes the full plugin bundle (icon, skill, rules, and live token) into ~/.gemini/config/plugins/easy-3d-studio.',
              'Antigravity (One-Line CLI): Run agy mcp add --type http --header "Authorization: Bearer YOUR_MCP_TOKEN_HERE" easy-3d-studio http://127.0.0.1:31860/mcp in your terminal.',
              'Antigravity (GitHub / Marketplace Plugin): Install the Easy 3D Studio plugin, open Plugins → Installed → Easy 3D Studio, click Copy next to Bearer Auth Token in Easy 3D Studio, and paste only the raw token (without "Bearer ") into the EASY3D_TOKEN field.',
              'Antigravity has no manual Refresh button: newly installed plugins work automatically on your next chat turn, and restarting Antigravity updates the Plugins sidebar list.',
            ],
          },
          {
            type: 'code',
            label: '~/.gemini/config/mcp_config.json (Google Antigravity manual config)',
            code: `{
  "mcpServers": {
    "easy-3d-studio": {
      "serverUrl": "http://127.0.0.1:31860/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_TOKEN_HERE"
      }
    }
  }
}`,
          },
          {
            type: 'paragraph',
            text: 'For Gemini CLI, add Easy 3D Studio to ~/.gemini/settings.json (%USERPROFILE%\\.gemini\\settings.json on Windows) using the "httpUrl" key:',
          },
          {
            type: 'code',
            label: '~/.gemini/settings.json (Gemini CLI)',
            code: `{
  "mcpServers": {
    "easy-3d-studio": {
      "httpUrl": "http://127.0.0.1:31860/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_TOKEN_HERE"
      }
    }
  }
}`,
          },
          {
            type: 'steps',
            items: [
              'Replace YOUR_MCP_TOKEN_HERE with your copied raw Bearer Auth Token.',
              'Start a new Antigravity chat (or restart Gemini CLI) and ask: "Check get_scene_info in Easy 3D Studio and build a 50x30x12 mm keychain tag with a 5 mm keyring hole."',
            ],
          },
        ],
      },
      {
        id: 'mcp-claude',
        number: '04',
        title: 'Connecting Claude Code & Claude Desktop',
        blocks: [
          {
            type: 'paragraph',
            text: 'Claude Code supports Streamable HTTP MCP servers natively via a single CLI command:',
          },
          {
            type: 'code',
            label: 'Claude Code Terminal Command',
            code: `claude mcp add --transport http easy-3d-studio https://YOUR-EASY3D-URL/mcp \\
  --header "Authorization: Bearer YOUR_MCP_TOKEN_HERE"`,
          },
          {
            type: 'paragraph',
            text: 'For Claude Desktop (claude_desktop_config.json), use mcp-remote to bridge Claude Desktop to Easy 3D Studio’s Streamable HTTP endpoint:',
          },
          {
            type: 'code',
            label: 'claude_desktop_config.json (Claude Desktop)',
            code: `{
  "mcpServers": {
    "easy-3d-studio": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://YOUR-EASY3D-URL/mcp",
        "--header",
        "Authorization:Bearer YOUR_MCP_TOKEN_HERE"
      ]
    }
  }
}`,
          },
        ],
      },
      {
        id: 'mcp-codex-cursor',
        number: '05',
        title: 'Connecting ChatGPT / Codex & Cursor',
        blocks: [
          {
            type: 'paragraph',
            text: 'OpenAI Codex CLI (~/.codex/config.toml) supports Streamable HTTP MCP servers directly:',
          },
          {
            type: 'code',
            label: '~/.codex/config.toml (OpenAI Codex CLI)',
            code: `[mcp_servers.easy_3d_studio]
url = "https://YOUR-EASY3D-URL/mcp"
http_headers = { "Authorization" = "Bearer YOUR_MCP_TOKEN_HERE" }`,
          },
          {
            type: 'paragraph',
            text: 'For Cursor (.cursor/mcp.json) or generic Streamable HTTP MCP clients:',
          },
          {
            type: 'code',
            label: '.cursor/mcp.json (Cursor / Generic HTTP MCP)',
            code: `{
  "mcpServers": {
    "easy-3d-studio": {
      "url": "https://YOUR-EASY3D-URL/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_TOKEN_HERE"
      }
    }
  }
}`,
          },
        ],
      },
      {
        id: 'mcp-tools',
        number: '06',
        title: 'Complete 18-Tool MCP Command Reference',
        blocks: [
          {
            type: 'table',
            headers: ['Tool Name', 'What It Does in Easy 3D Studio'],
            rows: [
              ['begin_modeling_session', 'Locks manual Studio controls while an AI agent executes multi-step edits (auto-expires after 90s without edits).'],
              ['finish_modeling_session', 'Unlocks manual Studio controls after completing or abandoning a model.'],
              ['get_scene_info', 'Inspects current project name, units, build plate size, and every part with exact mm bounds.'],
              ['clear_scene', 'Clears the build plate to start a clean 3D model.'],
              ['add_primitive', 'Inserts any of the 11 primitives (cube, sphere, cylinder, cone, torus, prism, pyramid, wedge, tube, capsule, gear) at exact mm dimensions and position.'],
              ['transform_part', 'Moves, rotates, resizes, renames, recolors, or hides/shows an existing part.'],
              ['subtract_parts', 'Carves a cutter shape out of a base part (screw holes, recesses, wire channels).'],
              ['combine_parts', 'Fuses two or more overlapping parts into one watertight solid (Union).'],
              ['intersect_parts', 'Keeps only the overlapping volume shared between two parts.'],
              ['split_part', 'Slices a part along an X, Y, or Z cutting plane with optional tilt and separation.'],
              ['hollow_part', 'Hollows a solid part with custom wall thickness and optional resin drain holes.'],
              ['add_emboss_or_text', 'Embosses or engraves text/stamps onto a face, or spawns standalone 3D text on the bed.'],
              ['apply_detail', 'Applies fillet, chamfer, smooth, or simplify edge and mesh refinements.'],
              ['lay_on_ground', 'Drops a part cleanly onto Y = 0 or auto-settles its flattest face on the bed.'],
              ['mirror_part', 'Mirrors a part across the X, Y, or Z axis.'],
              ['duplicate_part', 'Duplicates a part with an optional XYZ offset.'],
              ['delete_part', 'Removes a part from the build plate.'],
              ['set_camera_view', 'Snaps the viewport camera to iso, fit, top, front, back, left, right, or bottom.'],
            ],
          },
        ],
      },
      {
        id: 'mcp-troubleshooting',
        number: '07',
        title: 'Troubleshooting & Security Best Practices',
        blocks: [
          {
            type: 'bullets',
            items: [
              '401 Unauthorized: Confirm your Authorization header starts with "Bearer " (including the space) and matches the active token in Settings → MCP Agent Bridge.',
              'Antigravity Plugin Not Listed Yet: Antigravity has no manual Refresh button—newly installed plugins work in your next chat turn, and restarting Antigravity refreshes the Plugins sidebar.',
              'Localhost & Port 31860: Easy 3D Studio Desktop always binds to http://127.0.0.1:31860/mcp. External IP access requires explicit firewall/NAT rules.',
              'Command Queued / No Live Tab: Keep Easy 3D Studio open so the WebSocket bridge executes commands live.',
              'Rotate Compromised Tokens: If a token is ever pasted into a screenshot or public log, click Rotate next to Bearer Auth Token in Settings → MCP Agent Bridge (which also syncs the local Antigravity plugin).',
            ],
          },
        ],
      },
    ],
  },
};

/** Converts an entire structured HelpGuideDocument into clean copy-ready plain text / Markdown */
export function serializeGuideToText(guide: HelpGuideDocument): string {
  const lines: string[] = [
    guide.appName.toUpperCase(),
    guide.title,
    '='.repeat(Math.min(72, Math.max(24, guide.title.length))),
    `${guide.revision} | Released ${guide.releaseDate}`,
    `Creator: ${guide.creatorName} (${guide.creatorEmail})`,
    guide.creatorNote,
    `Author: ${guide.authorCredit}`,
    '',
    guide.subtitle,
    '',
  ];

  for (const sec of guide.sections) {
    lines.push(`${sec.number}. ${sec.title}`);
    lines.push('-'.repeat(Math.min(60, sec.title.length + 4)));
    for (const blk of sec.blocks) {
      if (blk.type === 'paragraph') {
        lines.push(blk.text, '');
      } else if (blk.type === 'bullets') {
        for (const item of blk.items) lines.push(`• ${item}`);
        lines.push('');
      } else if (blk.type === 'steps') {
        blk.items.forEach((item, idx) => lines.push(`${idx + 1}. ${item}`));
        lines.push('');
      } else if (blk.type === 'tip') {
        lines.push(`[Tip — ${blk.title}] ${blk.text}`, '');
      } else if (blk.type === 'code') {
        if (blk.label) lines.push(`# ${blk.label}`);
        lines.push('```', blk.code, '```', '');
      } else if (blk.type === 'table') {
        lines.push(`| ${blk.headers.join(' | ')} |`);
        lines.push(`| ${blk.headers.map(() => '---').join(' | ')} |`);
        for (const row of blk.rows) lines.push(`| ${row.join(' | ')} |`);
        lines.push('');
      }
    }
  }
  return lines.join('\n').trim() + '\n';
}
