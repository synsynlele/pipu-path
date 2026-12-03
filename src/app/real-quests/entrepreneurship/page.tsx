import type { Metadata } from "next";
import { BuilderStarterPage } from "@/modules/real-build/ui/builder-starter-page";

export const metadata: Metadata = {
  title: "Entrepreneurial Intelligence · PipuPath",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <BuilderStarterPage kind="entrepreneurship" />;
}
