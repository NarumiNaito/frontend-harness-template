import type { Preview } from "@storybook/nextjs-vite";

import "../src/app/globals.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      // 'todo' | 'error' | 'off' — start with warnings, promote to 'error' once stories are clean.
      test: "todo",
    },
  },
};

export default preview;
