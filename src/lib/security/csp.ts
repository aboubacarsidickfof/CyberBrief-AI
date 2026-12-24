/**
 * Content-Security-Policy commune à toutes les réponses.
 *
 * Les pages sont préparées au build : leurs scripts en ligne ne peuvent pas
 * porter de nonce propre à chaque visite, d'où `'unsafe-inline'`. Le reste
 * limite ce qu'un script injecté pourrait charger ou envoyer ailleurs, et les
 * gestionnaires écrits dans les attributs (`onerror`…) ne s'exécutent jamais.
 */
export function buildContentSecurityPolicy({ development }: { development: boolean }): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // React utilise `eval` pour ses messages d'erreur en développement seulement.
    "script-src": ["'self'", "'unsafe-inline'", ...(development ? ["'unsafe-eval'"] : [])],
    "script-src-attr": ["'none'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ...(development ? ["ws:"] : [])],
    "manifest-src": ["'self'"],
    "worker-src": ["'self'"],
    "frame-src": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    // Sans JavaScript, l'envoi du formulaire est redirigé vers Stripe.
    "form-action": ["'self'", "https://checkout.stripe.com", "https://billing.stripe.com"],
    "frame-ancestors": ["'none'"],
  };

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}
