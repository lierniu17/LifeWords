import { createFileRoute } from "@tanstack/react-router";
import { SessionPage } from "../pages/session/index.tsx";

// The link opens straight into the session. There is no login route and no
// marketing screen: AC-1 requires the first thing on screen to be the learning
// experience, with the anonymous learner_id created locally.
export const Route = createFileRoute("/")({
  component: SessionPage,
});
