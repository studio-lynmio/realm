import type { EntityKind } from "./types";

export interface JsonSchemaProperty {
  type: "integer" | "number" | "string" | "boolean" | "array";
  title?: string;
  description?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  enum?: readonly (string | number)[];
  items?: {
    type: "string";
  };
}

export interface CustomAttrsObjectSchema {
  type: "object";
  additionalProperties: false;
  properties: Record<string, JsonSchemaProperty>;
  required?: readonly string[];
}

export interface CustomAttrsSchemaRegistry {
  $schema: string;
  $defs: Record<string, CustomAttrsObjectSchema>;
}

const ASSET_MESH_SCHEMA: CustomAttrsObjectSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    poly_budget: {
      type: "integer",
      title: "面数预算 (Poly Budget)",
      minimum: 0,
    },
    lod_count: {
      type: "integer",
      title: "LOD 层级数",
      minimum: 1,
      maximum: 8,
    },
    rig_ready: {
      type: "boolean",
      title: "已就绪绑定 (Rig Ready)",
    },
    usd_prim_path: {
      type: "string",
      title: "USD Prim 路径",
    },
  },
};

const ASSET_LOOKDEV_TEXTURE_SCHEMA: CustomAttrsObjectSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    renderer: {
      type: "string",
      title: "渲染器",
      enum: ["karma", "cycles", "arnold", "unreal", "redshift"],
    },
    color_space: {
      type: "string",
      title: "色彩空间",
      enum: ["ACEScg", "sRGB", "Linear_Rec709", "Raw"],
    },
    udim_count: {
      type: "integer",
      title: "UDIM 数量",
      minimum: 1,
    },
    resolution: {
      type: "string",
      title: "贴图分辨率",
      enum: ["1K", "2K", "4K", "8K"],
    },
  },
};

const ASSET_TIMED_CACHE_SCHEMA: CustomAttrsObjectSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    fps: {
      type: "number",
      title: "帧率 (FPS)",
      exclusiveMinimum: 0,
    },
    frame_start: {
      type: "integer",
      title: "起始帧",
    },
    frame_end: {
      type: "integer",
      title: "结束帧",
    },
    cache_format: {
      type: "string",
      title: "缓存/输出格式",
      enum: ["usd", "abc", "vdb", "exr", "mov"],
    },
    aov_passes: {
      type: "array",
      title: "AOV 通道",
      items: { type: "string" },
    },
  },
};

const CONTEXT_PRODUCTION_SCHEMA: CustomAttrsObjectSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    aspect_ratio: {
      type: "string",
      title: "画幅比例",
    },
    deliverable_format: {
      type: "string",
      title: "交付规格",
    },
  },
};

export const CUSTOM_ATTRS_SCHEMA_REGISTRY: CustomAttrsSchemaRegistry = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $defs: {
    "asset:character": ASSET_MESH_SCHEMA,
    "asset:prop": ASSET_MESH_SCHEMA,
    "asset:environment": ASSET_MESH_SCHEMA,
    "asset:rig": {
      type: "object",
      additionalProperties: false,
      properties: {
        control_count: {
          type: "integer",
          title: "控制器数量",
          minimum: 0,
        },
        solver_type: {
          type: "string",
          title: "解算器类型",
          enum: ["fk_ik", "muscle", "facial_blendshape", "hybrid"],
        },
      },
    },
    "asset:lookdev": ASSET_LOOKDEV_TEXTURE_SCHEMA,
    "asset:texture": ASSET_LOOKDEV_TEXTURE_SCHEMA,
    "asset:groom": {
      type: "object",
      additionalProperties: false,
      properties: {
        strand_count: {
          type: "integer",
          title: "毛发发丝数",
          minimum: 0,
        },
        solver: {
          type: "string",
          title: "毛发解算器",
          enum: [
            "houdini_vellum",
            "xgen",
            "yeti",
            "blender_hair",
            "unreal_groom",
          ],
        },
      },
    },
    "asset:animation_clip": ASSET_TIMED_CACHE_SCHEMA,
    "asset:fx_cache": ASSET_TIMED_CACHE_SCHEMA,
    "asset:render_output": ASSET_TIMED_CACHE_SCHEMA,
    "asset:camera_rig": {
      type: "object",
      additionalProperties: false,
      properties: {
        focal_length_mm: {
          type: "number",
          title: "虚拟焦距 (mm)",
          exclusiveMinimum: 0,
        },
        sensor_width_mm: {
          type: "number",
          title: "虚拟底片宽度 (mm)",
          exclusiveMinimum: 0,
        },
        f_stop: {
          type: "number",
          title: "虚拟光圈 (F-Stop)",
          exclusiveMinimum: 0,
        },
      },
    },
    "asset:audio_stem": {
      type: "object",
      additionalProperties: false,
      properties: {
        sample_rate: {
          type: "integer",
          title: "采样率 (Hz)",
          enum: [44100, 48000, 96000],
        },
        channels: {
          type: "integer",
          title: "声道数",
          minimum: 1,
          maximum: 16,
        },
        lufs: {
          type: "number",
          title: "响度 (LUFS)",
        },
      },
    },
    "asset:distribution_package": {
      type: "object",
      additionalProperties: false,
      properties: {
        release_version: {
          type: "string",
          title: "发布版本号",
        },
        checksum_verified: {
          type: "boolean",
          title: "校验和已核验",
        },
      },
    },
    "context:virtual_stage": {
      type: "object",
      additionalProperties: false,
      properties: {
        engine_version: {
          type: "string",
          title: "实时引擎版本",
        },
        led_wall_resolution: {
          type: "string",
          title: "LED Volume 分辨率",
        },
        color_pipeline: {
          type: "string",
          title: "色彩管线",
          enum: ["ACES_1_3", "OCIO_v2", "sRGB"],
        },
      },
    },
    "context:project": CONTEXT_PRODUCTION_SCHEMA,
    "context:episode": CONTEXT_PRODUCTION_SCHEMA,
    "context:sequence": CONTEXT_PRODUCTION_SCHEMA,
    "context:shot": CONTEXT_PRODUCTION_SCHEMA,
    "document:*": {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    "task:*": {
      type: "object",
      additionalProperties: false,
      properties: {
        pipeline_step: {
          type: "string",
          title: "管线环节",
        },
        review_notes: {
          type: "string",
          title: "审核备注",
        },
        requires_td_signoff: {
          type: "boolean",
          title: "需 TD 签字",
        },
      },
    },
    "participant:*": {
      type: "object",
      additionalProperties: false,
      properties: {
        primary_dcc: {
          type: "string",
          title: "主力 DCC 工具",
        },
        workstation_profile: {
          type: "string",
          title: "工作站配置",
        },
      },
    },
    "distribution_channel:*": {
      type: "object",
      additionalProperties: false,
      properties: {
        release_cadence: {
          type: "string",
          title: "发布节奏",
          enum: ["continuous", "milestone", "manual"],
        },
        is_public_listing: {
          type: "boolean",
          title: "公开上架",
        },
        legacy_notion_id: {
          type: "string",
          title: "Notion 来源 ID",
        },
      },
    },
  },
};

export function resolveCustomAttrsSchema(
  entityKind: EntityKind,
  subtype: string,
): CustomAttrsObjectSchema | null {
  const exactKey = `${entityKind}:${subtype}`;
  const exact = CUSTOM_ATTRS_SCHEMA_REGISTRY.$defs[exactKey];
  if (exact) {
    return exact;
  }
  const wildcard = CUSTOM_ATTRS_SCHEMA_REGISTRY.$defs[`${entityKind}:*`];
  return wildcard ?? null;
}

export interface CustomAttrValidationError {
  field: string;
  message: string;
}

export function validateCustomAttrs(
  entityKind: EntityKind,
  subtype: string,
  values: Record<string, unknown>,
): CustomAttrValidationError[] {
  const schema = resolveCustomAttrsSchema(entityKind, subtype);
  if (!schema) {
    return [];
  }

  const errors: CustomAttrValidationError[] = [];

  if (schema.additionalProperties === false) {
    for (const key of Object.keys(values)) {
      // "attachments" is a system-reserved attribute allowed across all entities
      if (key === "attachments") {
        continue;
      }
      if (!(key in schema.properties)) {
        errors.push({
          field: key,
          message: `不支持扩展属性 "${key}"`,
        });
      }
    }
  }

  for (const [key, prop] of Object.entries(schema.properties)) {
    const val = values[key];
    if (val === undefined || val === null || val === "") {
      if (schema.required?.includes(key)) {
        errors.push({ field: key, message: `${prop.title ?? key} 为必填项` });
      }
      continue;
    }

    if (prop.type === "integer" || prop.type === "number") {
      if (typeof val !== "number" || Number.isNaN(val)) {
        errors.push({ field: key, message: `${prop.title ?? key} 必须为数字` });
        continue;
      }
      if (prop.type === "integer" && !Number.isInteger(val)) {
        errors.push({ field: key, message: `${prop.title ?? key} 必须为整数` });
      }
      if (prop.minimum !== undefined && val < prop.minimum) {
        errors.push({
          field: key,
          message: `${prop.title ?? key} 不能小于 ${prop.minimum}`,
        });
      }
      if (prop.maximum !== undefined && val > prop.maximum) {
        errors.push({
          field: key,
          message: `${prop.title ?? key} 不能大于 ${prop.maximum}`,
        });
      }
      if (prop.exclusiveMinimum !== undefined && val <= prop.exclusiveMinimum) {
        errors.push({
          field: key,
          message: `${prop.title ?? key} 必须大于 ${prop.exclusiveMinimum}`,
        });
      }
    } else if (prop.type === "boolean") {
      if (typeof val !== "boolean") {
        errors.push({
          field: key,
          message: `${prop.title ?? key} 必须为布尔值`,
        });
      }
    } else if (prop.type === "string") {
      if (typeof val !== "string") {
        errors.push({ field: key, message: `${prop.title ?? key} 必须为文本` });
      }
    } else if (prop.type === "array") {
      if (
        !Array.isArray(val) ||
        !val.every((item) => typeof item === "string")
      ) {
        errors.push({
          field: key,
          message: `${prop.title ?? key} 必须为字符串数组`,
        });
      }
    }

    if (prop.enum && !prop.enum.includes(val as string | number)) {
      errors.push({
        field: key,
        message: `${prop.title ?? key} 必须为以下值之一: ${prop.enum.join(", ")}`,
      });
    }
  }

  return errors;
}
