/**
 * Названия демо-данных из seed. На репетиции обновления VPS база историческая —
 * там остаются прежние «Демо-группа N» и «Демо Студент N».
 */
const historical = process.env.CAMPUS_VPS_UPGRADE_REHEARSAL === "1";
export const demoGroup = (n: 1 | 2) =>
  historical ? `Демо-группа ${n}` : n === 1 ? "ИТ-101" : "МН-101";
export const demoStudent = (n: 1 | 2) =>
  historical ? `Демо Студент ${n}` : n === 1 ? "Анна Смирнова" : "Илья Козлов";
/** Студент в выпадающих списках сотрудника: «Фамилия Имя · группа». */
export const demoStudentListed = (n: 1 | 2) =>
  historical ? `Студент ${n}` : n === 1 ? "Смирнова Анна" : "Козлов Илья";
