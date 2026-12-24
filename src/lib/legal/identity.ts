/**
 * Identité de l'éditeur, lue dans la configuration de l'hébergeur : le dépôt
 * est public, elle ne doit pas y être écrite.
 */
export type LegalIdentity = {
  name: string;
  address: string;
  email: string;
  country: string;
  host: string;
  director: string;
  registration: string | null;
  phone: string | null;
  authority: string | null;
  mediator: string | null;
};

type LegalEnv = Record<string, string | undefined>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Une information obligatoire absente laisse un emplacement visible. */
export function readLegalIdentity(env: LegalEnv): { identity: LegalIdentity; missing: string[] } {
  const missing: string[] = [];
  const optional = (name: string) => env[name]?.trim() || null;
  const required = (name: string, isValid = (value: string) => value !== "") => {
    const value = optional(name) ?? "";

    if (isValid(value)) {
      return value;
    }

    missing.push(name);
    return `[à compléter : ${name}]`;
  };

  const name = required("LEGAL_NAME");

  return {
    identity: {
      name,
      address: required("LEGAL_ADDRESS"),
      email: required("LEGAL_EMAIL", (value) => EMAIL.test(value)),
      country: required("LEGAL_COUNTRY"),
      host: required("LEGAL_HOST"),
      director: optional("LEGAL_DIRECTOR") ?? name,
      registration: optional("LEGAL_REGISTRATION"),
      phone: optional("LEGAL_PHONE"),
      authority: optional("LEGAL_AUTHORITY"),
      mediator: optional("LEGAL_MEDIATOR"),
    },
    missing,
  };
}
