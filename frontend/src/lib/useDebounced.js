import { useEffect, useState } from 'react';

/** Devuelve `valor` con retraso: evita recalcular escenas pesadas en cada fotograma de un arrastre. */
export function useDebounced(valor, ms = 150) {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return v;
}
