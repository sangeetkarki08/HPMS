"use client";
import { use } from "react";
import { notFound } from "next/navigation";
import { registerByKey } from "@/lib/registers";
import { RegisterView } from "@/components/register-view";

export default function RegisterPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const reg = registerByKey(key);
  if (!reg) notFound();
  return <RegisterView key={reg.key} reg={reg} />;
}
