import { Link, useLocation } from "@tanstack/react-router"
import { Database, Gamepad2, Grid2x2, Home, Map, Puzzle, Settings, FileCode2, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { viewSearch } from "@/lib/viewMemory"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
} from "@/components/ui/sidebar"

// Same order as MAIN_VIEWS in lib/views (Ctrl+1.. follows it); Settings sits at the bottom.
const mainItems = [
  { title: "Home", url: "/", icon: Home },
  { title: "Map Editor", url: "/editor", icon: Map },
  { title: "Map Groups", url: "/map-groups", icon: Grid2x2 },
  { title: "Database", url: "/database", icon: Database },
  { title: "Game Settings", url: "/game-settings", icon: Gamepad2 },
  { title: "Plugins", url: "/plugins", icon: Puzzle },
  { title: "Scripts", url: "/scripts", icon: FileCode2 },
]

/**
 * One view of the bar. Its border is always there (transparent while it is not the shown view), so the icon keeps its place
 * when the view is picked. The highlight follows the address, which changes on the click; the view itself is drawn after it
 * (KeptViews in routes/__root.tsx).
 */
function ViewItem({ title, url, icon: Icon, active }: { title: string; url: string; icon: LucideIcon; active: boolean }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={title}
        className={cn(
          // Collapsed: 7 px + the border leave exactly the icon's 16 px, so it stays centred.
          'border px-3 py-4 font-medium group-data-[collapsible=icon]:!p-[7px]',
          active ? 'border-primary/50 !bg-primary/30 !text-foreground' : 'border-transparent text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground',
        )}
      >
        <Link to={url} search={viewSearch(url) as never}>
          <Icon className="h-4 w-4 opacity-80" />
          <span className="text-xs">{title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

export function AppSidebar() {
  const pathname = useLocation({ select: (l) => l.pathname })

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border bg-sidebar-background">
      <SidebarHeader className="h-14 border-b border-sidebar-border flex flex-row items-center justify-between px-4 shrink-0 group-data-[collapsible=icon]:justify-center">
        <span className="text-xs font-semibold tracking-wider uppercase text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">
          ELEMENTALS
        </span>
        <SidebarTrigger className="opacity-70 hover:opacity-100" />
      </SidebarHeader>
      <SidebarContent className="py-2">
        {/* MAIN Section */}
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainItems.map((item) => (
                <ViewItem key={item.url} {...item} active={pathname === item.url} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* SETTINGS (Bottom) */}
        <SidebarGroup className="mt-auto pt-4 pb-2">
          <SidebarGroupContent>
            <SidebarMenu>
              <ViewItem title="Settings" url="/settings" icon={Settings} active={pathname === '/settings'} />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}
