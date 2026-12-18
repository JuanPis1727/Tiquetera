import { useEffect, useState } from 'react';
import App from './App.jsx';
import Panel from './pages/Panel.jsx';
import Portada from './pages/Portada.jsx';
import Boletos from './pages/Boletos.jsx';
import Puerta from './pages/Puerta.jsx';
import CuentaModal from './components/CuentaModal.jsx';
import { api } from './api.js';
import { salir, tokenActual } from './lib/sesion.js';

/** Enrutado mínimo por hash: «#/» portada de eventos, «#/tienda» visor 3D, «#/boletos» mis boletas con QR, «#/acceso» puerta y «#/admin» panel. */
export default function Raiz() {
  const [ruta, setRuta] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const alCambiar = () => { setRuta(window.location.hash || '#/'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', alCambiar);
    return () => window.removeEventListener('hashchange', alCambiar);
  }, []);
  // Si el token guardado ya no sirve (venció o la cuenta se desactivó), se cierra la sesión
  useEffect(() => { if (tokenActual()) api.yo().catch((e) => e.status === 401 && salir()); }, []);

  const camino = ruta.split('?')[0];
  const pagina = camino.startsWith('#/admin') ? <Panel />
    : camino.startsWith('#/tienda') ? <App />
    : camino.startsWith('#/boletos') ? <Boletos />
    : camino.startsWith('#/acceso') ? <Puerta />
    : <Portada />;
  return <>{pagina}<CuentaModal /></>;
}
