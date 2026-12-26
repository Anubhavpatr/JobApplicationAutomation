import { environment } from "../config/environment.ts";
import { closeChrome } from "../integrations/browser/shared-chrome.ts";
import type { Topic } from "../integrations/kafka/topics.ts";
import { startApplicationWorkers } from "./application-workers.ts";
import { startPublisher } from "./publisher.ts";
import { startStepConsumer } from "./step-consumer.ts";

const AI_TOPICS: Topic[] = ["ai-requests", "ai-priority"];
const OTHER_TOPICS: Topic[] = ["forms", "background"];

/** Starts the work that belongs to this program's role. Returns a function that stops it. */
export async function startWorkers(role = environment.role): Promise<() => Promise<void>> {
  if (role === "ai") return startStepConsumer(AI_TOPICS);
  const stopSubmitting = await startApplicationWorkers();
  const stopPublishing = startPublisher();
  const stopConsuming = startStepConsumer(role === "all" ? [...AI_TOPICS, ...OTHER_TOPICS] : OTHER_TOPICS);
  return async () => {
    // Steps are given back while the connections are still open. Closing Chrome ends whatever still waits for a page.
    const consuming = stopConsuming();
    const submitting = stopSubmitting();
    await closeChrome();
    await Promise.all([consuming, submitting, stopPublishing()]);
    await closeChrome(); // a step that was just starting may have opened it again
  };
}
