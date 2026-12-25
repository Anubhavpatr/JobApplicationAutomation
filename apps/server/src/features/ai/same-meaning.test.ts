import { expect, it } from "vitest";
import { meanTheSame } from "./same-meaning.ts";

it.each([
  ["How many years of experience do you have with Java?", "How many years of Java experience do you have?"],
  ["Do you have experience with Kubernetes?", "Have you worked with Kubernetes?"],
  ["Do you have a bachelor's degree in computer science?", "Do you hold a Bachelor’s Degree in Computer Science?"],
  ["Describe your experience with React", "Tell us about your React experience"],
  ["Do you have three years of experience in C++?", "Do you have at least 3 years of C++ experience?"],
])("reuses across phrasing: %s | %s", (a, b) => expect(meanTheSame(a, b)).toBe(true));

it.each([
  ["Do you have 3 years of Java experience?", "Do you have 5 years of Java experience?"],
  ["Do you have experience with Java?", "Do you have experience with JavaScript?"],
  ["Do you have experience with C?", "Do you have experience with C++?"],
  ["Do you have experience with C#?", "Do you have experience with C++?"],
  ["How many years of backend experience do you have?", "How many years of frontend experience do you have?"],
  ["What is your minimum experience with people management?", "What is your maximum experience with people management?"],
  ["Are you comfortable working weekends?", "Aren't you comfortable working weekends?"],
  ["When did your current role start?", "When did your current role end?"],
  ["When did you lead a team?", "Did you lead a team?"],
  ["Have you worked in the US?", "Have you worked in the UK?"],
  ["Have you worked in the U.S.?", "Have you worked?"],
  ["Do you prefer Java over Python?", "Do you prefer Python over Java?"],
  ["Do you have experience?", "Have you worked?"],
  ["Do you have Java experience?", "How much Java experience do you have?"],
  ["Do you have Java experience?", "Describe your Java experience"],
  ["Have you used Java tools?", "Which Java tools have you used?"],
])("keeps apart: %s | %s", (a, b) => expect(meanTheSame(a, b)).toBe(false));
