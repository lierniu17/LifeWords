import type { Preview } from "@storybook/tanstack-react";
import { MotionGlobalConfig } from "motion/react";
import "../src/styles.css";
import "./preview-motion.css";

// CSS alone cannot stop Motion, which drives animation in JS. This makes its
// animations resolve instantly so a play() assertion never races one.
MotionGlobalConfig.skipAnimations = true;

const preview: Preview = {
  parameters: {
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    a11y: {
      // LifeWords components must ship with zero violations (batch 3's
      // acceptance line). "error" makes an a11y regression fail test:stories
      // instead of only annotating it; the addon still reports the full list.
      test: "error",
    },
  },
  // Every story renders on the app's own surface colours, so a component that
  // only looks right against one particular background is caught here rather
  // than in review.
  //
  // There is no theme toolbar: LifeWords has a single light theme by design
  // (DESIGN.md §5), so offering a dark switch here would imply support that
  // does not exist.
  decorators: [
    (Story) => (
      <div className="bg-neutral-bg-layout text-neutral-text-primary p-6">
        <Story />
      </div>
    ),
  ],
};

export default preview;
