export default {
  test: {
    environment: "node",
    globals: true,
    include: ["src/**/*.test.ts"],
    pool: "threads",
    maxWorkers: 2,
    minWorkers: 1,
  },
  resolve: { alias: { "@": process.cwd() + "/src" } },
};
