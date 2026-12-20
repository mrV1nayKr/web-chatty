/**
 * Dev entrypoint that runs the server against an in-memory MongoDB instance.
 * Useful on machines without a local MongoDB installation.
 * Data is NOT persisted between restarts.
 */
import { MongoMemoryServer } from "mongodb-memory-server";

const mongod = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongod.getUri("chatty");
process.env.JWT_ACCESS_SECRET ??= "dev-access-secret-change-me-32chars";
process.env.JWT_REFRESH_SECRET ??= "dev-refresh-secret-change-me-32chars";

console.log(`In-memory MongoDB ready at ${mongod.getUri("chatty")}`);

await import("./index.js");
