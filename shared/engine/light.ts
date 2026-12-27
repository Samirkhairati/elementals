// Light (docs/lighting.md): a component of any Node. The sun (it lights the whole map, so where its node stands does not matter), or a
// lamp: a point that shines all around, or a cone. Lamps throw shadows of every Shadow Body, away from where they stand. Pure: the
// numbers only; `shared/light` works out what they do and draws it, in the game and in the editor.

import type { LightProps } from './types.ts';

export const LIGHT_RADIUS_MAX = 2048;
export const LIGHT_HEIGHT_PX_MAX = 1024;
export const LIGHT_OFFSET_MAX = 2048;
export const RAY_COUNT_MAX = 100;
export const RAY_THICKNESS_MAX = 4;
/** Lower than this there would be no air for the rays to show in, or for anything to cut them off. */
export const RAY_HEIGHT_MIN = 60;
export const RAY_HEIGHT_MAX = 1200;
export const CLOUD_SIZE_MAX = 2000;

export const DEFAULT_LIGHT: LightProps = {
  type: 'point',
  // lamps
  color: '#ffc877',
  strength: 1,
  radius: 160,
  height: 48,
  offsetX: 0,
  offsetY: 0,
  direction: 90,
  spread: 60,
  shadows: true,
  byHeight: false,
  halo: 0.35,
  flicker: 0,
  flickerSpeed: 1,
  when: 'always',
  // the sun
  shines: true,
  clock: true,
  hour: 9,
  maxLength: 1.4,
  tilt: 0.4,
  characters: true,
  sunColor: '#ffe9b0',
  level: 1,
  dayColor: '#ffffff',
  nightLevel: 0.5,
  nightColor: '#8fa6e8',
  lowGlow: 0.4,
  lowHeight: 48,
  // both
  darkness: 0.5,
  shadowOver: 0.4,
  softness: 1,
  backlight: 0.5,
  rim: 0.4,
  rimWidth: 2,
  rimBloom: 0.5,
  // god rays
  rays: false,
  rayCount: 14,
  rayThickness: 0.6,
  raySoftness: 0.7,
  rayHeight: 320,
  rayIntensity: 1,
  rayBreaks: 0.5,
  rayPools: 0.5,
  rayGlow: 0.3,
  rayFollow: true,
  raySlant: 0.6,
  rayAnimate: true,
  raySpeed: 1,
  // the sky and the air
  clouds: 0,
  cloudDark: 0.8,
  cloudSun: 0.4,
  cloudSize: 420,
  cloudSoftness: 0.4,
  cloudSpeed: 1,
  cloudDirection: 20,
  mist: 0,
  mistHeight: 40,
  mistSpeed: 1,
  dust: 0,
  dustSize: 1,
  dustSpeed: 1,
};

/** The fields the kinds of light have, in the sections the editor shows them in. */
export const LIGHT_SECTIONS: readonly { id: string; label: string; types: readonly LightProps['type'][]; keys: readonly (keyof LightProps)[] }[] = [
  { id: 'sun', label: 'Sun', types: ['sun'], keys: ['shines', 'clock', 'hour', 'maxLength', 'tilt', 'sunColor'] },
  { id: 'lamp', label: 'Lamp', types: ['point', 'cone'], keys: ['color', 'strength', 'radius', 'height', 'direction', 'spread', 'halo', 'when'] },
  { id: 'shadows', label: 'Shadows', types: ['point', 'cone'], keys: ['shadows', 'darkness', 'shadowOver', 'softness', 'byHeight', 'maxLength'] },
  { id: 'shadows', label: 'Shadows', types: ['sun'], keys: ['darkness', 'softness', 'characters'] },
  { id: 'edges', label: 'Edges', types: ['sun', 'point', 'cone'], keys: ['rim', 'rimWidth', 'rimBloom', 'backlight'] },
  { id: 'level', label: 'Light level', types: ['sun'], keys: ['level', 'dayColor', 'nightLevel', 'nightColor', 'lowGlow', 'lowHeight'] },
  {
    id: 'rays',
    label: 'God rays',
    types: ['sun'],
    keys: ['rays', 'rayFollow', 'raySlant', 'rayCount', 'rayThickness', 'raySoftness', 'rayIntensity', 'rayHeight', 'rayBreaks', 'rayPools', 'rayGlow', 'rayAnimate', 'raySpeed'],
  },
  { id: 'clouds', label: 'Clouds', types: ['sun'], keys: ['clouds', 'cloudDark', 'cloudSun', 'cloudSize', 'cloudSoftness', 'cloudSpeed', 'cloudDirection'] },
  { id: 'air', label: 'Mist and dust', types: ['sun'], keys: ['mist', 'mistHeight', 'mistSpeed', 'dust', 'dustSize', 'dustSpeed'] },
  { id: 'flicker', label: 'Flicker', types: ['point', 'cone'], keys: ['flicker', 'flickerSpeed'] },
  { id: 'place', label: 'Place', types: ['point', 'cone'], keys: ['offsetX', 'offsetY'] },
];

/** Fields that only say something while another one is above 0. */
const NEEDS: Partial<Record<keyof LightProps, keyof LightProps>> = {
  flickerSpeed: 'flicker',
  rimWidth: 'rim',
  rimBloom: 'rim',
  cloudDark: 'clouds',
  cloudSun: 'clouds',
  cloudSize: 'clouds',
  cloudSoftness: 'clouds',
  cloudSpeed: 'clouds',
  cloudDirection: 'clouds',
  mistHeight: 'mist',
  mistSpeed: 'mist',
  dustSize: 'dust',
  dustSpeed: 'dust',
};
/** What a sun that does not shine still says. */
const INDOORS: ReadonlySet<keyof LightProps> = new Set(['shines', 'level', 'dayColor', 'sunColor', 'mist', 'mistHeight', 'mistSpeed', 'dust', 'dustSize', 'dustSpeed']);

/** Whether a field says something with these values (the rest is hidden in the editor). */
export function lightFieldShown(key: keyof LightProps, p: LightProps): boolean {
  const needs = NEEDS[key];
  if (needs && !(Number(p[needs]) > 0)) return false;
  if (p.type !== 'sun') {
    if (key === 'direction' || key === 'spread') return p.type === 'cone';
    if (key === 'darkness' || key === 'shadowOver' || key === 'softness' || key === 'byHeight') return p.shadows;
    return key !== 'maxLength' || (p.shadows && !p.byHeight);
  }
  if (!p.shines) return INDOORS.has(key);
  if (key === 'hour') return !p.clock;
  if (key.startsWith('ray') && key !== 'rays') return p.rays && (key !== 'raySlant' || !p.rayFollow) && (key !== 'raySpeed' || p.rayAnimate);
  return true;
}

/** A Node with a Light ready made, as Add Child Node offers it. */
export interface LightNode {
  id: string;
  label: string;
  icon: string;
  help: string;
  props: Partial<LightProps>;
}

export const LIGHT_NODES: readonly LightNode[] = [
  { id: 'sun', label: 'Sun', icon: 'sun', help: 'The sun of the map: which way shadows fall, how bright it is, god rays. It does not matter where it stands; save it as a scene to share it between maps', props: { type: 'sun' } },
  { id: 'indoors', label: 'Indoor light', icon: 'house', help: 'No sun: the map is only as bright as its light level and its lamps', props: { type: 'sun', shines: false, level: 0.45, dayColor: '#c8d0ff' } },
  { id: 'lamp', label: 'Lamp', icon: 'lightbulb', help: 'Shines all around and throws shadows', props: { type: 'point' } },
  { id: 'spotlight', label: 'Spotlight', icon: 'flashlight', help: 'Shines one way and throws shadows: a torch, a window', props: { type: 'cone' } },
];
