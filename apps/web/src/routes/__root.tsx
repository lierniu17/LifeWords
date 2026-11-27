import { createRootRoute, Outlet } from "@tanstack/react-router";

// The app shell is deliberately chrome-less: the wireframe is a phone screen
// edge to edge, and a navigation bar would add a layer the design never had.
// Providers live in main.tsx so Storybook can mount components without them.
export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <div className="min-h-dvh">
      <Outlet />
    </div>
  );
}
