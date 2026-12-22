import { randomUUID } from "node:crypto";

export const env = { OPENAI_API_KEY: randomUUID(), OPENAI_MODEL: "mock" };
export const draft = { action: "Draft the report outline", elementId: "study", duration: 35 };
export function reply(value = draft) {
  return Response.json({
    status: "completed",
    output: [{
      type: "message", status: "completed", role: "assistant",
      content: [{ type: "output_text", text: JSON.stringify(value) }],
    }],
  });
}
