import { useEffect, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { LEGAL_UPDATED } from "@/lib/legal";
import { usePlatformSettings, whatsappLink } from "@/lib/queries";
import { Logo } from "@/components/Logo";

/** Términos de uso y Política de privacidad (Nicaragua, Ley N.° 787). */
export default function Legal({ doc }: { doc: "terminos" | "privacidad" }) {
  const { data: settings } = usePlatformSettings();
  const wa = whatsappLink(settings, "Hola, tengo una consulta sobre los términos o la privacidad de Eventos360.");
  const title = doc === "terminos" ? "Términos de uso" : "Política de privacidad";
  useEffect(() => { document.title = `${title} · Eventos360`; window.scrollTo(0, 0); }, [title]);
  const contact = wa
    ? <>escribiendo a soporte por <a href={wa} target="_blank" rel="noreferrer" className="font-semibold text-navy underline">WhatsApp</a></>
    : <>escribiendo a soporte de Eventos360</>;
  return (
    <div className="min-h-dvh bg-paper">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link to="/" aria-label="Eventos360, inicio"><Logo height={28} /></Link>
          <nav className="flex gap-1 text-sm">
            <Link to="/terminos" className={doc === "terminos" ? "rounded-lg bg-brand-soft px-3 py-1.5 font-semibold text-navy" : "rounded-lg px-3 py-1.5 text-muted hover:text-ink"}>Términos</Link>
            <Link to="/privacidad" className={doc === "privacidad" ? "rounded-lg bg-brand-soft px-3 py-1.5 font-semibold text-navy" : "rounded-lg px-3 py-1.5 text-muted hover:text-ink"}>Privacidad</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Inicio</Link>
        <h1 className="font-display text-3xl font-extrabold text-navy sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted">Última actualización: {LEGAL_UPDATED}</p>
        <article className="legal mt-8 space-y-8 text-[15px] leading-relaxed text-ink-soft">
          {doc === "terminos" ? <Terms contact={contact} /> : <Privacy contact={contact} />}
        </article>
        {wa && <a href={wa} target="_blank" rel="noreferrer" className="mt-10 inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-2"><MessageCircle className="size-4" />Escribir a soporte</a>}
      </main>
    </div>
  );
}

function S({ n, t, children }: { n: number; t: string; children: ReactNode }) {
  return <section><h2 className="mb-2 font-display text-lg font-bold text-navy">{n}. {t}</h2><div className="space-y-2">{children}</div></section>;
}
const Ul = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>;

function Terms({ contact }: { contact: ReactNode }) {
  return <>
    <p>Estos términos regulan el uso de Eventos360 (“el servicio”), una plataforma en línea para organizar eventos, gestionar clientes y administrar negocios de la industria de eventos. Al crear una cuenta o usar el servicio aceptas estos términos. Si los aceptas en nombre de una empresa, declaras que tienes autoridad para hacerlo.</p>
    <S n={1} t="Cuentas y códigos de acceso">
      <p>Las cuentas se crean con un código de acceso que entregamos al contratar un plan. Eres responsable de guardar tu usuario y contraseña, de las acciones que se hagan con tu cuenta y de las personas a quienes des acceso a tu espacio de trabajo. Avísanos de inmediato si crees que alguien entró sin autorización.</p>
      <p>Debes darnos información verdadera al registrarte y mantenerla actualizada.</p>
    </S>
    <S n={2} t="Planes, pagos y renovación">
      <Ul>
        <li>Cada plan tiene un precio, una duración y unos límites que se muestran al contratarlo y en la página “Suscripción” de tu cuenta.</li>
        <li>Los pagos se hacen por adelantado por el medio acordado (transferencia, depósito u otro). Al confirmarse el pago entregamos el código de acceso o de renovación.</li>
        <li>Si la suscripción vence, el espacio queda en modo de solo lectura: puedes ver y exportar tu información, pero no crear ni modificar datos hasta renovar.</li>
        <li>Los precios pueden cambiar; los cambios no afectan el período que ya pagaste.</li>
      </Ul>
    </S>
    <S n={3} t="Uso permitido">
      <p>Te comprometes a usar el servicio solo para fines lícitos relacionados con la organización de eventos y la gestión de tu actividad. No está permitido:</p>
      <Ul>
        <li>Subir contenido ilegal, ofensivo, que infrinja derechos de autor o la privacidad de otras personas.</li>
        <li>Usar las páginas públicas (invitaciones, galerías, portafolio, reservas) para enviar publicidad no deseada o engañar a terceros.</li>
        <li>Intentar acceder a cuentas o datos ajenos, sobrecargar el sistema o eludir sus límites y medidas de seguridad.</li>
        <li>Revender o sublicenciar el servicio sin autorización escrita.</li>
      </Ul>
    </S>
    <S n={4} t="Tu información y la de tus clientes">
      <p>La información que ingresas (clientes, invitados, cotizaciones, fotos y demás) es tuya. Nos das permiso de almacenarla y procesarla solo para prestarte el servicio.</p>
      <p>Cuando registras datos de otras personas —tus clientes, sus invitados, tu personal— eres responsable de haber obtenido su consentimiento y de usarlos conforme a la Ley N.° 787, Ley de Protección de Datos Personales de Nicaragua. En esos casos Eventos360 actúa como encargado del tratamiento: solo procesa esos datos según tus instrucciones dentro del servicio.</p>
      <p>Puedes exportar tu información a Excel o PDF desde las funciones del sistema mientras tu cuenta exista.</p>
    </S>
    <S n={5} t="Galerías y archivos">
      <p>Las galerías de fotos para clientes se borran automáticamente a más tardar 7 días después de entregarlas, como se indica al publicarlas. Conserva siempre tus originales: Eventos360 no es un servicio de respaldo de archivos. Cada plan tiene un límite de almacenamiento.</p>
    </S>
    <S n={6} t="Cuentas de demostración">
      <p>Las cuentas de demostración contienen datos de ejemplo, son compartidas por varios visitantes y se restablecen cada noche. No ingreses información real ni personal en ellas.</p>
    </S>
    <S n={7} t="Disponibilidad y cambios del servicio">
      <p>Trabajamos para que el servicio esté disponible de forma continua, pero puede haber interrupciones por mantenimiento, fallas de proveedores o causas ajenas a nuestro control. Podemos mejorar, cambiar o retirar funciones; si un cambio reduce de forma importante lo que contrataste, te avisaremos con anticipación razonable.</p>
    </S>
    <S n={8} t="Cálculos y documentos">
      <p>El sistema calcula totales, impuestos, costos y ganancias con los datos que ingresas. Revisa la información antes de usarla. Las cotizaciones, contratos y recibos que generas son documentos entre tú y tus clientes; los comprobantes del sistema no sustituyen facturas fiscales cuando la ley las exija.</p>
    </S>
    <S n={9} t="Responsabilidad">
      <p>En la medida que lo permita la ley, Eventos360 no responde por pérdidas indirectas, lucro cesante ni por decisiones tomadas con base en información ingresada por los usuarios. Nuestra responsabilidad total por cualquier reclamo se limita al monto que pagaste por el servicio en los tres meses anteriores al hecho que lo origina.</p>
    </S>
    <S n={10} t="Suspensión y cierre de cuentas">
      <p>Podemos suspender una cuenta que incumpla estos términos, ponga en riesgo la seguridad del servicio o a otros usuarios. Puedes dejar de usar el servicio en cualquier momento; para cerrar tu cuenta y borrar tu información, solicítalo {contact}.</p>
    </S>
    <S n={11} t="Cambios a estos términos">
      <p>Podemos actualizar estos términos. Publicaremos la nueva versión con su fecha; si el cambio es importante te lo avisaremos dentro del sistema. Seguir usando el servicio después del aviso significa que aceptas la nueva versión.</p>
    </S>
    <S n={12} t="Ley aplicable y contacto">
      <p>Estos términos se rigen por las leyes de la República de Nicaragua. Para cualquier consulta o reclamo puedes comunicarte {contact}.</p>
    </S>
  </>;
}

function Privacy({ contact }: { contact: ReactNode }) {
  return <>
    <p>Esta política explica qué datos personales trata Eventos360, para qué, y cómo puedes ejercer tus derechos, conforme a la Ley N.° 787, Ley de Protección de Datos Personales de Nicaragua, y su reglamento.</p>
    <S n={1} t="Datos que recopilamos">
      <Ul>
        <li><b>De tu cuenta:</b> nombre completo, nombre de usuario, contraseña (guardada cifrada; nadie puede leerla), teléfono opcional y la fecha en que aceptaste estos documentos.</li>
        <li><b>De tu negocio:</b> nombre comercial, razón social, RUC, teléfono, correo, dirección, logotipo y firma, si decides registrarlos.</li>
        <li><b>Lo que ingresas al usar el sistema:</b> clientes, invitados, personal, proveedores, cotizaciones, contratos, pagos, inventario, fotos y demás información de tus eventos.</li>
        <li><b>De quienes usan tus páginas públicas:</b> lo que escriben al confirmar asistencia, reservar, elegir fotos, aprobar un diseño o hacer una consulta (normalmente nombre, teléfono y su mensaje).</li>
        <li><b>Datos técnicos:</b> dirección IP y fecha de ciertas acciones (registro, códigos de acceso, formularios públicos), para seguridad y para evitar abusos.</li>
      </Ul>
    </S>
    <S n={2} t="Para qué los usamos">
      <Ul>
        <li>Prestarte el servicio contratado y mostrarte tu información.</li>
        <li>Validar códigos de acceso, renovar planes y darte soporte.</li>
        <li>Proteger el sistema: detectar accesos indebidos, abusos y fraudes.</li>
        <li>Cumplir obligaciones legales.</li>
      </Ul>
      <p>No vendemos ni alquilamos datos personales, ni los usamos para publicidad de terceros.</p>
    </S>
    <S n={3} t="Base para tratarlos">
      <p>Tratamos tus datos con tu consentimiento, que otorgas al registrarte, y porque son necesarios para cumplir el contrato del servicio. Los datos de tus clientes e invitados los tratamos por encargo tuyo: tú eres el responsable de haber obtenido su consentimiento.</p>
    </S>
    <S n={4} t="Dónde se guardan y con quién se comparten">
      <p>La información se almacena en servicios de infraestructura en la nube contratados por Eventos360 (base de datos y archivos), con servidores ubicados en los Estados Unidos, y la página web se publica mediante un servicio de alojamiento externo. Esto implica una transferencia internacional de datos, que se hace con proveedores que aplican medidas de seguridad reconocidas.</p>
      <p>Solo compartimos datos cuando tú lo decides (por ejemplo, al enviar un enlace de cotización o de galería) o cuando una autoridad competente lo exija conforme a la ley.</p>
    </S>
    <S n={5} t="Seguridad">
      <p>Usamos conexión cifrada (HTTPS), contraseñas cifradas y reglas de acceso que impiden que una cuenta vea los datos de otra. Los enlaces públicos usan códigos difíciles de adivinar y pueden protegerse con PIN. Ningún sistema es infalible: cuida tu contraseña y no la compartas.</p>
    </S>
    <S n={6} t="Cuánto tiempo los conservamos">
      <Ul>
        <li>Los datos de tu cuenta y de tu espacio, mientras la cuenta exista o hasta que pidas borrarlos.</li>
        <li>Las galerías de fotos, a más tardar 7 días después de entregarlas.</li>
        <li>Los registros de seguridad, el tiempo necesario para proteger el servicio.</li>
        <li>Las cuentas de demostración se borran y recrean cada noche.</li>
      </Ul>
    </S>
    <S n={7} t="Tus derechos">
      <p>Puedes pedir acceso a tus datos, corregirlos, cancelarlos (borrarlos) u oponerte a su tratamiento, y retirar tu consentimiento en cualquier momento, {contact}. Responderemos dentro de los plazos que establece la ley. Si tu solicitud es sobre datos que un negocio registró de ti (por ejemplo, como invitado o cliente), te pediremos dirigirla también a ese negocio, que es el responsable.</p>
    </S>
    <S n={8} t="Almacenamiento en tu navegador">
      <p>Guardamos en tu navegador la sesión iniciada y pequeñas preferencias (por ejemplo, si ya viste la animación de entrada o el nombre con que elegiste fotos en una galería). No usamos cookies de publicidad ni de seguimiento de terceros.</p>
    </S>
    <S n={9} t="Menores de edad">
      <p>El servicio está dirigido a personas mayores de 18 años. Los datos de menores (por ejemplo, invitados) solo deben registrarse con autorización de sus padres o tutores.</p>
    </S>
    <S n={10} t="Cambios a esta política">
      <p>Si cambiamos esta política publicaremos la nueva versión con su fecha y, si el cambio es importante, te avisaremos dentro del sistema.</p>
    </S>
  </>;
}
