// The scripts the Ambience plugin ships (ids `ambience:<name>`, see shared/plugins/scripts.ts). They are written like the
// project's own scripts, with the same SDK, and reach the plugin through `this.game.plugin('ambience')`. Pure: definitions
// only (the game runs them, the editor reads their metadata).

import { defineScript, prop } from '../../script/sdk.ts';
import { AMBIENCE_COLLECTIONS } from './manifest.ts';

/**
 * The day cycle (autoload `ambience.daycycle`): every half Day length it turns day into night and back, and shows the next
 * mood of the Moods table for that time (read as a resource).
 */
export const daycycle = defineScript({
  state: () => ({ elapsed: 0, said: { night: 0, day: 0 } as Record<string, number> }),
  processAlways: false,

  process(dt) {
    const ambience = this.game.plugin('ambience');
    if (!ambience) return;
    this.state.elapsed += dt;
    const half = (ambience.dayLength() * 1000) / 2;
    if (this.state.elapsed < half) return;
    this.state.elapsed = 0;
    const night = !ambience.isNight();
    ambience.setNight(night);
    const time = night ? 'night' : 'day';
    const moods = this.game.resources(AMBIENCE_COLLECTIONS.moods).filter((m) => (m.time ?? 'night') === time && typeof m.text === 'string' && m.text !== '');
    if (moods.length > 0) {
      const mood = moods[(this.state.said[time] ?? 0) % moods.length];
      this.state.said[time] = (this.state.said[time] ?? 0) + 1;
      this.game.ui.toast(String(mood.text), 2500);
    }
  },

  methods: {
    /** Milliseconds until day and night switch next. */
    untilChange(): number {
      const ambience = this.game.plugin('ambience');
      return ambience ? Math.max(0, (ambience.dayLength() * 1000) / 2 - this.state.elapsed) : 0;
    },
    /** Switches now (and starts the half day again). */
    skip(): void {
      this.state.elapsed = Number.POSITIVE_INFINITY;
    },
  },
});

/** A lantern: its node pulses softly at night and stands still and dim by day. */
export const lantern = defineScript({
  props: {
    period: prop.number(1600, { info: 'Milliseconds of one pulse.', min: 200, step: 100 }),
    low: prop.number(0.35, { info: 'How faint it gets (0 = gone, 1 = never fades).', min: 0, max: 1, step: 0.05 }),
  },
  state: () => ({ busy: false, up: false }),

  process() {
    if (this.state.busy) return;
    const night = this.game.plugin('ambience')?.isNight() ?? false;
    const target = night ? (this.state.up ? 1 : this.props.low) : this.props.low;
    this.state.busy = true;
    void this.node.tween({ alpha: target }, this.props.period / 2, 'easeInOut').then(() => {
      this.state.busy = false;
      this.state.up = !this.state.up;
    });
  },

  methods: {
    /** Whether it glows now (it is night). */
    lit(): boolean {
      return this.game.plugin('ambience')?.isNight() ?? false;
    },
  },
});

/** Every script the plugin ships, by name. */
export const AMBIENCE_SCRIPTS = { daycycle, lantern };
