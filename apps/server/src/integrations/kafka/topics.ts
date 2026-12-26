/** What each queue carries. All consumers of a topic share its work. */
export const TOPICS = ["forms", "ai-requests", "ai-priority", "background"] as const;
export type Topic = (typeof TOPICS)[number];

/** Enough for as many consumers of one topic. More of them would have nothing to do. */
export const PARTITIONS = 12;
/** Postgres has the record, so Kafka needs its messages only until they are received. */
export const KEEP_MESSAGES_MS = 24 * 60 * 60 * 1000;
