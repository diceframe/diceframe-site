import { createFileRoute } from "@tanstack/react-router";
import { pageSeo } from "~/config/seo";
import { RedeemPage } from "~/pages/RedeemPage";

export const Route = createFileRoute("/en/redeem")({
  head: () => {
    const seo = pageSeo({
      title: "Redeem Commemorative Badges — DiceFrame",
      description:
        "Redeem your code to receive your commemorative badges in DiceFrame.",
      path: "/en/redeem",
      language: "en",
      alternates: { zh: "/redeem", en: "/en/redeem" },
    });
    return {
      ...seo,
      meta: [...seo.meta, { name: "robots", content: "noindex, nofollow" }],
    };
  },
  component: () => <RedeemPage language="en" />,
});
