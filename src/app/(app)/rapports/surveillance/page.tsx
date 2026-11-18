import { redirect } from "next/navigation";

// La surveillance a désormais son propre espace (fiches de cas, transmission au district, rapport hebdomadaire).
export default function Page() {
  redirect("/surveillance");
}
