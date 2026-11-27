import { createRootRoute, Link, Outlet } from "@tanstack/react-router";

// The app shell. Providers live in main.tsx rather than here so this file stays
// about layout, and so Storybook can mount routes without the provider tree.
export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <div className="bg-neutral-bg-layout text-neutral-text-primary min-h-dvh">
      <nav className="border-neutral-border flex items-center gap-4 border-b px-6 py-3">
        <Link to="/" className="text-primary-6 text-sm font-medium hover:underline">
          LifeWords
        </Link>
      </nav>

      <Outlet />
    </div>
  );
}
