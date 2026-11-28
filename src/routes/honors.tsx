import { createFileRoute } from "@tanstack/react-router";
import { pageSeo } from "~/config/seo";
import { HonorsWallPage } from "~/pages/HonorsWallPage";

export const Route = createFileRoute("/honors")({
  head: () =>
    pageSeo({
      title: "社区荣誉墙 — DiceFrame",
      description: "DiceFrame 社区活动获奖者、模组创作者与开源共建者荣誉殿堂。",
      path: "/honors",
      language: "zh",
      alternates: { zh: "/honors", en: "/en/honors" },
    }),
  component: () => <HonorsWallPage language="zh" />,
});
