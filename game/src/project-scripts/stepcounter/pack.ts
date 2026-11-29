// A script pack (docs/game-runtime.md "Script packs"): this folder's scripts as one piece. The Scripts page shows it with an
// Enabled switch and these settings (saved in project/packs.json); while it is enabled its autoload `steps` runs.
import { definePack, prop } from 'elementals'

export default definePack({
  name: 'Step counter',
  description: 'Counts the tiles the player walks; at the goal it turns a switch on.',
  settings: {
    goal: prop.number(50, { info: 'How many steps reach the goal.', min: 1, step: 1 }),
    switchId: prop.text('steps_goal', { info: 'The switch it turns on at the goal.' }),
  },
  autoloads: [{ name: 'steps', script: 'counter' }],
})
