import fs from 'node:fs';
import path from 'node:path';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

// ============================================================================
// Design System Tokens (Modern Technical Documentation Layout)
// ============================================================================
const COLORS = {
  navy: '0F172A',       // Primary headings & cover title
  slate: '334155',      // Body text
  muted: '64748B',      // Captions, headers, footers
  accent: '2563EB',     // Brand blue accent
  accentDark: '1D4ED8', // Subheadings & badges
  accentBg: 'EFF6FF',   // Tip / info callout background
  warnBorder: 'D97706', // Warning / note accent
  warnBg: 'FFFBEB',     // Warning / note background
  codeBg: 'F1F5F9',     // Shaded code block fill
  codeBorder: 'CBD5E1', // Code block border
  codeText: '0F172A',   // Code foreground
  tableHeadBg: '1E293B',
  tableStripe: 'F8FAFC',
  border: 'E2E8F0',
  white: 'FFFFFF',
};

const FONT_SANS = 'Segoe UI';
const FONT_MONO = 'Consolas';

// ============================================================================
// Reusable Document Building Blocks
// ============================================================================
function sectionHeading(num: string, title: string, pageBreakBefore = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore,
    spacing: { before: pageBreakBefore ? 0 : 320, after: 140 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 12, color: COLORS.accent, space: 6 },
    },
    children: [
      new TextRun({
        text: `${num}  `,
        font: FONT_SANS,
        size: 32,
        bold: true,
        color: COLORS.accent,
      }),
      new TextRun({
        text: title,
        font: FONT_SANS,
        size: 32,
        bold: true,
        color: COLORS.navy,
      }),
    ],
  });
}

function subHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 100 },
    keepNext: true,
    children: [
      new TextRun({
        text: title,
        font: FONT_SANS,
        size: 24,
        bold: true,
        color: COLORS.navy,
      }),
    ],
  });
}

function subSubHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 160, after: 60 },
    keepNext: true,
    children: [
      new TextRun({
        text: title,
        font: FONT_SANS,
        size: 20,
        bold: true,
        color: COLORS.accentDark,
      }),
    ],
  });
}

function bodyPara(text: string, opts?: { spaceAfter?: number; boldPrefix?: string }): Paragraph {
  const runs: TextRun[] = [];
  if (opts?.boldPrefix) {
    runs.push(
      new TextRun({
        text: opts.boldPrefix,
        font: FONT_SANS,
        size: 20,
        bold: true,
        color: COLORS.navy,
      })
    );
  }
  runs.push(
    new TextRun({
      text,
      font: FONT_SANS,
      size: 20,
      color: COLORS.slate,
    })
  );
  return new Paragraph({
    spacing: { after: opts?.spaceAfter ?? 120, line: 276 },
    children: runs,
  });
}

function richPara(
  parts: Array<{ text: string; bold?: boolean; code?: boolean; color?: string }>,
  spaceAfter = 110
): Paragraph {
  return new Paragraph({
    spacing: { after: spaceAfter, line: 276 },
    children: parts.map((p) =>
      new TextRun({
        text: p.text,
        font: p.code ? FONT_MONO : FONT_SANS,
        size: p.code ? 18 : 20,
        bold: p.bold,
        color: p.color ?? (p.code ? COLORS.accentDark : COLORS.slate),
        shading: p.code
          ? { type: ShadingType.CLEAR, color: 'auto', fill: COLORS.codeBg }
          : undefined,
      })
    ),
  });
}

function bulletItem(
  parts: Array<{ text: string; bold?: boolean; code?: boolean }>,
  level = 0
): Paragraph {
  return new Paragraph({
    numbering: { reference: 'bullet-list', level },
    spacing: { after: 70, line: 268 },
    children: parts.map((p) =>
      new TextRun({
        text: p.text,
        font: p.code ? FONT_MONO : FONT_SANS,
        size: p.code ? 18 : 20,
        bold: p.bold,
        color: p.code ? COLORS.accentDark : COLORS.slate,
        shading: p.code
          ? { type: ShadingType.CLEAR, color: 'auto', fill: COLORS.codeBg }
          : undefined,
      })
    ),
  });
}

function stepItem(
  stepNumber: string,
  title: string,
  bodyParts: Array<{ text: string; bold?: boolean; code?: boolean }>
): Paragraph {
  return new Paragraph({
    spacing: { before: 40, after: 90, line: 272 },
    indent: { left: 360, hanging: 360 },
    children: [
      new TextRun({
        text: `${stepNumber}. `,
        font: FONT_SANS,
        size: 20,
        bold: true,
        color: COLORS.accent,
      }),
      new TextRun({
        text: `${title}: `,
        font: FONT_SANS,
        size: 20,
        bold: true,
        color: COLORS.navy,
      }),
      ...bodyParts.map(
        (p) =>
          new TextRun({
            text: p.text,
            font: p.code ? FONT_MONO : FONT_SANS,
            size: p.code ? 18 : 20,
            bold: p.bold,
            color: p.code ? COLORS.accentDark : COLORS.slate,
            shading: p.code
              ? { type: ShadingType.CLEAR, color: 'auto', fill: COLORS.codeBg }
              : undefined,
          })
      ),
    ],
  });
}

function calloutBox(
  kind: 'info' | 'warning',
  title: string,
  lines: Array<Array<{ text: string; bold?: boolean; code?: boolean }>>
): Table {
  const isWarn = kind === 'warning';
  const accentColor = isWarn ? COLORS.warnBorder : COLORS.accent;
  const fill = isWarn ? COLORS.warnBg : COLORS.accentBg;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    margins: { top: 120, bottom: 120, left: 180, right: 160 },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
              left: { style: BorderStyle.SINGLE, size: 24, color: accentColor },
            },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: title,
                    font: FONT_SANS,
                    size: 20,
                    bold: true,
                    color: isWarn ? '92400E' : COLORS.accentDark,
                  }),
                ],
              }),
              ...lines.map(
                (line, idx) =>
                  new Paragraph({
                    spacing: { after: idx === lines.length - 1 ? 0 : 60, line: 264 },
                    children: line.map(
                      (p) =>
                        new TextRun({
                          text: p.text,
                          font: p.code ? FONT_MONO : FONT_SANS,
                          size: p.code ? 17 : 19,
                          bold: p.bold,
                          color: p.code ? COLORS.navy : COLORS.slate,
                        })
                    ),
                  })
              ),
            ],
          }),
        ],
      }),
    ],
  });
}

function codeBlock(label: string, code: string): Table {
  const codeLines = code.split('\n');
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'E2E8F0' },
            margins: { top: 60, bottom: 60, left: 160, right: 160 },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
              left: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
              right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: label,
                    font: FONT_SANS,
                    size: 16,
                    bold: true,
                    color: COLORS.navy,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLORS.codeBg },
            margins: { top: 110, bottom: 110, left: 160, right: 160 },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
              left: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
              right: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.codeBorder },
            },
            children: codeLines.map(
              (line, idx) =>
                new Paragraph({
                  spacing: { after: idx === codeLines.length - 1 ? 0 : 20, line: 220 },
                  children: [
                    new TextRun({
                      text: line.length === 0 ? ' ' : line,
                      font: FONT_MONO,
                      size: 17,
                      color: COLORS.codeText,
                    }),
                  ],
                })
            ),
          }),
        ],
      }),
    ],
  });
}

function styledTable(
  headers: string[],
  rows: Array<Array<{ text: string; code?: boolean; bold?: boolean }>>,
  colWidthsPct: number[]
): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: headers.map(
          (h, i) =>
            new TableCell({
              width: { size: colWidthsPct[i], type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: COLORS.tableHeadBg },
              margins: { top: 90, bottom: 90, left: 120, right: 120 },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.tableHeadBg },
                bottom: { style: BorderStyle.SINGLE, size: 8, color: COLORS.accent },
                left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              },
              children: [
                new Paragraph({
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: h,
                      font: FONT_SANS,
                      size: 18,
                      bold: true,
                      color: COLORS.white,
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
      ...rows.map(
        (r, rIdx) =>
          new TableRow({
            cantSplit: true,
            children: r.map(
              (cell, cIdx) =>
                new TableCell({
                  width: { size: colWidthsPct[cIdx], type: WidthType.PERCENTAGE },
                  shading: {
                    type: ShadingType.CLEAR,
                    color: 'auto',
                    fill: rIdx % 2 === 1 ? COLORS.tableStripe : COLORS.white,
                  },
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border },
                    left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                    right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                  },
                  children: [
                    new Paragraph({
                      spacing: { after: 0, line: 248 },
                      children: [
                        new TextRun({
                          text: cell.text,
                          font: cell.code ? FONT_MONO : FONT_SANS,
                          size: cell.code ? 17 : 18,
                          bold: cell.bold,
                          color: cell.code ? COLORS.accentDark : COLORS.slate,
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      ),
    ],
  });
}

function spacer(twips = 120): Paragraph {
  return new Paragraph({ spacing: { before: 0, after: twips }, children: [] });
}

// ============================================================================
// Assemble Complete Technical User Guide
// ============================================================================
async function main() {
  const doc = new Document({
    creator: 'Easy 3D Studio',
    title: 'Easy 3D Studio — MCP Agent Setup & Integration Guide',
    description:
      'Technical user guide for connecting Gemini CLI, Google Antigravity, Claude Code, Claude Desktop, OpenAI Codex CLI, ChatGPT, and Cursor to Easy 3D via Model Context Protocol (MCP).',
    numbering: {
      config: [
        {
          reference: 'bullet-list',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 360, hanging: 180 } } },
            },
            {
              level: 1,
              format: LevelFormat.BULLET,
              text: '◦',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 720, hanging: 180 } } },
            },
          ],
        },
      ],
    },
    sections: [
      // ======================================================================
      // COVER PAGE
      // ======================================================================
      {
        properties: {
          titlePage: true,
          page: {
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: {
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border, space: 6 },
                },
                children: [
                  new TextRun({
                    text: 'EASY 3D STUDIO  |  MCP AGENT SETUP & INTEGRATION GUIDE',
                    font: FONT_SANS,
                    size: 16,
                    color: COLORS.muted,
                  }),
                ],
              }),
            ],
          }),
          first: new Header({ children: [] }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                border: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: COLORS.border, space: 6 },
                },
                children: [
                  new TextRun({
                    text: 'Easy 3D Studio Technical User Guide  ·  Version 1.0\t\tPage ',
                    font: FONT_SANS,
                    size: 16,
                    color: COLORS.muted,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: FONT_SANS,
                    size: 16,
                    color: COLORS.muted,
                  }),
                  new TextRun({
                    text: ' of ',
                    font: FONT_SANS,
                    size: 16,
                    color: COLORS.muted,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: FONT_SANS,
                    size: 16,
                    color: COLORS.muted,
                  }),
                ],
              }),
            ],
          }),
          first: new Footer({ children: [] }),
        },
        children: [
          spacer(900),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    margins: { top: 200, bottom: 200, left: 320, right: 120 },
                    borders: {
                      top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      left: { style: BorderStyle.SINGLE, size: 36, color: COLORS.accent },
                    },
                    children: [
                      new Paragraph({
                        spacing: { after: 140 },
                        children: [
                          new TextRun({
                            text: 'TECHNICAL USER GUIDE  ·  VERSION 1.0',
                            font: FONT_SANS,
                            size: 20,
                            bold: true,
                            color: COLORS.accent,
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 180 },
                        children: [
                          new TextRun({
                            text: 'Easy 3D Studio',
                            font: FONT_SANS,
                            size: 64,
                            bold: true,
                            color: COLORS.navy,
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 220 },
                        children: [
                          new TextRun({
                            text: 'Model Context Protocol (MCP) Agent Setup & Integration Guide',
                            font: FONT_SANS,
                            size: 32,
                            color: COLORS.slate,
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: { after: 0, line: 288 },
                        children: [
                          new TextRun({
                            text:
                              'Step-by-step instructions for connecting Gemini CLI, Google Antigravity, Claude Code, Claude Desktop, OpenAI Codex CLI, ChatGPT, and Cursor to build, carve, hollow, bevel, and inspect 3D-printable models live inside Easy 3D Studio.',
                            font: FONT_SANS,
                            size: 21,
                            color: COLORS.muted,
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),

          spacer(840),

          styledTable(
            ['Specification', 'Value'],
            [
              [{ text: 'Application', bold: true }, { text: 'Easy 3D Studio (Full-Stack CAD & 3D Printing Modeling App)' }],
              [{ text: 'MCP Server Identity', bold: true }, { text: 'easy-3d-modeling-studio (v1.0.0)', code: true }],
              [{ text: 'Transport Protocol', bold: true }, { text: 'MCP Streamable HTTP (Stateless JSON-RPC 2.0 over HTTPS POST)' }],
              [{ text: 'Endpoint Path', bold: true }, { text: 'https://<YOUR-APP-HOST>/mcp', code: true }],
              [{ text: 'Authentication', bold: true }, { text: 'HTTP Authorization: Bearer <MCP_AUTH_TOKEN>', code: true }],
              [{ text: 'Live Viewport Bridge', bold: true }, { text: 'Same-origin WebSocket (/ws/mcp-bridge) with automatic 25-command offline queue' }],
              [{ text: 'Exposed Capabilities', bold: true }, { text: '16 CAD Modeling Tools  ·  2 Live Scene/Coordinate Resources' }],
              [{ text: 'Supported AI Clients', bold: true }, { text: 'Gemini CLI, Google Antigravity, Claude Code, Claude Desktop, OpenAI Codex CLI, ChatGPT, Cursor, Windsurf' }],
            ],
            [32, 68]
          ),

          spacer(420),

          calloutBox('info', 'Quick Start Summary', [
            [
              { text: '1. Open Easy 3D Studio and go to ' },
              { text: 'Edit → Connect AI Agent (MCP)...', bold: true },
              { text: ' (or ' },
              { text: 'Edit → Settings → MCP Agent Bridge', bold: true },
              { text: ').' },
            ],
            [
              { text: '2. Confirm the status badge reads ' },
              { text: 'Live Viewport Bridge Ready', bold: true },
              { text: ', then copy your ' },
              { text: 'MCP Endpoint URL', bold: true },
              { text: ' and ' },
              { text: 'Bearer Auth Token', bold: true },
              { text: '.' },
            ],
            [
              { text: '3. Paste the matching configuration snippet from Section 3 into your AI client and restart/refresh its MCP servers.' },
            ],
          ]),

          new Paragraph({ children: [new PageBreak()] }),

          // ======================================================================
          // SECTION 1: OVERVIEW & ARCHITECTURE
          // ======================================================================
          sectionHeading('01', 'Overview & Architecture'),
          bodyPara(
            'Easy 3D Studio includes a built-in Model Context Protocol (MCP) server that allows external AI coding assistants and desktop agents to construct and edit 3D models directly on your live build plate. Instead of writing raw OpenSCAD or exporting static STL files blind, your AI agent inspects exact millimeter bounding boxes, places primitives, carves holes with solid boolean subtraction, hollows parts for resin printing, applies chamfers and fillets, and frames the camera — all in real time while you watch in the 3D viewport.'
          ),

          subHeading('1.1 How the Live Bridge Works'),
          bulletItem([
            { text: 'Agent → Easy 3D Server (Streamable HTTP): ', bold: true },
            { text: 'Your AI client sends JSON-RPC 2.0 tool calls via HTTPS ' },
            { text: 'POST /mcp', code: true },
            { text: ' authenticated with a Bearer token.' },
          ]),
          bulletItem([
            { text: 'Easy 3D Server → Browser Viewport (WebSocket Bridge): ', bold: true },
            { text: 'The Express server forwards each validated command over a same-origin WebSocket (' },
            { text: '/ws/mcp-bridge', code: true },
            { text: ') into your open Easy 3D browser tab, where the Three.js CSG geometry kernel executes the operation and returns updated millimeter bounding boxes.' },
          ]),
          bulletItem([
            { text: 'Automatic Headless Command Queue: ', bold: true },
            { text: 'If no browser tab is open when an agent sends commands, Easy 3D queues up to ' },
            { text: '25 commands', bold: true },
            { text: ' and replays them automatically as soon as you open the Easy 3D Studio tab.' },
          ]),

          spacer(80),

          subHeading('1.2 Technical Protocol Reference'),
          styledTable(
            ['Parameter', 'Requirement / Behavior'],
            [
              [{ text: 'Endpoint URL', bold: true }, { text: 'https://<YOUR-EASY3D-HOST>/mcp', code: true }],
              [{ text: 'HTTP Method', bold: true }, { text: 'POST for all JSON-RPC calls (stateless Streamable HTTP). GET returns HTTP 405.' }],
              [{ text: 'Authorization Header', bold: true }, { text: 'Authorization: Bearer <YOUR_MCP_TOKEN>', code: true }],
              [{ text: 'Request Headers', bold: true }, { text: 'Content-Type: application/json  and  Accept: application/json, text/event-stream', code: true }],
              [{ text: 'Command Timeout', bold: true }, { text: '15 seconds per viewport operation (default)' }],
              [{ text: 'Coordinate System', bold: true }, { text: 'Right-handed Y-Up in millimeters (mm); build plate surface sits at Y = 0, centered at (0, 0, 0).' }],
            ],
            [30, 70]
          ),

          // ======================================================================
          // SECTION 2: PREREQUISITES & CREDENTIALS
          // ======================================================================
          sectionHeading('02', 'Locating Your Endpoint URL & Bearer Token', true),
          bodyPara(
            'Every external agent needs two values from your running Easy 3D Studio instance: the MCP Endpoint URL and the Bearer Auth Token. Both are managed directly inside the Easy 3D Settings modal.'
          ),

          stepItem('1', 'Open the MCP Settings Panel', [
            { text: 'In Easy 3D Studio, click ' },
            { text: 'Edit → Connect AI Agent (MCP)...', bold: true },
            { text: ' in the top menu bar (or open ' },
            { text: 'Edit → Settings', bold: true },
            { text: ' and select the ' },
            { text: 'MCP Agent Bridge', bold: true },
            { text: ' tab).' },
          ]),
          stepItem('2', 'Verify the Viewport Bridge Status', [
            { text: 'Confirm the green indicator reads ' },
            { text: 'Live Viewport Bridge Ready (1 active tab)', bold: true },
            { text: '. Click ' },
            { text: 'Run Live MCP Test', bold: true },
            { text: ' to verify the end-to-end pipeline — Easy 3D will automatically create a 36 × 22 × 36 mm Mount Block and carve a 14 mm center hole right on the build plate.' },
          ]),
          stepItem('3', 'Copy the MCP Endpoint URL', [
            { text: 'Click ' },
            { text: 'Copy', bold: true },
            { text: ' next to the ' },
            { text: 'MCP Endpoint URL', bold: true },
            { text: ' field. On Easy 3D Studio Desktop this is fixed to ' },
            { text: 'http://127.0.0.1:31860/mcp', code: true },
            { text: ' (external IP access requires explicit firewall/NAT configuration).' },
          ]),
          stepItem('4', 'Reveal and Copy the Bearer Auth Token', [
            { text: 'Click the eye icon to reveal your ' },
            { text: 'Bearer Auth Token', bold: true },
            { text: ', or click ' },
            { text: 'Copy', bold: true },
            { text: ' directly to place the raw hex token (without the ' },
            { text: 'Bearer ', code: true },
            { text: 'prefix) on your clipboard.' },
          ]),

          spacer(80),

          calloutBox('warning', 'Desktop Persistent Token vs. Standalone Server Token', [
            [
              { text: 'Easy 3D Studio Desktop', bold: true },
              { text: ' generates a 48-character Bearer token on first launch and stores it securely using Windows credential protection so it persists across restarts. For standalone Node/dev servers, set a persistent ' },
              { text: 'MCP_AUTH_TOKEN', code: true },
              { text: ' environment variable (otherwise an ephemeral session token is generated on each restart).' },
            ],
            [
              { text: 'Security Note: ', bold: true },
              { text: 'Never commit config files containing your Bearer token to public Git repositories. If a token is exposed, click ' },
              { text: 'Rotate', bold: true },
              { text: ' in the MCP Agent Bridge tab to immediately revoke it (on Desktop this also syncs your local Antigravity plugin).' },
            ],
          ]),

          // ======================================================================
          // SECTION 3: CLIENT SETUP GUIDES
          // ======================================================================
          sectionHeading('03', 'Client Configuration Guides', true),
          bodyPara(
            'Because different AI tools use slightly different JSON or TOML schema keys for Streamable HTTP MCP servers, follow the exact subsection for your preferred agent below. Replace <ENDPOINT_URL> and <YOUR_MCP_TOKEN> with the values copied from Section 2.'
          ),

          // 3.1 Gemini CLI
          subHeading('3.1 Google Gemini CLI'),
          richPara([
            { text: 'Gemini CLI natively supports Streamable HTTP MCP servers using the ' },
            { text: 'httpUrl', code: true },
            { text: ' field inside your user-level ' },
            { text: '~/.gemini/settings.json', code: true },
            { text: ' (or project-level ' },
            { text: '.gemini/settings.json', code: true },
            { text: ').' },
          ]),
          codeBlock(
            '~/.gemini/settings.json (Gemini CLI)',
            `{
  "mcpServers": {
    "easy-3d": {
      "httpUrl": "<ENDPOINT_URL>",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_TOKEN>"
      }
    }
  }
}`
          ),
          spacer(60),
          richPara([
            { text: 'Verification: ', bold: true },
            { text: 'Launch ' },
            { text: 'gemini', code: true },
            { text: ' in your terminal and run ' },
            { text: '/mcp', code: true },
            { text: '. Confirm ' },
            { text: 'easy-3d', code: true },
            { text: ' appears as Ready with 16 available tools.' },
          ]),

          // 3.2 Google Antigravity
          subHeading('3.2 Google Antigravity (Desktop App, IDE & CLI)'),
          richPara([
            { text: 'Choose any of these three ways to connect Easy 3D Studio to Google Antigravity:' },
          ]),
          bulletItem([
            { text: 'One-Click Desktop Installer (Recommended): ', bold: true },
            { text: 'In Easy 3D Studio, open ' },
            { text: 'Edit → Settings → MCP Agent Bridge', bold: true },
            { text: ', select the ' },
            { text: 'Antigravity', bold: true },
            { text: ' tab, and click ' },
            { text: 'Install Antigravity Plugin', bold: true },
            { text: '. This writes the complete plugin bundle (icon, skill, rules, and live token) into ' },
            { text: '~/.gemini/config/plugins/easy-3d-studio', code: true },
            { text: '.' },
          ]),
          bulletItem([
            { text: 'One-Line CLI Setup: ', bold: true },
            { text: 'Run ' },
            { text: 'agy mcp add --type http --header "Authorization: Bearer <YOUR_MCP_TOKEN>" easy-3d-studio http://127.0.0.1:31860/mcp', code: true },
            { text: '.' },
          ]),
          bulletItem([
            { text: 'GitHub / Marketplace Plugin: ', bold: true },
            { text: 'Install the plugin, open ' },
            { text: 'Plugins → Installed → Easy 3D Studio', bold: true },
            { text: ', click ' },
            { text: 'Copy', bold: true },
            { text: ' next to Bearer Auth Token in Easy 3D Studio, and paste the raw token (without ' },
            { text: 'Bearer ', code: true },
            { text: ') into the ' },
            { text: 'EASY3D_TOKEN', code: true },
            { text: ' field.' },
          ]),
          codeBlock(
            '~/.gemini/config/mcp_config.json (Google Antigravity manual config)',
            `{
  "mcpServers": {
    "easy-3d-studio": {
      "serverUrl": "http://127.0.0.1:31860/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_TOKEN>"
      }
    }
  }
}`
          ),
          spacer(60),
          calloutBox('warning', 'Important Antigravity Schema & UI Cache Details', [
            [
              { text: 'Antigravity strictly requires ' },
              { text: 'serverUrl', code: true },
              { text: ' (not ' },
              { text: 'url', code: true },
              { text: ' or ' },
              { text: 'httpUrl', code: true },
              { text: ') in ' },
              { text: '~/.gemini/config/mcp_config.json', code: true },
              { text: ' (%USERPROFILE%\\.gemini\\config\\mcp_config.json on Windows). Antigravity has no manual Refresh button: newly installed plugins work automatically on your next chat turn, and restarting Antigravity updates the Plugins sidebar list.' },
            ],
          ]),

          // 3.3 Claude Code
          subHeading('3.3 Claude Code (CLI)'),
          richPara([
            { text: 'Claude Code supports native Streamable HTTP servers with inline Bearer headers via a single terminal command:' },
          ]),
          codeBlock(
            'Terminal — Register Easy 3D in Claude Code',
            `claude mcp add --transport http easy-3d "<ENDPOINT_URL>" \\
  --header "Authorization: Bearer <YOUR_MCP_TOKEN>"`
          ),
          spacer(60),
          richPara([
            { text: 'To share the configuration inside a workspace instead, add the following block to ' },
            { text: '.mcp.json', code: true },
            { text: ' in your project root (you can also run ' },
            { text: 'claude mcp list', code: true },
            { text: ' or ' },
            { text: '/mcp', code: true },
            { text: ' inside a Claude Code session to verify connection health):' },
          ]),
          codeBlock(
            '.mcp.json (Claude Code Project Scope)',
            `{
  "mcpServers": {
    "easy-3d": {
      "type": "http",
      "url": "<ENDPOINT_URL>",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_TOKEN>"
      }
    }
  }
}`
          ),

          // 3.4 Claude Desktop
          subHeading('3.4 Claude Desktop (macOS & Windows)'),
          richPara([
            { text: 'Claude Desktop connects to header-authenticated Streamable HTTP servers via the official ' },
            { text: 'mcp-remote', code: true },
            { text: ' bridge (requires Node.js 18+ installed locally). Open ' },
            { text: 'claude_desktop_config.json', code: true },
            { text: ' at:' },
          ]),
          bulletItem([
            { text: 'macOS: ', bold: true },
            { text: '~/Library/Application Support/Claude/claude_desktop_config.json', code: true },
          ]),
          bulletItem([
            { text: 'Windows: ', bold: true },
            { text: '%APPDATA%\\Claude\\claude_desktop_config.json', code: true },
          ]),
          codeBlock(
            'claude_desktop_config.json (Claude Desktop via mcp-remote)',
            `{
  "mcpServers": {
    "easy-3d": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "<ENDPOINT_URL>",
        "--header",
        "Authorization: Bearer <YOUR_MCP_TOKEN>"
      ]
    }
  }
}`
          ),
          spacer(60),
          bodyPara(
            'Save the file and fully quit and reopen Claude Desktop (Cmd+Q on macOS or exit from the system tray on Windows). Click the tools/connectors icon beneath the chat input to confirm the 16 Easy 3D tools are active.'
          ),

          // 3.5 OpenAI Codex CLI
          subHeading('3.5 OpenAI Codex CLI'),
          richPara([
            { text: 'OpenAI Codex CLI reads MCP servers from ' },
            { text: '~/.codex/config.toml', code: true },
            { text: ' (global) or ' },
            { text: '.codex/config.toml', code: true },
            { text: ' (workspace) and securely pulls Bearer tokens from a shell environment variable rather than storing raw secrets in TOML.' },
          ]),
          stepItem('1', 'Export your Easy 3D token in your shell profile', [
            { text: 'Add ' },
            { text: 'export EASY3D_MCP_TOKEN="<YOUR_MCP_TOKEN>"', code: true },
            { text: ' to ' },
            { text: '~/.zshrc', code: true },
            { text: ' / ' },
            { text: '~/.bashrc', code: true },
            { text: ' (or set it via PowerShell ' },
            { text: '$env:EASY3D_MCP_TOKEN="<YOUR_MCP_TOKEN>"', code: true },
            { text: ').' },
          ]),
          stepItem('2', 'Register the server via TOML or CLI', [
            { text: 'Add the block below to ' },
            { text: '~/.codex/config.toml', code: true },
            { text: ', or run the one-line CLI command.' },
          ]),
          codeBlock(
            '~/.codex/config.toml (OpenAI Codex CLI)',
            `[mcp_servers.easy_3d]
url = "<ENDPOINT_URL>"
bearer_token_env_var = "EASY3D_MCP_TOKEN"`
          ),
          spacer(60),
          codeBlock(
            'Alternative — Register via Codex CLI Command',
            `export EASY3D_MCP_TOKEN="<YOUR_MCP_TOKEN>"
codex mcp add easy_3d --url "<ENDPOINT_URL>" --bearer-token-env-var EASY3D_MCP_TOKEN`
          ),

          // 3.6 ChatGPT
          subHeading('3.6 ChatGPT (Web & Desktop Developer Mode)'),
          bodyPara(
            'ChatGPT connects to remote MCP servers over public HTTPS through its Apps & Connectors Developer Mode:'
          ),
          stepItem('1', 'Enable Developer Mode', [
            { text: 'Open ChatGPT, navigate to ' },
            { text: 'Settings → Apps & Connectors → Advanced Settings', bold: true },
            { text: ', and enable ' },
            { text: 'Developer Mode', bold: true },
            { text: '.' },
          ]),
          stepItem('2', 'Add a Custom MCP Server', [
            { text: 'Open the Connectors / Plugins menu, click ' },
            { text: '+ Add custom MCP server', bold: true },
            { text: ', enter ' },
            { text: 'Easy 3D Studio', bold: true },
            { text: ' as the name, and paste your public HTTPS ' },
            { text: '<ENDPOINT_URL>', code: true },
            { text: '.' },
          ]),
          spacer(40),
          calloutBox('warning', 'ChatGPT Authentication Note (OAuth 2.1 vs. Static Bearer Token)', [
            [
              { text: 'ChatGPT Web Connectors natively expect ' },
              { text: 'OAuth 2.1', bold: true },
              { text: ' rather than a manually pasted static Bearer token header. To connect from the OpenAI ecosystem today without modifying Easy 3D’s server:' },
            ],
            [
              { text: '• Recommended: ', bold: true },
              { text: 'Use ' },
              { text: 'OpenAI Codex CLI', bold: true },
              { text: ' (Section 3.5), which natively supports Streamable HTTP with Bearer token headers.' },
            ],
            [
              { text: '• Alternative for ChatGPT Web: ', bold: true },
              { text: 'Place a lightweight reverse proxy (such as Cloudflare Workers or nginx) in front of ' },
              { text: '/mcp', code: true },
              { text: ' that handles OAuth or injects the ' },
              { text: 'Authorization: Bearer <TOKEN>', code: true },
              { text: ' header upstream, or configure a Custom GPT Action using ' },
              { text: 'API Key → Bearer', bold: true },
              { text: ' auth.' },
            ],
          ]),

          // 3.7 Cursor / Windsurf
          subHeading('3.7 Cursor, Windsurf & Generic Streamable HTTP Clients'),
          richPara([
            { text: 'For Cursor (' },
            { text: '.cursor/mcp.json', code: true },
            { text: '), Windsurf, or any generic Streamable HTTP MCP client, use the standard ' },
            { text: 'url', code: true },
            { text: ' + ' },
            { text: 'headers', code: true },
            { text: ' format:' },
          ]),
          codeBlock(
            '.cursor/mcp.json (Cursor / Windsurf / Generic HTTP MCP)',
            `{
  "mcpServers": {
    "easy-3d": {
      "url": "<ENDPOINT_URL>",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_TOKEN>"
      }
    }
  }
}`
          ),

          // ======================================================================
          // SECTION 4: VERIFICATION & FIRST PROMPTS
          // ======================================================================
          sectionHeading('04', 'Verifying Your Connection & Example Prompts', true),
          subHeading('4.1 Direct cURL Smoke Test'),
          bodyPara(
            'Before troubleshooting any AI client UI, you can verify your Easy 3D MCP endpoint and Bearer token directly from any terminal with cURL:'
          ),
          codeBlock(
            'Terminal — Verify MCP tools/list via cURL',
            `curl -X POST "<ENDPOINT_URL>" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Authorization: Bearer <YOUR_MCP_TOKEN>" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
          ),
          spacer(60),
          richPara([
            { text: 'Expected Result: ', bold: true },
            { text: 'HTTP ' },
            { text: '200 OK', code: true },
            { text: ' returning a JSON-RPC payload listing all 18 Easy 3D tools (starting with ' },
            { text: 'begin_modeling_session', code: true },
            { text: '). If you receive HTTP ' },
            { text: '401 Unauthorized', code: true },
            { text: ', re-copy the Bearer token from ' },
            { text: 'Edit → Settings → MCP Agent Bridge', bold: true },
            { text: '.' },
          ]),

          subHeading('4.2 Starter Prompts to Try with Your AI Agent'),
          bodyPara(
            'Keep your Easy 3D Studio browser tab open side-by-side with your AI client and try any of these prompts:'
          ),
          bulletItem([
            { text: 'Inspect & Build a Bracket: ', bold: true },
            { text: '“Check what is currently on my Easy 3D build plate, clear the scene, and build a 60 × 40 × 12 mm mounting plate with four 5 mm corner bolt holes inset 8 mm from each edge.”' },
          ]),
          bulletItem([
            { text: 'Carve Wire Runways & Recessed Pockets: ', bold: true },
            { text: '“Create an 80 × 50 × 28 mm electronics enclosure box, hollow it to a 2.5 mm wall thickness without drain holes, cut a 12 mm diameter cable grommet hole on the right side, and emboss ‘SENSOR V1’ on the top face.”' },
          ]),
          bulletItem([
            { text: 'Finish & Prepare for Slicing: ', bold: true },
            { text: '“Apply a 2 mm chamfer to the current part, lay its flattest face on the build plate, and frame the camera to isometric view.”' },
          ]),

          // ======================================================================
          // SECTION 5: COMPLETE TOOL & RESOURCE REFERENCE
          // ======================================================================
          sectionHeading('05', 'MCP Tools, Resources & Coordinate Reference', true),
          subHeading('5.1 Available MCP Tools (18)'),
          styledTable(
            ['Tool Name', 'Purpose', 'Key Parameters'],
            [
              [{ text: 'begin_modeling_session', code: true }, { text: 'Lock manual Studio controls during multi-step AI edits (90s idle timeout)' }, { text: '(none)' }],
              [{ text: 'finish_modeling_session', code: true }, { text: 'Unlock manual Studio controls after completing or abandoning a model' }, { text: '(none)' }],
              [{ text: 'get_scene_info', code: true }, { text: 'Inspect project, units, build plate, and all parts with mm bounds' }, { text: '(none)' }],
              [{ text: 'clear_scene', code: true }, { text: 'Clear the build plate to start fresh' }, { text: 'projectName?' }],
              [{ text: 'add_primitive', code: true }, { text: 'Create cube, sphere, cylinder, cone, torus, prism, pyramid, wedge, tube, capsule, or gear' }, { text: 'kind, widthMm, heightMm, depthMm, x, y, z, color, dropToGround' }],
              [{ text: 'transform_part', code: true }, { text: 'Move, rotate (deg), resize (mm), rename, recolor, or show/hide a part' }, { text: 'partId, x/y/z, rotX/Y/ZDeg, width/height/depthMm, color, name, visible' }],
              [{ text: 'subtract_parts', code: true }, { text: 'Carve cutter shape out of base solid (holes, pockets, wire runways)' }, { text: 'basePartId, cutterPartId, keepCutter?' }],
              [{ text: 'combine_parts', code: true }, { text: 'Fuse 2–20 overlapping parts into one watertight solid (Union)' }, { text: 'partIds[]' }],
              [{ text: 'intersect_parts', code: true }, { text: 'Keep only the shared overlapping volume of two parts' }, { text: 'basePartId, otherPartId' }],
              [{ text: 'split_part', code: true }, { text: 'Slice a part cleanly along an X, Y, or Z plane' }, { text: 'partId, axis, offsetMm?, keep?, separationMm?' }],
              [{ text: 'hollow_part', code: true }, { text: 'Shell a solid for filament/resin savings with optional drain holes' }, { text: 'partId, wallThicknessMm?, addDrainHoles?, drainHoleDiameterMm?, drainHoleCount?' }],
              [{ text: 'add_emboss_or_text', code: true }, { text: 'Add standalone 3D text/stamps or emboss/deboss onto any face' }, { text: 'mode, kind?, text?, stampShape?, targetPartId?, face?, sizeMm?, depthMm?' }],
              [{ text: 'apply_detail', code: true }, { text: 'Apply fillet, chamfer, smooth, or simplify refinements' }, { text: 'partId, operation, strength?' }],
              [{ text: 'lay_on_ground', code: true }, { text: 'Drop part flush onto Y = 0 or orient flattest face downward' }, { text: 'partId, settleFlat?' }],
              [{ text: 'mirror_part', code: true }, { text: 'Mirror geometry across X, Y, or Z axis' }, { text: 'partId, axis' }],
              [{ text: 'duplicate_part', code: true }, { text: 'Clone a part with optional XYZ mm offset' }, { text: 'partId, offsetX?, offsetY?, offsetZ?, name?' }],
              [{ text: 'delete_part', code: true }, { text: 'Remove a part by ID or exact name' }, { text: 'partId' }],
              [{ text: 'set_camera_view', code: true }, { text: 'Move camera to iso, fit, top, front, back, left, right, or bottom' }, { text: 'preset' }],
            ],
            [24, 42, 34]
          ),

          spacer(100),

          subHeading('5.2 Exposed MCP Resources (2)'),
          styledTable(
            ['Resource URI', 'MIME Type', 'Contents'],
            [
              [{ text: 'easy3d://scene/state', code: true }, { text: 'application/json', code: true }, { text: 'Live viewport connection status plus full JSON summary of all parts and mm bounding boxes.' }],
              [{ text: 'easy3d://guide/modeling', code: true }, { text: 'text/markdown', code: true }, { text: 'Built-in coordinate convention and watertight 3D-printing best-practices reference read automatically by agents.' }],
            ],
            [30, 22, 48]
          ),

          spacer(80),

          calloutBox('info', 'Coordinate & 3D-Printing Best Practices for AI Prompts', [
            [
              { text: '• Axes & Bed Surface: ', bold: true },
              { text: 'X = Left/Right (Red), Y = Up/Down height (Green), Z = Front/Back depth (Blue). The build plate sits at ' },
              { text: 'Y = 0', code: true },
              { text: ' with center ' },
              { text: '(0, 0, 0)', code: true },
              { text: '.' },
            ],
            [
              { text: '• Placing Cutters for Holes: ', bold: true },
              { text: 'Pass ' },
              { text: 'dropToGround: false', code: true },
              { text: ' and an explicit ' },
              { text: 'y', code: true },
              { text: ' center coordinate so cylindrical/box cutters sink to the exact desired depth before calling ' },
              { text: 'subtract_parts', code: true },
              { text: '.' },
            ],
            [
              { text: '• Watertight Fusing: ', bold: true },
              { text: 'Overlap joined components by at least ' },
              { text: '0.5 mm', bold: true },
              { text: ' before calling ' },
              { text: 'combine_parts', code: true },
              { text: ' so slicers receive a single manifold mesh.' },
            ],
          ]),

          // ======================================================================
          // SECTION 6: TROUBLESHOOTING
          // ======================================================================
          sectionHeading('06', 'Troubleshooting & Diagnostics', true),
          styledTable(
            ['Symptom / Error', 'Likely Cause', 'Resolution'],
            [
              [
                { text: 'HTTP 401 Unauthorized', bold: true },
                { text: 'Missing/mismatched Bearer token, or server restarted with a new ephemeral token.' },
                { text: 'Open Edit → Settings → MCP Agent Bridge, copy the active token, update your client config, or set a persistent MCP_AUTH_TOKEN secret.' },
              ],
              [
                { text: 'HTTP 405 Method Not Allowed', bold: true },
                { text: 'Client attempted a legacy SSE GET request on /mcp instead of Streamable HTTP POST.' },
                { text: 'Configure the client for Streamable HTTP (not legacy SSE). For Claude Desktop, use npx -y mcp-remote.' },
              ],
              [
                { text: 'Antigravity ignores server or plugin not listed', bold: true },
                { text: 'Config uses "url"/"httpUrl" instead of "serverUrl", or UI cache hasn’t refreshed.' },
                { text: 'Use "serverUrl" in ~/.gemini/config/mcp_config.json (or Install Antigravity Plugin). New plugins work on your next chat turn; restart Antigravity to update the Plugins sidebar.' },
              ],
              [
                { text: 'Response says "command queued"', bold: true },
                { text: 'No Easy 3D Studio browser tab is currently connected to /ws/mcp-bridge.' },
                { text: 'Open your Easy 3D Studio tab; all queued commands (up to 25) execute automatically on connect.' },
              ],
              [
                { text: 'Codex CLI sends empty token', bold: true },
                { text: 'Environment variable named in bearer_token_env_var is not exported in the active shell.' },
                { text: 'Run export EASY3D_MCP_TOKEN="<TOKEN>" in the same terminal session (or add to ~/.zshrc) before starting Codex.' },
              ],
              [
                { text: 'Claude Desktop fails to spawn mcp-remote', bold: true },
                { text: 'Node.js / npx is not installed or not on the system PATH.' },
                { text: 'Install Node.js 18+ LTS, verify npx --version in a terminal, then fully restart Claude Desktop.' },
              ],
              [
                { text: 'Viewport timed out after 15s', bold: true },
                { text: 'Browser tab is background-throttled or running a very heavy CSG operation.' },
                { text: 'Bring the Easy 3D Studio browser tab to the foreground and retry the command.' },
              ],
            ],
            [24, 34, 42]
          ),
        ],
      },
    ],
  });

  const outDir = path.resolve(process.cwd(), 'public', 'docs');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'Easy3D_MCP_Setup_Guide.docx');
  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buffer);
  console.log(`Generated ${outPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('Failed to generate DOCX guide:', err);
  process.exit(1);
});
