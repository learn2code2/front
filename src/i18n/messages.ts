export const locales = ['ca', 'es', 'en'] as const
export type Locale = (typeof locales)[number]

const en = {
  'nav.home': 'Home',
  'nav.logout': 'Log out',
  'language': 'Language',
  'loading': 'Loading…',
  'error.generic': 'Something went wrong. Try again.',
  'error.auth_failed': 'Login failed. Try again.',
  'error.subject_not_found': 'No subject has that code.',
  'error.backend_down': 'The server is not responding. Is the back running?',

  'login.title': 'Welcome to Code2Escape',
  'login.text': 'Log in or create an account to see your subjects.',
  'login.login': 'Log in',
  'login.signup': 'Create account',
  'login.demo': 'Demo access',
  'login.demoText': 'Enter as a demo user, without an account.',

  'role.title': 'How will you use Code2Escape?',
  'role.text': 'Choose once: it decides what you see when you log in.',
  'role.teacher': 'I am a teacher',
  'role.teacherText': 'Create subjects, topics and activities, and follow your class.',
  'role.student': 'I am a student',
  'role.studentText': 'Join your subjects with the code your teacher gives you.',

  'teacher.eyebrow': 'Teacher',
  'teacher.title': 'My subjects',
  'teacher.empty': 'You have no subjects yet. Create the first one.',
  'teacher.new': 'New subject',
  'teacher.subjectTitle': 'Title',
  'teacher.subjectDescription': 'Description (optional)',
  'teacher.create': 'Create subject',
  'teacher.cancel': 'Cancel',
  'teacher.joinCode': 'Join code',
  'teacher.copy': 'Copy',
  'teacher.copied': 'Copied',

  'student.eyebrow': 'Student',
  'student.title': 'My subjects',
  'student.empty': 'You are not enrolled in any subject. Join one with your teacher’s code.',
  'student.join': 'Join a subject',
  'student.code': 'Subject code',
  'student.codePlaceholder': 'ABC-123',
  'student.joinButton': 'Join',
  'student.progress': '{done} of {total} completed',

  'subject.topics': '{count} topics',
  'subject.artifacts': '{count} activities',
}

export type MessageKey = keyof typeof en
type Messages = Record<MessageKey, string>

const es: Messages = {
  'nav.home': 'Inicio',
  'nav.logout': 'Salir',
  'language': 'Idioma',
  'loading': 'Cargando…',
  'error.generic': 'Algo ha fallado. Vuelve a intentarlo.',
  'error.auth_failed': 'No se ha podido iniciar sesión. Vuelve a intentarlo.',
  'error.subject_not_found': 'Ninguna asignatura tiene ese código.',
  'error.backend_down': 'El servidor no responde. ¿Está arrancado el back?',

  'login.title': 'Bienvenido a Code2Escape',
  'login.text': 'Inicia sesión o crea una cuenta para ver tus asignaturas.',
  'login.login': 'Iniciar sesión',
  'login.signup': 'Crear cuenta',
  'login.demo': 'Acceso de demo',
  'login.demoText': 'Entra como un usuario de demo, sin cuenta.',

  'role.title': '¿Cómo vas a usar Code2Escape?',
  'role.text': 'Elige una vez: decide lo que ves al entrar.',
  'role.teacher': 'Soy profesor',
  'role.teacherText': 'Crea asignaturas, temas y actividades, y sigue a tu clase.',
  'role.student': 'Soy estudiante',
  'role.studentText': 'Únete a tus asignaturas con el código que te dé tu profesor.',

  'teacher.eyebrow': 'Profesor',
  'teacher.title': 'Mis asignaturas',
  'teacher.empty': 'Todavía no tienes asignaturas. Crea la primera.',
  'teacher.new': 'Nueva asignatura',
  'teacher.subjectTitle': 'Título',
  'teacher.subjectDescription': 'Descripción (opcional)',
  'teacher.create': 'Crear asignatura',
  'teacher.cancel': 'Cancelar',
  'teacher.joinCode': 'Código de acceso',
  'teacher.copy': 'Copiar',
  'teacher.copied': 'Copiado',

  'student.eyebrow': 'Estudiante',
  'student.title': 'Mis asignaturas',
  'student.empty': 'No estás inscrito en ninguna asignatura. Únete con el código de tu profesor.',
  'student.join': 'Inscribirse en una asignatura',
  'student.code': 'Código de la asignatura',
  'student.codePlaceholder': 'ABC-123',
  'student.joinButton': 'Inscribirme',
  'student.progress': '{done} de {total} completadas',

  'subject.topics': '{count} temas',
  'subject.artifacts': '{count} actividades',
}

const ca: Messages = {
  'nav.home': 'Inici',
  'nav.logout': 'Surt',
  'language': 'Idioma',
  'loading': 'Carregant…',
  'error.generic': 'Alguna cosa ha fallat. Torna-ho a provar.',
  'error.auth_failed': 'No s’ha pogut iniciar sessió. Torna-ho a provar.',
  'error.subject_not_found': 'Cap assignatura té aquest codi.',
  'error.backend_down': 'El servidor no respon. Està engegat el back?',

  'login.title': 'Benvingut a Code2Escape',
  'login.text': 'Inicia sessió o crea un compte per veure les teves assignatures.',
  'login.login': 'Inicia sessió',
  'login.signup': 'Crea un compte',
  'login.demo': 'Accés de demo',
  'login.demoText': 'Entra com un usuari de demo, sense compte.',

  'role.title': 'Com faràs servir Code2Escape?',
  'role.text': 'Tria-ho una vegada: decideix què veus en entrar.',
  'role.teacher': 'Soc professor',
  'role.teacherText': 'Crea assignatures, temes i activitats, i segueix la teva classe.',
  'role.student': 'Soc estudiant',
  'role.studentText': 'Uneix-te a les teves assignatures amb el codi que et doni el professor.',

  'teacher.eyebrow': 'Professor',
  'teacher.title': 'Les meves assignatures',
  'teacher.empty': 'Encara no tens assignatures. Crea la primera.',
  'teacher.new': 'Nova assignatura',
  'teacher.subjectTitle': 'Títol',
  'teacher.subjectDescription': 'Descripció (opcional)',
  'teacher.create': 'Crea l’assignatura',
  'teacher.cancel': 'Cancel·la',
  'teacher.joinCode': 'Codi d’accés',
  'teacher.copy': 'Copia',
  'teacher.copied': 'Copiat',

  'student.eyebrow': 'Estudiant',
  'student.title': 'Les meves assignatures',
  'student.empty': 'No estàs inscrit a cap assignatura. Uneix-t’hi amb el codi del professor.',
  'student.join': 'Inscriu-te a una assignatura',
  'student.code': 'Codi de l’assignatura',
  'student.codePlaceholder': 'ABC-123',
  'student.joinButton': 'Inscriu-me',
  'student.progress': '{done} de {total} completades',

  'subject.topics': '{count} temes',
  'subject.artifacts': '{count} activitats',
}

export const messages: Record<Locale, Messages> = { ca, es, en }
