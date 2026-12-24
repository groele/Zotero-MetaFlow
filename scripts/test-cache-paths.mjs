import process from "node:process";

process.env.METAREF_TEST_ENTRIES = "test/cache-migration";
await import("./test-e2e.mjs");
