// Treat the browser's local calendar as wall time, independent of server DST.
process.env.TZ = "UTC";
import { planner } from "./server.js";
planner().listen(8080, "127.0.0.1", () => console.log("http://127.0.0.1:8080"));
