import { TEXT_COLORS } from '../../../../../shared/text/codes'
import { InfoTip } from '../ui/controls'

/** What can be written into a text. */
export function TextCodesTip() {
  return (
    <InfoTip label="Codes in a text" width={320}>
      <p>A text can hold codes:</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        <li><code>{'{player}'}</code> the player's name</li>
        <li><code>{'{var:coins}'}</code> the value of a variable</li>
        <li><code>{'{color:red}…{/color}'}</code> coloured letters ({Object.keys(TEXT_COLORS).join(', ')} or #rrggbb)</li>
        <li><code>{'{pause:500}'}</code> waits half a second</li>
        <li><code>{'{{'}</code> a plain {'{'}</li>
      </ul>
    </InfoTip>
  )
}
