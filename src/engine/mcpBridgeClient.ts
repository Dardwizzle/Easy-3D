import * as THREE from 'three';
import type {
  BuildPlateConfig,
  CameraPreset,
  ScenePart,
  Units,
} from '../types/model';
import type {
  McpCommandPayload,
  McpPartSummary,
  McpSceneSummary,
} from '../types/mcp';
import {
  applyDetailOperation,
  applyEmbossOperation,
  createPrimitivePart,
  dropPartToGround,
  generateId,
  getPartWorldBoundingBox,
  getPartWorldDimensions,
  hollowPartForPrinting,
  mirrorPartGeometry,
  performBooleanOperation,
  settlePartFlatOnBed,
  splitPartByPlane,
} from './geometryKernel';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function summarizePartForMcp(part: ScenePart): McpPartSummary {
  const box = getPartWorldBoundingBox(part);
  const dims = getPartWorldDimensions(part);
  return {
    id: part.id,
    name: part.name,
    sourceKind: part.sourceKind,
    visible: part.visible,
    locked: part.locked,
    color: part.color,
    materialPreset: part.materialPreset,
    dimensionsMm: [round2(dims[0]), round2(dims[1]), round2(dims[2])],
    positionMm: [round2(part.position[0]), round2(part.position[1]), round2(part.position[2])],
    rotationDeg: [
      round2(THREE.MathUtils.radToDeg(part.rotation[0])),
      round2(THREE.MathUtils.radToDeg(part.rotation[1])),
      round2(THREE.MathUtils.radToDeg(part.rotation[2])),
    ],
    boundsMm: {
      min: [round2(box.min.x), round2(box.min.y), round2(box.min.z)],
      max: [round2(box.max.x), round2(box.max.y), round2(box.max.z)],
    },
  };
}

export function buildMcpSceneSummary(args: {
  projectName: string;
  units: Units;
  buildPlate: BuildPlateConfig;
  parts: ScenePart[];
  selectedIds: string[];
}): McpSceneSummary {
  return {
    projectName: args.projectName,
    units: args.units,
    useBuildVolume: args.buildPlate.useBuildVolume,
    buildPlateMm: {
      name: args.buildPlate.name,
      widthMm: args.buildPlate.widthMm,
      depthMm: args.buildPlate.depthMm,
      heightMm: args.buildPlate.heightMm,
    },
    partCount: args.parts.length,
    selectedIds: [...args.selectedIds],
    parts: args.parts.map(summarizePartForMcp),
    updatedAt: Date.now(),
  };
}

function findPartByIdOrName(parts: ScenePart[], idOrName: string): ScenePart | undefined {
  const byId = parts.find((p) => p.id === idOrName);
  if (byId) return byId;
  const lower = idOrName.trim().toLowerCase();
  return parts.find((p) => p.name.trim().toLowerCase() === lower);
}

export interface McpExecutionResult {
  ok: boolean;
  message: string;
  data?: unknown;
  nextParts?: ScenePart[];
  nextSelectedIds?: string[];
  nextProjectName?: string;
  cameraPreset?: CameraPreset;
  mutatedScene: boolean;
}

export function executeMcpCommand(
  payload: McpCommandPayload,
  currentParts: ScenePart[]
): McpExecutionResult {
  switch (payload.type) {
    case 'clear_scene': {
      return {
        ok: true,
        message: payload.projectName
          ? `Cleared scene and started "${payload.projectName}".`
          : 'Cleared all parts from the build plate.',
        data: { clearedCount: currentParts.length },
        nextParts: [],
        nextSelectedIds: [],
        nextProjectName: payload.projectName || undefined,
        mutatedScene: true,
      };
    }

    case 'add_primitive': {
      let part = createPrimitivePart(payload.kind, currentParts.length, [
        payload.x ?? 0,
        payload.y ?? 0,
        payload.z ?? 0,
      ]);

      if (payload.name) {
        part = { ...part, name: payload.name };
      }
      if (payload.color) {
        part = { ...part, color: payload.color };
      }
      if (payload.materialPreset) {
        part = { ...part, materialPreset: payload.materialPreset };
      }

      // Scale to requested exact mm dimensions if provided
      if (
        payload.widthMm !== undefined ||
        payload.heightMm !== undefined ||
        payload.depthMm !== undefined
      ) {
        const curDims = getPartWorldDimensions(part);
        const sx =
          payload.widthMm !== undefined && curDims[0] > 0.001
            ? payload.widthMm / curDims[0]
            : 1;
        const sy =
          payload.heightMm !== undefined && curDims[1] > 0.001
            ? payload.heightMm / curDims[1]
            : 1;
        const sz =
          payload.depthMm !== undefined && curDims[2] > 0.001
            ? payload.depthMm / curDims[2]
            : 1;
        part = {
          ...part,
          scale: [part.scale[0] * sx, part.scale[1] * sy, part.scale[2] * sz],
        };
      }

      const shouldDrop =
        payload.dropToGround !== undefined ? payload.dropToGround : payload.y === undefined;
      if (shouldDrop) {
        part = dropPartToGround(part);
        part = {
          ...part,
          position: [payload.x ?? part.position[0], part.position[1], payload.z ?? part.position[2]],
        };
      } else {
        part = {
          ...part,
          position: [
            payload.x ?? part.position[0],
            payload.y ?? part.position[1],
            payload.z ?? part.position[2],
          ],
        };
      }

      const summary = summarizePartForMcp(part);
      return {
        ok: true,
        message: `Added ${part.name} (${summary.dimensionsMm.join(' × ')} mm).`,
        data: { partId: part.id, part: summary },
        nextParts: [...currentParts, part],
        nextSelectedIds: [part.id],
        mutatedScene: true,
      };
    }

    case 'transform_part': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return {
          ok: false,
          message: `Part "${payload.partId}" not found.`,
          mutatedScene: false,
        };
      }

      let updated: ScenePart = {
        ...target,
        position: [
          payload.x ?? target.position[0],
          payload.y ?? target.position[1],
          payload.z ?? target.position[2],
        ],
        rotation: [
          payload.rotXDeg !== undefined ? THREE.MathUtils.degToRad(payload.rotXDeg) : target.rotation[0],
          payload.rotYDeg !== undefined ? THREE.MathUtils.degToRad(payload.rotYDeg) : target.rotation[1],
          payload.rotZDeg !== undefined ? THREE.MathUtils.degToRad(payload.rotZDeg) : target.rotation[2],
        ],
        color: payload.color ?? target.color,
        name: payload.name ?? target.name,
        visible: payload.visible ?? target.visible,
      };

      if (
        payload.widthMm !== undefined ||
        payload.heightMm !== undefined ||
        payload.depthMm !== undefined
      ) {
        const curDims = getPartWorldDimensions(updated);
        const sx =
          payload.widthMm !== undefined && curDims[0] > 0.001
            ? payload.widthMm / curDims[0]
            : 1;
        const sy =
          payload.heightMm !== undefined && curDims[1] > 0.001
            ? payload.heightMm / curDims[1]
            : 1;
        const sz =
          payload.depthMm !== undefined && curDims[2] > 0.001
            ? payload.depthMm / curDims[2]
            : 1;
        updated = {
          ...updated,
          scale: [updated.scale[0] * sx, updated.scale[1] * sy, updated.scale[2] * sz],
        };
      }

      const summary = summarizePartForMcp(updated);
      return {
        ok: true,
        message: `Updated "${updated.name}".`,
        data: { partId: updated.id, part: summary },
        nextParts: currentParts.map((p) => (p.id === target.id ? updated : p)),
        nextSelectedIds: [updated.id],
        mutatedScene: true,
      };
    }

    case 'subtract_parts': {
      const base = findPartByIdOrName(currentParts, payload.basePartId);
      const cutter = findPartByIdOrName(currentParts, payload.cutterPartId);
      if (!base || !cutter) {
        return {
          ok: false,
          message: `Could not find base ("${payload.basePartId}") or cutter ("${payload.cutterPartId}").`,
          mutatedScene: false,
        };
      }
      if (base.id === cutter.id) {
        return { ok: false, message: 'Base and cutter must be two different parts.', mutatedScene: false };
      }
      const carved = performBooleanOperation([base, cutter], 'subtract');
      const removeIds = new Set<string>([base.id]);
      if (!payload.keepCutter) removeIds.add(cutter.id);
      const nextParts = [...currentParts.filter((p) => !removeIds.has(p.id)), carved];
      const summary = summarizePartForMcp(carved);
      return {
        ok: true,
        message: `Subtracted "${cutter.name}" from "${base.name}".`,
        data: { partId: carved.id, part: summary },
        nextParts,
        nextSelectedIds: [carved.id],
        mutatedScene: true,
      };
    }

    case 'combine_parts': {
      const resolved = payload.partIds
        .map((id) => findPartByIdOrName(currentParts, id))
        .filter((p): p is ScenePart => Boolean(p));
      const uniqueParts = Array.from(new Map(resolved.map((p) => [p.id, p])).values());
      if (uniqueParts.length < 2) {
        return {
          ok: false,
          message: 'Need at least 2 valid parts to combine.',
          mutatedScene: false,
        };
      }
      const combined = performBooleanOperation(uniqueParts, 'union');
      const removeIds = new Set(uniqueParts.map((p) => p.id));
      const nextParts = [...currentParts.filter((p) => !removeIds.has(p.id)), combined];
      const summary = summarizePartForMcp(combined);
      return {
        ok: true,
        message: `Combined ${uniqueParts.length} parts into "${combined.name}".`,
        data: { partId: combined.id, part: summary },
        nextParts,
        nextSelectedIds: [combined.id],
        mutatedScene: true,
      };
    }

    case 'intersect_parts': {
      const base = findPartByIdOrName(currentParts, payload.basePartId);
      const other = findPartByIdOrName(currentParts, payload.otherPartId);
      if (!base || !other || base.id === other.id) {
        return {
          ok: false,
          message: 'Could not find two distinct parts to intersect.',
          mutatedScene: false,
        };
      }
      const result = performBooleanOperation([base, other], 'intersect');
      const removeIds = new Set([base.id, other.id]);
      const nextParts = [...currentParts.filter((p) => !removeIds.has(p.id)), result];
      const summary = summarizePartForMcp(result);
      return {
        ok: true,
        message: `Intersected "${base.name}" and "${other.name}".`,
        data: { partId: result.id, part: summary },
        nextParts,
        nextSelectedIds: [result.id],
        mutatedScene: true,
      };
    }

    case 'split_part': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const mappedKeep: 'both' | 'top' | 'bottom' =
        payload.keep === 'positive'
          ? 'top'
          : payload.keep === 'negative'
          ? 'bottom'
          : 'both';
      const pieces = splitPartByPlane(target, {
        axis: payload.axis,
        offsetMm: payload.offsetMm ?? 0,
        pitchDeg: 0,
        rollDeg: 0,
        keep: mappedKeep,
        separationMm: payload.separationMm ?? 4,
      });
      const nextParts = [...currentParts.filter((p) => p.id !== target.id), ...pieces];
      return {
        ok: true,
        message: `Split "${target.name}" into ${pieces.length} piece${pieces.length > 1 ? 's' : ''}.`,
        data: { partIds: pieces.map((p) => p.id), parts: pieces.map(summarizePartForMcp) },
        nextParts,
        nextSelectedIds: pieces.map((p) => p.id),
        mutatedScene: true,
      };
    }

    case 'hollow_part': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const hollowed = hollowPartForPrinting(target, {
        wallThicknessMm: payload.wallThicknessMm ?? 2.4,
        addDrainHoles: payload.addDrainHoles ?? true,
        drainHoleDiameterMm: payload.drainHoleDiameterMm ?? 4.5,
        drainHoleCount: payload.drainHoleCount ?? 2,
      });
      const nextParts = currentParts.map((p) => (p.id === target.id ? hollowed : p));
      return {
        ok: true,
        message: `Hollowed "${target.name}" with ${(payload.wallThicknessMm ?? 2.4).toFixed(1)} mm walls.`,
        data: { partId: hollowed.id, part: summarizePartForMcp(hollowed) },
        nextParts,
        nextSelectedIds: [hollowed.id],
        mutatedScene: true,
      };
    }

    case 'add_emboss_or_text': {
      const target = payload.targetPartId
        ? findPartByIdOrName(currentParts, payload.targetPartId) ?? null
        : null;
      if (payload.mode !== 'standalone' && !target) {
        return {
          ok: false,
          message: 'Specify targetPartId when using emboss or deboss mode.',
          mutatedScene: false,
        };
      }
      const created = applyEmbossOperation({
        mode: payload.mode,
        kind: payload.kind ?? 'text',
        text: payload.text || 'EASY 3D',
        stampShape: payload.stampShape ?? 'star',
        face: payload.face ?? 'top',
        sizeMm: payload.sizeMm ?? 10,
        depthMm: payload.depthMm ?? 2.2,
        bevelMm: payload.bevelMm ?? 0.3,
        targetPart: target,
        existingCount: currentParts.length,
      });
      const nextParts =
        payload.mode === 'standalone' || !target
          ? [...currentParts, created]
          : currentParts.map((p) => (p.id === target.id ? created : p));
      return {
        ok: true,
        message: `Applied ${payload.mode} "${payload.text || payload.stampShape || '3D Text'}".`,
        data: { partId: created.id, part: summarizePartForMcp(created) },
        nextParts,
        nextSelectedIds: [created.id],
        mutatedScene: true,
      };
    }

    case 'apply_detail': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const updated = applyDetailOperation(
        target,
        payload.operation,
        payload.strength ?? (payload.operation === 'simplify' ? 0.35 : 2.0)
      );
      const nextParts = currentParts.map((p) => (p.id === target.id ? updated : p));
      return {
        ok: true,
        message: `Applied ${payload.operation} to "${target.name}".`,
        data: { partId: updated.id, part: summarizePartForMcp(updated) },
        nextParts,
        nextSelectedIds: [updated.id],
        mutatedScene: true,
      };
    }

    case 'lay_on_ground': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const updated = payload.settleFlat ? settlePartFlatOnBed(target) : dropPartToGround(target);
      const nextParts = currentParts.map((p) => (p.id === target.id ? updated : p));
      return {
        ok: true,
        message: payload.settleFlat
          ? `Settled "${target.name}" flat on the build plate.`
          : `Dropped "${target.name}" onto the build plate (Y = 0).`,
        data: { partId: updated.id, part: summarizePartForMcp(updated) },
        nextParts,
        nextSelectedIds: [updated.id],
        mutatedScene: true,
      };
    }

    case 'mirror_part': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const mirrored = mirrorPartGeometry(target, payload.axis);
      const nextParts = currentParts.map((p) => (p.id === target.id ? mirrored : p));
      return {
        ok: true,
        message: `Mirrored "${target.name}" across ${payload.axis.toUpperCase()}.`,
        data: { partId: mirrored.id, part: summarizePartForMcp(mirrored) },
        nextParts,
        nextSelectedIds: [mirrored.id],
        mutatedScene: true,
      };
    }

    case 'duplicate_part': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const copy: ScenePart = {
        ...target,
        id: generateId('mcpdup'),
        name: payload.name || `${target.name} Copy`,
        groupId: null,
        position: [
          target.position[0] + (payload.offsetX ?? 15),
          target.position[1] + (payload.offsetY ?? 0),
          target.position[2] + (payload.offsetZ ?? 0),
        ],
        rotation: [...target.rotation],
        scale: [...target.scale],
      };
      return {
        ok: true,
        message: `Duplicated "${target.name}" as "${copy.name}".`,
        data: { partId: copy.id, part: summarizePartForMcp(copy) },
        nextParts: [...currentParts, copy],
        nextSelectedIds: [copy.id],
        mutatedScene: true,
      };
    }

    case 'delete_part': {
      const target = findPartByIdOrName(currentParts, payload.partId);
      if (!target) {
        return { ok: false, message: `Part "${payload.partId}" not found.`, mutatedScene: false };
      }
      const nextParts = currentParts.filter((p) => p.id !== target.id);
      return {
        ok: true,
        message: `Deleted "${target.name}".`,
        data: { deletedId: target.id },
        nextParts,
        nextSelectedIds: [],
        mutatedScene: true,
      };
    }

    case 'set_camera_view': {
      return {
        ok: true,
        message: `Moved viewport camera to "${payload.preset}" view.`,
        data: { preset: payload.preset },
        cameraPreset: payload.preset,
        mutatedScene: false,
      };
    }
  }
}
