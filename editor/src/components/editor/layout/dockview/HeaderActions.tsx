import React from 'react';
import { Database, PanelTopOpen, Settings2 } from 'lucide-react';
import { paintSidebar, usePaintProperties } from '@/lib/paintSidebar';
import { cn } from '@/lib/utils';
import { InfoTip } from '../../ui/controls';

// Icon buttons: the right column is narrow and the tab's title must stay readable.
const LINK = 'flex items-center text-sidebar-foreground hover:bg-sidebar-accent p-1.5 rounded-md transition-colors';

/** The right end of a panel's header: as high as the header, so that what is in it stands level with the tab's title. */
function HeaderRow({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full items-center gap-0.5 pl-1 pr-2">{children}</div>;
}

/** Shows or hides the Properties panel above the paint panels (lib/paintSidebar.ts). */
export function PaintPropertiesToggle() {
  const shown = usePaintProperties();
  return (
    <button
      type="button"
      className={cn(LINK, shown && 'bg-sidebar-accent text-foreground')}
      aria-pressed={shown}
      title={shown ? 'Hide the Properties panel while painting' : 'Show the Properties panel (the TileMap\'s position, opacity...) above these panels'}
      aria-label="Properties while painting"
      onClick={() => paintSidebar.setPropertiesShown(!shown)}
    >
      <PanelTopOpen className="w-3.5 h-3.5" />
    </button>
  );
}

/** Tileset panel header: tilesets are imported, renamed and organised in the Database; here you only pick them. */
export function TilesetsActions() {
  return (
    <HeaderRow>
      <PaintPropertiesToggle />
      <a href="#/database?table=tilesets" className={LINK} title="Import, rename and organise tilesets in the Database" aria-label="Manage tilesets">
        <Database className="w-3.5 h-3.5" />
      </a>
    </HeaderRow>
  );
}

/** Terrains panel header: terrains are set up in the Database (a tileset's Terrains tab). */
export function TerrainsActions() {
  return (
    <HeaderRow>
      <InfoTip label="About painting terrains">
        Pick a terrain and the brush, rectangle and bucket paint it: the editor chooses every tile from its neighbours, so edges and corners come out right. The eraser mends the edges around what it clears. Connect or Path (top toolbar) says how a stroke joins what is there. The Tiles and Patterns tabs above paint tiles of a tileset or saved patterns. Terrains are set up per tileset in Database › Tilesets › Terrains.
      </InfoTip>
      <PaintPropertiesToggle />
      <a href="#/database?table=tilesets" className={LINK} title="Set up terrains: Database › Tilesets › a tileset › Terrains" aria-label="Set up terrains">
        <Settings2 className="w-3.5 h-3.5" />
      </a>
    </HeaderRow>
  );
}

/** Patterns panel header: what patterns are and how to make one. */
export function PatternsActions() {
  return (
    <HeaderRow>
      <InfoTip label="About patterns">
        Patterns are saved arrangements of tiles for the whole project, like Godot's TileMap patterns. Pick tiles in the Tiles tab or right-drag over the map to take them into the brush, then Save brush as pattern. A click on a pattern paints it with the brush, line, rectangle and bucket; its empty cells keep what is under them.
      </InfoTip>
      <PaintPropertiesToggle />
    </HeaderRow>
  );
}

/** History panel header: what is in the list. */
export function HistoryActions() {
  return (
    <HeaderRow>
      <InfoTip label="About the history">
        Every step you can take back, the newest on top. Map steps belong to the open map; project steps are everything else you change: presets, tilesets, pictures, sprites, scenes, switches, scripts, settings. Click a step to go there: later steps are undone, earlier undone ones are done again. Ctrl/Cmd+Z takes back the latest of both, in any view. The list lasts until you close the editor.
      </InfoTip>
    </HeaderRow>
  );
}

export const DefaultHeaderActions = (props: { group?: { activePanel?: { id?: string } }; panel?: { id?: string } }) => {
  const panelId = props.group?.activePanel?.id || props.panel?.id;
  if (panelId === 'tilesets') return <TilesetsActions />;
  if (panelId === 'terrains') return <TerrainsActions />;
  if (panelId === 'patterns') return <PatternsActions />;
  if (panelId === 'history') return <HistoryActions />;
  return null;
};
