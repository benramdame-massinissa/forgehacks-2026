import { planner } from "../server.js";
import { env, draft, reply } from "./mock.js";

const server = planner({
  env,
  request: async (_, { body }) => {
    const { capture: input } = JSON.parse(JSON.parse(body).input);
    if (input === "Prepare exhibition") return reply({ ...draft, action: "Select prints for opening night", elementId: "art" });
    if (input === "Network failure") throw Error("offline");
    if (input === "Invalid proposal") return reply({ ...draft, duration: 0 });
    return reply();
  },
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
