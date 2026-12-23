// The scripts of the test-only plugin (see ./manifest.ts).

import { defineScript, prop } from '../../script/sdk.ts';

/** Its autoload (`testing.ticker`): counts the frames. */
export const ticker = defineScript({
  state: () => ({ ticks: 0 }),
  process() {
    this.state.ticks += 1;
  },
  methods: {
    ticks(): number {
      return this.state.ticks;
    },
    skip(): void {
      this.state.ticks += 100;
    },
  },
});

/** Its node script. */
export const lamp = defineScript({
  props: {
    period: prop.number(1600, { min: 200, step: 100 }),
    low: prop.number(0.35, { min: 0, max: 1, step: 0.05 }),
  },
  methods: {
    lit(): boolean {
      return this.props.low < 1;
    },
  },
});

export const TESTING_SCRIPTS = { ticker, lamp };
