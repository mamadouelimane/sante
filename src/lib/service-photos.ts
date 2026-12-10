import { publicServices } from "./public-services";

const existingPhotos: Readonly<Record<string, string>> = {
  NEU: "/hopital/neurologie.webp",
  OPH: "/hopital/ophtalmologie.webp",
  GYN: "/hopital/maternite.webp",
  LAB: "/hopital/laboratoire.webp",
};

export function servicePhoto(slug: string) {
  const code = publicServices.get(slug)?.departmentCode;
  if (!code) return "/hopital/consultation.webp";
  return existingPhotos[code] ?? `/hopital/services/${code.toLowerCase()}.webp`;
}
