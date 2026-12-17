/** Message d'erreur associé à un champ (lié par `aria-describedby`). */
export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) {
    return null;
  }

  return (
    <p id={id} className="text-[13px] leading-snug text-red-300">
      {message}
    </p>
  );
}
