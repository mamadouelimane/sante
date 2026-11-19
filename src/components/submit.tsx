"use client";
import { useFormStatus } from "react-dom";
import { Button } from "./ui";
import type { ComponentProps } from "react";

export function Submit({ children, pendingText = "Enregistrement…", disabled, ...p }: ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending || disabled} {...p}>{pending ? pendingText : children}</Button>;
}
