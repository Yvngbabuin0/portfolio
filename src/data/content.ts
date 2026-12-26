export type Lang = 'es' | 'en';

export const GITHUB_USER = 'Yvngbabuin0';
export const GITHUB_URL = `https://github.com/${GITHUB_USER}`;
export const STARLESS_URL = 'https://github.com/Starless-org';

/** Pon aquí tu correo o LinkedIn y aparecerán en la meta. */
export const EMAIL: string | null = 'jordijano@gmail.com';
export const LINKEDIN_URL: string | null = null;

export type Text = Record<Lang, string>;

/** Repos públicos que no aparecen en el periódico. */
export const HIDDEN_REPOS = new Set([
  'Yvngbabuin0', // README del perfil
  'portfolio', // esta misma web
  'monito-releases', // solo instaladores
  'Recoilmaximus', // solo binarios
  'evaformativa', // versión anterior de herramientas-en-comun
]);

export interface Project {
  id: string;
  /** Repo de la cuenta de Jordan. Si deja de ser público, se quita el enlace al código. */
  repo?: string;
  /** Enlace al código de un proyecto que no está en su cuenta. */
  code?: string;
  name: Text;
  stack: string;
  text: Text;
  points: Record<Lang, string[]>;
  demo?: { url: string; label: Text; note?: Text };
  /** Fichas de ejemplo para los proyectos sin captura. Los datos salen de cada repo. */
  order?: { customer: string; pickup: string; items: { name: Text; units: number; price: number }[]; states: Text[]; now: number };
  record?: { code: string; year: number; title: string; amounts: { concept: number; amount: number }[]; stamp: Text };
  meal?: { name: Text; grams: number; kcal: number; macros: { name: Text; grams: number; share: number }[]; source: Text };
  image?: { src: string; still?: string; width: number; height: number; alt: Text };
}

/** Las cinco etapas de la carrera, en orden. */
export const PROJECTS: Project[] = [
  {
    id: 'floating-island',
    repo: 'Floating-Island',
    name: { es: 'Floating Island', en: 'Floating Island' },
    stack: 'Rust, Windows 11',
    text: {
      es: 'Una isla dinámica para Windows 11. Vive en lo alto de la pantalla, muestra lo que suena y no usa CPU en reposo.',
      en: 'A dynamic island for Windows 11. It lives at the top of the screen, shows what is playing and uses no CPU at rest.',
    },
    points: {
      es: [
        'Controla la música de Spotify, del navegador y de otras apps.',
        'Reemplaza el aviso de volumen de Windows y añade temporizador y cronómetro.',
        'Tiene un estante: arrastra hasta seis archivos y tenlos a mano.',
        'Se esconde sola cuando juegas a pantalla completa.',
      ],
      en: [
        'Controls music from Spotify, the browser and other apps.',
        'Replaces the Windows volume popup and adds a timer and a stopwatch.',
        'Has a shelf: drag up to six files onto it and keep them at hand.',
        'Hides by itself while you play in fullscreen.',
      ],
    },
    demo: {
      url: 'https://github.com/Yvngbabuin0/Floating-Island/releases',
      label: { es: 'Descargar', en: 'Download' },
    },
    image: {
      src: '/img/floating-island.webp',
      still: '/img/floating-island.png',
      width: 480,
      height: 206,
      alt: {
        es: 'La isla se expande para mostrar una canción y luego se divide en dos para mostrar el volumen',
        en: 'The island expands to show a song, then splits in two to show the volume',
      },
    },
  },
  {
    id: 'star-music',
    code: 'https://github.com/Starless-org/StarMusic',
    name: { es: 'Star Music', en: 'Star Music' },
    stack: 'Tauri 2, Rust, React, TypeScript',
    text: {
      es: 'Un cliente de escritorio no oficial para Spotify Premium, ligero y sin telemetría. Lo hacemos en equipo en Starless.',
      en: 'An unofficial desktop client for Spotify Premium, light and with no telemetry. We build it as a team at Starless.',
    },
    points: {
      es: [
        'Mi parte: la versión para Android, y trabajo en el diseño, las letras y la biblioteca.',
        'El audio va directo al controlador de sonido y nunca pasa por la ventana.',
        'No está afiliado a Spotify.',
      ],
      en: [
        'My part: the Android version, plus work on the design, the lyrics and the library.',
        'Audio goes straight to the sound driver and never through the window.',
        'Not affiliated with Spotify.',
      ],
    },
    demo: {
      url: 'https://starless-org.pages.dev/star-music/',
      label: { es: 'Ver la web', en: 'Visit the site' },
    },
    image: {
      src: '/img/star-music.webp',
      width: 1120,
      height: 620,
      alt: { es: 'Portada de la web de Star Music', en: 'Cover of the Star Music site' },
    },
  },
  {
    id: 'cafeteria-fiores',
    repo: '4ta-eva-back-end',
    name: { es: 'Cafetería Fiores', en: 'Cafetería Fiores' },
    stack: 'Django REST Framework, React, Vite',
    text: {
      es: 'Pedidos para una cafetería: el cliente arma su pedido, elige la hora de retiro y pasa a buscarlo.',
      en: 'Ordering for a coffee shop: customers build an order, choose a collection time and pick it up.',
    },
    points: {
      es: [
        'El encargado gestiona el catálogo y avanza los pedidos del día desde su panel.',
        'La API y la web están separadas, y se publican solas con cada cambio.',
      ],
      en: [
        'Staff manage the catalogue and move the orders of the day along from their panel.',
        'The API and the site are separate, and both deploy on every change.',
      ],
    },
    demo: {
      url: 'https://cafeteria-fiores.pages.dev',
      label: { es: 'Abrir la app', en: 'Open the app' },
      note: {
        es: 'Los usuarios de prueba están en el README. La primera carga puede tardar cerca de un minuto.',
        en: 'Test users are in the README. The first load can take about a minute.',
      },
    },
    // Productos, precios y estados del repo (cargar_datos.py y models.py).
    order: {
      customer: 'Camila',
      pickup: '10:40',
      items: [
        { name: { es: 'Cappuccino', en: 'Cappuccino' }, units: 2, price: 2500 },
        { name: { es: 'Medialuna', en: 'Croissant' }, units: 1, price: 1200 },
        { name: { es: 'Ave palta', en: 'Chicken and avocado' }, units: 1, price: 3500 },
      ],
      states: [
        { es: 'Pendiente', en: 'Pending' },
        { es: 'En preparación', en: 'Preparing' },
        { es: 'Listo', en: 'Ready' },
        { es: 'Entregado', en: 'Collected' },
      ],
      now: 2,
    },
  },
  {
    id: 'calificaciones',
    repo: 'Proyecto-Integrado-eva3',
    name: { es: 'Calificaciones Tributarias', en: 'Tax Classifications' },
    stack: 'Python, Django, SQLite',
    text: {
      es: 'Cada corredora mantiene sus calificaciones tributarias a partir de las que publica la Bolsa, sin tocar las originales.',
      en: 'Brokers keep their own tax classifications, based on the ones the stock exchange publishes, without changing the originals.',
    },
    points: {
      es: [
        'Calcula los factores a partir de los montos y carga archivos CSV.',
        'Registra cada cambio en una auditoría.',
        'Proyecto en equipo de cuatro.',
      ],
      en: [
        'Works out the factors from the amounts and imports CSV files.',
        'Records every change in an audit log.',
        'Built by a team of four.',
      ],
    },
    // Calificación ficticia de cargar_demo.py. El factor es monto / suma, como en calculo.py.
    record: {
      code: 'JEAP',
      year: 2025,
      title: 'JEAP ACC 1X1',
      amounts: [
        { concept: 8, amount: 5_000_000 },
        { concept: 9, amount: 3_000_000 },
        { concept: 10, amount: 2_000_000 },
      ],
      stamp: { es: 'Creación registrada', en: 'Creation logged' },
    },
  },
  {
    id: 'fitapp',
    repo: 'FitApp',
    name: { es: 'Manager calórico', en: 'Calorie Manager' },
    stack: 'Flutter, Dart, Supabase',
    text: {
      es: 'Le sacas una foto al plato y calcula sus calorías y macros. También registra tus entrenamientos.',
      en: 'Take a photo of your plate and it works out the calories and macros. It logs your workouts too.',
    },
    points: {
      es: [
        'Una IA de visión reconoce cada alimento y estima la porción. Puedes corregirlo antes de guardar.',
        'Contrasta los valores con USDA y Open Food Facts, y marca los que no pudo verificar.',
        'Suma las calorías del día y compara tu semana de comidas y entrenos con la anterior.',
      ],
      en: [
        'A vision AI recognises each food and estimates the portion. You can correct it before saving.',
        'Checks the values against USDA and Open Food Facts, and flags the ones it could not verify.',
        'Adds up the calories of the day and compares your week of meals and workouts with the last one.',
      ],
    },
    // El ejemplo de la documentación de la función analyze-meal. `share` es la parte de las calorías.
    meal: {
      name: { es: 'Pollo a la plancha', en: 'Grilled chicken' },
      grams: 150,
      kcal: 248,
      macros: [
        { name: { es: 'Proteína', en: 'Protein' }, grams: 46.5, share: 0.79 },
        { name: { es: 'Carbohidratos', en: 'Carbs' }, grams: 0, share: 0 },
        { name: { es: 'Grasa', en: 'Fat' }, grams: 5.4, share: 0.21 },
      ],
      source: { es: 'Ejemplo de un análisis', en: 'Sample analysis' },
    },
  },
];

/** Nombre y descripción para los demás repos. Sin entrada, se usan los datos de GitHub. */
export const REPO_COPY: Record<string, { name?: Text; text: Text }> = {
  'herramientas-en-comun': {
    name: { es: 'Herramientas en Común', en: 'Shared Tools' },
    text: {
      es: 'Inventario y préstamo de herramientas para una junta de vecinos.',
      en: 'Tool inventory and lending for a neighbourhood association.',
    },
  },
  eva3: {
    name: { es: 'Cafetería Flores', en: 'Cafetería Flores' },
    text: {
      es: 'Catálogo de productos y administración para una cafetería.',
      en: 'Product catalogue and back office for a coffee shop.',
    },
  },
  Cloud: {
    text: {
      es: 'Aplicación web de documentos, desplegada en contenedores con Docker y Nginx.',
      en: 'A web app for documents, deployed in containers with Docker and Nginx.',
    },
  },
};

/** Privados que Jordan ya presenta en su README público. */
export const PRIVATE_PROJECTS: { name: string; stack?: string; text: Text }[] = [
  {
    name: 'PADAM',
    stack: 'React, TypeScript, Supabase',
    text: {
      es: 'PWA sin conexión para el Programa de Atención Domiciliaria del Adulto Mayor: fichas, visitas, historial de cambios y exportación a PDF.',
      en: 'Offline PWA for a home-care programme for older adults: patient records, visits, change history and PDF export.',
    },
  },
  {
    name: 'Verdant',
    stack: 'Kotlin, Jetpack Compose, ESP8266',
    text: {
      es: 'Riego inteligente: una app Android mide la humedad del suelo y riega en modo automático o manual.',
      en: 'Smart irrigation: an Android app reads soil moisture and waters automatically or on demand.',
    },
  },
  {
    name: 'Iron Fitness',
    text: {
      es: 'Pagos, suscripciones y mantención para un gimnasio.',
      en: 'Payments, memberships and maintenance for a gym.',
    },
  },
];

export const TOOLS: { area: Text; items: string }[] = [
  { area: { es: 'Web', en: 'Web' }, items: 'TypeScript, React, Python, Django' },
  { area: { es: 'Escritorio y móvil', en: 'Desktop and mobile' }, items: 'Rust, Tauri, Kotlin, Flutter' },
  { area: { es: 'Datos', en: 'Data' }, items: 'Supabase, PostgreSQL, MariaDB' },
  { area: { es: 'Despliegue e IoT', en: 'Deployment and IoT' }, items: 'Docker, Arduino, ESP8266' },
];

/** Las estadísticas de Jordan como informático. Las notas las puso Jordan. */
export const SKILLS: { name: Text; grade: 'A' | 'B' | 'C' | 'D' | 'E' }[] = [
  { name: { es: 'Web', en: 'Web' }, grade: 'A' },
  { name: { es: 'Escritorio', en: 'Desktop' }, grade: 'A' },
  { name: { es: 'Móvil', en: 'Mobile' }, grade: 'B' },
  { name: { es: 'Datos', en: 'Data' }, grade: 'A' },
  { name: { es: 'IoT', en: 'IoT' }, grade: 'C' },
  { name: { es: 'Diseño', en: 'Design' }, grade: 'A' },
];

/** Habilidades blandas, cada una con el hecho que la respalda. */
export const SOFT_SKILLS: { name: Text; proof: Text }[] = [
  {
    name: { es: 'Trabajo en equipo', en: 'Teamwork' },
    proof: { es: 'Construyo Star Music con Starless.', en: 'I build Star Music with Starless.' },
  },
  {
    name: { es: 'Iniciativa', en: 'Initiative' },
    proof: { es: 'Si me falta una herramienta, la hago.', en: 'If a tool is missing, I make it.' },
  },
  {
    name: { es: 'Aprendizaje', en: 'Learning' },
    proof: { es: 'Pasé de la web al escritorio, al móvil y a las placas.', en: 'I went from web to desktop, mobile and boards.' },
  },
  {
    name: { es: 'Empatía', en: 'Empathy' },
    proof: {
      es: 'He hecho software para una cafetería, un gimnasio y el cuidado de adultos mayores.',
      en: 'I have built software for a coffee shop, a gym and elder care.',
    },
  },
];

export const UI = {
  es: {
    title: 'Jordan Varas, desarrollador full stack',
    description:
      'Portfolio de Jordan Varas, desarrollador full stack en Chile. Aplicaciones web, apps móviles y de escritorio, bases de datos e IoT.',
    coverAlt: 'El Stand de Jordan Varas abre con sus garras una barrera de energía dorada',
    role: 'Desarrollador full stack',
    skip: 'Saltar la entrada',
    intro: 'Entrada',
    stages: 'Etapas de la carrera',
    jump: 'Ir a una etapa',
    finish: 'Meta',
    about: 'Sobre mí',
    contact: 'Contacto',
    otherLang: 'English',
    user: 'Usuario',
    paper: 'El Diario de la Carrera',
    edition: 'Edición única',
    price: 'Ejemplar gratuito',
    headline: '«Me faltaba algo y preferí construirlo»',
    story:
      'Así empecé a programar: para crear mis propias herramientas. Soy Jordan Varas, estudio 4.º año de Ingeniería en Informática en INACAP y hago software de punta a punta.',
    team: [
      'La música y los videojuegos se cuelan en lo que construyo. Star Music es un reproductor que hacemos en mi equipo,',
      ', y Floating Island controla lo que suena y se esconde sola cuando juegas.',
    ],
    engraving: 'Grabado a tinta del Stand, con máscara de estrella y una garra en alto',
    caption: '「Like You Do」, mi Stand, visto al romper la barrera.',
    skills: 'Mis estadísticas de Stand',
    soft: 'Habilidades blandas',
    tools: 'Mis herramientas',
    private: 'Corren a puerta cerrada',
    privateIntro: 'Tres proyectos de código privado.',
    more: 'Otros repos en GitHub',
    colophon: 'Impreso con Astro, TypeScript, Tailwind y Rust. Inspirado en el manga Steel Ball Run, con personajes originales.',
    stage: 'Etapa',
    madeWith: 'Hecho con',
    code: 'Ver código',
    contactText: '¿Tienes un proyecto o una vacante? Hablemos.',
    contactStarless: 'Starless en GitHub',
    contactGithub: 'Mi GitHub',
    copy: 'Copiar',
    orderOf: 'Pedido de',
    pickup: 'Retiro',
    total: 'Total',
    orderSample: 'Pedido de ejemplo, con la carta de la app',
    concept: 'Concepto',
    amount: 'Monto',
    factor: 'Factor',
    sum: 'Suma',
    recordSample: 'Datos ficticios de la demostración',
    copied: 'Copiado',
    license: 'Úsalo dándome crédito',
    play: '▶ Roundabout, de Yes',
    unmute: '♪ Toca para que suene',
    stop: '■ Parar la música',
  },
  en: {
    title: 'Jordan Varas, full stack developer',
    description:
      'Portfolio of Jordan Varas, a full stack developer in Chile. Web, mobile and desktop apps, databases and IoT.',
    coverAlt: 'Jordan Varas’s Stand tears open a barrier of golden energy with its claws',
    role: 'Full stack developer',
    skip: 'Skip the intro',
    intro: 'Intro',
    stages: 'Stages of the race',
    jump: 'Go to a stage',
    finish: 'Finish',
    about: 'About me',
    contact: 'Contact',
    otherLang: 'Español',
    user: 'User',
    paper: 'The Race Gazette',
    edition: 'Only edition',
    price: 'Free copy',
    headline: '“Something was missing, so I built it”',
    story:
      'That is how I started coding: to make my own tools. I am Jordan Varas, a fourth-year Computer Engineering student at INACAP, and I build software end to end.',
    team: [
      'Music and video games find their way into what I build. Star Music is a player I make with my team,',
      ', and Floating Island controls whatever is playing and hides while you game.',
    ],
    engraving: 'Ink engraving of the Stand, with a star mask and one claw raised',
    caption: '「Like You Do」, my Stand, seen breaking the barrier.',
    skills: 'My Stand stats',
    soft: 'Soft skills',
    tools: 'My tools',
    private: 'Racing behind closed doors',
    privateIntro: 'Three projects with private code.',
    more: 'Other repos on GitHub',
    colophon: 'Printed with Astro, TypeScript, Tailwind and Rust. Inspired by the manga Steel Ball Run, with original characters.',
    stage: 'Stage',
    madeWith: 'Made with',
    code: 'View code',
    contactText: 'Have a project or an opening? Let’s talk.',
    contactStarless: 'Starless on GitHub',
    contactGithub: 'My GitHub',
    copy: 'Copy',
    orderOf: 'Order for',
    pickup: 'Pick-up',
    total: 'Total (CLP)',
    orderSample: 'Sample order, from the app’s menu',
    concept: 'Item',
    amount: 'Amount',
    factor: 'Factor',
    sum: 'Sum',
    recordSample: 'Made-up data from the demo',
    copied: 'Copied',
    license: 'Reuse it with credit',
    play: '▶ Roundabout, by Yes',
    unmute: '♪ Tap to hear it',
    stop: '■ Stop the music',
  },
} as const;
