import { defineConfig } from "vitest/config";

// Backend tests run against real PostgreSQL, not a mock (ADR 0001). The
// throwaway database lifecycle lives in test/global-setup.ts.
//
// Two projects so the two seams have stable, cross-platform commands:
//   --project service   business rules, no HTTP
//   --project api       routes, status codes, OpenAPI
// A positional glob like `test/*-service.test.ts` works in a POSIX shell but
// not in cmd/PowerShell, so naming the projects avoids a shell-specific script.
//
// fileParallelism is off because each run shares one database and test-support
// truncates every table; parallel files would let one reset delete another
// file's fixture mid-assertion.
const common = {
  globalSetup: ["./test/global-setup.ts"],
  fileParallelism: false,
} as const;

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "service",
          include: ["test/**/*-service.test.ts"],
          ...common,
        },
      },
      {
        test: {
          name: "api",
          include: ["test/**/*.test.ts"],
          exclude: ["test/**/*-service.test.ts"],
          ...common,
        },
      },
    ],
  },
});
