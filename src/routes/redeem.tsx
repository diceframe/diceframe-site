import { createFileRoute } from "@tanstack/react-router";
import { pageSeo } from "~/config/seo";
import { RedeemPage } from "~/pages/RedeemPage";

export const Route = createFileRoute("/redeem")({
  head: () => {
    const seo = pageSeo({
      title: "兑换纪念勋章 — DiceFrame",
      description: "输入一次性兑换码，领取可在 DiceFrame 客户端离线点亮的纪念勋章凭证。",
      path: "/redeem",
      language: "zh",
      alternates: { zh: "/redeem", en: "/en/redeem" },
    });
    return {
      ...seo,
      meta: [...seo.meta, { name: "robots", content: "noindex, nofollow" }],
    };
  },
  component: () => <RedeemPage language="zh" />,
});
