// Вид организации задаёт слова интерфейса. Данные и права от этого не зависят.
export const ORG_KINDS = ["UNIVERSITY", "COLLEGE", "CENTER"] as const;
export type OrgKind = (typeof ORG_KINDS)[number];

export type Terms = {
  kindLabel: string;
  /** Подпись под логотипом по умолчанию. */
  tagline: string;
  /** Администрация: «Деканат», «Учебная часть», «Администрация». */
  office: string;
  /** Творительный падеж: «связь с деканатом». */
  officeWith: string;
  /** Родительный: «решение деканата». */
  officeGen: string;
  /** Винительный: «обращение в деканат». */
  officeAcc: string;
  /** Дательный: «не видны деканату». */
  officeDat: string;
  /** Заголовок страницы входа: «Ваш университет.» */
  hero: string;
  /** Метка роли в шапке. */
  officeBadge: string;
  faculty: string;
  faculties: string;
  /** «Новый факультет» / «Новое отделение». */
  facultyNew: string;
  programNew: string;
  /** «Структура университета». */
  structureOf: string;
  program: string;
  programs: string;
  group: string;
  groups: string;
  semester: string;
  student: string;
  students: string;
  studentBadge: string;
  session: string;
};

export const TERMS: Record<OrgKind, Terms> = {
  UNIVERSITY: {
    kindLabel: "Вуз или факультет",
    tagline: "Цифровой деканат",
    office: "Деканат",
    officeWith: "деканатом",
    officeGen: "деканата",
    officeAcc: "деканат",
    officeDat: "деканату",
    hero: "Ваш университет.",
    officeBadge: "ДЕКАНАТ",
    faculty: "Факультет",
    faculties: "Факультеты",
    facultyNew: "Новый факультет",
    programNew: "Новое направление",
    structureOf: "Структура университета",
    program: "Направление",
    programs: "Направления",
    group: "Группа",
    groups: "Группы",
    semester: "Семестр",
    student: "Студент",
    students: "Студенты",
    studentBadge: "СТУДЕНТ",
    session: "Сессия",
  },
  COLLEGE: {
    kindLabel: "Колледж или техникум",
    tagline: "Цифровая учебная часть",
    office: "Учебная часть",
    officeWith: "учебной частью",
    officeGen: "учебной части",
    officeAcc: "учебную часть",
    officeDat: "учебной части",
    hero: "Ваш колледж.",
    officeBadge: "УЧЕБНАЯ ЧАСТЬ",
    faculty: "Отделение",
    faculties: "Отделения",
    facultyNew: "Новое отделение",
    programNew: "Новая специальность",
    structureOf: "Структура колледжа",
    program: "Специальность",
    programs: "Специальности",
    group: "Группа",
    groups: "Группы",
    semester: "Семестр",
    student: "Студент",
    students: "Студенты",
    studentBadge: "СТУДЕНТ",
    session: "Сессия",
  },
  CENTER: {
    kindLabel: "Учебный центр или онлайн-школа",
    tagline: "Учебный кабинет",
    office: "Администрация",
    officeWith: "администрацией",
    officeGen: "администрации",
    officeAcc: "администрацию",
    officeDat: "администрации",
    hero: "Ваша учёба.",
    officeBadge: "АДМИНИСТРАЦИЯ",
    faculty: "Направление",
    faculties: "Направления",
    facultyNew: "Новое направление",
    programNew: "Новый поток",
    structureOf: "Структура обучения",
    program: "Поток",
    programs: "Потоки",
    group: "Группа",
    groups: "Группы",
    semester: "Модуль",
    student: "Слушатель",
    students: "Слушатели",
    studentBadge: "СЛУШАТЕЛЬ",
    session: "Аттестация",
  },
};

export function termsFor(kind: string | null | undefined): Terms {
  return TERMS[(ORG_KINDS as readonly string[]).includes(kind ?? "") ? (kind as OrgKind) : "UNIVERSITY"];
}

// Модули, которые организация может выключить. Расписание, журнал и оценки — ядро, всегда включены.
export const MODULES = {
  announcements: "Объявления",
  deadlines: "Сроки сдачи",
  session: "Сессия и экзамены",
  applications: "Заявки и справки",
  portfolio: "Портфолио",
} as const;
export type ModuleKey = keyof typeof MODULES;
export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];

export function moduleOn(disabled: readonly string[] | null | undefined, key: ModuleKey) {
  return !(disabled ?? []).includes(key);
}

export const DEFAULT_BRAND = "#8a3b52";
const HEX = /^#[0-9a-f]{6}$/i;

function channels(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Контраст с белым текстом по WCAG: кнопки и активные пункты меню пишутся белым. */
export function contrastWithWhite(hex: string) {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** Допустимый фирменный цвет: #RRGGBB с контрастом не ниже 4.5:1 к белому тексту. */
export function validBrandColor(hex: string) {
  return HEX.test(hex) && contrastWithWhite(hex) >= 4.5;
}

/** Фирменный цвет → оттенки для CSS. Недопустимое значение — цвет по умолчанию. */
export function brandPalette(hex: string | null | undefined) {
  const value = hex && validBrandColor(hex) ? hex.toLowerCase() : DEFAULT_BRAND;
  const rgb = channels(value);
  const mix = (to: number, t: number) =>
    "#" + rgb.map((c) => Math.round(c + (to - c) * t).toString(16).padStart(2, "0")).join("");
  return {
    brand: value,
    strong: mix(0, 0.18),
    soft: mix(255, 0.88),
    custom: value !== DEFAULT_BRAND,
  };
}
