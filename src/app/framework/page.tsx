import type { Metadata } from "next";
import { connection } from "next/server";
import { FrameworkSampleView } from "@/components/FrameworkSample";
import { readFrameworkSample } from "@/lib/framework-sample";

export const metadata: Metadata = { title: "Framework" };

export default async function FrameworkPage() {
  await connection();
  const sample = await readFrameworkSample();
  return <FrameworkSampleView sample={sample} />;
}
