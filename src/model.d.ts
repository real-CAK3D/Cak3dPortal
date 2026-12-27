export interface Body { i: number; id: string; kind: 'core' | 'sun' | 'planet' | 'moon' | 'star'; name: string; parent: Body | null; children: Body[]; seed: number; count?: number; path?: string; r: number; R: number; color: string; orbit: number; phase: number; speed: number; tilt: number; lift: number; tiltX: number; tiltZ: number; moonTiltX: number; moonTiltZ: number; mtime: number; ring?: boolean; rings: number[]; degree?: number }
export interface Model { bodies: Body[]; core: Body; bodyLinks: Map<number, Body[]>; noteCount: number; linkCount: number }
export function buildModel(notes: { path: string; title: string; mtime: number; born: number }[], links: [number, number][], suns?: string): Model;
export function hash(t: string): number;
