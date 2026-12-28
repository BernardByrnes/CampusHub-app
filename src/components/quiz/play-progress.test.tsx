import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { OwnXpSummary } from "@/domain/xp/own-xp-summary";
import { PlayProgress } from "./play-progress";

const preview = (totalXp: number, awardedToday = 12, achievements = {eventXp:false,quizXp:false}) => {
  const summary: OwnXpSummary = {
    totalXp, awardedToday, tenantDay: "2026-12-28", dailyCap: 50,
    remainingToday: 50 - awardedToday, capReached: awardedToday === 50,
    cappedAwardToday: false, recent: [], hasMore: false, achievements,
  };
  return renderToStaticMarkup(<PlayProgress summary={summary} />);
};

const hasMeter = (page: string, label: string, value: number, max: number) => {
  const tags = page.match(/<progress\b[^>]*>/g) ?? [];
  return tags.some((tag) => ["aria-label=\"" + label + "\"", "value=\"" + value + "\"", "max=\"" + max + "\""].every((part) => tag.includes(part)));
};

describe("private Play XP level progress", () => {
  it("shows separate daily and level progress from the already verified XP amounts", () => {
    const page = preview(85);
    expect(hasMeter(page, "XP earned today", 12, 50)).toBe(true);
    expect(hasMeter(page, "XP progress toward preview Level 3", 35, 100)).toBe(true);
    expect(page).toContain("65 XP to preview Level 3.");
    expect(page).toContain("35 of 100 XP within your current level.");
  });

  it("uses the next interval at thresholds, including a zero relative start", () => {
    expect(hasMeter(preview(49), "XP progress toward preview Level 2", 49, 50)).toBe(true);
    expect(hasMeter(preview(50, 50), "XP progress toward preview Level 3", 0, 100)).toBe(true);
    expect(hasMeter(preview(150), "XP progress toward preview Level 4", 0, 150)).toBe(true);
  });

  it("shows separate private achievement status without promising XP or rewards", () => {
    const page=preview(85,12,{eventXp:true,quizXp:false});
    expect(page).toContain("Your achievements");
    expect(page).toMatch(/Event Explorer<\/p><p[^>]*>Earned/);
    expect(page).toMatch(/Quiz Learner<\/p><p[^>]*>Not yet earned/);
    expect(page).toContain("These do not add XP, unlock access or award a reward.");
    expect(page).toContain("Corrections can change their status.");
  });
  it("does not invent an additional level or a reward past the highest preview", () => {
    const page = preview(650);
    expect(page).toContain("highest preview level");
    expect(page).toContain("no reward or access depends on them");
    expect(page).not.toContain("XP progress toward preview Level");
    expect(page).toContain("XP earned today");
  });
});
