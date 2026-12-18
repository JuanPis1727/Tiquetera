/** Logotipo de JIZPass (isotipo del ticket + nombre). El fondo del PNG es oscuro: «lighten» lo funde con el de la página. */
export default function Logo({ className = 'h-14' }) {
  return (
    <a href="#/" aria-label="JIZPass, ir al inicio" className="inline-flex shrink-0 items-center">
      <img src="/jizpass-logo.png" alt="JIZPass" className={`${className} w-auto select-none object-contain mix-blend-lighten`} draggable="false" />
    </a>
  );
}
