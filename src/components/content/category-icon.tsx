import {
  Biohazard,
  BrainCircuit,
  Bug,
  Cloud,
  CodeXml,
  Crosshair,
  Database,
  Factory,
  Network,
  PackageCheck,
  Scale,
  Siren,
  type LucideIcon,
} from "lucide-react";

const categoryIcons: Record<string, LucideIcon> = {
  vulnerabilities: Bug,
  "ransomware-malware": Biohazard,
  "threat-actors": Crosshair,
  network: Network,
  cloud: Cloud,
  application: CodeXml,
  "supply-chain": PackageCheck,
  ai: BrainCircuit,
  "data-privacy": Database,
  industrial: Factory,
  regulation: Scale,
  "incident-response": Siren,
};

type CategoryIconProps = {
  slug: string;
  className?: string;
};

/** Icône d'une catégorie éditoriale (repli : bug). */
export function CategoryIcon({ slug, className }: CategoryIconProps) {
  const Icon = categoryIcons[slug] ?? Bug;

  return <Icon className={className} aria-hidden="true" />;
}
