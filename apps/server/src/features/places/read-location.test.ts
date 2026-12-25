import { describe, expect, it } from "vitest";
import { searchPlaces } from "./place-index.ts";
import { labelOf, readLocation } from "./read-location.ts";

const labels = (text: string) => readLocation(text).map(labelOf).sort();

describe("readLocation", () => {
  // Real location texts from the three job boards, plus known traps.
  it.each<[string, string[]]>([
    ["Melbourne, Australia", ["Melbourne, Victoria, Australia"]],
    ["AU - Melbourne", ["Melbourne, Victoria, Australia"]],
    ["Melbourne", ["Melbourne, Victoria, Australia"]],
    ["Melbourne VIC", ["Melbourne, Victoria, Australia"]],
    ["Melbourne, FL", ["Melbourne, Florida, United States"]],
    ["Sydney, Brisbane, Melbourne", ["Brisbane, Queensland, Australia", "Melbourne, Victoria, Australia", "Sydney, New South Wales, Australia"]],
    ["Sydney or Melbourne", ["Melbourne, Victoria, Australia", "Sydney, New South Wales, Australia"]],
    ["Sydney Australia", ["Sydney, New South Wales, Australia"]],
    ["Remote - Australia", ["Australia"]],
    ["Victoria, Australia", ["Victoria, Australia"]],
    ["Perth, WA", ["Perth, Western Australia, Australia"]],
    ["Bangalore", ["Bengaluru, Karnataka, India"]],
    ["Bengaluru, Karnataka, India", ["Bengaluru, Karnataka, India"]],
    ["Pune, IN", ["Pune, Maharashtra, India"]],
    ["Indianapolis, IN", ["Indianapolis, Indiana, United States"]],
    ["US - Austin", ["Austin, Texas, United States"]],
    ["Bay Area, CA, United States of America", ["California, United States"]],
    ["San Francisco, CA; New York, NY", ["New York City, New York, United States", "San Francisco, California, United States"]],
    ["New York, New York", ["New York City, New York, United States"]],
    ["Toronto, Ontario, Canada", ["Toronto, Ontario, Canada"]],
    ["London, United Kingdom", ["London, England, United Kingdom"]],
    ["London, Paris, Berlin", ["Berlin, State of Berlin, Germany", "London, England, United Kingdom", "Paris, Île-de-France, France"]],
    ["São Paulo, Brazil", ["São Paulo, Brazil"]],
    ["NYC", ["New York City, New York, United States"]],
    ["Nairobi, Kenya", ["Nairobi, Nairobi County, Kenya"]],
    ["Bosnia and Herzegovina", ["Bosnia and Herzegovina"]],
    ["AU-Sydney; AU-Melbourne", ["Melbourne, Victoria, Australia", "Sydney, New South Wales, Australia"]],
    ["US-CA-Menlo Park", ["Menlo Park, California, United States"]],
    ["CA-Ontario-Toronto", ["Toronto, Ontario, Canada"]],
    ["IN-Bangalore-MSO", ["Bengaluru, Karnataka, India"]],
    ["Remote - Netherlands", ["The Netherlands"]],
    ["ANZ Region", ["Australia", "New Zealand"]],
    ["Newburgh, IN", ["India", "Indiana, United States"]],
    ["US-OR-Remote", ["Oregon, United States"]],
    ["SF, NYC", ["New York City, New York, United States", "San Francisco, California, United States"]],
    ["Remote", []], ["Hybrid", []], ["Anywhere in the world", []], ["", []],
  ])("%s", (text, expected) => expect(labels(text)).toEqual(expected));
});

describe("searchPlaces", () => {
  it.each([["melb", "Melbourne, Victoria, Australia"], ["india", "India"], ["bangal", "Bengaluru, Karnataka, India"], ["melbourne, fl", "Melbourne, Florida, United States"], ["keny", "Kenya"], ["vict", "Victoria, Australia"]])("%s", (text, expected) => {
    expect(searchPlaces(text).map((place) => place.label)).toContain(expected);
  });
  it.each([["melbourne", "Melbourne, Victoria, Australia"], ["beng", "Bengaluru, Karnataka, India"], ["uk", "United Kingdom"]])("puts the best known place first for %s", (text, expected) => {
    expect(searchPlaces(text)[0].label).toBe(expected);
  });
});
