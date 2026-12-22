import { day, schedule, fits, durationOK } from "./domain.js";

export function firstSlot(state, duration, now) {
  if (!durationOK(duration)) return null;
  for (const offset of [0, 1]) {
    const date = day(now, offset);
    const blocks = schedule(state, date);
    const earliest = offset
      ? 480
      : Math.max(480, now.getHours() * 60 + now.getMinutes() + 1);
    for (let start = earliest; start + duration <= 1200; start++)
      if (fits(blocks, start, duration)) return { date, start };
  }
  return null;
}

// Provider interface: one serializable request and one proposal, with no writes.
export async function propose({ raw, state, now }) {
  const match = raw.match(/\b(\d+)\s*(?:m|min|mins|minutes?)\b/i);
  const duration = match ? Math.min(180, Math.max(5, Number(match[1]))) : 30;
  const topic = raw
    .replace(match?.[0] ?? "", "")
    .trim()
    .replace(/^I (need|want) to /i, "");
  if (!topic) throw Error("Describe the work you want to do.");
  const elementId = /archive|past work/i.test(topic)
    ? "past"
    : /club|practice|sport|training/i.test(topic)
      ? "club"
      : /class|lecture|exam|homework|assignment|course/i.test(topic)
        ? "study"
        : /article|book|read|resource/i.test(topic)
          ? "library"
          : "studio";
  const action =
    /^(write|build|draft|prepare|review|read|finish|send|design|attend|create|plan|study|practice|solve|submit|call|edit)\b/i.test(
      topic,
    )
      ? topic[0].toUpperCase() + topic.slice(1)
      : "Outline the first step for " + topic;
  return {
    elementId,
    action,
    duration,
    slot: firstSlot(state, duration, new Date(now)),
  };
}
