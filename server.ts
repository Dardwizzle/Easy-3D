import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import type {
  McpBridgeStatusResponse,
  McpCommandPayload,
  McpCommandRequestMessage,
  McpCommandResponseMessage,
  McpSceneSummary,
} from './src/types/mcp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.EASY3D_DESKTOP === '1' ? 31860 : Number(process.env.PORT) || 3000;
let mcpEnabled = process.env.EASY3D_MCP_ENABLED === '1';
const IS_PROD = process.env.NODE_ENV === 'production';

// ============================================================================
// Server-Side MCP Bearer Token Management
// ============================================================================
const envToken = process.env.MCP_AUTH_TOKEN?.trim() || '';
let activeAuthToken = envToken || crypto.randomBytes(24).toString('hex');
const tokenSource: 'env' | 'ephemeral' | 'desktop' | 'session' =
  envToken && process.env.EASY3D_DESKTOP === '1' && process.env.EASY3D_TOKEN_SOURCE === 'desktop' ? 'desktop'
  : envToken && process.env.EASY3D_DESKTOP === '1' && process.env.EASY3D_TOKEN_SOURCE === 'session' ? 'session'
  : envToken ? 'env' : 'ephemeral';

function timingSafeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyMcpBearerAuth(req: express.Request): boolean {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return false;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return false;
  return timingSafeTokenEquals(token, activeAuthToken);
}

function getExpectedHost(req: http.IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-host'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.headers.host || '';
  return raw.split(',')[0].trim().toLowerCase();
}

function isSameOrigin(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = getExpectedHost(req);
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function resolvePublicBaseUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const host = getExpectedHost(req) || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

// ============================================================================
// Live WebSocket Viewport Bridge State
// ============================================================================
interface PendingCommand {
  resolve: (res: McpCommandResponseMessage) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

const viewportClients = new Set<WebSocket>();
const pendingCommands = new Map<string, PendingCommand>();
const modelingSessions = new Map<WebSocket, NodeJS.Timeout>();
function setModelingSession(client: WebSocket, active: boolean) {
  const previous = modelingSessions.get(client);
  if (previous) clearTimeout(previous);
  modelingSessions.delete(client);
  if (active) modelingSessions.set(client, setTimeout(() => setModelingSession(client, false), 90000));
  if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ kind: 'mcp:activity', active }));
}
const queuedHeadlessCommands: McpCommandRequestMessage[] = [];
let latestSceneSummary: McpSceneSummary | null = null;
let lastAgentActivityAt: number | null = null;

function getPrimaryViewportClient(): WebSocket | null {
  for (const ws of viewportClients) {
    if (ws.readyState === WebSocket.OPEN) return ws;
  }
  return null;
}

function sendCommandToViewport(
  payload: McpCommandPayload,
  timeoutMs = 15000
): Promise<McpCommandResponseMessage> {
  lastAgentActivityAt = Date.now();
  const requestId = `mcp_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const msg: McpCommandRequestMessage = {
    kind: 'mcp:command',
    requestId,
    payload,
  };

  const client = getPrimaryViewportClient();
  if (!client) {
    return Promise.resolve({
      kind:'mcp:result', requestId, ok:false,
      message:'Open an enabled Easy 3D viewport before sending commands.'
    });
  }
  if (modelingSessions.has(client)) setModelingSession(client, true);

  return new Promise<McpCommandResponseMessage>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCommands.delete(requestId);
      reject(new Error(`Easy 3D viewport timed out responding to "${payload.type}".`));
    }, timeoutMs);

    pendingCommands.set(requestId, { resolve, reject, timer });

    try {
      client.send(JSON.stringify(msg));
    } catch (err) {
      clearTimeout(timer);
      pendingCommands.delete(requestId);
      reject(err instanceof Error ? err : new Error('Failed to send command to Easy 3D viewport.'));
    }
  });
}

// ============================================================================
// Tool Catalog Metadata (Displayed in Edit > Settings > MCP Agent Bridge)
// ============================================================================
const MCP_TOOL_CATALOG: Array<{ name: string; description: string }> = [
  { name: 'begin_modeling_session', description: 'Lock manual controls while an AI builds a model.' },
  { name: 'finish_modeling_session', description: 'Unlock manual controls when the AI finishes.' },
  { name: 'get_scene_info', description: 'Inspect current project, units, build plate, and all 3D parts with exact mm bounds.' },
  { name: 'clear_scene', description: 'Clear the build plate to start a fresh 3D model.' },
  { name: 'add_primitive', description: 'Add a cube, sphere, cylinder, cone, torus, prism, pyramid, wedge, tube, capsule, or gear with exact mm dimensions.' },
  { name: 'transform_part', description: 'Move, rotate, resize, rename, recolor, or show/hide an existing part.' },
  { name: 'subtract_parts', description: 'Carve a cutter shape out of a base part (peg holes, recesses, pockets, wire runways).' },
  { name: 'combine_parts', description: 'Fuse two or more overlapping parts into one watertight solid (Union).' },
  { name: 'intersect_parts', description: 'Keep only the overlapping volume shared by two parts.' },
  { name: 'split_part', description: 'Slice a part cleanly along an X, Y, or Z cutting plane.' },
  { name: 'hollow_part', description: 'Hollow a solid for lightweight/resin printing with optional drain holes.' },
  { name: 'add_emboss_or_text', description: 'Add standalone 3D text/stamps or emboss/engrave onto any face of a part.' },
  { name: 'apply_detail', description: 'Apply fillet, chamfer, smooth, or simplify edge/mesh refinements.' },
  { name: 'lay_on_ground', description: 'Drop a part onto the build plate (Y = 0) or auto-settle its flattest face.' },
  { name: 'mirror_part', description: 'Mirror a part across the X, Y, or Z axis.' },
  { name: 'duplicate_part', description: 'Duplicate a part with an optional XYZ offset.' },
  { name: 'delete_part', description: 'Delete a part from the build plate.' },
  { name: 'set_camera_view', description: 'Move the viewport camera to iso, fit, top, front, back, left, right, or bottom.' },
];

// ============================================================================
// Shared Zod Enums & Helpers
// ============================================================================
const PrimitiveKindSchema = z.enum([
  'cube',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'prism',
  'pyramid',
  'wedge',
  'tube',
  'capsule',
  'gear',
]);

const MaterialPresetSchema = z.enum([
  'pla-matte',
  'pla-silk',
  'resin-gloss',
  'petg-clear',
  'metal-brushed',
]);

const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code like #3b82f6');

const AxisSchema = z.enum(['x', 'y', 'z']);
const DimMmSchema = z.number().finite().positive().max(1000);
const CoordMmSchema = z.number().finite().min(-1000).max(1000);

function formatToolResult(res: McpCommandResponseMessage) {
  return {
    isError: !res.ok,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            ok: res.ok,
            message: res.message,
            data: res.data ?? null,
            sceneSummary: res.scene
              ? {
                  projectName: res.scene.projectName,
                  partCount: res.scene.partCount,
                  parts: res.scene.parts.map((p) => ({
                    id: p.id,
                    name: p.name,
                    dimensionsMm: p.dimensionsMm,
                    positionMm: p.positionMm,
                    boundsMm: p.boundsMm,
                  })),
                }
              : undefined,
          },
          null,
          2
        ),
      },
    ],
  };
}

// ============================================================================
// MCP Server Factory (Stateless Per-Request Instance for Streamable HTTP)
// ============================================================================
function createEasy3DMcpServer(): McpServer {
  const server = new McpServer({
    name: 'easy-3d-modeling-studio',
    version: '1.0.0',
  }, {
    instructions: 'Easy 3D Studio uses millimeters (mm) in a right-handed Y-up coordinate system (X = width left/right, Y = height up/down, Z = depth front/back), with the build plate at Y = 0 centered at (0, 0, 0). For any model requiring multiple edits, call begin_modeling_session before editing and finish_modeling_session when finished, including on errors (this locks manual Studio controls; sessions expire after 90 seconds without edits). Call get_scene_info before modifying an existing scene, and confirm with the user before calling clear_scene if parts already exist. Set dropToGround: false for elevated parts or boolean cutters. Ensure full 3D overlap before subtract_parts or intersect_parts, and overlap components by at least 0.5 mm before combine_parts so exported meshes remain watertight for 3D printing.',
  });
  for (const [name, active] of [['begin_modeling_session', true], ['finish_modeling_session', false]] as const) {
    server.registerTool(name, { description: active
      ? 'Lock manual Studio controls while you create a model. Always finish the session afterward.'
      : 'Unlock manual Studio controls after completing or abandoning a model.' }, async () => {
      const client = getPrimaryViewportClient();
      if (!client) return { isError: true, content: [{ type: 'text', text: 'No live viewport connected.' }] };
      setModelingSession(client, active);
      return { content: [{ type: 'text', text: active ? 'Modeling session started.' : 'Modeling session finished.' }] };
    });
  }

  // Resource 1: Live scene state
  server.registerResource(
    'scene-state',
    'easy3d://scene/state',
    {
      title: 'Current Easy 3D Scene State',
      description: 'Live JSON summary of all 3D parts, build plate dimensions, and coordinates in millimeters.',
      mimeType: 'application/json',
    },
    async () => ({
      contents: [
        {
          uri: 'easy3d://scene/state',
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              liveViewportConnected: viewportClients.size > 0,
              scene: latestSceneSummary,
            },
            null,
            2
          ),
        },
      ],
    })
  );

  // Resource 2: Modeling coordinate guide
  server.registerResource(
    'modeling-guide',
    'easy3d://guide/modeling',
    {
      title: 'Easy 3D Modeling & Coordinate System Guide',
      description: 'Coordinate conventions and best practices for generating watertight 3D-printable models in Easy 3D.',
      mimeType: 'text/markdown',
    },
    async () => ({
      contents: [
        {
          uri: 'easy3d://guide/modeling',
          mimeType: 'text/markdown',
          text: [
            '# Easy 3D Coordinate & Modeling Guide',
            '- **Units**: All tool parameters are in **millimeters (mm)**.',
            '- **Axes**: Right-handed **Y-up** coordinate system. `X` = left/right (Red), `Y` = up/down height (Green), `Z` = front/back depth (Blue).',
            '- **Build Plate**: `Y = 0` is the print bed surface. Center of the bed is `(0, 0, 0)`.',
            '- **Making Holes / Cutouts**:',
            '  1. Add your base shape (e.g. `cube` 40x20x40 mm with `dropToGround: true` -> spans Y from `0` to `20`).',
            '  2. Add a cutter shape (e.g. `cylinder` 10x15x10 mm) positioned overlapping the base (e.g. `y: 15`, `dropToGround: false` so it sinks 12.5 mm down into the top face, or `y: 10` for a through-hole).',
            '  3. Call `subtract_parts` with `basePartId` and `cutterPartId`.',
            '- **Fusing Multi-Part Models**: Overlap components by at least `0.5 mm` and call `combine_parts` so slicers see one watertight solid.',
          ].join('\n'),
        },
      ],
    })
  );

  // 1. get_scene_info
  server.registerTool(
    'get_scene_info',
    {
      title: 'Get 3D Scene Info',
      description:
        'Returns the current Easy 3D project name, units, build plate size, live viewport status, and every part with its exact ID, name, mm dimensions, position, and bounding box.',
    },
    async () => {
      lastAgentActivityAt = Date.now();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                liveViewportConnected: viewportClients.size > 0,
                scene: latestSceneSummary,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  // 2. clear_scene
  server.registerTool(
    'clear_scene',
    {
      title: 'Clear 3D Scene',
      description: 'Removes all parts from the Easy 3D build plate to start a fresh model.',
      inputSchema: {
        projectName: z.string().trim().min(1).max(80).optional().describe('Optional new project name.'),
      },
    },
    async ({ projectName }) => {
      const res = await sendCommandToViewport({ type: 'clear_scene', projectName });
      return formatToolResult(res);
    }
  );

  // 3. add_primitive
  server.registerTool(
    'add_primitive',
    {
      title: 'Add 3D Primitive Shape',
      description:
        'Creates a 3D primitive (cube, sphere, cylinder, cone, torus, prism, pyramid, wedge, tube, capsule, or gear) in Easy 3D with optional exact mm dimensions, position, and color.',
      inputSchema: {
        kind: PrimitiveKindSchema.describe('Shape type to create.'),
        name: z.string().trim().min(1).max(80).optional().describe('Friendly part name (e.g. "Enclosure Base").'),
        widthMm: DimMmSchema.optional().describe('Width along X axis in mm.'),
        heightMm: DimMmSchema.optional().describe('Height along Y axis in mm.'),
        depthMm: DimMmSchema.optional().describe('Depth along Z axis in mm.'),
        x: CoordMmSchema.optional().describe('Center X position in mm (0 is bed center).'),
        y: CoordMmSchema.optional().describe('Center Y position in mm (ignored if dropToGround is true).'),
        z: CoordMmSchema.optional().describe('Center Z position in mm (0 is bed center).'),
        color: HexColorSchema.optional().describe('Optional hex color like #3b82f6.'),
        materialPreset: MaterialPresetSchema.optional().describe('Optional visual finish.'),
        dropToGround: z
          .boolean()
          .optional()
          .describe('If true (default when y is omitted), rests the bottom face flush on the build plate (Y = 0). Set false when placing a part at a specific elevated Y height.'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'add_primitive', ...args });
      return formatToolResult(res);
    }
  );

  // 4. transform_part
  server.registerTool(
    'transform_part',
    {
      title: 'Move, Rotate, or Resize Part',
      description:
        'Updates an existing part by ID or exact name: move to XYZ (mm), rotate in degrees, resize exact mm dimensions, rename, recolor, or toggle visibility.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID (from get_scene_info or add_primitive) or exact part name.'),
        x: CoordMmSchema.optional().describe('New center X position in mm.'),
        y: CoordMmSchema.optional().describe('New center Y position in mm.'),
        z: CoordMmSchema.optional().describe('New center Z position in mm.'),
        rotXDeg: z.number().finite().min(-360).max(360).optional().describe('X rotation in degrees.'),
        rotYDeg: z.number().finite().min(-360).max(360).optional().describe('Y rotation in degrees.'),
        rotZDeg: z.number().finite().min(-360).max(360).optional().describe('Z rotation in degrees.'),
        widthMm: DimMmSchema.optional().describe('Target width (X) in mm.'),
        heightMm: DimMmSchema.optional().describe('Target height (Y) in mm.'),
        depthMm: DimMmSchema.optional().describe('Target depth (Z) in mm.'),
        color: HexColorSchema.optional().describe('New hex color like #f97316.'),
        name: z.string().trim().min(1).max(80).optional().describe('New name for the part.'),
        visible: z.boolean().optional().describe('Show or hide the part.'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'transform_part', ...args });
      return formatToolResult(res);
    }
  );

  // 5. subtract_parts
  server.registerTool(
    'subtract_parts',
    {
      title: 'Subtract (Cut Hole / Carve)',
      description:
        'Carves a cutter part out of a base part using solid CSG subtraction — ideal for peg holes, cutouts, pockets, and wire channels. Both parts must overlap in 3D space.',
      inputSchema: {
        basePartId: z.string().trim().min(1).max(120).describe('ID or name of the Base part to keep and carve into.'),
        cutterPartId: z.string().trim().min(1).max(120).describe('ID or name of the Cutter part that carves the hole.'),
        keepCutter: z.boolean().optional().describe('Set true to keep the cutter part in the scene for reuse (default false).'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'subtract_parts', ...args });
      return formatToolResult(res);
    }
  );

  // 6. combine_parts
  server.registerTool(
    'combine_parts',
    {
      title: 'Combine Parts into One Solid (Union)',
      description: 'Fuses two or more overlapping parts into a single watertight 3D-printable solid mesh.',
      inputSchema: {
        partIds: z
          .array(z.string().trim().min(1).max(120))
          .min(2)
          .max(20)
          .describe('Array of 2+ part IDs or names to fuse together.'),
      },
    },
    async ({ partIds }) => {
      const res = await sendCommandToViewport({ type: 'combine_parts', partIds });
      return formatToolResult(res);
    }
  );

  // 7. intersect_parts
  server.registerTool(
    'intersect_parts',
    {
      title: 'Intersect Parts (Keep Overlap)',
      description: 'Keeps only the shared overlapping 3D volume of two parts.',
      inputSchema: {
        basePartId: z.string().trim().min(1).max(120).describe('First part ID or name.'),
        otherPartId: z.string().trim().min(1).max(120).describe('Second part ID or name.'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'intersect_parts', ...args });
      return formatToolResult(res);
    }
  );

  // 8. split_part
  server.registerTool(
    'split_part',
    {
      title: 'Split / Slice Part with Plane',
      description: 'Slices a 3D part along an X, Y, or Z plane and keeps both halves or one side.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID or name.'),
        axis: AxisSchema.describe('Cutting plane normal axis (y = horizontal slice, x/z = vertical slice).'),
        offsetMm: z.number().finite().min(-500).max(500).optional().describe('Offset from part center in mm (default 0).'),
        keep: z.enum(['both', 'positive', 'negative']).optional().describe('Which half to keep (default both).'),
        separationMm: z.number().finite().min(0).max(50).optional().describe('Gap between halves when keep="both" (default 4 mm).'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'split_part', ...args });
      return formatToolResult(res);
    }
  );

  // 9. hollow_part
  server.registerTool(
    'hollow_part',
    {
      title: 'Hollow / Shell Part for 3D Printing',
      description: 'Hollows out a solid part to save resin/filament and optionally punches bottom drain holes.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID or name.'),
        wallThicknessMm: z.number().finite().min(0.8).max(15).optional().describe('Shell wall thickness in mm (default 2.4).'),
        addDrainHoles: z.boolean().optional().describe('Add bottom drain holes for resin printing (default true).'),
        drainHoleDiameterMm: z.number().finite().min(1.5).max(20).optional().describe('Drain hole diameter in mm (default 4.5).'),
        drainHoleCount: z.union([z.literal(1), z.literal(2)]).optional().describe('1 or 2 drain holes (default 2).'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'hollow_part', ...args });
      return formatToolResult(res);
    }
  );

  // 10. add_emboss_or_text
  server.registerTool(
    'add_emboss_or_text',
    {
      title: 'Emboss, Engrave, or Create 3D Text',
      description: 'Creates standalone 3D text/stamps or embosses/engraves text onto any face of a target part.',
      inputSchema: {
        mode: z.enum(['emboss', 'deboss', 'standalone']).describe('emboss = raised relief, deboss = engraved recess, standalone = separate 3D text part.'),
        kind: z.enum(['text', 'stamp']).optional().describe('Text label or vector stamp (default text).'),
        text: z.string().trim().min(1).max(24).optional().describe('Text to emboss/create (e.g. "EASY 3D").'),
        stampShape: z.enum(['star', 'heart', 'hexagon', 'arrow', 'bolt', 'shield', 'gear']).optional(),
        targetPartId: z.string().trim().min(1).max(120).optional().describe('Required for emboss or deboss mode.'),
        face: z.enum(['top', 'front', 'back', 'left', 'right', 'bottom']).optional().describe('Face of target part (default top).'),
        sizeMm: z.number().finite().min(3).max(80).optional().describe('Letter height in mm (default 10).'),
        depthMm: z.number().finite().min(0.4).max(20).optional().describe('Extrusion or engraving depth in mm (default 2.2).'),
        bevelMm: z.number().finite().min(0).max(2).optional().describe('Optional edge bevel in mm (default 0.3).'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'add_emboss_or_text', ...args });
      return formatToolResult(res);
    }
  );

  // 11. apply_detail
  server.registerTool(
    'apply_detail',
    {
      title: 'Apply Fillet, Chamfer, Smooth, or Simplify',
      description: 'Refines edges or surfaces of a part with fillet (rounded), chamfer (45° bevel), smooth, or simplify.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID or name.'),
        operation: z.enum(['fillet', 'chamfer', 'smooth', 'simplify']).describe('Detail operation to apply.'),
        strength: z.number().finite().min(0.1).max(12).optional().describe('Radius in mm (fillet/chamfer), passes (smooth), or ratio 0.1-0.8 (simplify).'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'apply_detail', ...args });
      return formatToolResult(res);
    }
  );

  // 12. lay_on_ground
  server.registerTool(
    'lay_on_ground',
    {
      title: 'Lay Part on Build Plate',
      description: 'Drops a part flush onto the build plate (Y = 0), optionally rotating its flattest face downward for print adhesion.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID or name.'),
        settleFlat: z.boolean().optional().describe('If true, automatically orients the largest flat face onto the bed.'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'lay_on_ground', ...args });
      return formatToolResult(res);
    }
  );

  // 13. mirror_part
  server.registerTool(
    'mirror_part',
    {
      title: 'Mirror Part',
      description: 'Flips a part across the X, Y, or Z axis.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID or name.'),
        axis: AxisSchema.describe('Mirror axis (x, y, or z).'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'mirror_part', ...args });
      return formatToolResult(res);
    }
  );

  // 14. duplicate_part
  server.registerTool(
    'duplicate_part',
    {
      title: 'Duplicate Part',
      description: 'Creates a copy of an existing part with an optional XYZ offset in mm.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Source part ID or name.'),
        offsetX: CoordMmSchema.optional().describe('X offset in mm (default 15).'),
        offsetY: CoordMmSchema.optional().describe('Y offset in mm (default 0).'),
        offsetZ: CoordMmSchema.optional().describe('Z offset in mm (default 0).'),
        name: z.string().trim().min(1).max(80).optional().describe('Optional name for the copy.'),
      },
    },
    async (args) => {
      const res = await sendCommandToViewport({ type: 'duplicate_part', ...args });
      return formatToolResult(res);
    }
  );

  // 15. delete_part
  server.registerTool(
    'delete_part',
    {
      title: 'Delete Part',
      description: 'Removes a part from the Easy 3D scene by ID or name.',
      inputSchema: {
        partId: z.string().trim().min(1).max(120).describe('Target part ID or name to delete.'),
      },
    },
    async ({ partId }) => {
      const res = await sendCommandToViewport({ type: 'delete_part', partId });
      return formatToolResult(res);
    }
  );

  // 16. set_camera_view
  server.registerTool(
    'set_camera_view',
    {
      title: 'Set Viewport Camera View',
      description: 'Frames or moves the Easy 3D viewport camera to a standard angle.',
      inputSchema: {
        preset: z.enum(['iso', 'fit', 'top', 'front', 'back', 'left', 'right', 'bottom']),
      },
    },
    async ({ preset }) => {
      const res = await sendCommandToViewport({ type: 'set_camera_view', preset });
      return formatToolResult(res);
    }
  );

  return server;
}

// ============================================================================
// Express App, MCP Routes, Studio Bridge API & WebSocket Server
// ============================================================================
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // --------------------------------------------------------------------------
  // Official MCP Streamable HTTP Endpoint (/mcp) — Bearer Token Protected
  // --------------------------------------------------------------------------
  app.post('/api/mcp/enabled', (req, res) => {
    if (!isSameOrigin(req) || req.headers['x-requested-with'] !== 'Easy3D-Studio' || typeof req.body?.enabled !== 'boolean') {
      res.status(403).json({error:'Invalid request'}); return;
    }
    mcpEnabled = req.body.enabled;
    if (!mcpEnabled) {
      queuedHeadlessCommands.length = 0;
      latestSceneSummary = null;
      for (const ws of viewportClients) ws.close(1000, 'MCP disabled');
    }
    res.json({enabled:mcpEnabled});
  });
  app.use(['/mcp','/api/mcp/test-command','/api/mcp/token/rotate'], (_req, res, next) => {
    if (!mcpEnabled) { res.status(503).json({error:'MCP is disabled in Easy 3D settings.'}); return; }
    next();
  });

  app.post('/mcp', async (req, res) => {
    if (!verifyMcpBearerAuth(req)) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized: Provide a valid Authorization: Bearer <MCP_AUTH_TOKEN> header.',
        },
        id: null,
      });
      return;
    }

    const mcpServer = createEasy3DMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      transport.close().catch(() => {});
      mcpServer.close().catch(() => {});
    });

    try {
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal MCP server error',
          },
          id: null,
        });
      }
    }
  });

  app.get('/mcp', (req, res) => {
    if (!verifyMcpBearerAuth(req)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Easy 3D MCP runs in stateless Streamable HTTP mode. Send JSON-RPC POST requests to /mcp.',
      },
      id: null,
    });
  });

  app.delete('/mcp', (req, res) => {
    if (!verifyMcpBearerAuth(req)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.status(200).json({ ok: true });
  });

  // --------------------------------------------------------------------------
  // Studio Same-Origin API Routes (for Edit > Settings > MCP Agent Bridge)
  // --------------------------------------------------------------------------
  app.get('/api/mcp/status', (req, res) => {
    if (!isSameOrigin(req)) {
      res.status(403).json({ error: 'Cross-origin access denied.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    const baseUrl = resolvePublicBaseUrl(req);
    const payload: McpBridgeStatusResponse = {
      enabled: mcpEnabled,
      mcpEndpointUrl: `${baseUrl}/mcp`,
      authToken: activeAuthToken,
      tokenSource,
      viewportClientsConnected: viewportClients.size,
      tools: MCP_TOOL_CATALOG,
      lastAgentActivityAt,
    };
    res.json(payload);
  });

  app.post('/api/mcp/token/rotate', (req, res) => {
    if (!isSameOrigin(req) || req.headers['x-requested-with'] !== 'Easy3D-Studio') {
      res.status(403).json({ error: 'Invalid request origin or header.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    if (tokenSource !== 'ephemeral') {
      res.status(409).json({
        error: 'Token is locked by the MCP_AUTH_TOKEN environment variable. Update it in Secrets to rotate.',
      });
      return;
    }
    activeAuthToken = crypto.randomBytes(24).toString('hex');
    res.json({ ok: true, authToken: activeAuthToken });
  });

  app.post('/api/mcp/test-command', async (req, res) => {
    if (!isSameOrigin(req) || req.headers['x-requested-with'] !== 'Easy3D-Studio') {
      res.status(403).json({ error: 'Invalid request origin or header.' });
      return;
    }
    if (viewportClients.size === 0) {
      res.status(503).json({ error: 'Live viewport bridge is not connected yet. Please wait a second and retry.' });
      return;
    }

    try {
      // Real multi-step MCP build test: creates a 36x22x36mm mounting block and subtracts a 14mm center hole!
      const blockRes = await sendCommandToViewport({
        type: 'add_primitive',
        kind: 'cube',
        name: 'MCP Mount Block',
        widthMm: 36,
        heightMm: 22,
        depthMm: 36,
        x: 0,
        z: 0,
        color: '#3b82f6',
        dropToGround: true,
      });
      const baseId = (blockRes.data as { partId?: string } | undefined)?.partId;
      if (!blockRes.ok || !baseId) {
        res.status(500).json({ error: blockRes.message || 'Failed to create base block.' });
        return;
      }

      const cylRes = await sendCommandToViewport({
        type: 'add_primitive',
        kind: 'cylinder',
        name: 'MCP Center Bore',
        widthMm: 14,
        heightMm: 26,
        depthMm: 14,
        x: 0,
        y: 12,
        z: 0,
        dropToGround: false,
      });
      const cutterId = (cylRes.data as { partId?: string } | undefined)?.partId;
      if (!cylRes.ok || !cutterId) {
        res.status(500).json({ error: cylRes.message || 'Failed to create hole cutter.' });
        return;
      }

      const subRes = await sendCommandToViewport({
        type: 'subtract_parts',
        basePartId: baseId,
        cutterPartId: cutterId,
        keepCutter: false,
      });

      await sendCommandToViewport({ type: 'set_camera_view', preset: 'fit' });

      res.json({
        ok: subRes.ok,
        message: subRes.ok
          ? 'Live MCP bridge verified: created 36×22×36 mm Mount Block and carved a 14 mm center hole.'
          : subRes.message,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'MCP live bridge test failed.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // Support Guides & Documentation Downloads (/docs/*)
  // --------------------------------------------------------------------------
  app.get('/docs/:filename', (req, res, next) => {
    const safeName = path.basename(req.params.filename || '');
    if (!safeName || !/\.(md|docx|txt|pdf)$/i.test(safeName)) {
      next();
      return;
    }
    const candidates = [
      path.resolve(__dirname, 'public', 'docs', safeName),
      path.resolve(__dirname, 'dist', 'docs', safeName),
    ];
    const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (!found) {
      res.status(404).json({ error: 'Support guide not found.' });
      return;
    }
    if (safeName.endsWith('.docx')) {
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
    } else if (safeName.endsWith('.md')) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    }
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.sendFile(found);
  });

  // --------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Dist (Production)
  // --------------------------------------------------------------------------
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.env.EASY3D_WEB_ROOT || __dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  // --------------------------------------------------------------------------
  // HTTP Server + Same-Origin WebSocket Bridge (/ws/mcp-bridge)
  // --------------------------------------------------------------------------
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  httpServer.on('upgrade', (req, socket, head) => {
    const urlPath = (req.url || '').split('?')[0];
    if (!mcpEnabled || urlPath !== '/ws/mcp-bridge') {
      socket.destroy();
      return;
    }
    if (!isSameOrigin(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    viewportClients.add(ws);

    // Flush any queued headless commands once the live Easy 3D viewport connects
    if (queuedHeadlessCommands.length > 0 && ws.readyState === WebSocket.OPEN) {
      const batch = queuedHeadlessCommands.splice(0, queuedHeadlessCommands.length);
      for (const cmd of batch) {
        try {
          ws.send(JSON.stringify(cmd));
        } catch {
          // Ignore broken pipe; client reconnects automatically
        }
      }
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as
          | { kind: 'mcp:scene_sync'; scene?: McpSceneSummary }
          | McpCommandResponseMessage
          | { kind: 'ping' };

        if (msg.kind === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ kind: 'pong' }));
          }
          return;
        }

        if (msg.kind === 'mcp:scene_sync' && msg.scene) {
          latestSceneSummary = msg.scene;
          return;
        }

        if (msg.kind === 'mcp:result' && typeof msg.requestId === 'string') {
          if (msg.scene) {
            latestSceneSummary = msg.scene;
          }
          const pending = pendingCommands.get(msg.requestId);
          if (pending) {
            clearTimeout(pending.timer);
            pendingCommands.delete(msg.requestId);
            pending.resolve(msg);
          }
        }
      } catch {
        // Ignore malformed messages safely
      }
    });

    ws.on('close', () => {
      const session = modelingSessions.get(ws);
      if (session) clearTimeout(session);
      modelingSessions.delete(ws);
      viewportClients.delete(ws);
    });

    ws.on('error', () => {
      viewportClients.delete(ws);
    });
  });

  if (typeof process.send === 'function') {
    process.on('message', (msg: unknown) => {
      if (msg && typeof msg === 'object' && (msg as { type?: string; token?: unknown }).type === 'mcp:set-token') {
        const next = (msg as { token?: unknown }).token;
        if (typeof next === 'string' && /^[a-f0-9]{48}$/.test(next)) {
          activeAuthToken = next;
        }
      }
    });
  }

  httpServer.listen(PORT, '127.0.0.1', () => {
    const address = httpServer.address();
    if (process.env.EASY3D_DESKTOP === '1' && address && typeof address !== 'string') process.send?.({port: address.port});
    if (process.argv.includes('--review') && PORT === 31859) {
      void import('node:child_process').then(({execFile}) => execFile('rundll32.exe',['url.dll,FileProtocolHandler','http://127.0.0.1:31859/?review=plate']));
    }
    console.log(`Easy 3D Studio + MCP Server listening on http://127.0.0.1:${PORT} (MCP endpoint: /mcp)`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Easy 3D server:', err);
  process.exit(1);
});
