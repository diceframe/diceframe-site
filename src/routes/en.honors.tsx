import { createFileRoute } from "@tanstack/react-router";
import { pageSeo } from "~/config/seo";
import { HonorsWallPage } from "~/pages/HonorsWallPage";

export const Route = createFileRoute("/en/honors")({
  head: () =>
    pageSeo({
      title: "Community Honors Wall — DiceFrame",
      description:
        "Celebrating DiceFrame contest winners, adventure creators, and open-source contributors.",
      path: "/en/honors",
      language: "en",
      alternates: { zh: "/honors", en: "/en/honors" },
    }),
  component: () => <HonorsWallPage language="en" />,
});
