import type {
  CameraPreset,
  DetailOp,
  MaterialPreset,
  PrimitiveKind,
  Units,
} from './model.ts';
import type { EmbossFace } from '../engine/geometryKernel.ts';
import type { StampShapeKind } from '../engine/vectorFont.ts';

export interface McpPartSummary {
  id: string;
  name: string;
  sourceKind: string;
  visible: boolean;
  locked: boolean;
  color: string;
  materialPreset: MaterialPreset;
  /** World bounding box dimensions in mm: [widthX, heightY, depthZ] */
  dimensionsMm: [number, number, number];
  /** World center position in mm: [x, y, z] (Y=0 is the build plate surface) */
  positionMm: [number, number, number];
  /** Rotation in degrees: [rotX, rotY, rotZ] */
  rotationDeg: [number, number, number];
  /** Bounding box min/max in mm */
  boundsMm: {
    min: [number, number, number];
    max: [number, number, number];
  };
}

export interface McpSceneSummary {
  projectName: string;
  units: Units;
  useBuildVolume: boolean;
  buildPlateMm: {
    name: string;
    widthMm: number;
    depthMm: number;
    heightMm: number;
  };
  partCount: number;
  selectedIds: string[];
  parts: McpPartSummary[];
  updatedAt: number;
}

export type McpCommandPayload =
  | {
      type: 'clear_scene';
      projectName?: string;
    }
  | {
      type: 'add_primitive';
      kind: PrimitiveKind;
      name?: string;
      widthMm?: number;
      heightMm?: number;
      depthMm?: number;
      x?: number;
      y?: number;
      z?: number;
      color?: string;
      materialPreset?: MaterialPreset;
      dropToGround?: boolean;
    }
  | {
      type: 'transform_part';
      partId: string;
      x?: number;
      y?: number;
      z?: number;
      rotXDeg?: number;
      rotYDeg?: number;
      rotZDeg?: number;
      widthMm?: number;
      heightMm?: number;
      depthMm?: number;
      color?: string;
      name?: string;
      visible?: boolean;
    }
  | {
      type: 'subtract_parts';
      basePartId: string;
      cutterPartId: string;
      keepCutter?: boolean;
    }
  | {
      type: 'combine_parts';
      partIds: string[];
    }
  | {
      type: 'intersect_parts';
      basePartId: string;
      otherPartId: string;
    }
  | {
      type: 'split_part';
      partId: string;
      axis: 'x' | 'y' | 'z';
      offsetMm?: number;
      keep?: 'both' | 'positive' | 'negative';
      separationMm?: number;
    }
  | {
      type: 'hollow_part';
      partId: string;
      wallThicknessMm?: number;
      addDrainHoles?: boolean;
      drainHoleDiameterMm?: number;
      drainHoleCount?: 1 | 2;
    }
  | {
      type: 'add_emboss_or_text';
      mode: 'emboss' | 'deboss' | 'standalone';
      kind?: 'text' | 'stamp';
      text?: string;
      stampShape?: StampShapeKind;
      targetPartId?: string;
      face?: EmbossFace;
      sizeMm?: number;
      depthMm?: number;
      bevelMm?: number;
    }
  | {
      type: 'apply_detail';
      partId: string;
      operation: DetailOp;
      strength?: number;
    }
  | {
      type: 'lay_on_ground';
      partId: string;
      settleFlat?: boolean;
    }
  | {
      type: 'mirror_part';
      partId: string;
      axis: 'x' | 'y' | 'z';
    }
  | {
      type: 'duplicate_part';
      partId: string;
      offsetX?: number;
      offsetY?: number;
      offsetZ?: number;
      name?: string;
    }
  | {
      type: 'delete_part';
      partId: string;
    }
  | {
      type: 'set_camera_view';
      preset: CameraPreset;
    };

export interface McpCommandRequestMessage {
  kind: 'mcp:command';
  requestId: string;
  payload: McpCommandPayload;
}

export interface McpCommandResponseMessage {
  kind: 'mcp:result';
  requestId: string;
  ok: boolean;
  message: string;
  data?: unknown;
  scene?: McpSceneSummary;
}

export interface McpSceneSyncMessage {
  kind: 'mcp:scene_sync';
  scene: McpSceneSummary;
}

export interface McpBridgeStatusResponse {
  enabled: boolean;
  mcpEndpointUrl: string;
  authToken: string;
  tokenSource: 'env' | 'ephemeral' | 'desktop' | 'session';
  viewportClientsConnected: number;
  tools: Array<{ name: string; description: string }>;
  lastAgentActivityAt: number | null;
}
