import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold text-tinta">Crear cuenta</h1>
      <AuthForm mode="registro" />
      <p className="mt-6 text-center text-sm text-secundario">
        ¿Ya tienes cuenta?{" "}
        <Link href="/login" className="font-medium text-pista-azul underline underline-offset-2">
          Entrar
        </Link>
      </p>
    </>
  );
}
