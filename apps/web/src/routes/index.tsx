import { createFileRoute } from "@tanstack/react-router";

// Placeholder home. The session UI is batch 3/4 work; batch 1 only needs the
// router and layout skeleton to build, so this deliberately has no data
// fetching and no domain components.
export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-semibold">LifeWords</h1>
      <p className="mt-2 text-neutral-text-secondary">接听来电场景的教学界面将在后续批次实现。</p>
    </main>
  );
}
