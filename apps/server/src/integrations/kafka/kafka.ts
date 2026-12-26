import { KafkaJS } from "@confluentinc/kafka-javascript";
import { environment } from "../../config/environment.ts";
import { callService } from "../../tracing/call-service.ts";
import { log } from "../../tracing/logger.ts";
import { KEEP_MESSAGES_MS, PARTITIONS, TOPICS, type Topic } from "./topics.ts";

const RETRY_MS = 3_000;
const SEND_TIMEOUT_MS = 10_000;
const CHECK_TIMEOUT_MS = 3_000;
const MOST_CHECKS = 100;

const kafka = new KafkaJS.Kafka({ kafkaJS: { brokers: environment.kafkaBrokers, clientId: "jobpilot", logLevel: KafkaJS.logLevel.NOTHING }, "broker.address.family": "v4" });
const nameOf = (topic: Topic) => `${environment.topicPrefix}${topic}`;

let admin: KafkaJS.Admin | undefined;
let producer: KafkaJS.Producer | undefined;
let reachable = false;

/** Whether the queue answered last time. Without it, work waits in Postgres. */
export const isKafkaReachable = () => reachable;
function setReachable(now: boolean) {
  if (reachable !== now) (now ? log.info : log.warn)(now ? "The queue is available" : "The queue is not available, so work waits in the database");
  reachable = now;
}

/** Tries until it works, so the program can start before Kafka does. */
async function untilConnected(connect: () => Promise<void>, isStopped: () => boolean) {
  while (!isStopped()) {
    try {
      return await callService({ service: "kafka", operation: "connect", timeoutMs: 60_000 }, connect);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}

/** A new topic is confirmed a moment before others can use it. */
const areComplete = (creator: KafkaJS.Admin) => creator.fetchTopicMetadata({ topics: TOPICS.map(nameOf) }).then((topics) => topics.every(({ partitions }) => partitions.length === PARTITIONS && partitions.every(({ leader }) => leader >= 0)), () => false);

let preparing: Promise<void> | undefined;

/** Creates the topics, once for this program. A consumer that asks for a topic before it exists would notice it only minutes later. */
function prepareTopics(): Promise<void> {
  preparing ??= (async () => {
    const creator = kafka.admin();
    await creator.connect();
    try {
      const configEntries = [{ name: "retention.ms", value: String(KEEP_MESSAGES_MS) }];
      // One by one, because a topic that exists already must not stop the others.
      for (const topic of TOPICS) await creator.createTopics({ topics: [{ topic: nameOf(topic), numPartitions: PARTITIONS, replicationFactor: 1, configEntries }] });
      for (let tries = 1; !(await areComplete(creator)); tries++) {
        if (tries === MOST_CHECKS) throw new Error("The topics are not ready");
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    } finally {
      await creator.disconnect().catch(() => undefined);
    }
  })().catch((error) => { preparing = undefined; throw error; });
  return preparing;
}

/** Gets ready to send, in the background. Returns a function that stops it. */
export function startSending(onReady: () => void): () => Promise<void> {
  let stopped = false;
  const starting = untilConnected(async () => {
    await prepareTopics();
    const newAdmin = kafka.admin();
    await newAdmin.connect();
    const newProducer = kafka.producer({ kafkaJS: { acks: -1 }, "message.timeout.ms": SEND_TIMEOUT_MS, "linger.ms": 0 });
    await newProducer.connect();
    admin = newAdmin;
    producer = newProducer;
    setReachable(true);
    onReady();
  }, () => stopped);
  return async () => {
    stopped = true;
    await starting;
    await Promise.allSettled([producer?.disconnect(), admin?.disconnect()]);
    admin = producer = undefined;
    reachable = false;
  };
}

export async function checkKafka(): Promise<boolean> {
  const works = admin !== undefined && await callService({ service: "kafka", operation: "check", timeoutMs: CHECK_TIMEOUT_MS + 1_000 }, () => admin!.listTopics({ timeout: CHECK_TIMEOUT_MS })).then(() => true, () => false);
  setReachable(works);
  return works;
}

export interface StepMessage { step: number; kind: string; trace: string }

/** Sends messages and waits until Kafka has stored them. Fails if that is not certain. */
export async function send(topic: Topic, messages: StepMessage[]) {
  const ready = producer;
  if (!ready) throw new Error("Not connected to Kafka");
  try {
    await callService({ service: "kafka", operation: "send", timeoutMs: SEND_TIMEOUT_MS + 5_000 }, () => ready.send({
      topic: nameOf(topic),
      messages: messages.map(({ step, kind, trace }) => ({ key: String(step), value: JSON.stringify({ step, kind }), headers: { trace } })),
    }));
    setReachable(true);
  } catch (error) {
    setReachable(false);
    throw error;
  }
}

/**
 * Receives the messages of a topic, sharing them with all other programs that do the same. `onMessage` only has to take the
 * work, not finish it: the message is confirmed when it returns. Returns a function that stops it.
 */
export function receive(topic: Topic, onMessage: (message: StepMessage) => Promise<void>): () => Promise<void> {
  let stopped = false;
  let consumer: KafkaJS.Consumer | undefined;
  const starting = untilConnected(async () => {
    await prepareTopics();
    const next = kafka.consumer({ kafkaJS: { groupId: nameOf(topic), fromBeginning: true, sessionTimeout: 10_000, rebalanceTimeout: 20_000 }, "topic.metadata.refresh.interval.ms": 5_000 });
    try {
      await next.connect();
      await next.subscribe({ topics: [nameOf(topic)] });
      await next.run({
        eachMessage: async ({ message }) => {
          const { step, kind } = JSON.parse(message.value!.toString()) as { step: number; kind: string };
          // A step that cannot be taken now stays in Postgres and is sent again later.
          await onMessage({ step, kind, trace: String(message.headers?.trace ?? "") }).catch((error: unknown) => log.warn("A step could not be taken", { operation: kind }, error));
        },
      });
      consumer = next;
    } catch (error) {
      await next.disconnect().catch(() => undefined);
      throw error;
    }
  }, () => stopped);
  return async () => {
    stopped = true;
    await starting;
    await consumer?.disconnect().catch(() => undefined);
  };
}
