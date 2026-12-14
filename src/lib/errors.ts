// Its own module, without zod: client components import it, and zod would come along with @/lib/auth (which re-exports it).
export const GENERIC_ERROR = "No se pudo completar. Inténtalo de nuevo.";
