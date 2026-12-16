import { useNotifications } from "@/lib/cloud/use-notifications";
import { Notifications, NotificationDot } from "@/features/cloud/Notifications";
import { AccountSyncStatus } from "@/features/cloud/SyncStatus";
import { CloudIntroduction } from "@/features/cloud/CloudIntroduction";
import { disconnectCloudSession } from "@/lib/cloud/accounts";
import { BrandLogo } from "@/components/BrandLogo";
import { useState } from "react";
import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  Home,
  PiggyBank,
  Layers3,
  Receipt,
  Settings,
  LogOut,
  MoreHorizontal,
  Users,
  Tags,
  FileText,
  BarChart3,
  UserRound,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FocusDialog } from "@/components/FocusDialog";
import { ConfirmationModal } from "@/components/ConfirmationModal";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth.store";

const primary = [
  { to: "/dashboard", label: "Home", icon: Home },
  { to: "/groups", label: "Splits", icon: Layers3 },
  { to: "/expenses", label: "Personal", icon: Receipt },
  { to: "/vaults", label: "Savings", icon: PiggyBank },
];
const secondary = [
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/friends", label: "Friends", icon: Users },
  { to: "/categories", label: "Categories", icon: Tags },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/insights", label: "More insights", icon: BarChart3 },
];
export function AppLayout() {
  const notifications = useNotifications();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const secondaryActive = secondary.some((item) =>
    pathname.startsWith(item.to),
  );
  const [open, setOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const link = ({ to, label, icon: Icon }: (typeof primary)[number]) => (
    <NavLink
      key={to}
      to={to}
      onClick={() => setOpen(false)}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-colors",
          isActive
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )
      }
    >
      <Icon className="size-4" />
      {label}
      {to === "/friends" && (
        <NotificationDot count={notifications?.requests ?? 0} />
      )}
    </NavLink>
  );
  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r bg-card p-4 md:flex">
        <NavLink
          to="/dashboard"
          onClick={() => setOpen(false)}
          className="px-3 py-5 text-2xl font-black tracking-tight"
        >
          <BrandLogo />
        </NavLink>
        <nav className="flex-1 space-y-1 overflow-y-auto">
          {primary.map(link)}
          <p className="px-4 pb-2 pt-7 text-xs font-bold uppercase tracking-widest text-muted-foreground">
            More
          </p>
          {secondary.map(link)}
        </nav>
        <div className="border-t pt-4">
          <Notifications showLabel />
          <p className="truncate px-4 text-sm font-semibold">
            {user?.displayName}
          </p>
          <div className="px-4 pt-1">
            <AccountSyncStatus />
          </div>
          <Button
            variant="ghost"
            className="mt-2 w-full justify-start"
            onClick={() => setConfirmLogout(true)}
          >
            <LogOut /> Log out
          </Button>
        </div>
      </aside>
      <div className="flex min-h-screen flex-col md:ml-64">
        <header className="sticky top-0 z-20 flex h-16 min-w-0 items-center gap-2 border-b bg-background/95 px-4 md:hidden">
          <NavLink
            to="/dashboard"
            aria-label="SplitXL home"
            className="shrink-0"
          >
            <BrandLogo className="gap-1.5 [&>img]:size-7 [&>span]:text-base" />
          </NavLink>
          <div className="ml-auto min-w-0">
            <AccountSyncStatus />
          </div>
          <div className="shrink-0">
            <Notifications />
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 pb-24 sm:p-8 md:pb-8">
          <CloudIntroduction key={user?.accountId} />
          <Outlet />
        </main>
        <nav
          aria-label="Main navigation"
          className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {primary.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex flex-1 flex-col items-center gap-1 py-3 text-[11px] font-semibold",
                  isActive ? "text-primary" : "text-muted-foreground",
                )
              }
            >
              <Icon className="size-5" />
              {label}
              {to === "/friends" && (
                <NotificationDot count={notifications?.requests ?? 0} />
              )}
            </NavLink>
          ))}
          <button
            type="button"
            aria-label="More navigation"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className={cn(
              "flex flex-1 flex-col items-center gap-1 py-3 text-[11px] font-semibold",
              open || secondaryActive
                ? "text-primary"
                : "text-muted-foreground",
            )}
          >
            <span className="relative">
              <MoreHorizontal className="size-5" />
              {!!notifications?.count && (
                <span className="absolute -right-1 -top-1 size-2 rounded-full bg-destructive" />
              )}
            </span>
            More
          </button>
        </nav>
      </div>
      <FocusDialog open={open} onOpenChange={setOpen} title="More">
        <NavLink
          to="/settings"
          onClick={() => setOpen(false)}
          className="mb-4 flex items-center gap-3 rounded-2xl border bg-muted/30 p-4"
          aria-label="Your account and settings"
        >
          <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <UserRound className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block break-words font-bold">
              {user?.displayName}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              Your account & settings
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </NavLink>
        <div className="mb-4 flex items-center justify-between gap-3 border-b pb-4">
          <Notifications showLabel onNavigate={() => setOpen(false)} />
          <div className="ml-auto min-w-0">
            <AccountSyncStatus />
          </div>
        </div>
        <nav aria-label="More navigation" className="space-y-1">
          {secondary.map(link)}
        </nav>
        <div className="mt-5 border-t pt-4">
          <Button
            variant="ghost"
            className="w-full justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              setOpen(false);
              setConfirmLogout(true);
            }}
          >
            <LogOut />
            Log out of SplitXL
          </Button>
        </div>
      </FocusDialog>
      <ConfirmationModal
        open={confirmLogout}
        onOpenChange={setConfirmLogout}
        title="Log out?"
        description="You will need to sign in again to access your data."
        confirmLabel="Log out"
        onConfirm={async () => {
          if (user?.mode === "cloud") await disconnectCloudSession();
          logout();
          navigate("/login", { replace: true });
        }}
      />
    </div>
  );
}
