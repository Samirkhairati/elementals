// Light (docs/lighting.md): a component of any Node. The sun (it lights the whole map, so where its node stands does not matter), or a
// lamp: a point that shines all around, or a cone. Lamps throw shadows of every Shadow Body, away from where they stand. Pure: the
// numbers only; `shared/light` works out what they do and draws it, in the game and in the editor.

import type { LightProps } from './types.ts';

export const LIGHT_RADIUS_MAX = 2048;
export const LIGHT_HEIGHT_PX_MAX = 1024;
export const LIGHT_OFFSET_MAX = 2048;
export const RAY_COUNT_MAX = 80;
export const RAY_WIDTH_MAX = 300;
export const RAY_LENGTH_MAX = 640;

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
  level: 1,
  dayColor: '#ffffff',
  nightLevel: 0.5,
  nightColor: '#8fa6e8',
  // both
  darkness: 0.5,
  softness: 1,
  // god rays
  rays: false,
  rayCount: 14,
  rayWidth: 40,
  raySoftness: 0.7,
  rayLength: 240,
  rayBrightness: 0.6,
  rayColor: '#ffe9b0',
  rayBreaks: 0.4,
  rayClouds: 0.3,
  rayPools: 0.5,
  rayHaze: 0.2,
  rayFollow: true,
  raySlant: 0.6,
  rayRim: 0.7,
  rayRimWidth: 2,
  rayDust: 0.4,
};

/** The fields the kinds of light have, in the sections the editor shows them in. */
export const LIGHT_SECTIONS: readonly { id: string; label: string; types: readonly LightProps['type'][]; keys: readonly (keyof LightProps)[] }[] = [
  { id: 'sun', label: 'Sun', types: ['sun'], keys: ['shines', 'clock', 'hour', 'maxLength', 'tilt'] },
  { id: 'lamp', label: 'Lamp', types: ['point', 'cone'], keys: ['color', 'strength', 'radius', 'height', 'direction', 'spread', 'halo', 'when'] },
  { id: 'shadows', label: 'Shadows', types: ['sun', 'point', 'cone'], keys: ['shadows', 'darkness', 'softness', 'characters'] },
  { id: 'level', label: 'Light level', types: ['sun'], keys: ['level', 'dayColor', 'nightLevel', 'nightColor'] },
  {
    id: 'rays',
    label: 'God rays',
    types: ['sun'],
    keys: ['rays', 'rayCount', 'rayWidth', 'raySoftness', 'rayLength', 'rayBrightness', 'rayColor', 'rayFollow', 'raySlant', 'rayBreaks', 'rayClouds', 'rayPools', 'rayHaze', 'rayRim', 'rayRimWidth', 'rayDust'],
  },
  { id: 'flicker', label: 'Flicker', types: ['point', 'cone'], keys: ['flicker', 'flickerSpeed'] },
  { id: 'place', label: 'Place', types: ['point', 'cone'], keys: ['offsetX', 'offsetY'] },
];

/** Whether a field says something with these values (the rest is hidden in the editor). */
export function lightFieldShown(key: keyof LightProps, p: LightProps): boolean {
  if (key === 'direction' || key === 'spread') return p.type === 'cone';
  if (p.type !== 'sun') return key === 'characters' ? false : key === 'darkness' || key === 'softness' ? p.shadows : key === 'flickerSpeed' ? p.flicker > 0 : true;
  if (key === 'shadows') return false;
  if (!p.shines) return key === 'shines' || key === 'characters' || key === 'level' || key === 'dayColor';
  if (key === 'hour') return !p.clock;
  if (key.startsWith('ray') && key !== 'rays') return p.rays && (key !== 'raySlant' || !p.rayFollow) && (key !== 'rayRimWidth' || p.rayRim > 0);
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
