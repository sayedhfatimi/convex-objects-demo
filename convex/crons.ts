import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "erase demo people older than 24 hours",
  { minutes: 5 },
  internal.retention.run,
  {},
);

export default crons;
