import { useEffect, useState } from 'react';
import App from './App.jsx';
import Panel from './pages/Panel.jsx';

/** Enrutado mínimo por hash: «#/» es la tienda con el visor 3D; «#/admin» el panel del organizador. */
export default function Raiz() {
  const [ruta, setRuta] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const alCambiar = () => setRuta(window.location.hash || '#/');
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  return ruta.startsWith('#/admin') ? <Panel /> : <App />;
}
