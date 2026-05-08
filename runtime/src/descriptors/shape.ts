export type ShapeId = string;

export interface MemberTraits {
  required?: boolean;
  length?: { min?: number; max?: number };
  range?: { min?: number; max?: number };
  pattern?: string;
  idempotencyToken?: boolean;
  httpLabel?: boolean;
  httpQuery?: string;
  httpHeader?: string;
  httpPayload?: boolean;
  httpResponseCode?: boolean;
  resourceIdentifier?: string;
  defaultValue?: unknown;
}

export interface MemberDescriptor {
  target: ShapeId;
  traits: MemberTraits;
}

export type StructureDescriptor = {
  kind: 'structure';
  members: Record<string, MemberDescriptor>;
  errorTrait?: { type: 'client' | 'server'; httpCode?: number };
};

export type UnionDescriptor = {
  kind: 'union';
  members: Record<string, MemberDescriptor>;
};

export type EnumDescriptor = {
  kind: 'enum';
  members: string[];
};

export type ListDescriptor = {
  kind: 'list';
  member: MemberDescriptor;
  traits?: { length?: { min?: number; max?: number } };
};

export type MapDescriptor = {
  kind: 'map';
  key: MemberDescriptor;
  value: MemberDescriptor;
  traits?: { length?: { min?: number; max?: number } };
};

export type SimpleDescriptor = {
  kind: 'string' | 'integer' | 'long' | 'float' | 'double' | 'boolean' | 'timestamp' | 'blob' | 'document';
};

export type ShapeDescriptor =
  | StructureDescriptor
  | UnionDescriptor
  | EnumDescriptor
  | ListDescriptor
  | MapDescriptor
  | SimpleDescriptor;

export type ShapeTable = Record<ShapeId, ShapeDescriptor>;
