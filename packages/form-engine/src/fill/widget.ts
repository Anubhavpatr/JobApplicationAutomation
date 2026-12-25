import type { FoundField } from "../scan/scan-form.ts";

/** How one kind of field is filled and read. */
export interface Widget {
  fill(found: FoundField, values: string[]): void | Promise<void>;
  /** What the field holds now, in the same form as the values it is filled with. */
  read(found: FoundField): string[];
  /** Only needed where the page may write a correct value differently. */
  accepts?(wanted: string[], actual: string[]): boolean;
}
