"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { AuthHeading } from "@/components/shell/auth-frame";
import { accountErrorMessage, requestPasswordReset } from "@/lib/account";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * «¿Olvidaste tu contraseña?» (como en la app): pide el email con el enlace
 * para elegir una nueva. Dice lo mismo exista o no la cuenta, como el back.
 */
export function ForgotPasswordForm({
  initialEmail = "",
  onBack,
}: {
  initialEmail?: string;
  onBack: () => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!EMAIL_RE.test(email.trim())) {
      setError("Escribe un email válido.");
      return;
    }
    setError(null);
    setSending(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err: unknown) {
      setError(accountErrorMessage(err, "No se pudo enviar el email. Inténtalo de nuevo."));
    } finally {
      setSending(false);
    }
  };

  const back = (
    <Button type="button" variant="ghost" iconStart={ArrowLeft} onClick={onBack}>
      Volver a iniciar sesión
    </Button>
  );

  if (sent) {
    return (
      <div className="space-y-5">
        <Banner tone="success">
          <p>
            Si <span className="font-semibold">{email.trim()}</span> tiene cuenta, te llegará un email con un
            enlace para elegir una contraseña nueva. Revisa también el correo no deseado.
          </p>
        </Banner>
        {back}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <AuthHeading title="¿Olvidaste tu contraseña?">
        Escribe el email con el que entras y te enviamos un enlace para elegir otra.
      </AuthHeading>
      <Field label="Email">
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          autoFocus
        />
      </Field>
      {error && <Banner tone="danger">{error}</Banner>}
      <Button type="submit" variant="primary" size="lg" loading={sending} className="w-full">
        Enviar enlace
      </Button>
      {back}
    </form>
  );
}
